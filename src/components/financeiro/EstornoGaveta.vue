<script setup lang="ts">
/**
 * Estornar um pagamento da conta (PJ-MGEYFI, guia "financeiro da clínica (núcleo)":
 * `POST /financeiro/recebimentos/:id/estornar`, só `financeiro.gerir`).
 *
 * Conta fechada não reabre: o que foi cobrado errado se corrige estornando. O pagamento não some,
 * fica riscado como estornado e a conta volta a dever o valor. O motivo vai de 10 a 300 letras.
 * Dinheiro estornado sai do caixa aberto de quem estorna. Repetido, a API responde
 * `RECEBIMENTO_JA_ESTORNADO`; cartão já conciliado, `FINANCEIRO_CONGELADO` (desfazer a conciliação).
 */
import Button from 'primevue/button'
import Textarea from 'primevue/textarea'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoFinanceiro, useDinheiro } from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  estornarRecebimento,
  MOTIVO_DO_ESTORNO_MAX,
  MOTIVO_DO_ESTORNO_MIN,
  type RecebimentoDaConta,
  type RecebimentoRegistrado,
} from '@/service/parceiro/financeiro-service'

const props = defineProps<{ recebimento: RecebimentoDaConta | null }>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ estornado: [registro: RecebimentoRegistrado] }>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const motivo = ref('')
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const dica = ref('')

watch(
  aberta,
  (agora) => {
    if (!agora) return
    motivo.value = ''
    tentou.value = false
    erro.value = ''
    dica.value = ''
  },
  { immediate: true },
)

const tamanho = computed(() => motivo.value.trim().length)
const motivoCurto = computed(() => tentou.value && tamanho.value < MOTIVO_DO_ESTORNO_MIN)

async function estornar() {
  if (!props.recebimento || salvando.value) return
  tentou.value = true
  erro.value = ''
  dica.value = ''
  if (tamanho.value < MOTIVO_DO_ESTORNO_MIN) return

  salvando.value = true

  try {
    const registro = await estornarRecebimento(
      props.recebimento.id,
      motivo.value.trim(),
      parceiroQuery(),
    )
    emit('estornado', registro)
    aberta.value = false
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.estorno.erro'))
    erro.value = lido.mensagem
    if (lido.codigo === 'FINANCEIRO_CONGELADO') dica.value = t('financeiro.estorno.congelado')
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.estorno.titulo')"
    icone="ph ph-arrow-counter-clockwise"
  >
    <form v-if="recebimento" class="eg" novalidate @submit.prevent="estornar">
      <!-- O pagamento que vai ser estornado. -->
      <div class="es__pagamento" data-pagamento>
        <span class="ui-linha__texto">
          <strong class="ui-linha__titulo">{{ rotulos.forma(recebimento.forma) }}</strong>
          <span class="ui-linha__meta">{{ rotulos.diaEHora(recebimento.registradoEm) }}</span>
        </span>
        <strong class="ui-num es__valor">{{ reais(recebimento.valorCentavos) }}</strong>
      </div>

      <p class="eg__dica es__dica">
        <i class="ph ph-info" aria-hidden="true" />
        <span>{{
          recebimento.forma === 'DINHEIRO'
            ? t('financeiro.estorno.dicaDinheiro')
            : t('financeiro.estorno.dica')
        }}</span>
      </p>

      <div class="eg__secao">
        <label class="eg__rotulo" for="es-motivo">{{ t('financeiro.estorno.motivo') }}</label>
        <Textarea
          id="es-motivo"
          v-model="motivo"
          rows="3"
          auto-resize
          :maxlength="MOTIVO_DO_ESTORNO_MAX"
          :invalid="motivoCurto"
          :placeholder="t('financeiro.estorno.motivoExemplo')"
          :disabled="salvando"
          aria-describedby="es-motivo-ajuda"
        />
        <small v-if="motivoCurto" id="es-motivo-ajuda" class="eg__invalido">{{
          t('financeiro.estorno.motivoCurto', {
            min: MOTIVO_DO_ESTORNO_MIN,
            max: MOTIVO_DO_ESTORNO_MAX,
          })
        }}</small>
        <small v-else id="es-motivo-ajuda" class="eg__dica es__contador">
          {{ tamanho }}/{{ MOTIVO_DO_ESTORNO_MAX }}
        </small>
      </div>

      <div v-if="erro" class="es__erro" role="alert">
        <p class="eg__erro">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
        </p>
        <p v-if="dica" class="eg__dica">{{ dica }}</p>
      </div>
    </form>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('cadastro.cancelar')"
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        v-if="recebimento"
        type="button"
        severity="danger"
        icon="ph ph-arrow-counter-clockwise"
        :label="t('financeiro.estorno.confirmar', { valor: reais(recebimento.valorCentavos) })"
        :loading="salvando"
        @click="estornar"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.es__pagamento {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.75rem;
  padding: 0.85rem 1rem;
  border-radius: 0.85rem;
  background: var(--superficie-2);
}

.es__valor {
  font-size: 1.1rem;
}

.es__dica {
  display: flex;
  gap: 0.5rem;
  margin: 0;
}

.es__contador {
  justify-self: end;
}

.es__erro {
  display: grid;
  gap: 0.35rem;
}
</style>
