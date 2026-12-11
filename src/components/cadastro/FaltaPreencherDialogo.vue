<script setup lang="ts">
/**
 * O que falta para gravar, numa janela por cima da gaveta (pedido do Luís, 11/12/2026: "quando der
 * erro assim porque falta campo, seria interessante mostrar um modal também e levar o usuário até o
 * campo automaticamente").
 *
 * A gaveta continua acendendo os campos e dizendo no pé o que falta; a janela diz o mesmo na frente
 * de quem tocou no botão, com a lista do que preencher. Fechou (pelo botão, pelo X ou pelo Esc), a
 * gaveta recebe o `fechou` e leva ao primeiro campo marcado (`levarAoPrimeiroErro`): o foco só vai
 * para o campo depois que a janela sai, senão ela o devolveria ao botão de gravar.
 */
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import { useI18n } from 'vue-i18n'

defineProps<{ titulo: string; itens: readonly string[] }>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ fechou: [] }>()

const { t } = useI18n()
</script>

<template>
  <Dialog
    v-model:visible="aberta"
    modal
    :draggable="false"
    :style="{ width: 'min(30rem, calc(100vw - 2rem))' }"
    @after-hide="emit('fechou')"
  >
    <template #header>
      <span class="fp__cabeca">
        <span class="fp__selo" aria-hidden="true"><i class="ph ph-warning-circle" /></span>
        <span class="fp__titulos">
          <strong class="fp__titulo">{{ titulo }}</strong>
          <span class="fp__texto">{{ t('cadastro.faltaPreencher.texto') }}</span>
        </span>
      </span>
    </template>

    <ul class="fp__itens">
      <li v-for="item in itens" :key="item" class="fp__item">
        <i class="ph ph-arrow-right" aria-hidden="true" />
        <span>{{ item }}</span>
      </li>
    </ul>

    <template #footer>
      <Button
        type="button"
        icon="ph ph-pencil-simple"
        :label="t('cadastro.faltaPreencher.irAoCampo')"
        autofocus
        @click="aberta = false"
      />
    </template>
  </Dialog>
</template>

<style scoped>
.fp__cabeca {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  min-width: 0;
}

/* O alerta no disco, em pastel de atenção: falta algo, nada quebrou. */
.fp__selo {
  display: grid;
  flex: none;
  width: 44px;
  height: 44px;
  place-items: center;
  border-radius: 50%;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
  font-size: 24px;
}

.fp__titulos {
  display: grid;
  min-width: 0;
  gap: 2px;
}

.fp__titulo {
  color: var(--tinta);
  font-size: 18px;
  font-weight: 700;
}

.fp__texto {
  color: var(--tinta-2);
  font-size: 13.5px;
}

.fp__itens {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.fp__item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  color: var(--tinta);
  font-size: 14.5px;
  line-height: 1.4;
}

.fp__item i {
  flex: none;
  margin-top: 2px;
  color: var(--atencao-tinta);
  font-size: 16px;
}
</style>
