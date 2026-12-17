<script setup lang="ts">
/** Um plano de acompanhamento do paciente: pela API (PJ-7I6JYD). */
import { computed } from 'vue'
import { useRoute } from 'vue-router'

import PlanoDeAcompanhamento from '@/components/plano/PlanoDeAcompanhamento.vue'

const route = useRoute()
const planoId = computed(() => String((route.params as Record<string, unknown>).planoId ?? ''))
</script>

<template>
  <PlanoDeAcompanhamento :plano-id="planoId" />
</template>
