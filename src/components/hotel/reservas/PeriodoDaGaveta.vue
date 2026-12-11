<script setup lang="ts">
/**
 * O calendário de intervalo das gavetas das reservas, com o resumo do que ficou escolhido logo
 * embaixo (teste do Luís, 10/12/2026, 8.1). Um toque só já é um período (`periodo-da-reserva.ts`):
 * o resumo diz "Reserva de um dia" e a dica ensina a tocar outro dia para escolher a saída. Sem
 * nenhum toque, a dica diz como escolher; tentou salvar sem período, a borda fica `invalid` e a
 * dica vira o erro.
 *
 * O aviso que é do período (o animal já tem reserva nele, a API recusou as datas) mora no slot
 * `aviso`, logo abaixo do resumo: um assunto, um lugar.
 */
import DatePicker from 'primevue/datepicker'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { datasDoPeriodo, type UmToque } from './periodo-da-reserva'
import { useRotulosDasReservas } from './useRotulosDasReservas'

const periodo = defineModel<Date[] | null>({ required: true })
const props = withDefaults(
  defineProps<{
    umToque: UmToque
    /** O `id` do rótulo do campo (para o `aria-labelledby` do calendário). */
    rotuloId: string
    minimo?: Date | null
    invalido?: boolean
    desabilitado?: boolean
  }>(),
  { minimo: null, invalido: false, desabilitado: false },
)

const { t } = useI18n()
const rotulos = useRotulosDasReservas()

const datas = computed(() => datasDoPeriodo(periodo.value, props.umToque))

const resumo = computed(() => {
  const d = datas.value
  if (!d) return ''
  /* Um toque, ou o mesmo dia tocado duas vezes: a reserva de um dia. */
  if (props.umToque === 'MESMO_DIA' && d.entrada === d.saida)
    return t('reservasDoHotel.nova.periodo.umDia', { dia: rotulos.diaComSemana(d.entrada) })
  return t('reservasDoHotel.nova.periodo.intervalo', {
    de: rotulos.diaComSemana(d.entrada),
    ate: rotulos.diaComSemana(d.saida),
    diarias: rotulos.diarias(d.diarias),
  })
})

const dica = computed(() => {
  const d = datas.value
  if (!d)
    return props.umToque === 'MESMO_DIA'
      ? t('reservasDoHotel.nova.periodo.comoEscolher')
      : t('reservasDoHotel.nova.periodo.comoEscolherNoites')
  if (d.umToque)
    return props.umToque === 'MESMO_DIA'
      ? t('reservasDoHotel.nova.periodo.maisDias')
      : t('reservasDoHotel.nova.periodo.maisNoites')
  return ''
})
</script>

<template>
  <div class="pdg">
    <DatePicker
      v-model="periodo"
      selection-mode="range"
      inline
      :min-date="minimo ?? undefined"
      :aria-labelledby="rotuloId"
      :invalid="invalido"
      :disabled="desabilitado"
      class="pdg__calendario"
    />
    <p v-if="resumo" class="pdg__resumo" aria-live="polite">
      <i class="ph ph-calendar-check" aria-hidden="true" />
      <strong>{{ resumo }}</strong>
    </p>
    <small v-if="invalido && !datas" class="eg__invalido" role="alert">{{
      t('reservasDoHotel.nova.faltaPeriodo')
    }}</small>
    <small v-else-if="dica" class="eg__dica">{{ dica }}</small>
    <slot name="aviso" />
  </div>
</template>

<style scoped>
.pdg {
  display: grid;
  min-width: 0;
  gap: 10px;
}

/* O calendário inline do PrimeVue tem largura própria: aqui ele acompanha a gaveta e nunca vaza. */
.pdg__calendario {
  width: 100%;
  min-width: 0;
}

.pdg__calendario :deep(.p-datepicker-panel) {
  width: 100%;
  min-width: 0;
}

.pdg__resumo {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.45;
}

.pdg__resumo i {
  flex: none;
  color: var(--ok-tinta);
  font-size: 17px;
}

.pdg__resumo strong {
  font-weight: 600;
}
</style>
