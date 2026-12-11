<script setup lang="ts">
/**
 * "Quanto está pagando agora" (teste do Luís, 10/12/2026: "não entendi o que é o sinal... eu
 * praticamente não consegui finalizar o pagamento por conta disso"). A gaveta pedia o "total pago
 * até agora", o acumulado: quem cobrava R$ 50,00 tinha de somar de cabeça o que já tinha entrado.
 *
 * Agora a pessoa diz só o que está entrando. Em cima, o resumo (total, sinal, já pago, falta) com a
 * barra e a frase do sinal; os atalhos ("O sinal", "Tudo o que falta", "Outro valor") preenchem o
 * valor; embaixo, o efeito: "com este pagamento, a reserva fica confirmada" ou "ainda faltam R$ X
 * para o sinal". A API continua recebendo o acumulado: quem usa soma o pago com o de agora.
 *
 * No check-out não há sinal: o atalho é o saldo, e "nada agora" vale (o saldo não trava a saída).
 */
import InputNumber from 'primevue/inputnumber'
import SelectButton from 'primevue/selectbutton'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import BarraDoPagamento from './BarraDoPagamento.vue'
import { useRotulosDasReservas } from './useRotulosDasReservas'

type Atalho = 'SINAL' | 'TUDO' | 'NADA' | 'OUTRO'

const props = withDefaults(
  defineProps<{
    totalCentavos: number
    pagoCentavos: number
    /** O sinal da reserva; sem ele (o check-out), os atalhos são o saldo e o "nada agora". */
    sinalCentavos?: number | null
    sinalPercentual?: number | null
    /** O estado da reserva: a pendente confirma quando o pago cobre o sinal. */
    status: string
    /** O check-out: pagar agora é opcional. */
    opcional?: boolean
    tentou?: boolean
    desligado?: boolean
    prefixo?: string
  }>(),
  {
    sinalCentavos: null,
    sinalPercentual: null,
    opcional: false,
    tentou: false,
    desligado: false,
    prefixo: 'pg',
  },
)

/** O que entra agora, em centavos (`null` enquanto não há valor). */
const agora = defineModel<number | null>({ default: null })

const { t } = useI18n()
const rotulos = useRotulosDasReservas()

const falta = computed(() => Math.max(0, props.totalCentavos - props.pagoCentavos))
const faltaParaOSinal = computed(() =>
  props.sinalCentavos ? Math.max(0, props.sinalCentavos - props.pagoCentavos) : 0,
)
/** O atalho do sinal só aparece enquanto o pago não o cobre (e quando ele não é o total todo). */
const temAtalhoDoSinal = computed(
  () => faltaParaOSinal.value > 0 && faltaParaOSinal.value < falta.value,
)
const mostraSinal = computed(
  () => Boolean(props.sinalCentavos) && ['PENDENTE', 'CONFIRMADA'].includes(props.status),
)

const atalhos = computed(() => [
  ...(temAtalhoDoSinal.value
    ? [
        {
          valor: 'SINAL' as Atalho,
          rotulo: t('reservasDoHotel.pagamento.atalho.sinal'),
          quantia: faltaParaOSinal.value,
        },
      ]
    : []),
  ...(falta.value > 0
    ? [
        {
          valor: 'TUDO' as Atalho,
          rotulo: props.opcional
            ? t('reservasDoHotel.pagamento.atalho.saldo')
            : t('reservasDoHotel.pagamento.atalho.tudo'),
          quantia: falta.value,
        },
      ]
    : []),
  ...(props.opcional
    ? [
        {
          valor: 'NADA' as Atalho,
          rotulo: t('reservasDoHotel.pagamento.atalho.nada'),
          quantia: null,
        },
      ]
    : []),
  { valor: 'OUTRO' as Atalho, rotulo: t('reservasDoHotel.pagamento.atalho.outro'), quantia: null },
])

const atalho = ref<Atalho>('OUTRO')
const reais = ref<number | null>(null)
const campo = ref<{ $el?: HTMLElement } | null>(null)

/** Abre com o atalho mais provável: o sinal na pendente, o que falta na confirmada, nada no check-out. */
function inicial(): Atalho {
  if (props.opcional) return 'NADA'
  if (temAtalhoDoSinal.value && props.status === 'PENDENTE') return 'SINAL'
  if (falta.value > 0) return 'TUDO'
  return 'OUTRO'
}

function aplicar(qual: Atalho) {
  atalho.value = qual
  if (qual === 'SINAL') reais.value = faltaParaOSinal.value / 100
  else if (qual === 'TUDO') reais.value = falta.value / 100
  else if (qual === 'NADA') reais.value = null
}

/** Volta ao começo: quem abre a gaveta de novo (ou relê a reserva) vê o atalho de novo. */
function preparar() {
  aplicar(inicial())
}

defineExpose({ preparar })

preparar()

watch(
  reais,
  (valor) => {
    agora.value = valor === null ? null : Math.round(valor * 100)
  },
  { immediate: true },
)

/** Escolher um atalho preenche o valor; "Outro valor" leva o foco ao campo. */
async function escolher(qual: Atalho | null) {
  if (!qual) return
  aplicar(qual)
  if (qual !== 'OUTRO') return
  await nextTick()
  campo.value?.$el?.querySelector('input')?.focus()
}

/** Digitar no campo é "outro valor" (a não ser que bata com o atalho escolhido). */
function digitou(valor: number | null) {
  reais.value = valor
  const centavos = valor === null ? null : Math.round(valor * 100)
  const doAtalho =
    atalho.value === 'SINAL'
      ? faltaParaOSinal.value
      : atalho.value === 'TUDO'
        ? falta.value
        : undefined
  if (doAtalho !== undefined && centavos !== doAtalho) atalho.value = 'OUTRO'
}

const agoraCentavos = computed(() => Math.max(0, agora.value ?? 0))
const depois = computed(() => props.pagoCentavos + agoraCentavos.value)
const faltaDepois = computed(() => Math.max(0, props.totalCentavos - depois.value))

/** O que este pagamento faz com a reserva, dito antes de registrar. */
const efeito = computed<{ tom: 'ok' | 'atencao' | 'neutro'; texto: string } | null>(() => {
  const v = agoraCentavos.value
  if (v <= 0) {
    return props.opcional && falta.value > 0
      ? {
          tom: 'neutro',
          texto: t('reservasDoHotel.pagamento.efeito.semPagamento', {
            falta: rotulos.dinheiro(falta.value),
          }),
        }
      : null
  }
  if (depois.value > props.totalCentavos) {
    return {
      tom: 'atencao',
      texto: t('reservasDoHotel.pagamento.efeito.passa', {
        total: rotulos.dinheiro(props.totalCentavos),
      }),
    }
  }
  if (props.status === 'PENDENTE' && props.sinalCentavos) {
    if (depois.value < props.sinalCentavos) {
      return {
        tom: 'atencao',
        texto: t('reservasDoHotel.pagamento.efeito.continuaPendente', {
          falta: rotulos.dinheiro(props.sinalCentavos - depois.value),
        }),
      }
    }
    return {
      tom: 'ok',
      texto:
        faltaDepois.value > 0
          ? t('reservasDoHotel.pagamento.efeito.confirma', {
              falta: rotulos.dinheiro(faltaDepois.value),
            })
          : t('reservasDoHotel.pagamento.efeito.confirmaEQuita'),
    }
  }
  return faltaDepois.value > 0
    ? {
        tom: 'neutro',
        texto: t('reservasDoHotel.pagamento.efeito.falta', {
          falta: rotulos.dinheiro(faltaDepois.value),
        }),
      }
    : { tom: 'ok', texto: t('reservasDoHotel.pagamento.efeito.quita') }
})

const ICONE_DO_EFEITO = {
  ok: 'ph ph-check-circle',
  atencao: 'ph ph-warning-circle',
  neutro: 'ph ph-info',
} as const

const faltaValor = computed(() => props.tentou && !props.opcional && agoraCentavos.value <= 0)
const id = (nome: string) => `${props.prefixo}-${nome}`
</script>

<template>
  <section class="qp" data-quanto-paga-agora>
    <div class="qp__resumo">
      <dl class="qp__numeros">
        <div class="qp__numero">
          <dt>{{ t('reservasDoHotel.orcamento.total') }}</dt>
          <dd class="ui-num">{{ rotulos.dinheiro(totalCentavos) }}</dd>
        </div>
        <div v-if="mostraSinal" class="qp__numero">
          <dt>{{ t('reservasDoHotel.orcamento.sinal') }}</dt>
          <dd class="ui-num">{{ rotulos.dinheiro(sinalCentavos ?? 0) }}</dd>
        </div>
        <div class="qp__numero">
          <dt>{{ t('reservasDoHotel.orcamento.jaPago') }}</dt>
          <dd class="ui-num">{{ rotulos.dinheiro(pagoCentavos) }}</dd>
        </div>
        <div class="qp__numero">
          <dt>{{ t('reservasDoHotel.orcamento.falta') }}</dt>
          <dd class="ui-num">{{ rotulos.dinheiro(falta) }}</dd>
        </div>
      </dl>
      <BarraDoPagamento
        v-if="totalCentavos > 0"
        :total-centavos="totalCentavos"
        :pago-centavos="pagoCentavos"
        :sinal-centavos="mostraSinal ? sinalCentavos : null"
        :agora-centavos="agoraCentavos"
      />
      <p v-if="mostraSinal" class="qp__sinal">
        <i class="ph ph-info" aria-hidden="true" />
        <span>{{
          typeof sinalPercentual === 'number'
            ? t('reservasDoHotel.orcamento.sinalExplica', { p: sinalPercentual })
            : t('reservasDoHotel.orcamento.sinalExplicaSemPercentual')
        }}</span>
      </p>
    </div>

    <div class="eg__secao" :data-campo-com-erro="faltaValor ? '' : undefined">
      <span :id="id('quanto')" class="eg__rotulo">{{ t('reservasDoHotel.pagamento.quanto') }}</span>
      <SelectButton
        :model-value="atalho"
        class="qp__atalhos"
        :options="atalhos"
        option-label="rotulo"
        option-value="valor"
        :allow-empty="false"
        :aria-labelledby="id('quanto')"
        :disabled="desligado"
        @update:model-value="escolher"
      >
        <template #option="{ option }">
          <span class="qp__atalho">
            <span>{{ option.rotulo }}</span>
            <strong v-if="option.quantia !== null" class="ui-num">{{
              rotulos.dinheiro(option.quantia)
            }}</strong>
          </span>
        </template>
      </SelectButton>
      <div v-if="atalho !== 'NADA'" class="qp__valor">
        <label class="eg__rotulo" :for="id('agora')">{{
          t('reservasDoHotel.pagamento.valorDeAgora')
        }}</label>
        <InputNumber
          ref="campo"
          :model-value="reais"
          :input-id="id('agora')"
          mode="currency"
          currency="BRL"
          :locale="rotulos.intl()"
          :min="0"
          :invalid="faltaValor"
          :disabled="desligado"
          @update:model-value="digitou"
        />
      </div>
      <small v-if="faltaValor" class="eg__invalido" role="alert">
        <i class="ph ph-warning-circle qp__icone" aria-hidden="true" />
        {{ t('reservasDoHotel.pagamento.faltaValor') }}
      </small>
    </div>

    <p
      v-if="efeito"
      class="qp__efeito"
      :class="`qp__efeito--${efeito.tom}`"
      aria-live="polite"
      data-efeito-do-pagamento
    >
      <i :class="ICONE_DO_EFEITO[efeito.tom]" aria-hidden="true" />
      <span>{{ efeito.texto }}</span>
    </p>
  </section>
</template>

<style scoped>
.qp {
  display: grid;
  gap: 18px;
}

.qp__resumo {
  display: grid;
  gap: 14px;
  padding: 14px 16px 12px;
  border-radius: 16px;
  background: var(--superficie-2);
}

.qp__numeros {
  display: grid;
  gap: 8px 12px;
  margin: 0;
  grid-template-columns: repeat(auto-fit, minmax(90px, 1fr));
}

.qp__numero {
  display: grid;
  gap: 2px;
}

.qp__numero dt {
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 600;
}

.qp__numero dd {
  margin: 0;
  color: var(--tinta);
  font-size: 15.5px;
  font-weight: 650;
}

.qp__sinal {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  color: var(--tinta);
  font-size: 13px;
  line-height: 1.5;
}

.qp__sinal i {
  margin-top: 2px;
  color: var(--tinta-2);
  font-size: 15px;
}

/* Os atalhos: do mesmo tamanho, o nome em cima e a quantia embaixo. */
.qp__atalhos.p-selectbutton {
  display: grid !important;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
}

.qp__atalhos :deep(.p-togglebutton) {
  min-width: 0;
}

.qp__atalhos :deep(.p-togglebutton .p-togglebutton-content) {
  width: 100%;
  min-height: 52px;
  justify-content: center;
}

.qp__atalho {
  display: grid;
  justify-items: center;
  gap: 1px;
  line-height: 1.25;
  text-align: center;
}

.qp__atalho strong {
  font-size: 13.5px;
  font-weight: 650;
}

.qp__valor {
  display: grid;
  gap: 8px;
  margin-top: 6px;
}

.qp__valor :deep(.p-inputnumber),
.qp__valor :deep(.p-inputnumber-input) {
  width: 100%;
}

.qp__valor :deep(.p-inputnumber-input) {
  font-size: 18px;
  font-weight: 650;
}

.qp__efeito {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin: 0;
  padding: 12px 14px;
  border-radius: 14px;
  color: var(--tinta);
  font-size: 14px;
  font-weight: 550;
  line-height: 1.45;
}

.qp__efeito i {
  margin-top: 1px;
  font-size: 18px;
}

.qp__efeito--ok {
  background: var(--ok-fundo);
}

.qp__efeito--ok i {
  color: var(--ok-tinta);
}

.qp__efeito--atencao {
  background: var(--atencao-fundo);
}

.qp__efeito--atencao i {
  color: var(--atencao-tinta);
}

.qp__efeito--neutro {
  background: var(--superficie-2);
}

.qp__efeito--neutro i {
  color: var(--tinta-2);
}

.qp__icone {
  margin-inline-end: 4px;
  vertical-align: -2px;
}
</style>
