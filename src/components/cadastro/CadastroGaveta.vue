<script setup lang="ts">
/**
 * A gaveta dos formulários do cadastro (paciente, alerta, responsável, autorizado, inativar,
 * mesclar, excluir): à direita (à esquerda no árabe), sem cobrir a tela inteira, no mesmo desenho
 * das gavetas do estabelecimento (`gaveta.css`).
 */
import Drawer from 'primevue/drawer'
import { computed } from 'vue'

import { useSidePanelOffset } from '@/composables/useSidePanelOffset'
import { useTelaLarga } from '@/composables/useTelaLarga'

import '@/components/parceiro/estabelecimento/gaveta.css'

const props = withDefaults(defineProps<{ titulo: string; icone: string; largura?: string }>(), {
  largura: '30rem',
})

const visible = defineModel<boolean>('visible', { default: false })
/** Terminou de fechar (depois da animação): quem abre outra gaveta em seguida espera por isto. */
const emit = defineEmits<{ fechou: [] }>()

const telaLarga = useTelaLarga()

useSidePanelOffset(
  computed(() => visible.value && telaLarga.value),
  props.largura,
)

/* "right" é o fim da linha nos dois sentidos de leitura: o árabe espelha no `main.css`. */
const posicao = 'right'
</script>

<template>
  <Drawer
    v-model:visible="visible"
    :position="posicao"
    :modal="false"
    :dismissable="false"
    :block-scroll="false"
    class="cadastro-gaveta"
    :style="{ width: `min(${largura}, 100vw)` }"
    @after-hide="emit('fechou')"
  >
    <template #header>
      <h2 class="eg-titulo">
        <span class="ui-ladrilho ui-ladrilho--lugar" aria-hidden="true">
          <i :class="icone" />
        </span>
        {{ titulo }}
      </h2>
    </template>

    <div class="eg">
      <slot />
    </div>

    <template #footer>
      <div class="eg__pe">
        <slot name="pe" />
      </div>
    </template>
  </Drawer>
</template>
