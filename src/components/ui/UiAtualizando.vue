<script setup lang="ts">
/**
 * O que está na tela enquanto uma ação muda o que ela mostra: marcar "Feito", trocar a visão ou o
 * filtro, mudar o estado de um item. Uma barra fina corre no alto, o conteúdo fica esmaecido e não
 * aceita outro clique até o estado novo chegar. Assim a pessoa vê que a tela reagiu e não clica de
 * novo achando que nada aconteceu (teste do Luís, 10/12/2026: "a reação ao evento está muito
 * pobre"; vale para toda tela que muda o estado de algo).
 *
 * Para a primeira leitura, sem nada na tela ainda, o certo é o esqueleto (`UiLinhasCarregando`,
 * `UiCartaoCarregando`); este é para quando já há dados e eles vão mudar.
 *
 * Uso: `<UiAtualizando :ativo="salvando || lista.isFetching">…a lista…</UiAtualizando>`.
 */
import ProgressBar from 'primevue/progressbar'
import { useI18n } from 'vue-i18n'

withDefaults(defineProps<{ ativo: boolean; rotulo?: string }>(), { rotulo: '' })

const { t } = useI18n()
</script>

<template>
  <div class="ui-atualizando" :class="{ 'ui-atualizando--ativo': ativo }" :aria-busy="ativo">
    <ProgressBar
      v-if="ativo"
      class="ui-atualizando__barra"
      mode="indeterminate"
      :aria-label="rotulo || t('common.atualizando')"
    />
    <span class="ui-atualizando__aviso" aria-live="polite">{{
      ativo ? rotulo || t('common.atualizando') : ''
    }}</span>
    <div class="ui-atualizando__conteudo">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.ui-atualizando {
  position: relative;
}

.ui-atualizando__barra {
  position: absolute;
  inset: 0 0 auto;
  z-index: 2;
  height: 3px;
  border-radius: 999px;
}

.ui-atualizando__aviso {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.ui-atualizando__conteudo {
  transition: opacity 160ms ease-out;
}

.ui-atualizando--ativo .ui-atualizando__conteudo {
  opacity: 0.55;
  pointer-events: none;
  user-select: none;
}

@media (prefers-reduced-motion: reduce) {
  .ui-atualizando__conteudo {
    transition: none;
  }

  .ui-atualizando__barra :deep(.p-progressbar-value) {
    animation: none;
    width: 100%;
    opacity: 0.45;
  }
}
</style>
