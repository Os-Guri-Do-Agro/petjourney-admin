<script setup lang="ts">
/** Um pedido do titular pelo endereço (o aviso do sino abre aqui): a lista, com a gaveta dele. */
import { computed } from 'vue'
import { useRoute } from 'vue-router'

import PedidosDoTitular from '@/components/lgpd/PedidosDoTitular.vue'

const route = useRoute()
const id = computed(() => {
  const valor = (route.params as Record<string, string | string[] | undefined>).id
  return typeof valor === 'string' ? valor : null
})
</script>

<template>
  <PedidosDoTitular :pedido-id="id" />
</template>
