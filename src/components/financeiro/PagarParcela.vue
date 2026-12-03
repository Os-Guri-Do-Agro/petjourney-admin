<script setup lang="ts">
/**
 * Pagar uma parcela a pagar (PJ-DBB4R0, guia "contas a pagar, DRE e fluxo", "Pagar"), dentro da
 * gaveta da conta: de onde sai o dinheiro (banco, cofre ou a gaveta do caixa aberto), o dia, a
 * forma, e juros, multa e desconto. O total que sai (valor + juros + multa − desconto) aparece
 * grande antes de confirmar e vai como conferência (`valorPagoCentavos`). Sem pagamento parcial: o
 * pagamento quita a parcela.
 *
 * A gaveta do caixa só paga hoje (o dia fica preso nele). A recusa da API marca o campo dela: o
 * cofre sem saldo diz quanto ele tem; a gaveta, quanto dinheiro tem; o caixa fechado leva a abrir.
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import InputNumber from 'primevue/inputnumber'
import Select from 'primevue/select'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { somarDias } from '@/components/financeiro/a-pagar'
import {
  centavosDeReais,
  dataDoDia,
  diaDaApi,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  DIAS_PARA_TRAS_NO_PAGAMENTO,
  FORMAS_DE_PAGAR,
  pagarParcelaAPagar,
  totalQueSai,
  type ContaAPagar,
  type FormaDePagar,
  type ParcelaAPagar,
} from '@/service/parceiro/financeiro-a-pagar-service'
import {
  listarContasFinanceiras,
  type ContaFinanceira,
} from '@/service/parceiro/financeiro-service'

const props = defineProps<{
  conta: ContaAPagar
  parcela: ParcelaAPagar
  /** `AAAA-MM-DD` de hoje na clínica. */
  hoje: string
}>()
const emit = defineEmits<{ paga: [conta: ContaAPagar]; recarregar: [] }>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const { reais, intl } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const contas = ref<ContaFinanceira[] | null>(null)
const contaId = ref<string | null>(null)
const dia = ref<Date>(dataDoDia(props.hoje))
const forma = ref<FormaDePagar>('TRANSFERENCIA')
const juros = ref<number | null>(null)
const multa = ref<number | null>(null)
const desconto = ref<number | null>(null)
const salvando = ref(false)
const erro = ref('')
const campoComErro = ref<'' | 'conta' | 'dia' | 'encargos'>('')
const motivo = ref('')
const caixaFechado = ref(false)

onMounted(async () => {
  try {
    const lista = (await listarContasFinanceiras(parceiroQuery())).filter((c) => c.ativa)
    contas.value = lista
    /* O banco padrão primeiro; sem ele, o primeiro banco; sem banco, a primeira. */
    const padrao =
      lista.find((c) => c.tipo === 'BANCO' && c.padrao) ??
      lista.find((c) => c.tipo === 'BANCO') ??
      lista[0]
    contaId.value = padrao?.id ?? null
  } catch {
    contas.value = []
  }
})

const escolhida = computed(() => contas.value?.find((c) => c.id === contaId.value) ?? null)
const ehGaveta = computed(() => escolhida.value?.tipo === 'CAIXA')

/* A gaveta paga só hoje, e em dinheiro. */
watch(ehGaveta, (agora) => {
  if (!agora) return
  dia.value = dataDoDia(props.hoje)
  forma.value = 'DINHEIRO'
})

const ORDEM: Record<ContaFinanceira['tipo'], number> = { BANCO: 0, COFRE: 1, CAIXA: 2, OUTRA: 3 }

const opcoesDeConta = computed(() =>
  [...(contas.value ?? [])]
    .sort((a, b) => ORDEM[a.tipo] - ORDEM[b.tipo])
    .map((c) => ({
      valor: c.id,
      rotulo: c.tipo === 'CAIXA' ? t('financeiro.aPagar.pagar.gaveta') : c.nome,
      tipo: t(`financeiro.contas.tipos.${c.tipo}`),
      saldo: typeof c.saldoCentavos === 'number' ? reais(c.saldoCentavos) : '',
    })),
)

const opcoesDeForma = computed(() =>
  FORMAS_DE_PAGAR.map((valor) => ({ valor, rotulo: rotulos.forma(valor) })),
)

const minimo = computed(() => dataDoDia(somarDias(props.hoje, -DIAS_PARA_TRAS_NO_PAGAMENTO)))
const maximo = computed(() => dataDoDia(props.hoje))

const jurosC = computed(() => centavosDeReais(juros.value) ?? 0)
const multaC = computed(() => centavosDeReais(multa.value) ?? 0)
const descontoC = computed(() => centavosDeReais(desconto.value) ?? 0)
const total = computed(() =>
  totalQueSai(props.parcela.valorCentavos, jurosC.value, multaC.value, descontoC.value),
)
const descontoAcima = computed(() => total.value < 1)

/** A conta do total, escrita: "R$ 333,33 + R$ 1,20 de juros + R$ 2,00 de multa". */
const conta = computed(() =>
  [
    reais(props.parcela.valorCentavos),
    jurosC.value ? t('financeiro.aPagar.pagar.maisJuros', { valor: reais(jurosC.value) }) : '',
    multaC.value ? t('financeiro.aPagar.pagar.maisMulta', { valor: reais(multaC.value) }) : '',
    descontoC.value
      ? t('financeiro.aPagar.pagar.menosDesconto', { valor: reais(descontoC.value) })
      : '',
  ]
    .filter(Boolean)
    .join(' '),
)

function lerErro(err: unknown) {
  const lido = lerErroDoFinanceiro(err, t('financeiro.aPagar.pagar.erro'))
  erro.value = lido.mensagem
  const reason = lido.reason || String(lido.detalhes.reason ?? '')
  const saldo = typeof lido.detalhes.saldoCentavos === 'number' ? lido.detalhes.saldoCentavos : null
  motivo.value = ''
  caixaFechado.value = false
  switch (lido.codigo) {
    case 'CONTA_FINANCEIRA_SEM_SALDO':
    case 'SANGRIA_ACIMA_DO_SALDO':
      campoComErro.value = 'conta'
      if (saldo !== null) {
        motivo.value = t(
          lido.codigo === 'SANGRIA_ACIMA_DO_SALDO'
            ? 'financeiro.aPagar.pagar.saldoDaGaveta'
            : 'financeiro.aPagar.pagar.saldoDaConta',
          { conta: escolhida.value?.nome ?? '', valor: reais(saldo) },
        )
      }
      break
    case 'CAIXA_NAO_ABERTO':
      campoComErro.value = 'conta'
      caixaFechado.value = true
      break
    case 'FINANCEIRO_CONTA_INVALIDA':
      campoComErro.value = 'conta'
      break
    case 'LANCAMENTO_DATA_INVALIDA':
      campoComErro.value = 'dia'
      if (['DATA_FUTURA', 'DATA_ANTIGA', 'CAIXA_SO_HOJE'].includes(reason)) {
        motivo.value = t(`financeiro.aPagar.pagar.motivo.${reason}`)
      }
      break
    case 'FINANCEIRO_PERIODO_FECHADO':
      campoComErro.value = 'dia'
      if (typeof lido.detalhes.fechadoAte === 'string') {
        motivo.value = t('financeiro.aPagar.pagar.fechadoAte', {
          dia: rotulos.dia(lido.detalhes.fechadoAte),
        })
      }
      break
    case 'PAGAMENTO_DE_CONTA_INVALIDO':
      campoComErro.value = 'encargos'
      if (typeof lido.detalhes.limite === 'number') {
        motivo.value = t('financeiro.aPagar.pagar.limite', { valor: reais(lido.detalhes.limite) })
      }
      break
    case 'PARCELA_A_PAGAR_NAO_ABERTA':
      campoComErro.value = ''
      emit('recarregar')
      break
    default:
      campoComErro.value = ''
  }
}

async function confirmar() {
  if (!contaId.value || salvando.value || descontoAcima.value) return
  salvando.value = true
  erro.value = ''
  campoComErro.value = ''
  motivo.value = ''
  caixaFechado.value = false
  try {
    const paga = await pagarParcelaAPagar(
      props.conta.id,
      props.parcela.id,
      {
        contaFinanceiraId: contaId.value,
        dia: diaDaApi(dia.value),
        forma: forma.value,
        jurosCentavos: jurosC.value,
        multaCentavos: multaC.value,
        descontoCentavos: descontoC.value,
        valorPagoCentavos: total.value,
      },
      parceiroQuery(),
    )
    emit('paga', paga)
  } catch (err) {
    lerErro(err)
  } finally {
    salvando.value = false
  }
}

defineExpose({ confirmar, total, salvando, pronto: computed(() => Boolean(contaId.value)) })
</script>

<template>
  <div class="eg pgp" data-pagar-parcela>
    <p class="eg__dica">
      {{
        t('financeiro.aPagar.pagar.qual', {
          n: parcela.numero,
          total: parcela.deTotal,
          dia: rotulos.dia(parcela.vencimento),
        })
      }}
    </p>

    <section class="eg__grupo">
      <div class="eg__secao">
        <label class="eg__rotulo" for="pgp-conta">{{ t('financeiro.aPagar.pagar.deOnde') }}</label>
        <Skeleton v-if="contas === null" height="2.75rem" border-radius="0.75rem" />
        <Select
          v-else
          v-model="contaId"
          input-id="pgp-conta"
          :options="opcoesDeConta"
          option-label="rotulo"
          option-value="valor"
          :invalid="campoComErro === 'conta'"
          :disabled="salvando"
          data-campo-conta
        >
          <template #option="{ option }">
            <span class="pgp__opcao">
              <span>
                <strong>{{ option.rotulo }}</strong>
                <small>{{ option.tipo }}</small>
              </span>
              <small v-if="option.saldo" class="ui-num">{{ option.saldo }}</small>
            </span>
          </template>
        </Select>
        <template v-if="campoComErro === 'conta'">
          <small class="eg__invalido" role="alert">{{ erro }}</small>
          <p v-if="motivo" class="eg__dica" data-motivo>{{ motivo }}</p>
          <div v-if="caixaFechado">
            <Button
              :as="RouterLink"
              to="/clinica/caixa/sessao"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-cash-register"
              :label="t('financeiro.aPagar.pagar.abrirCaixa')"
            />
          </div>
        </template>
        <p v-else-if="ehGaveta" class="eg__dica">{{ t('financeiro.aPagar.pagar.gavetaDica') }}</p>
        <p v-else-if="escolhida?.tipo === 'COFRE'" class="eg__dica">
          {{ t('financeiro.aPagar.pagar.cofreDica') }}
        </p>
      </div>
    </section>

    <section class="eg__grupo">
      <div class="eg__secao">
        <span id="pgp-dia" class="eg__rotulo">{{ t('financeiro.aPagar.pagar.dia') }}</span>
        <DatePicker
          v-model="dia"
          inline
          :min-date="minimo"
          :max-date="maximo"
          aria-labelledby="pgp-dia"
          :disabled="salvando || ehGaveta"
          class="pgp__calendario"
          data-dia
        />
        <template v-if="campoComErro === 'dia'">
          <small class="eg__invalido" role="alert">{{ erro }}</small>
          <p v-if="motivo" class="eg__dica" data-motivo>{{ motivo }}</p>
        </template>
        <p v-else-if="ehGaveta" class="eg__dica">{{ t('financeiro.aPagar.pagar.soHoje') }}</p>
      </div>
      <div class="eg__secao">
        <label class="eg__rotulo" for="pgp-forma">{{ t('financeiro.aPagar.pagar.forma') }}</label>
        <Select
          v-model="forma"
          input-id="pgp-forma"
          :options="opcoesDeForma"
          option-label="rotulo"
          option-value="valor"
          :disabled="salvando"
        />
      </div>
    </section>

    <section class="eg__grupo">
      <h3 class="eg__grupo-titulo">{{ t('financeiro.aPagar.pagar.encargos') }}</h3>
      <div class="pgp__encargos">
        <div class="eg__secao">
          <label class="eg__rotulo" for="pgp-juros">{{ t('financeiro.aPagar.pagar.juros') }}</label>
          <InputNumber
            v-model="juros"
            input-id="pgp-juros"
            mode="currency"
            currency="BRL"
            :locale="intl()"
            :min="0"
            :invalid="campoComErro === 'encargos'"
            :disabled="salvando"
          />
        </div>
        <div class="eg__secao">
          <label class="eg__rotulo" for="pgp-multa">{{ t('financeiro.aPagar.pagar.multa') }}</label>
          <InputNumber
            v-model="multa"
            input-id="pgp-multa"
            mode="currency"
            currency="BRL"
            :locale="intl()"
            :min="0"
            :invalid="campoComErro === 'encargos'"
            :disabled="salvando"
          />
        </div>
        <div class="eg__secao">
          <label class="eg__rotulo" for="pgp-desconto">{{
            t('financeiro.aPagar.pagar.desconto')
          }}</label>
          <InputNumber
            v-model="desconto"
            input-id="pgp-desconto"
            mode="currency"
            currency="BRL"
            :locale="intl()"
            :min="0"
            :invalid="campoComErro === 'encargos' || descontoAcima"
            :disabled="salvando"
          />
        </div>
      </div>
      <template v-if="campoComErro === 'encargos'">
        <small class="eg__invalido" role="alert">{{ erro }}</small>
        <p v-if="motivo" class="eg__dica" data-motivo>{{ motivo }}</p>
      </template>
      <small v-else-if="descontoAcima" class="eg__invalido">{{
        t('financeiro.aPagar.pagar.descontoAcima')
      }}</small>
    </section>

    <!-- O que sai, antes de confirmar. -->
    <div class="pgp__total" data-total-que-sai>
      <span>{{ t('financeiro.aPagar.pagar.sai') }}</span>
      <strong class="ui-num">{{ reais(total) }}</strong>
      <small class="ui-num">{{ conta }}</small>
    </div>
    <p class="eg__dica">{{ t('financeiro.aPagar.pagar.semParcial') }}</p>

    <p v-if="erro && !campoComErro" class="eg__erro" role="alert" data-erro-pagar>
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erro }}</span>
    </p>
  </div>
</template>

<style scoped>
.pgp__opcao {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.pgp__opcao span {
  display: grid;
}

.pgp__opcao small {
  color: var(--tinta-2);
}

.pgp__calendario {
  width: 100%;
}

.pgp__encargos {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.6rem;
}

.pgp__encargos :deep(input) {
  width: 100%;
  min-width: 0;
}

.pgp__total {
  display: grid;
  gap: 0.15rem;
  padding: 0.85rem 1rem;
  border-radius: 0.85rem;
  background: var(--superficie-2);
}

.pgp__total span {
  color: var(--tinta-2);
  font-size: 0.85rem;
  font-weight: 600;
}

.pgp__total strong {
  font-size: 1.6rem;
}

.pgp__total small {
  color: var(--tinta-2);
}
</style>
