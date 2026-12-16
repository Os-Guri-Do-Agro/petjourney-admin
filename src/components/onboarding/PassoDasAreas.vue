<script setup lang="ts">
/**
 * O passo das áreas de uso (PJ-JIZWGB): o que o estabelecimento vai usar no dia a dia. A escolha só
 * arruma o menu, os selos e o painel; nada liga nem desliga (quem libera é o módulo).
 *
 * Cada área é uma linha com a caixa de marcar, o que ela põe no menu e, quando não dá para escolher
 * agora, o porquê no lugar da caixa. Sem nenhuma marcada, o portal fica só com a parte comercial, e
 * a tela diz isso em vez de calar.
 */
import Checkbox from 'primevue/checkbox'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import type { AreaDoPortal, OpcaoDeArea } from '@/service/parceiro/onboarding-service'

import { ICONE_DA_AREA } from './passos'

const props = defineProps<{
  opcoes: OpcaoDeArea[]
  /** Sem `podeGerir`, a escolha só se mostra. */
  somenteLeitura?: boolean
}>()

const escolhidas = defineModel<AreaDoPortal[]>({ required: true })

const { t } = useI18n()

const linhas = computed(() =>
  props.opcoes.map((opcao) => ({
    ...opcao,
    marcada: escolhidas.value.includes(opcao.area),
    id: `onb-area-${opcao.area}`,
  })),
)

function alternar(area: AreaDoPortal, marcar: boolean) {
  escolhidas.value = marcar
    ? [...escolhidas.value.filter((item) => item !== area), area]
    : escolhidas.value.filter((item) => item !== area)
}
</script>

<template>
  <div class="onb-areas">
    <ul class="onb-areas__lista">
      <li
        v-for="linha in linhas"
        :key="linha.area"
        class="onb-area"
        :class="{
          'onb-area--marcada': linha.marcada,
          'onb-area--indisponivel': !linha.disponivel,
        }"
      >
        <Checkbox
          :input-id="linha.id"
          binary
          :model-value="linha.marcada"
          :disabled="!linha.disponivel || somenteLeitura"
          @update:model-value="(marcar: boolean) => alternar(linha.area, marcar)"
        />
        <span class="ui-ladrilho ui-ladrilho--p onb-area__icone" aria-hidden="true">
          <i :class="ICONE_DA_AREA[linha.area]" />
        </span>
        <label class="onb-area__texto" :for="linha.id">
          <strong>{{ t(`onboarding.areas.nome.${linha.area}`) }}</strong>
          <small>{{ t(`onboarding.areas.descricao.${linha.area}`) }}</small>
          <small v-if="!linha.disponivel && linha.comoResolver" class="onb-area__porque">
            <i class="ph ph-info" aria-hidden="true" />
            {{ t(`onboarding.areas.comoResolver.${linha.comoResolver}`) }}
          </small>
          <small v-else-if="linha.situacao === 'VEM_COM_A_CATEGORIA'" class="onb-area__porque">
            <i class="ph ph-hourglass-medium" aria-hidden="true" />
            {{ t('onboarding.areas.vemComACategoria') }}
          </small>
        </label>
      </li>
    </ul>

    <p v-if="!escolhidas.length" class="onb-areas__nenhuma">
      <i class="ph ph-storefront" aria-hidden="true" />
      {{ t('onboarding.areas.nenhuma') }}
    </p>
  </div>
</template>

<style scoped>
.onb-areas {
  display: grid;
  gap: 16px;
}

/* As linhas em duas colunas na tela larga; uma só no tablet. Linha não ganha caixa própria. */
.onb-areas__lista {
  display: grid;
  gap: 4px 24px;
  margin: 0;
  padding: 0;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
  list-style: none;
}

.onb-area {
  display: grid;
  min-height: 60px;
  align-items: center;
  gap: 12px;
  padding: 8px 10px;
  border-radius: 12px;
  grid-template-columns: auto auto minmax(0, 1fr);
  transition: background-color 150ms ease-out;
}

/* Só a área que dá para marcar reage ao ponteiro. */
.onb-area:not(.onb-area--indisponivel):hover {
  background: var(--superficie-2);
}

.onb-area__icone {
  color: var(--tinta-2);
}

/* Marcada: o ladrilho na sálvia, com a tinta dela por cima (nunca branco). */
.onb-area--marcada .onb-area__icone {
  background: var(--salvia);
  color: var(--sobre-salvia);
}

.onb-area__texto {
  display: grid;
  min-width: 0;
  gap: 2px;
  cursor: pointer;
}

.onb-area__texto strong {
  color: var(--tinta);
  font-size: 14.5px;
  font-weight: 650;
}

.onb-area__texto small {
  color: var(--tinta-3);
  font-size: 12.5px;
  line-height: 1.35;
}

.onb-area__porque {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--tinta-2) !important;
}

.onb-area--indisponivel .onb-area__icone,
.onb-area--indisponivel .onb-area__texto strong {
  opacity: 0.55;
}

.onb-area--indisponivel .onb-area__texto {
  cursor: default;
}

.onb-areas__nenhuma {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 13px;
}

.onb-areas__nenhuma i {
  color: var(--tinta-3);
  font-size: 17px;
}

@media (prefers-reduced-motion: reduce) {
  .onb-area {
    transition: none;
  }
}
</style>
