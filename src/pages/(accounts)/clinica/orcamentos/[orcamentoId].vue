<script setup lang="ts">
/** Um orçamento do tratamento: pela API (PJ-4DSDCA). */
import { computed } from 'vue'
import { useRoute } from 'vue-router'

import OrcamentoDoTratamento from '@/components/orcamento/OrcamentoDoTratamento.vue'

const route = useRoute()
const orcamentoId = computed(() =>
  String((route.params as Record<string, unknown>).orcamentoId ?? ''),
)
</script>

<template>
  <OrcamentoDoTratamento :orcamento-id="orcamentoId" />
</template>
