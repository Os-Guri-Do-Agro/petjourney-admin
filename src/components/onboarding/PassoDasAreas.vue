<script setup lang="ts">
/**
 * O passo das áreas de uso (PJ-JIZWGB): o que o estabelecimento vai usar no dia a dia. A escolha só
 * arruma o menu, os selos e o painel; nada liga nem desliga (quem libera é o módulo).
 *
 * Cada área é uma linha com a caixa de marcar, o que ela põe no menu e, quando não dá para escolher
 * agora, o porquê no lugar da caixa. Sem nenhuma marcada, o portal fica só com a parte comercial, e
 * a tela diz isso em vez de calar.
 *
 * A área sem módulo (PJ-7ARC8U) mostra o caminho: acrescentar o tipo de estabelecimento no passo 1,
 * ou falar com o suporte (ONG). Sem nenhuma área possível (banho e tosa, pet shop, adestramento), a
 * tela diz que ainda não está disponível para o tipo do estabelecimento; a ação do passo vira "só o
 * portal comercial".
 */
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import type { AreaDoPortal, OpcaoDeArea } from '@/service/parceiro/onboarding-service'
import { SUPPORT_CONTACTS } from '@/utils/parceiro/support-contacts'

import { areasQueAparecem, ICONE_DA_AREA, nenhumaAreaDisponivel } from './passos'

const props = defineProps<{
  opcoes: OpcaoDeArea[]
  /** Sem `podeGerir`, a escolha só se mostra. */
  somenteLeitura?: boolean
}>()

const emit = defineEmits<{
  /** O caminho de `comoResolver: CATEGORIA`: o passo do tipo de estabelecimento. */
  irAoTipo: []
}>()

const escolhidas = defineModel<AreaDoPortal[]>({ required: true })

const { t } = useI18n()

const nenhumaPossivel = computed(() => nenhumaAreaDisponivel(props.opcoes))

const linhas = computed(() =>
  areasQueAparecem(props.opcoes).map((opcao) => ({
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
    <p v-if="nenhumaPossivel" class="onb-areas__aviso" role="status">
      <i class="ph ph-info" aria-hidden="true" />
      {{ t('onboarding.areas.naoDisponivelParaOTipo') }}
    </p>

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
        <span class="onb-area__texto">
          <label :for="linha.id">
            <strong>{{ t(`onboarding.areas.nome.${linha.area}`) }}</strong>
            <small>{{ t(`onboarding.areas.descricao.${linha.area}`) }}</small>
          </label>
          <!-- Nenhuma possível: o aviso de cima já diz o porquê, uma vez só. -->
          <small
            v-if="!linha.disponivel && linha.comoResolver && !nenhumaPossivel"
            class="onb-area__porque"
          >
            <i class="ph ph-info" aria-hidden="true" />
            <span>{{ t(`onboarding.areas.comoResolver.${linha.comoResolver}`) }}</span>
            <Button
              v-if="linha.comoResolver === 'CATEGORIA' && !somenteLeitura"
              class="onb-area__caminho"
              link
              size="small"
              :label="t('onboarding.areas.caminho.CATEGORIA')"
              @click="emit('irAoTipo')"
            />
            <Button
              v-else-if="linha.comoResolver === 'SUPORTE'"
              as="a"
              class="onb-area__caminho"
              link
              size="small"
              :href="SUPPORT_CONTACTS.whatsappHref"
              target="_blank"
              rel="noopener"
              :label="t('onboarding.areas.caminho.SUPORTE')"
            />
          </small>
          <small v-else-if="linha.situacao === 'VEM_COM_A_CATEGORIA'" class="onb-area__porque">
            <i class="ph ph-hourglass-medium" aria-hidden="true" />
            {{ t('onboarding.areas.vemComACategoria') }}
          </small>
        </span>
      </li>
    </ul>

    <p v-if="!escolhidas.length && !nenhumaPossivel" class="onb-areas__nenhuma">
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
}

.onb-area__texto label {
  display: grid;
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

/* O porquê corre como texto: o ícone, a frase e o caminho na mesma linha, quebrando como frase. */
.onb-area__porque {
  display: block;
  color: var(--tinta-2) !important;
}

.onb-area__porque i {
  margin-inline-end: 4px;
  vertical-align: -2px;
}

/* O caminho é um link do tamanho do texto ao lado, sem o respiro de botão. */
.onb-area__caminho.p-button {
  display: inline-flex;
  margin-inline-start: 6px;
  padding: 0;
  font-size: 12.5px;
  font-weight: 650;
  vertical-align: baseline;
}

.onb-area--indisponivel .onb-area__icone,
.onb-area--indisponivel .onb-area__texto strong {
  opacity: 0.55;
}

.onb-area--indisponivel .onb-area__texto label {
  cursor: default;
}

/* Nenhuma área possível para o tipo do estabelecimento: o aviso antes da lista. */
.onb-areas__aviso {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  color: var(--tinta);
  font-size: 13.5px;
  line-height: 1.4;
}

.onb-areas__aviso i {
  margin-top: 1px;
  color: var(--tinta-2);
  font-size: 17px;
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
