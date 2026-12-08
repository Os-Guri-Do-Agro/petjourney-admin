<script setup lang="ts">
/**
 * Onde o guia "Preparar o hotel" aparece enquanto a casa não tem acomodação: sem ela, o hotel não
 * recebe hóspede (o mapa, a reserva e o pedido pelo app dependem dela).
 *
 * - **Nas abas do Hotel** (`variante="hotel"`, montado pelo `UiPagina`): uma caixa curta no alto,
 *   com quantos passos já foram feitos e o botão. Na primeira tela do Hotel desta empresa, neste
 *   navegador, a gaveta abre sozinha uma vez: é o "assim que ele acessa pela primeira vez".
 *   Quem não configura (sem `estabelecimento.editar` ou `hotel.valores`) lê só uma linha calma
 *   dizendo que a casa ainda está sendo preparada.
 * - **No Início** (`variante="inicio"`): a mesma caixa, na cor do Hotel, para quem acabou de
 *   receber o módulo e ainda não entrou nele. Não abre sozinha no Início.
 *
 * Com a primeira acomodação criada, a caixa some; reabrir o guia fica no botão de A casa.
 */
import Button from 'primevue/button'
import { computed, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { useParceiroPortal } from '@/composables/useParceiroPortal'

import { PASSOS_DO_GUIA } from './configurar-hotel'
import GuiaDoHotelGaveta from './GuiaDoHotelGaveta.vue'
import { useGuiaDoHotel } from './useGuiaDoHotel'

const props = defineProps<{ variante: 'hotel' | 'inicio' }>()

const { t } = useI18n()
const { store } = useParceiroPortal()
const {
  aberto,
  porMontar,
  podeLer,
  podeConfigurar,
  feitosNaConta,
  carregar,
  abrir,
  abrirNaPrimeiraVez,
} = useGuiaDoHotel()

const id = useId()
const total = PASSOS_DO_GUIA.length

/* As permissões chegam depois da tela (o contexto da empresa carrega à parte): lê quando chegarem. */
watch(
  [podeLer, () => store.parceiroId],
  async ([pode]) => {
    if (!pode) return
    await carregar()
    if (props.variante === 'hotel') abrirNaPrimeiraVez()
  },
  { immediate: true },
)

const titulo = computed(() =>
  props.variante === 'hotel'
    ? t('casaDoHotel.configurar.aviso.titulo')
    : t('casaDoHotel.configurar.inicio.titulo'),
)

const descricao = computed(() => {
  if (feitosNaConta.value > 0)
    return t('casaDoHotel.configurar.aviso.progresso', { feitos: feitosNaConta.value, total })
  return props.variante === 'hotel'
    ? t('casaDoHotel.configurar.aviso.comeco', { total })
    : t('casaDoHotel.configurar.inicio.texto', { total })
})
</script>

<template>
  <section
    v-if="porMontar && podeConfigurar"
    class="ui-folha ui-cartao gdh"
    :class="[`gdh--${variante}`, { 'pj-lugar--hotel': variante === 'inicio' }]"
    :aria-labelledby="id"
    data-guia-do-hotel
  >
    <div class="ui-cartao__cabeca gdh__cabeca">
      <span
        class="ui-ladrilho"
        :class="{ 'ui-ladrilho--atencao': variante === 'hotel' }"
        aria-hidden="true"
      >
        <i :class="variante === 'hotel' ? 'ph ph-list-checks' : 'ph ph-bed'" />
      </span>
      <div class="ui-cartao__titulos">
        <h2 :id="id" class="ui-cartao__titulo">{{ titulo }}</h2>
        <p class="ui-cartao__descricao">{{ descricao }}</p>
      </div>
      <div class="ui-cartao__acoes">
        <Button
          icon="ph ph-list-checks"
          :label="t('casaDoHotel.configurar.aviso.acao')"
          data-preparar-o-hotel
          @click="abrir"
        />
      </div>
    </div>
  </section>

  <p v-else-if="variante === 'hotel' && porMontar" class="gdh-linha" role="status">
    <i class="ph ph-hourglass-medium" aria-hidden="true" />
    <span>{{ t('casaDoHotel.configurar.aviso.semPermissao') }}</span>
  </p>

  <!-- Fora da caixa: a gaveta continua aberta quando a primeira acomodação faz a caixa sumir. -->
  <GuiaDoHotelGaveta v-if="podeConfigurar" v-model:visible="aberto" />
</template>

<style scoped>
.gdh--hotel {
  margin-bottom: 24px;
}

.gdh__cabeca {
  flex-wrap: wrap;
  padding-block: 16px;
}

/*
 * Na moldura do app, a caixa só tem o cabeçalho: o respiro dela vale em cima e embaixo, e o
 * cabeçalho não leva o espaço que separaria o título de um corpo (aqui não há corpo).
 */
:root.trilha.moldura-app .gdh.ui-folha.ui-cartao {
  padding: 18px 22px;
}

:root.trilha.moldura-app .gdh .gdh__cabeca {
  padding: 0;
}

/* Estreito (a gaveta aberta ao lado, o tablet): o botão desce, em vez do título em três linhas. */
.gdh .ui-cartao__titulos {
  flex: 1 1 18rem;
}

.gdh .ui-cartao__acoes {
  margin-inline-start: auto;
}

.gdh-linha {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0 0 20px;
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.5;
}

.gdh-linha i {
  margin-top: 2px;
  color: var(--tinta-2);
  font-size: 17px;
}
</style>
