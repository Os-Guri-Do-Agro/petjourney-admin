<script setup lang="ts">
/** A conversa do chamado de suporte (PJ-8ZNMEC). */
import { computed } from 'vue'
import { useRoute } from 'vue-router'

import ConversaDoChamado from '@/components/suporte/ConversaDoChamado.vue'

const route = useRoute()
const id = computed(() => {
  const valor = (route.params as Record<string, string | string[] | undefined>).id
  return typeof valor === 'string' ? valor : ''
})
</script>

<template>
  <ConversaDoChamado :id="id" />
</template>
