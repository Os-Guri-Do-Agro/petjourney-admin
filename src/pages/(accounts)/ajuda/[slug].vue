<script setup lang="ts">
/** Um artigo de ajuda pelo endereço (PJ-4QWZV3): o slug nunca muda depois de publicado. */
import { computed } from 'vue'
import { useRoute } from 'vue-router'

import PaginaDoArtigo from '@/components/ajuda/PaginaDoArtigo.vue'

const route = useRoute()
const slug = computed(() => {
  const valor = (route.params as Record<string, string | string[] | undefined>).slug
  return typeof valor === 'string' ? valor : ''
})
</script>

<template>
  <PaginaDoArtigo :key="slug" :slug="slug" />
</template>
