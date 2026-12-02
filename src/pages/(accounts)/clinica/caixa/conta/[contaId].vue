<script setup lang="ts">
/** A conta do cliente: itens, valores e pagamentos, pela API (PJ-R0S6GP). */
import { computed } from 'vue'
import { useRoute } from 'vue-router'

import ContaDoCliente from '@/components/financeiro/ContaDoCliente.vue'

const route = useRoute()
const contaId = computed(() => String((route.params as Record<string, unknown>).contaId ?? ''))
</script>

<template>
  <ContaDoCliente :id="contaId" />
</template>
