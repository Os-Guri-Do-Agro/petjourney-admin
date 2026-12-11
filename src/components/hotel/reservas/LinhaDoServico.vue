<script setup lang="ts">
/**
 * Um serviço da reserva na gaveta (Nova reserva e Editar): o serviço, a quantidade em passos
 * (− 1 +) e o tirar. Teste do Luís, 10/12/2026 (5.1, "nos serviços ao criar uma reserva o modal
 * está com layout quebrado"): era um `InputNumber` com as setinhas pequenas do PrimeVue numa coluna
 * de 8 rem, que não cabia e empurrava a gaveta 65 px além da tela. Agora os três controles têm a
 * mesma altura, o passo é uma caixa só (o desenho do `AgendamentoOnlineGaveta`) e a linha encolhe
 * sem vazar.
 *
 * O serviço já escolhido em outra linha fica apagado na lista: a API recusa o repetido
 * (`SERVICO_INVALIDO`, `REPETIDO`).
 */
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import Select from 'primevue/select'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import type { KindDeServico } from '@/service/parceiro/hotel-casa-service'
import { QUANTIDADE_MAX } from '@/service/parceiro/hotel-reservas-service'

export type OpcaoDeServico = { valor: KindDeServico; rotulo: string; usado?: boolean }

const servico = defineModel<KindDeServico | null>('servico', { required: true })
const quantidade = defineModel<number | null>('quantidade', { required: true })
const props = defineProps<{
  opcoes: OpcaoDeServico[]
  desabilitado?: boolean
  /** Tentou salvar com a linha sem serviço. */
  invalido?: boolean
}>()
const emit = defineEmits<{ tirar: [] }>()

const { t } = useI18n()

const rotulo = computed(
  () =>
    props.opcoes.find((o) => o.valor === servico.value)?.rotulo ??
    t('reservasDoHotel.nova.servico'),
)
</script>

<template>
  <div class="lsv">
    <Select
      v-model="servico"
      class="lsv__servico"
      :options="opcoes"
      option-label="rotulo"
      option-value="valor"
      option-disabled="usado"
      :placeholder="t('reservasDoHotel.nova.escolhaServico')"
      :aria-label="t('reservasDoHotel.nova.servico')"
      :invalid="invalido && !servico"
      :disabled="desabilitado"
    />
    <InputNumber
      v-model="quantidade"
      class="lsv__passo"
      :min="1"
      :max="QUANTIDADE_MAX"
      :allow-empty="false"
      show-buttons
      button-layout="horizontal"
      increment-button-icon="ph ph-plus"
      decrement-button-icon="ph ph-minus"
      :aria-label="t('reservasDoHotel.nova.quantidadeDe', { servico: rotulo })"
      :disabled="desabilitado"
    />
    <Button
      type="button"
      icon="ph ph-trash"
      severity="secondary"
      outlined
      class="lsv__tirar"
      :aria-label="t('reservasDoHotel.nova.tirarServicoDe', { servico: rotulo })"
      :disabled="desabilitado"
      @click="emit('tirar')"
    />
  </div>
</template>

<style scoped>
/* Os três da mesma altura: o passo e o tirar esticam até a altura do campo do serviço. */
.lsv {
  display: grid;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr) 8.75rem 2.625rem;
  align-items: stretch;
  gap: 10px;
}

.lsv__servico {
  min-width: 0;
  width: 100%;
}

/* O passo é um controle só: uma caixa arredondada, o − e o + num fundo claro, o número no meio. */
.lsv__passo {
  display: flex;
  overflow: hidden;
  width: 100%;
  min-width: 0;
  min-height: var(--altura-controle, 40px);
  border: 1px solid var(--linha-forte);
  border-radius: var(--raio-controle, 10px);
  background: var(--superficie);
  transition:
    border-color 150ms ease-out,
    box-shadow 150ms ease-out;
}

.lsv__passo:focus-within {
  border-color: var(--musgo);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--musgo) 22%, transparent);
}

.lsv__passo :deep(.p-inputnumber-input) {
  order: 2;
  width: 100%;
  min-width: 0;
  height: 100%;
  padding: 0 4px;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  color: var(--tinta);
  font-family: var(--font-dados);
  font-size: 15px;
  font-variant-numeric: tabular-nums;
  font-weight: 650;
  text-align: center;
}

.lsv__passo :deep(.p-inputnumber-button) {
  display: grid;
  width: 2.5rem;
  height: 100%;
  flex: 0 0 auto;
  place-items: center;
  border: 0;
  border-radius: 0;
  background: var(--superficie-2);
  color: var(--tinta);
  font-size: 15px;
  transition: background-color 150ms ease-out;
}

.lsv__passo :deep(.p-inputnumber-button:not(:disabled):hover) {
  background: var(--musgo-fundo);
  color: var(--tinta);
}

.lsv__passo :deep(.p-inputnumber-button:disabled) {
  color: var(--tinta-3);
  opacity: 0.6;
}

/* − número +: a ordem dos três dita aqui (o tema do PrimeVue também ordena o número). */
.lsv__passo :deep(.p-inputnumber-decrement-button) {
  order: 1;
  border-inline-end: 1px solid var(--linha);
}

.lsv__passo :deep(.p-inputnumber-increment-button) {
  order: 3;
  border-inline-start: 1px solid var(--linha);
}

.lsv__tirar.p-button {
  width: 100%;
  height: auto;
  min-height: var(--altura-controle, 40px);
  padding: 0;
}

@media (prefers-reduced-motion: reduce) {
  .lsv__passo,
  .lsv__passo :deep(.p-inputnumber-button) {
    transition: none;
  }
}
</style>
