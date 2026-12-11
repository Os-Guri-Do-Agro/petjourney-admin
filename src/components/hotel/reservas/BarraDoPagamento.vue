<script setup lang="ts">
/**
 * A barra do pagamento da reserva (teste do Luís, 10/12/2026: "não entendi o que é o sinal"): o
 * total de ponta a ponta, o que já entrou cheio, o que entra agora em listras e o sinal como um
 * marco. Quem olha vê que o sinal é um pedaço do total e quanto falta para chegar nele, sem conta.
 *
 * A barra repete o que os números ao lado já dizem: para o leitor de tela ela é uma imagem com a
 * mesma frase.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { useRotulosDasReservas } from './useRotulosDasReservas'

const props = withDefaults(
  defineProps<{
    totalCentavos: number
    pagoCentavos: number
    /** Sem sinal (a casa não cobra, ou a reserva já passou dele), a barra fica sem o marco. */
    sinalCentavos?: number | null
    /** O que a pessoa está pagando agora, antes de registrar. */
    agoraCentavos?: number
  }>(),
  { sinalCentavos: null, agoraCentavos: 0 },
)

const { t } = useI18n()
const rotulos = useRotulosDasReservas()

const parte = (centavos: number) =>
  props.totalCentavos > 0 ? Math.min(100, Math.max(0, (centavos / props.totalCentavos) * 100)) : 0

const pago = computed(() => parte(props.pagoCentavos))
const agora = computed(() => Math.min(100 - pago.value, parte(props.agoraCentavos)))
const sinal = computed(() =>
  props.sinalCentavos && props.sinalCentavos > 0 && props.sinalCentavos < props.totalCentavos
    ? parte(props.sinalCentavos)
    : null,
)
/* O rótulo "Sinal" fica embaixo do marco, sem passar da ponta da barra. */
const rotuloDoSinal = computed(() =>
  sinal.value === null ? null : Math.min(92, Math.max(8, sinal.value)),
)

const descricao = computed(() =>
  [
    t('reservasDoHotel.pagamento.barra.pago', {
      pago: rotulos.dinheiro(props.pagoCentavos),
      total: rotulos.dinheiro(props.totalCentavos),
    }),
    props.agoraCentavos > 0
      ? t('reservasDoHotel.pagamento.barra.agora', { valor: rotulos.dinheiro(props.agoraCentavos) })
      : '',
    sinal.value !== null
      ? t('reservasDoHotel.pagamento.barra.sinal', {
          sinal: rotulos.dinheiro(props.sinalCentavos ?? 0),
        })
      : '',
  ]
    .filter(Boolean)
    .join(' '),
)
</script>

<template>
  <div class="bp" role="img" :aria-label="descricao">
    <div class="bp__trilho">
      <span class="bp__pago" :style="{ inlineSize: `${pago}%` }" />
      <span
        v-if="agora > 0"
        class="bp__agora"
        :class="{ 'bp__agora--inicio': pago === 0 }"
        :style="{ insetInlineStart: `${pago}%`, inlineSize: `${agora}%` }"
      />
      <span v-if="sinal !== null" class="bp__marco" :style="{ insetInlineStart: `${sinal}%` }" />
    </div>
    <span
      v-if="rotuloDoSinal !== null"
      class="bp__rotulo"
      :style="{ insetInlineStart: `${rotuloDoSinal}%` }"
      aria-hidden="true"
      >{{ t('reservasDoHotel.pagamento.barra.marco') }}</span
    >
  </div>
</template>

<style scoped>
.bp {
  position: relative;
  padding-bottom: 20px;
}

.bp__trilho {
  position: relative;
  height: 10px;
  border-radius: 999px;
  background: var(--app-regua, var(--superficie-3));
}

.bp__pago,
.bp__agora {
  position: absolute;
  inset-block: 0;
  inset-inline-start: 0;
  border-radius: 999px;
  transition:
    inline-size 180ms ease-out,
    inset-inline-start 180ms ease-out;
}

.bp__pago {
  background: var(--app-destaque, var(--musgo));
}

/* O que entra agora: a mesma cor em listras, colada no que já entrou. */
.bp__agora {
  border-start-start-radius: 0;
  border-end-start-radius: 0;
  background: repeating-linear-gradient(
    -45deg,
    var(--app-destaque, var(--musgo)) 0 4px,
    color-mix(in oklab, var(--app-destaque, var(--musgo)) 45%, transparent) 4px 8px
  );
}

.bp__agora--inicio {
  border-start-start-radius: 999px;
  border-end-start-radius: 999px;
}

.bp__marco {
  position: absolute;
  top: -4px;
  bottom: -4px;
  width: 2px;
  margin-inline-start: -1px;
  border-radius: 1px;
  background: var(--tinta);
}

.bp__rotulo {
  position: absolute;
  bottom: 0;
  translate: -50% 0;
  color: var(--tinta-2);
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
}

[dir='rtl'] .bp__rotulo {
  translate: 50% 0;
}

@media (prefers-reduced-motion: reduce) {
  .bp__pago,
  .bp__agora {
    transition: none;
  }
}
</style>
