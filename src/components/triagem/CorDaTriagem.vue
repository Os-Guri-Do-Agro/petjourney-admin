<script setup lang="ts">
/**
 * A cor da triagem num selo (PJ-3KJADS): o ponto na cor, o nome dela e, no completo, o nome do nível
 * ("Laranja · Muito urgente"). Os nomes vêm da escala da API, no idioma da tela. Cor aqui tem
 * significado (a prioridade): o fundo é o pastel de cada uma, e o nome vai sempre escrito.
 */
import { computed } from 'vue'

import type { CorDaTriagem } from '@/service/parceiro/triagem-service'

import { useEscalaDaTriagem } from './useEscalaDaTriagem'

const props = withDefaults(
  defineProps<{
    cor: CorDaTriagem
    /** Com o nome do nível ao lado do nome da cor. */
    completo?: boolean
  }>(),
  { completo: false },
)

const { nomeDaCor, nomeDoNivel } = useEscalaDaTriagem()

const inteiro = computed(() =>
  [nomeDaCor(props.cor), nomeDoNivel(props.cor)].filter(Boolean).join(' · '),
)
const texto = computed(() => (props.completo ? inteiro.value : nomeDaCor(props.cor)))
</script>

<template>
  <span
    class="tri-cor"
    :class="`tri-cor--${cor}`"
    :title="inteiro || undefined"
    data-cor-da-triagem
  >
    <span class="tri-cor__ponto" aria-hidden="true" />
    <span v-if="texto" :aria-hidden="!completo && inteiro ? 'true' : undefined">{{ texto }}</span>
    <span v-if="!completo && inteiro" class="sr-only">{{ inteiro }}</span>
  </span>
</template>

<style scoped>
.tri-cor {
  --cor-fundo: var(--neutro-fundo);
  --cor-tinta: var(--neutro-tinta);
  --cor-ponto: var(--neutro-tinta);

  display: inline-flex;
  min-height: 24px;
  flex: none;
  align-items: center;
  gap: 6px;
  padding: 0 10px 0 8px;
  border-radius: 999px;
  background: var(--cor-fundo);
  color: var(--cor-tinta);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
}

.tri-cor__ponto {
  width: 9px;
  height: 9px;
  flex: none;
  border-radius: 999px;
  background: var(--cor-ponto);
}

.tri-cor--VERMELHO {
  --cor-fundo: var(--risco-fundo);
  --cor-tinta: var(--risco-tinta);
  --cor-ponto: var(--risco);
}

.tri-cor--LARANJA {
  --cor-fundo: var(--atencao-fundo);
  --cor-tinta: var(--atencao-tinta);
  --cor-ponto: var(--atencao);
}

/* O amarelo não tem família na paleta: o pastel no mesmo tom das outras, com a tinta escura. */
.tri-cor--AMARELO {
  --cor-fundo: #f6e7a8;
  --cor-tinta: #5c4700;
  --cor-ponto: #c9a21c;
}

.tri-cor--VERDE {
  --cor-fundo: var(--ok-fundo);
  --cor-tinta: var(--ok-tinta);
  --cor-ponto: var(--ok);
}

.tri-cor--AZUL {
  --cor-fundo: var(--clinica-fundo);
  --cor-tinta: var(--clinica-tinta);
  --cor-ponto: var(--clinica);
}

.app-dark .tri-cor--AMARELO {
  --cor-fundo: #3a3112;
  --cor-tinta: #f1dd8e;
  --cor-ponto: #d9bd52;
}
</style>
