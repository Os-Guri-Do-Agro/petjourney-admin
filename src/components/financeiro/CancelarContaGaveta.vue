<script setup lang="ts">
/**
 * Cancelar a conta do cliente (PJ-U19V0Y, guia "financeiro da clínica (núcleo)":
 * `POST /financeiro/comandas/:id/cancelar`).
 *
 * Conta aberta por engano sai sem virar receita. Só cancela com o pago em zero (com pagamento, a API
 * responde `COMANDA_COM_RECEBIMENTO`: estornar antes) e sem nota fiscal viva
 * (`COMANDA_COM_NOTA_FISCAL`, com `statusDaNota`: emitindo, é esperar terminar). A aberta, quem opera
 * o caixa cancela; a fechada, só quem gere o financeiro (a tela nem mostra o botão para os outros).
 * O motivo vai de 10 a 300 letras. Cancelar também cancela o Pix pendente das parcelas da conta.
 */
import Button from 'primevue/button'
import Textarea from 'primevue/textarea'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoFinanceiro, useDinheiro } from '@/components/financeiro/regras-do-financeiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  cancelarConta,
  MOTIVO_DO_CANCELAMENTO_MAX,
  MOTIVO_DO_CANCELAMENTO_MIN,
  type ContaDoCliente,
  type ResumoDaConta,
} from '@/service/parceiro/financeiro-service'

const props = defineProps<{ conta: ContaDoCliente }>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ cancelada: [resumo: ResumoDaConta] }>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()

const motivo = ref('')
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const dica = ref('')
/** A nota fiscal viva que segura a conta (`COMANDA_COM_NOTA_FISCAL`), para abrir e cancelar. */
const notaQueSegura = ref<string | null>(null)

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
const motivoCurto = computed(() => tentou.value && tamanho.value < MOTIVO_DO_CANCELAMENTO_MIN)

/** Pagamentos que ainda valem: com eles a conta não cancela (a API confirma). */
const temPagamento = computed(() => props.conta.recebidoCentavos > 0)

async function cancelar() {
  if (salvando.value) return
  tentou.value = true
  erro.value = ''
  dica.value = ''
  notaQueSegura.value = null
  if (tamanho.value < MOTIVO_DO_CANCELAMENTO_MIN) {
    /* O motivo curto fica vermelho com a frase embaixo; o cursor vai para ele. */
    document.getElementById('cn-motivo')?.focus()
    return
  }

  salvando.value = true

  try {
    const resumo = await cancelarConta(props.conta.id, motivo.value.trim(), parceiroQuery())
    emit('cancelada', resumo)
    aberta.value = false
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.cancelarConta.erro'))
    erro.value = lido.mensagem
    notaQueSegura.value =
      lido.codigo === 'COMANDA_COM_NOTA_FISCAL' && typeof lido.detalhes.notaFiscalId === 'string'
        ? lido.detalhes.notaFiscalId
        : null
    /* Com pagamento, a frase da API já manda estornar antes: sem dica repetida. */
    if (lido.codigo === 'COMANDA_COM_NOTA_FISCAL') {
      const status = lido.detalhes.statusDaNota
      dica.value =
        status === 'EMITINDO'
          ? t('financeiro.cancelarConta.notaEmitindo')
          : status === 'RASCUNHO'
            ? t('financeiro.cancelarConta.notaRascunho')
            : t('financeiro.cancelarConta.notaViva')
    }
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.cancelarConta.titulo', { numero: conta.numero })"
    icone="ph ph-prohibit"
  >
    <form class="eg" novalidate @submit.prevent="cancelar">
      <div class="cn__conta" data-conta>
        <span class="ui-linha__texto">
          <strong class="ui-linha__titulo">{{
            t('financeiro.contaDaOrigem.numero', { numero: conta.numero })
          }}</strong>
          <span class="ui-linha__meta">{{
            t(`financeiro.contasDoCliente.status.${conta.status}`)
          }}</span>
        </span>
        <strong class="ui-num cn__valor">{{ reais(conta.totalCentavos) }}</strong>
      </div>

      <p class="eg__dica cn__dica">
        <i class="ph ph-info" aria-hidden="true" />
        <span>{{ t('financeiro.cancelarConta.dica') }}</span>
      </p>

      <p v-if="temPagamento" class="cn__aviso" role="status">
        <i class="ph ph-warning" aria-hidden="true" />
        <span>{{
          t('financeiro.cancelarConta.comPagamento', { valor: reais(conta.recebidoCentavos) })
        }}</span>
      </p>

      <div class="eg__secao">
        <label class="eg__rotulo" for="cn-motivo">{{ t('financeiro.cancelarConta.motivo') }}</label>
        <Textarea
          id="cn-motivo"
          v-model="motivo"
          rows="3"
          auto-resize
          :maxlength="MOTIVO_DO_CANCELAMENTO_MAX"
          :invalid="motivoCurto"
          :placeholder="t('financeiro.cancelarConta.motivoExemplo')"
          :disabled="salvando"
          aria-describedby="cn-motivo-ajuda"
        />
        <small v-if="motivoCurto" id="cn-motivo-ajuda" class="eg__invalido">{{
          t('financeiro.estorno.motivoCurto', {
            min: MOTIVO_DO_CANCELAMENTO_MIN,
            max: MOTIVO_DO_CANCELAMENTO_MAX,
          })
        }}</small>
        <small v-else id="cn-motivo-ajuda" class="eg__dica cn__contador">
          {{ tamanho }}/{{ MOTIVO_DO_CANCELAMENTO_MAX }}
        </small>
      </div>

      <div v-if="erro" class="cn__erro" role="alert">
        <p class="eg__erro">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
        </p>
        <p v-if="dica" class="eg__dica">{{ dica }}</p>
        <!-- A nota viva segura a conta: o link leva até ela (PJ-KTUUW0). -->
        <Button
          v-if="notaQueSegura"
          :as="RouterLink"
          :to="`/clinica/notas-fiscais?nota=${encodeURIComponent(notaQueSegura)}`"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-invoice"
          :label="t('financeiro.cancelarConta.abrirNota')"
          class="cn__abrir-nota"
          data-abrir-nota
        />
      </div>
    </form>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('financeiro.cancelarConta.voltar')"
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        type="button"
        severity="danger"
        icon="ph ph-prohibit"
        :label="t('financeiro.cancelarConta.confirmar')"
        :loading="salvando"
        @click="cancelar"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.cn__conta {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.75rem;
  padding: 0.85rem 1rem;
  border-radius: 0.85rem;
  background: var(--superficie-2);
}

.cn__valor {
  font-size: 1.1rem;
}

.cn__dica,
.cn__aviso {
  display: flex;
  gap: 0.5rem;
  margin: 0;
}

.cn__aviso {
  padding: 0.65rem 0.85rem;
  border-radius: 0.85rem;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
  font-size: 0.9rem;
}

.cn__contador {
  justify-self: end;
}

.cn__abrir-nota {
  justify-self: start;
}

.cn__erro {
  display: grid;
  gap: 0.35rem;
}
</style>
