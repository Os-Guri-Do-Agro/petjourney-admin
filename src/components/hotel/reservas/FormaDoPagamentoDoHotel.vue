<script setup lang="ts">
/**
 * A forma do pagamento nas gavetas do hotel (registrar pagamento e check-out), no desenho do teste
 * do Luís (10/12/2026: "as formas de pagamento estão muito desorganizadas, melhore"): as oito
 * formas em uma grade regular de duas colunas, todas do mesmo tamanho, o ícone e o nome alinhados à
 * esquerda, a escolhida em sálvia cheia (os tokens `--segmento-escolhido-*`). O valor já está no
 * alto da gaveta ("pagando agora"), então a faixa "Entra agora" do componente do financeiro sai.
 *
 * Por dentro é o `FormaDoPagamento` do financeiro (o caixa, a maquininha, a conta, o convênio, o
 * troco): só o desenho muda, e as duas gavetas do hotel usam este mesmo.
 */
import { ref } from 'vue'

import FormaDoPagamento from '@/components/financeiro/FormaDoPagamento.vue'
import type { EscolhaDaForma } from '@/components/financeiro/forma-do-pagamento'

withDefaults(
  defineProps<{
    /** O que entra agora, em centavos. */
    valorCentavos: number
    tentou?: boolean
    desligado?: boolean
    prefixo?: string
  }>(),
  { tentou: false, desligado: false, prefixo: 'fp' },
)
const escolha = defineModel<EscolhaDaForma>({ required: true })

const forma = ref<InstanceType<typeof FormaDoPagamento> | null>(null)

/** A API disse `CAIXA_NAO_ABERTO`: a forma mostra o "Abrir caixa". */
function caixaFechou() {
  forma.value?.caixaFechou()
}

defineExpose({ caixaFechou })
</script>

<template>
  <div class="fph">
    <FormaDoPagamento
      ref="forma"
      v-model="escolha"
      :valor-centavos="valorCentavos"
      :tentou="tentou"
      :desligado="desligado"
      :prefixo="prefixo"
    />
  </div>
</template>

<style scoped>
.fph :deep(.fp__entra) {
  display: none;
}

/* A grade: duas colunas iguais, sem o trilho do segmentado. */
.fph :deep(.fp__formas.p-selectbutton) {
  display: grid !important;
  gap: 8px;
  padding: 0;
  border-radius: 0;
  background: transparent;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

/*
 * O `:nth-child(n)` (qualquer posição) vence o `:first-child`/`:last-child` do segmentado da trilha,
 * que tirava a borda da primeira e da última forma.
 */
.fph :deep(.fp__formas.p-selectbutton .p-togglebutton:nth-child(n)) {
  display: flex;
  min-width: 0;
  border: 1px solid var(--linha-media, var(--linha));
  border-radius: 12px !important;
  background: var(--superficie);
  color: var(--tinta);
  transition:
    border-color 160ms ease-out,
    background-color 160ms ease-out;
}

.fph
  :deep(
    .fp__formas.p-selectbutton .p-togglebutton:nth-child(n):not(.p-togglebutton-checked):hover
  ) {
  border-color: var(--tinta-2);
  background: var(--superficie-2);
}

.fph :deep(.fp__formas.p-selectbutton .p-togglebutton:nth-child(n).p-togglebutton-checked) {
  border-color: var(--segmento-escolhido-fundo);
}

.fph :deep(.fp__formas.p-selectbutton .p-togglebutton .p-togglebutton-content) {
  width: 100%;
  min-height: 48px;
  justify-content: flex-start;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 11px;
  font-size: 14px;
  text-align: start;
}

.fph :deep(.fp__formas.p-selectbutton .p-togglebutton .p-togglebutton-content i) {
  flex: none;
  font-size: 20px;
}

.fph :deep(.fp__formas.p-selectbutton .p-togglebutton .p-togglebutton-content span) {
  min-width: 0;
  overflow-wrap: anywhere;
}

@media (prefers-reduced-motion: reduce) {
  .fph :deep(.fp__formas.p-selectbutton .p-togglebutton:nth-child(n)) {
    transition: none;
  }
}
</style>
