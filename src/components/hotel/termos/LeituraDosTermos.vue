<script setup lang="ts">
/**
 * Os termos da casa como o responsável os lê (spec B3): o título, a linha de apoio (a versão e
 * quando foi publicada) e o texto em parágrafos, numa medida de leitura confortável. Usado na
 * prévia da casa e na leitura de uma versão aceita.
 */
import { computed } from 'vue'

import { paragrafos } from './termos'

const props = defineProps<{ titulo: string; texto: string; meta?: string }>()

const blocos = computed(() => paragrafos(props.texto))
</script>

<template>
  <article class="lt" data-leitura-dos-termos>
    <header class="lt__cabeca">
      <h3 class="lt__titulo">{{ titulo }}</h3>
      <p v-if="meta" class="lt__meta">{{ meta }}</p>
    </header>
    <div class="lt__texto">
      <p v-for="(bloco, indice) in blocos" :key="indice">{{ bloco }}</p>
    </div>
  </article>
</template>

<style scoped>
.lt {
  display: grid;
  gap: 14px;
}

.lt__cabeca {
  display: grid;
  gap: 4px;
}

.lt__titulo {
  margin: 0;
  color: var(--tinta);
  font-size: 17px;
  font-weight: 650;
  line-height: 1.3;
}

.lt__meta {
  margin: 0;
  color: var(--tinta-2);
  font-size: 13px;
}

.lt__texto {
  display: grid;
  gap: 12px;
  max-width: 68ch;
  color: var(--tinta);
  font-size: 14.5px;
  line-height: 1.6;
}

/* A quebra simples do texto continua quebra; espaços repetidos viram um só. */
.lt__texto p {
  margin: 0;
  white-space: pre-line;
  overflow-wrap: anywhere;
}
</style>
