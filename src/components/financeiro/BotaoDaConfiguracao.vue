<script setup lang="ts">
/**
 * O caminho para a configuração do financeiro (maquininhas e o que vier depois), no cabeçalho das
 * telas do destino Financeiro. Leva à aba pedida, quando a tela sabe qual (`aba`).
 */
import Button from 'primevue/button'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

const props = defineProps<{ aba?: string }>()

const { t } = useI18n()
</script>

<template>
  <Button
    :as="RouterLink"
    :to="{ path: '/clinica/financeiro/configuracao', query: props.aba ? { aba: props.aba } : {} }"
    icon="ph ph-gear-six"
    severity="secondary"
    outlined
    :label="t('financeiro.configuracao.botao')"
  />
</template>
