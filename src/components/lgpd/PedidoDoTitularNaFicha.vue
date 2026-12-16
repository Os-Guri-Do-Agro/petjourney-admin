<script setup lang="ts">
/**
 * O pedido de dados do titular na ficha (PJ-43IFYL): o item "Pedido de dados do titular" do menu
 * do responsável abre o registro; registrado (ou já existente), a gaveta do pedido abre em seguida,
 * com o prazo de 15 dias e o recado. Uma gaveta por vez: a segunda espera a primeira sair.
 */
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { invalidarPendenciasDoPortal } from '@/composables/usePendenciasDoPortal'
import type { PedidoDoTitular } from '@/service/parceiro/lgpd-service'

import NovoPedidoDoTitularGaveta from './NovoPedidoDoTitularGaveta.vue'
import PedidoDoTitularGaveta from './PedidoDoTitularGaveta.vue'

defineProps<{ cliente: { id: string; nome: string } | null }>()
const emit = defineEmits<{ mesclado: [] }>()

const { t } = useI18n()

const registrando = ref(false)
const pedidoAberto = ref(false)
const pedido = ref<PedidoDoTitular | null>(null)
const recado = ref('')

function abrir() {
  registrando.value = true
}

function registrado(novo: PedidoDoTitular, jaExistia: boolean) {
  invalidarPendenciasDoPortal()
  pedido.value = novo
  recado.value = jaExistia ? t('lgpd.pedidos.novo.jaExistia') : t('lgpd.pedidos.novo.feito')
  /* A gaveta do pedido abre depois que a do registro saiu (uma gaveta por vez). */
  setTimeout(() => (pedidoAberto.value = true), 320)
}

defineExpose({ abrir })
</script>

<template>
  <NovoPedidoDoTitularGaveta
    v-model:visible="registrando"
    :cliente="cliente"
    @registrado="registrado"
    @mesclado="emit('mesclado')"
  />
  <PedidoDoTitularGaveta v-model:visible="pedidoAberto" :escolhido="pedido" :recado="recado" />
</template>
