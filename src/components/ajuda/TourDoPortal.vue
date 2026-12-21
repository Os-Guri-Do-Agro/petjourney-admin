<script setup lang="ts">
/**
 * O balão do tour do primeiro acesso (guia `ajuda-tour-e-suporte.md`, 1.3; PJ-1R0O6T), montado uma
 * vez na moldura. As regras moram em `tour-do-portal.ts`; aqui, a ligação com a sessão e a tela.
 *
 * - Depois do `eu`, lê os tours da pessoa nesta clínica; o primeiro com `mostrarAgora` roda sozinho
 *   uma vez por visita. Com o assistente da configuração aberto, espera a pessoa sair dele.
 * - O balão fica ao lado do elemento do passo, com um anel em volta dele, sem cobrir a tela: a pessoa
 *   pode seguir trabalhando, e sair da tela no meio grava VISTO.
 * - "Pular" (ou Esc) grava PULADO; o último passo, CONCLUIDO. Entre um tour e outro, a pergunta.
 * - A página que recarregou no meio de um tour (21/12/2026) volta ao passo em que estava, no lugar
 *   do tour que começaria sozinho.
 */
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import { CAMINHO_DO_ASSISTENTE } from '@/components/onboarding/passos'
import { authSessionVersion } from '@/service/auth/auth-session'
import { useParceiroStore } from '@/stores/parceiro'

import { elementoDaAncora, estaVisivel } from './ancoras-do-tour'
import { posicionarBalao, type LadoDoBalao, type PosicaoDoBalao } from './posicao-do-balao'
import {
  aoMudarDeTela,
  aoSairDaPagina,
  carregarTours,
  ESPERA_DA_ANCORA_MS,
  esquecerTours,
  iniciarSozinho,
  ligarTourAoRoteador,
  proximo,
  pular,
  responderPergunta,
  retomarDepoisDeRecarregar,
  useTourDoPortal,
} from './tour-do-portal'

/** A espera antes do tour que roda sozinho: a tela assenta e o assistente decide se abre. */
const ESPERA_PARA_COMECAR_MS = 700

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const store = useParceiroStore()
const { tours, execucao, passo, alvo, pergunta } = useTourDoPortal()

ligarTourAoRoteador(router)

/* --------------------------------------------------------------------- a sessão e a clínica */

const ativo = computed(() => store.loadState === 'ready' && !store.semAcessoParceiro)
const visita = computed(() =>
  ativo.value ? `${store.parceiroId ?? '-'}:${authSessionVersion.value}` : null,
)
let lidaPara: string | null = null
let decididaPara: string | null = null
let espera: ReturnType<typeof setTimeout> | null = null

watch(
  visita,
  async (agora) => {
    if (agora === lidaPara) return
    if (lidaPara) esquecerTours()
    lidaPara = agora
    if (!agora) return
    await carregarTours(store.parceiroId ?? null)
    if (lidaPara !== agora) return
    /* A página recarregou no meio de um tour: ele segue do passo, e nenhum outro começa sozinho. */
    if (retomarDepoisDeRecarregar()) {
      decididaPara = agora
      return
    }
    agendarSozinho()
  },
  { immediate: true },
)

/** Uma vez por visita, fora do assistente e da clínica suspensa. */
function agendarSozinho() {
  if (espera) clearTimeout(espera)
  espera = setTimeout(() => {
    espera = null
    const agora = visita.value
    if (!agora || decididaPara === agora || !tours.value || store.cadastroSuspenso) return
    if (route.path === CAMINHO_DO_ASSISTENTE) return
    decididaPara = agora
    iniciarSozinho()
  }, ESPERA_PARA_COMECAR_MS)
}

/* `sync`: a troca feita pelo próprio tour acontece com ele avisado; a da pessoa grava VISTO. */
watch(
  () => route.path,
  (caminho) => {
    aoMudarDeTela(caminho)
    if (decididaPara !== visita.value) agendarSozinho()
  },
  { flush: 'sync' },
)

/* --------------------------------------------------------------------------- o balão */

const balao = ref<HTMLElement | null>(null)
const anel = ref<{ top: number; left: number; width: number; height: number } | null>(null)
const posicao = ref<PosicaoDoBalao | null>(null)
let quadro = 0
let sumiuEm: number | null = null

const total = computed(() => execucao.value?.tour.passos.length ?? 0)
const numero = computed(() => (execucao.value?.indice ?? 0) + 1)
const ultimo = computed(() => numero.value >= total.value)
const visivel = computed(() => Boolean(execucao.value && passo.value && alvo.value && anel.value))

function preferencia(elemento: HTMLElement): readonly LadoDoBalao[] {
  /* Na barra do lado, o balão vai para fora dela; no resto, embaixo ou em cima. */
  return elemento.closest('.barra') ? ['fim', 'cima', 'baixo'] : ['baixo', 'cima', 'fim', 'inicio']
}

function igual<T extends Record<string, unknown>>(a: T | null, b: T) {
  return Boolean(a) && Object.keys(b).every((k) => a![k] === b[k])
}

function medir() {
  quadro = requestAnimationFrame(medir)
  let elemento = alvo.value
  if (!elemento || !passo.value) return

  if (!estaVisivel(elemento)) {
    /* A tela redesenhou o elemento (ou o escondeu): procura de novo; sumiu de vez, o passo é pulado. */
    const outro = elementoDaAncora(passo.value.ancora)
    if (!outro) {
      anel.value = null
      sumiuEm ??= performance.now()
      if (performance.now() - sumiuEm > ESPERA_DA_ANCORA_MS) {
        sumiuEm = null
        proximo()
      }
      return
    }
    alvo.value = outro
    elemento = outro
  }
  sumiuEm = null

  const caixa = elemento.getBoundingClientRect()
  const novoAnel = {
    top: Math.round(caixa.top - 5),
    left: Math.round(caixa.left - 5),
    width: Math.round(caixa.width + 10),
    height: Math.round(caixa.height + 10),
  }
  if (!igual(anel.value, novoAnel)) anel.value = novoAnel

  const tamanho = balao.value
    ? { width: balao.value.offsetWidth, height: balao.value.offsetHeight }
    : { width: 320, height: 190 }
  const nova = posicionarBalao(
    caixa,
    tamanho,
    { width: window.innerWidth, height: window.innerHeight },
    preferencia(elemento),
    document.documentElement.dir === 'rtl',
  )
  if (!igual(posicao.value, nova)) posicao.value = nova
}

function pararDeMedir() {
  cancelAnimationFrame(quadro)
  quadro = 0
}

const semMovimento = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

watch(alvo, (elemento, antes) => {
  if (!elemento) {
    pararDeMedir()
    anel.value = null
    return
  }
  if (elemento === antes) return
  elemento.scrollIntoView?.({
    block: 'nearest',
    inline: 'nearest',
    behavior: semMovimento() ? 'auto' : 'smooth',
  })
  if (!quadro) quadro = requestAnimationFrame(medir)
})

/* Cada passo novo leva o foco ao "Próximo": Enter segue, Esc pula. */
watch(
  () => (visivel.value ? `${execucao.value?.tour.chave}:${execucao.value?.indice}` : null),
  async (chave) => {
    if (!chave) return
    await nextTick()
    balao.value?.querySelector<HTMLElement>('.tour-balao__seguir')?.focus({ preventScroll: true })
  },
)

function aoTeclar(evento: KeyboardEvent) {
  if (evento.key === 'Escape' && visivel.value) {
    evento.preventDefault()
    void pular()
  }
}

onMounted(() => {
  window.addEventListener('pagehide', aoSairDaPagina)
  window.addEventListener('keydown', aoTeclar)
})

onBeforeUnmount(() => {
  window.removeEventListener('pagehide', aoSairDaPagina)
  window.removeEventListener('keydown', aoTeclar)
  pararDeMedir()
  if (espera) clearTimeout(espera)
})

/* ------------------------------------------------------------------------- a pergunta */

const perguntaAberta = computed({
  get: () => pergunta.value !== null,
  set: (aberta) => {
    if (!aberta && pergunta.value) void responderPergunta(false)
  },
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="visivel && anel"
      class="tour-anel"
      aria-hidden="true"
      :style="{
        top: `${anel.top}px`,
        left: `${anel.left}px`,
        width: `${anel.width}px`,
        height: `${anel.height}px`,
      }"
    />

    <Transition name="tour-balao">
      <section
        v-if="visivel && passo && execucao"
        :key="`${execucao.tour.chave}:${passo.chave}`"
        ref="balao"
        class="tour-balao"
        role="dialog"
        aria-modal="false"
        aria-labelledby="tour-balao-titulo"
        aria-describedby="tour-balao-texto"
        :data-lado="posicao?.lado"
        :style="posicao ? { top: `${posicao.top}px`, left: `${posicao.left}px` } : undefined"
      >
        <p class="tour-balao__de">
          <span dir="auto">{{ execucao.tour.titulo }}</span>
          <span class="tour-balao__passo">{{
            t('ajudaDoPortal.tour.passo', { atual: numero, total })
          }}</span>
        </p>
        <h2 id="tour-balao-titulo" class="tour-balao__titulo" dir="auto">{{ passo.titulo }}</h2>
        <p id="tour-balao-texto" class="tour-balao__texto" dir="auto">{{ passo.texto }}</p>
        <div class="tour-balao__acoes">
          <Button
            type="button"
            size="small"
            severity="secondary"
            text
            :label="t('ajudaDoPortal.tour.pular')"
            @click="pular"
          />
          <Button
            type="button"
            size="small"
            class="tour-balao__seguir"
            :icon="ultimo ? 'ph ph-check' : 'ph ph-arrow-right'"
            icon-pos="right"
            :label="ultimo ? t('ajudaDoPortal.tour.concluir') : t('ajudaDoPortal.tour.proximo')"
            @click="proximo"
          />
        </div>
      </section>
    </Transition>
  </Teleport>

  <Dialog
    v-model:visible="perguntaAberta"
    modal
    :closable="false"
    :draggable="false"
    :header="t('ajudaDoPortal.tour.perguntaTitulo')"
    class="tour-pergunta"
    :style="{ width: 'min(26rem, calc(100vw - 2rem))' }"
  >
    <p v-if="pergunta" class="tour-pergunta__texto">
      {{ t('ajudaDoPortal.tour.pergunta', { titulo: pergunta.titulo }) }}
    </p>
    <template #footer>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('ajudaDoPortal.tour.pular')"
        @click="responderPergunta(false)"
      />
      <Button
        type="button"
        icon="ph ph-play"
        :label="t('ajudaDoPortal.tour.ver')"
        @click="responderPergunta(true)"
      />
    </template>
  </Dialog>
</template>

<style scoped>
/*
 * O anel em volta do elemento do passo: a tinta da casa, sem véu sobre a tela (a pessoa segue
 * trabalhando). Não recebe clique: o elemento embaixo dele continua funcionando.
 */
.tour-anel {
  position: fixed;
  z-index: 1150;
  border-radius: 14px;
  box-shadow:
    0 0 0 2px var(--musgo),
    0 0 0 7px color-mix(in oklab, var(--musgo) 22%, transparent);
  pointer-events: none;
}

.tour-balao {
  position: fixed;
  z-index: 1151;
  display: grid;
  width: min(20rem, calc(100vw - 24px));
  gap: 8px;
  padding: 16px 16px 12px;
  border: 1px solid var(--linha);
  border-radius: 16px;
  background: var(--superficie);
  box-shadow: var(--sombra-2);
  color: var(--tinta);
}

.tour-balao__de {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin: 0;
  color: var(--tinta-3);
  font-size: 12px;
  font-weight: 550;
}

.tour-balao__passo {
  flex: none;
  font-family: var(--font-dados);
  font-variant-numeric: tabular-nums;
}

.tour-balao__titulo {
  margin: 0;
  font-size: 16px;
  font-weight: 650;
  letter-spacing: -0.01em;
  line-height: 1.3;
}

.tour-balao__texto {
  margin: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
  line-height: 1.5;
}

.tour-balao__acoes {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 4px;
}

.tour-pergunta__texto {
  margin: 0;
  color: var(--tinta-2);
  line-height: 1.5;
}

/* O balão entra no passo novo: aparece onde o passo está, em 160 ms. */
.tour-balao-enter-active {
  transition:
    opacity 160ms ease-out,
    transform 160ms ease-out;
}

.tour-balao-enter-from {
  opacity: 0;
  transform: translateY(4px);
}

@media (prefers-reduced-motion: reduce) {
  .tour-balao-enter-active {
    transition: none;
  }
}
</style>
