<script setup lang="ts">
/**
 * O botão de ajuda (PJ-QZF82Y): em toda tela, no pé da barra (ao lado do sino) ou no menu no alto,
 * só o ícone de interrogação. Abre o painel de ajuda, que é um só para o portal inteiro.
 *
 * As rotas da ajuda são de quem é membro ativo da empresa aberta: sem ela (escolhendo a empresa,
 * sem acesso), o botão não aparece. A empresa em análise ou suspensa tem ajuda e suporte.
 */
import Button from 'primevue/button'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { usePainelDaAjuda } from '@/components/ajuda/painel-da-ajuda'
import { useParceiroStore } from '@/stores/parceiro'

defineProps<{ recolhida: boolean }>()

const { t } = useI18n()
const store = useParceiroStore()
const { aberta, alternar } = usePainelDaAjuda()

const ativo = computed(() => store.loadState === 'ready' && !store.semAcessoParceiro)
</script>

<template>
  <Button
    v-if="ativo"
    unstyled
    type="button"
    class="sino ajuda-botao"
    data-tour="botao-ajuda"
    :aria-label="t('ajudaDoPortal.botao')"
    :title="recolhida ? t('ajudaDoPortal.botao') : undefined"
    aria-haspopup="dialog"
    :aria-expanded="aberta"
    @click="alternar"
  >
    <span class="sino__icone ajuda-botao__icone" aria-hidden="true"
      ><i class="ph ph-question"
    /></span>
    <span class="sino__texto ajuda-botao__texto shell-rotulo">{{ t('ajudaDoPortal.botao') }}</span>
  </Button>
</template>

<style scoped>
/*
 * Uma linha do pé da barra, irmã do sino: leva as classes dele (`sino`, `sino__icone`) para a
 * moldura do app e o menu no alto a desenharem igual; aqui, só a base que o sino tem no dele.
 */
.ajuda-botao {
  display: flex;
  height: 42px;
  align-items: center;
  gap: 12px;
  overflow: hidden;
  padding: 0 10px 0 8px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: var(--sobre-rail-2);
  cursor: pointer;
  font: inherit;
  font-size: 13.5px;
  text-align: start;
  white-space: nowrap;
}

.ajuda-botao:hover {
  background: rgb(255 255 255 / 6%);
  color: var(--sobre-rail);
}

.ajuda-botao:focus-visible {
  outline: 2px solid var(--sobre-rail);
  outline-offset: 2px;
}

.ajuda-botao__icone {
  display: grid;
  flex: none;
  width: 32px;
  height: 32px;
  place-items: center;
  border-radius: 10px;
  background: rgb(255 255 255 / 7%);
  font-size: 18px;
}

.ajuda-botao__texto {
  flex: 1;
}
</style>
