<script setup lang="ts">
/** Um resultado de exame: o destino dos links dos críticos sem contato (PJ-9SZOMI). */
import { computed } from 'vue'
import { useRoute } from 'vue-router'

import ResultadoDoExameTela from '@/components/exames/ResultadoDoExameTela.vue'

const route = useRoute()
const resultadoId = computed(() =>
  String((route.params as Record<string, unknown>).resultadoId ?? ''),
)
</script>

<template>
  <ResultadoDoExameTela :id="resultadoId" />
</template>
