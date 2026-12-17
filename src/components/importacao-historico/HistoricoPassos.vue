<script setup lang="ts">
/**
 * Onde a pessoa está na importação do histórico: os cinco passos do guia, numerados, o atual aceso
 * (o mesmo desenho dos passos do migrador do cadastro). Só indica, não navega: voltar é o botão do
 * rodapé de cada passo.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import type { EtapaDoHistorico } from '@/stores/importacao-do-historico'

const props = defineProps<{ etapa: EtapaDoHistorico }>()

const { t } = useI18n()

const ETAPAS: EtapaDoHistorico[] = ['arquivos', 'colunas', 'vacinas', 'previa', 'importar']

const atual = computed(() => ETAPAS.indexOf(props.etapa))
</script>

<template>
  <ol class="hp" :aria-label="t('importacaoHistorico.passos.aria')">
    <li
      v-for="(etapa, indice) in ETAPAS"
      :key="etapa"
      class="hp__passo"
      :class="{ 'hp__passo--feito': indice < atual, 'hp__passo--atual': indice === atual }"
      :aria-current="indice === atual ? 'step' : undefined"
    >
      <span class="hp__numero ui-num" aria-hidden="true">
        <i v-if="indice < atual" class="ph ph-check" />
        <template v-else>{{ indice + 1 }}</template>
      </span>
      <span class="hp__rotulo">{{ t(`importacaoHistorico.passos.${etapa}`) }}</span>
    </li>
  </ol>
</template>

<style scoped>
.hp {
  display: flex;
  container-type: inline-size;
  align-items: center;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.hp__passo {
  display: flex;
  min-width: 0;
  flex: 1 1 auto;
  align-items: center;
  gap: 8px;
}

.hp__passo:last-child {
  flex: 0 0 auto;
}

/* O fio até o próximo passo: ocupa o resto da largura, e acende quando este passo acaba. */
.hp__passo:not(:last-child)::after {
  height: 2px;
  min-width: 14px;
  flex: 1 1 auto;
  margin-inline-start: 4px;
  border-radius: 2px;
  background: var(--linha-media);
  content: '';
}

.hp__passo--feito:not(:last-child)::after {
  background: var(--musgo);
}

.hp__numero {
  display: grid;
  width: 30px;
  height: 30px;
  flex: none;
  place-items: center;
  border: 1.5px solid var(--linha-forte);
  border-radius: 50%;
  background: var(--superficie);
  color: var(--tinta-2);
  font-size: 13.5px;
  font-weight: 650;
}

.hp__passo--feito .hp__numero {
  border-color: transparent;
  background: var(--musgo-fundo);
  color: var(--musgo);
}

.hp__passo--atual .hp__numero {
  border-color: transparent;
  background: var(--pj-lugar, var(--musgo));
  box-shadow:
    0 0 0 3px var(--superficie),
    0 0 0 5px color-mix(in oklab, var(--pj-lugar, var(--musgo)) 35%, transparent);
  color: var(--superficie);
}

.hp__numero .ph {
  font-size: 15px;
}

.hp__rotulo {
  overflow: hidden;
  color: var(--tinta-2);
  font-size: 14.5px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hp__passo--atual .hp__rotulo {
  color: var(--tinta);
  font-weight: 600;
}

/* Sem largura para os cinco nomes (o tablet, o menu aberto), só o passo atual diz o nome: os outros
   são o número, e o fio diz a ordem. */
@container (max-width: 620px) {
  .hp__passo:not(.hp__passo--atual) .hp__rotulo {
    position: absolute;
    overflow: hidden;
    width: 1px;
    height: 1px;
    clip-path: inset(50%);
  }
}
</style>
