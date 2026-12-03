<script setup lang="ts">
/**
 * A situação da conta numa linha de lista (PJ-X9AUVP): o selo pequeno que diz de relance quem
 * ainda não pagou. Falta pagar em atenção, paga em ok, cancelada riscada; item sem preço avisa que
 * o valor está para definir; sem conta, "–".
 */
import { computed } from 'vue'

import { useSituacaoDaConta } from '@/components/financeiro/useSituacaoDaConta'
import type { ContaResumo } from '@/service/parceiro/financeiro-integracoes-service'

const props = defineProps<{ conta: ContaResumo | null }>()

const situacao = useSituacaoDaConta()
const selo = computed(() => situacao(props.conta))
</script>

<template>
  <span
    class="ui-selo cnl"
    :class="selo.classe"
    :title="selo.titulo"
    :aria-label="selo.titulo"
    data-conta-na-linha
  >
    <i v-if="selo.icone" :class="selo.icone" aria-hidden="true" />
    <span class="cnl__texto">{{ selo.texto }}</span>
  </span>
</template>

<style scoped>
.cnl {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  max-width: 100%;
  white-space: nowrap;
}

.cnl__texto {
  overflow: hidden;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
}

.cnl--riscada .cnl__texto {
  text-decoration: line-through;
}
</style>
