<script setup lang="ts">
/**
 * Desconto geral na conta (PJ-5WR5ZA, `PUT /financeiro/comandas/:id/desconto`), sempre com motivo.
 *
 * O teto livre é 10% do total bruto, somando o desconto dos itens e o geral. Até ele, a recepção dá
 * o desconto; acima, só quem gere o financeiro (a API responde `DESCONTO_ACIMA_DO_LIVRE` com o
 * limite e o pedido, e a tela mostra os dois junto da frase de a quem pedir). Zerar tira o desconto.
 */
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import {
  centavosDeReais,
  detalheDoTeto,
  lerErroDoFinanceiro,
  percentualEscrito,
  reaisDeCentavos,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  darDesconto,
  DESCONTO_LIVRE_BP,
  MOTIVO_DO_DESCONTO_MAX,
  type ContaDoCliente,
  type ResumoDaConta,
} from '@/service/parceiro/financeiro-service'

const props = defineProps<{ conta: ContaDoCliente }>()
const emit = defineEmits<{ salvo: [resumo: ResumoDaConta]; mudou: [] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { store, parceiroQuery } = useParceiroPortal()
const { reais, intl } = useDinheiro()

const geraFinanceiro = computed(() => store.temPermissao('financeiro.gerir'))

/** O desconto que já está nos itens; o geral é o resto do desconto da conta. */
const descontoDosItens = computed(() =>
  props.conta.itens.reduce((soma, item) => soma + item.descontoCentavos, 0),
)
const geralAtual = computed(() =>
  Math.max(props.conta.descontoCentavos - descontoDosItens.value, 0),
)

const valor = ref<number | null>(null)
const motivo = ref('')
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const teto = ref('')

watch(aberta, (agora) => {
  if (!agora) return
  valor.value = reaisDeCentavos(geralAtual.value)
  motivo.value = props.conta.descontoMotivo ?? ''
  tentou.value = false
  erro.value = ''
  teto.value = ''
})

const valorCentavos = computed(() => centavosDeReais(valor.value) ?? 0)
/** O desconto da conta inteira com este geral, sobre o bruto: é o que conta para o teto. */
const percentualTotal = computed(() =>
  props.conta.subtotalCentavos > 0
    ? Math.round(
        ((descontoDosItens.value + valorCentavos.value) * 10000) / props.conta.subtotalCentavos,
      )
    : 0,
)
const livreEmReais = computed(() =>
  Math.floor((props.conta.subtotalCentavos * DESCONTO_LIVRE_BP) / 10000),
)
const passaDoLivre = computed(
  () => !geraFinanceiro.value && percentualTotal.value > DESCONTO_LIVRE_BP,
)
const faltaMotivo = computed(() => tentou.value && valorCentavos.value > 0 && !motivo.value.trim())

async function salvar() {
  tentou.value = true
  erro.value = ''
  teto.value = ''
  if (faltaMotivo.value) return

  salvando.value = true
  try {
    const resumo = await darDesconto(
      props.conta.id,
      {
        descontoCentavos: valorCentavos.value,
        ...(valorCentavos.value > 0 ? { motivo: motivo.value.trim() } : {}),
      },
      parceiroQuery(),
    )
    toast.add({
      severity: 'success',
      summary:
        valorCentavos.value > 0 ? t('financeiro.desconto.dado') : t('financeiro.desconto.tirado'),
      life: 3000,
    })
    emit('salvo', resumo)
    aberta.value = false
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.desconto.erro'))
    erro.value = lido.mensagem
    if (lido.codigo === 'DESCONTO_ACIMA_DO_LIVRE')
      teto.value = detalheDoTeto(lido.detalhes, t, intl())
    if (lido.codigo === 'COMANDA_NAO_ABERTA' || lido.codigo === 'FINANCEIRO_ALTERADO') emit('mudou')
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.desconto.titulo')"
    icone="ph ph-percent"
  >
    <form id="desconto" class="eg" novalidate @submit.prevent="salvar">
      <dl class="dc__valores">
        <div>
          <dt>{{ t('financeiro.contaDoCliente.subtotal') }}</dt>
          <dd class="ui-num">{{ reais(conta.subtotalCentavos) }}</dd>
        </div>
        <div v-if="descontoDosItens > 0">
          <dt>{{ t('financeiro.desconto.nosItens') }}</dt>
          <dd class="ui-num">- {{ reais(descontoDosItens) }}</dd>
        </div>
      </dl>

      <div class="eg__secao">
        <label class="eg__rotulo" for="dc-valor">{{ t('financeiro.desconto.geral') }}</label>
        <InputNumber
          v-model="valor"
          input-id="dc-valor"
          mode="currency"
          currency="BRL"
          :locale="intl()"
          :min="0"
          :max="conta.subtotalCentavos / 100"
          :disabled="salvando"
          autofocus
        />
        <p
          class="dc__percentual"
          :class="{ 'dc__percentual--alem': passaDoLivre }"
          aria-live="polite"
        >
          {{
            t('financeiro.desconto.percentual', {
              valor: percentualEscrito(percentualTotal, intl()),
            })
          }}
        </p>
        <p v-if="!geraFinanceiro" class="eg__dica">
          {{
            t('financeiro.desconto.livre', {
              valor: reais(livreEmReais),
              limite: percentualEscrito(DESCONTO_LIVRE_BP, intl()),
            })
          }}
        </p>
      </div>

      <div class="eg__secao">
        <label class="eg__rotulo" for="dc-motivo">{{ t('financeiro.desconto.motivo') }}</label>
        <Textarea
          id="dc-motivo"
          v-model="motivo"
          rows="2"
          auto-resize
          :maxlength="MOTIVO_DO_DESCONTO_MAX"
          :invalid="faltaMotivo"
          :placeholder="t('financeiro.desconto.motivoExemplo')"
          :disabled="salvando"
        />
        <small v-if="faltaMotivo" class="eg__invalido">{{
          t('financeiro.desconto.motivoObrigatorio')
        }}</small>
      </div>

      <div v-if="erro" class="dc__erro" role="alert">
        <p class="eg__erro">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
        </p>
        <p v-if="teto" class="dc__teto">{{ teto }}</p>
      </div>
    </form>

    <template #pe>
      <Button
        type="button"
        :label="t('cadastro.cancelar')"
        severity="secondary"
        outlined
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="desconto"
        icon="ph ph-check"
        :label="
          valorCentavos > 0 ? t('financeiro.desconto.aplicar') : t('financeiro.desconto.tirar')
        "
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.dc__valores {
  display: grid;
  gap: 0.3rem;
  margin: 0;
  padding: 0.7rem 0.85rem;
  border-radius: 0.85rem;
  background: var(--superficie-2);
}

.dc__valores > div {
  display: flex;
  justify-content: space-between;
}

.dc__valores dt {
  color: var(--tinta-2);
}

.dc__valores dd {
  margin: 0;
}

.dc__percentual {
  margin: 0;
  color: var(--tinta-2);
  font-size: 0.875rem;
}

.dc__percentual--alem {
  color: var(--atencao-tinta);
  font-weight: 650;
}

.dc__erro {
  display: grid;
  gap: 0.35rem;
}

.dc__teto {
  margin: 0 0 0 1.6rem;
  color: var(--tinta-2);
  font-size: 0.875rem;
}
</style>
