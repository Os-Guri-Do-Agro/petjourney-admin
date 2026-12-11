<script setup lang="ts">
/**
 * "Como o responsável lê" (spec B3): o título e o texto que estão no editor, do jeito que o
 * responsável lê na conferência do pedido (app e link), com a caixa "Li e aceito os termos da
 * casa" embaixo. É só prévia: dá para marcar a caixa, e nada sai daqui.
 */
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'

import LeituraDosTermos from './LeituraDosTermos.vue'

defineProps<{ titulo: string; texto: string }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const aceito = ref(false)

watch(aberta, (agora) => {
  if (agora) aceito.value = false
})
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('termosDoHotel.previa.titulo')"
    icone="ph ph-eye"
    largura="40rem"
  >
    <p class="eg__aviso">
      <i class="ph ph-info" aria-hidden="true" />
      <span>{{ t('termosDoHotel.previa.aviso') }}</span>
    </p>
    <LeituraDosTermos :titulo="titulo" :texto="texto" />
    <label class="pt__aceite" for="pt-aceite">
      <Checkbox v-model="aceito" input-id="pt-aceite" binary />
      <span>{{ t('termosDoHotel.previa.aceite') }}</span>
    </label>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('termosDoHotel.fechar')"
        @click="aberta = false"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.pt__aceite {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-top: 14px;
  border-top: 1px solid var(--app-regua, var(--linha-suave));
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
</style>
