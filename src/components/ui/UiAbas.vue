<script setup lang="ts">
/**
 * As abas de um destino: as telas irmãs, lado a lado, com o que está parado em cada uma.
 *
 * Cada aba é um link de verdade (a URL da tela), então abrir em outra guia, voltar e favoritar
 * funcionam como em qualquer link.
 *
 * `pasta`: no cabeçalho do app (a faixa), as abas viram orelhas de pasta na borda de baixo dela, e a
 * aberta tem a cor da página. Fora da faixa (a moldura antiga), o sublinhado na cor do lugar.
 */
import Button from 'primevue/button'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { ancoraDoCaminho } from '@/components/ajuda/ancoras-do-tour'
import type { Aba } from '@/navegacao/espacos'

const props = withDefaults(
  defineProps<{
    abas: Aba[]
    atual: string | null
    rotulo: string
    /** Orelhas de pasta na borda de baixo da faixa; a aberta tem a cor da página. */
    pasta?: boolean
  }>(),
  {
    pasta: false,
  },
)

const { t } = useI18n()

/*
 * Quando as abas não cabem (tablet, sérvio, cinco abas), a fileira rola de lado. O lado cortado
 * esmaece, para dizer que há mais, e a aba aberta entra na vista: sem isso a última aba sumia atrás
 * da ponta arredondada da trilha, e a fileira parecia acabar ali.
 *
 * Chegar às outras (21/12/2026, teste do Luís no Financeiro: "poder arrastar as abas para
 * visualizar o resto delas"): sem a barra do sistema, a fileira rolava só com o dedo e com o Shift
 * da roda. Agora ela anda pelos jeitos de quem usa o mouse: arrastar (o clique que termina um
 * arraste não abre a aba), a roda comum (que rola de lado enquanto houver abas daquele lado; na
 * ponta, volta a rolar a página) e a seta na borda cortada, que anda uma página. No tablet, o toque
 * continua o nativo. Pelo teclado, a aba que recebe o foco entra na vista longe do esmaecido.
 */
const nav = ref<HTMLElement | null>(null)
const cortaInicio = ref(false)
const cortaFim = ref(false)
const arrastando = ref(false)

/** Há abas fora da vista: só então a fileira tem a mão de arrastar e as setas. */
const rola = computed(() => cortaInicio.value || cortaFim.value)

function rtl(el: HTMLElement) {
  return getComputedStyle(el).direction === 'rtl'
}

/*
 * Pela borda das abas, e não pela sobra de rolagem: nas orelhas de pasta a trilha tem 10 px de
 * respiro em cada ponta (o lugar das curvas da aberta), e só esse respiro fora da vista
 * esmaecia a última aba inteira na tela larga.
 */
function medir() {
  const el = nav.value
  const abas = el?.querySelectorAll<HTMLElement>('.abas__aba')
  const primeiraAba = abas?.[0]
  const ultimaAba = abas?.[abas.length - 1]
  if (!el || !primeiraAba || !ultimaAba) {
    cortaInicio.value = false
    cortaFim.value = false
    return
  }
  const caixa = el.getBoundingClientRect()
  const primeira = primeiraAba.getBoundingClientRect()
  const ultima = ultimaAba.getBoundingClientRect()
  if (rtl(el)) {
    cortaInicio.value = primeira.right > caixa.right + 1
    cortaFim.value = ultima.left < caixa.left - 1
  } else {
    cortaInicio.value = primeira.left < caixa.left - 1
    cortaFim.value = ultima.right > caixa.right + 1
  }
}

// No centro, e não rente: a primeira e a última aba levam a fileira até a ponta, sem esmaecido.
function mostrarAtual() {
  nav.value
    ?.querySelector<HTMLElement>('.abas__aba--atual')
    ?.scrollIntoView?.({ block: 'nearest', inline: 'center' })
  medir()
}

/*
 * A aba que recebe o foco do teclado entra na vista com folga do esmaecido (o `scroll-padding` da
 * trilha). Só pelo teclado: o clique também põe o foco, e a fileira pularia no meio de um arraste.
 */
function mostrarFocada(evento: FocusEvent) {
  const aba = (evento.target as HTMLElement | null)?.closest?.<HTMLElement>('.abas__aba')
  if (!aba || !aba.matches(':focus-visible')) return
  aba.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
}

/* ---------------------------------------------------------------------- a seta: uma página */

let animacao = 0

function reduzido() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

/** Rola até `destino` (o `scrollLeft`, que no RTL é negativo) em 180 ms, desacelerando. */
function rolarAte(el: HTMLElement, destino: number) {
  cancelAnimationFrame(animacao)
  const maximo = Math.max(0, el.scrollWidth - el.clientWidth)
  const alvo = rtl(el)
    ? Math.min(0, Math.max(-maximo, destino))
    : Math.max(0, Math.min(maximo, destino))
  const inicio = el.scrollLeft
  if (reduzido() || typeof requestAnimationFrame === 'undefined') {
    el.scrollLeft = alvo
    return
  }
  const comeco = performance.now()
  const passo = (agora: number) => {
    const feito = Math.min(1, (agora - comeco) / 180)
    el.scrollLeft = inicio + (alvo - inicio) * (1 - (1 - feito) ** 3)
    if (feito < 1) animacao = requestAnimationFrame(passo)
  }
  animacao = requestAnimationFrame(passo)
}

/** `1` anda para o fim da fileira (a direita no português, a esquerda no árabe); `-1`, o começo. */
function rolarPagina(sentido: 1 | -1) {
  const el = nav.value
  if (!el) return
  const pagina = el.clientWidth * 0.8
  rolarAte(el, el.scrollLeft + sentido * pagina * (rtl(el) ? -1 : 1))
}

/* ------------------------------------------------------------------------------- a roda */

function rodar(evento: WheelEvent) {
  const el = nav.value
  // O gesto de lado (trackpad, Shift) o navegador já rola; Ctrl é zoom.
  if (!el || !rola.value || evento.ctrlKey) return
  if (Math.abs(evento.deltaX) >= Math.abs(evento.deltaY)) return
  const escala = evento.deltaMode === 1 ? 40 : evento.deltaMode === 2 ? el.clientWidth : 1
  const delta = evento.deltaY * escala
  // Na ponta daquele lado a roda volta a ser da página.
  if (delta > 0 ? !cortaFim.value : !cortaInicio.value) return
  evento.preventDefault()
  cancelAnimationFrame(animacao)
  el.scrollLeft += rtl(el) ? -delta : delta
}

/* ---------------------------------------------------------------------------- o arraste */

/** Quanto o mouse anda, apertado, antes de virar arraste (abaixo disso é um clique). */
const LIMIAR_DO_ARRASTE = 6

let pressao: { id: number; x: number; inicio: number } | null = null
let engolirClique = false

function apertar(evento: PointerEvent) {
  // O toque e a caneta rolam sozinhos; o arraste aqui é o do mouse.
  if (evento.pointerType !== 'mouse' || evento.button !== 0 || !rola.value || !nav.value) return
  pressao = { id: evento.pointerId, x: evento.clientX, inicio: nav.value.scrollLeft }
}

function mover(evento: PointerEvent) {
  const el = nav.value
  if (!el || !pressao || evento.pointerId !== pressao.id) return
  const andou = evento.clientX - pressao.x
  if (!arrastando.value) {
    if (Math.abs(andou) < LIMIAR_DO_ARRASTE) return
    arrastando.value = true
    cancelAnimationFrame(animacao)
    // Preso à trilha, o arraste continua com o mouse fora dela.
    el.setPointerCapture?.(evento.pointerId)
  }
  // A fileira segue a mão: o mesmo nos dois sentidos de leitura (o scrollLeft é físico).
  el.scrollLeft = pressao.inicio - andou
}

function soltar(evento: PointerEvent) {
  if (!pressao || evento.pointerId !== pressao.id) return
  if (arrastando.value && evento.type === 'pointerup') {
    // O clique vem logo depois do soltar, no mesmo giro; se não vier, a trava sai sozinha.
    engolirClique = true
    setTimeout(() => (engolirClique = false), 0)
  }
  pressao = null
  arrastando.value = false
}

function clicar(evento: MouseEvent) {
  if (!engolirClique) return
  engolirClique = false
  evento.preventDefault()
  evento.stopPropagation()
}

// O link arrastado viraria o "arrastar link" do navegador e roubaria o gesto.
function arrastarLink(evento: DragEvent) {
  if (rola.value) evento.preventDefault()
}

/* ------------------------------------------------------------------------------- medida */

let observador: ResizeObserver | null = null

/* A trilha e cada aba: a contagem que chega depois, ou a fonte, mudam a largura sem mexer na trilha. */
function observar() {
  if (!observador || !nav.value) return
  observador.disconnect()
  observador.observe(nav.value)
  nav.value.querySelectorAll('.abas__aba').forEach((aba) => observador?.observe(aba))
}

onMounted(() => {
  mostrarAtual()
  if (nav.value && typeof ResizeObserver !== 'undefined') {
    observador = new ResizeObserver(medir)
    observar()
  }
})

onBeforeUnmount(() => {
  observador?.disconnect()
  cancelAnimationFrame(animacao)
})

watch(
  () => [props.atual, props.abas.length],
  () =>
    nextTick(() => {
      observar()
      mostrarAtual()
    }),
)
</script>

<template>
  <div class="abas-trilha" :class="{ 'abas-trilha--pasta': pasta }">
    <nav
      ref="nav"
      class="abas"
      :class="{
        'abas--pasta': pasta,
        'abas--corta-inicio': cortaInicio,
        'abas--corta-fim': cortaFim,
        'abas--rola': rola,
        'abas--arrastando': arrastando,
      }"
      :aria-label="t('espacos.abasAria', { destino: rotulo })"
      @scroll.passive="medir"
      @wheel="rodar"
      @pointerdown="apertar"
      @pointermove="mover"
      @pointerup="soltar"
      @pointercancel="soltar"
      @click.capture="clicar"
      @dragstart="arrastarLink"
      @focusin="mostrarFocada"
    >
      <RouterLink
        v-for="aba in abas"
        :key="aba.to"
        class="abas__aba"
        :class="{ 'abas__aba--atual': aba.to === atual }"
        :to="aba.to"
        :data-tour="ancoraDoCaminho(aba.to)"
        active-class=""
        exact-active-class=""
        :aria-current="aba.to === atual ? 'page' : undefined"
        :title="aba.tituloDoSelo"
      >
        <i class="abas__icone" :class="aba.icone" aria-hidden="true" />
        <span>{{ aba.rotulo }}</span>
        <i v-if="aba.bloqueado" class="ph ph-lock-simple" aria-hidden="true" />
        <span v-else-if="aba.selo" class="abas__selo" :class="`abas__selo--${aba.tom ?? 'neutro'}`">
          {{ aba.selo }}
        </span>
      </RouterLink>
    </nav>

    <!--
      As setas são do mouse: o teclado chega a cada aba pelo Tab (e a focada entra na vista), e o
      leitor de tela lê a fileira inteira. Por isso ficam fora da ordem do Tab e do leitor.
    -->
    <Button
      v-if="cortaInicio"
      type="button"
      class="abas__seta abas__seta--inicio"
      icon="ph ph-caret-left"
      severity="secondary"
      rounded
      size="small"
      tabindex="-1"
      aria-hidden="true"
      @click="rolarPagina(-1)"
    />
    <Button
      v-if="cortaFim"
      type="button"
      class="abas__seta abas__seta--fim"
      icon="ph ph-caret-right"
      severity="secondary"
      rounded
      size="small"
      tabindex="-1"
      aria-hidden="true"
      @click="rolarPagina(1)"
    />
  </div>
</template>

<style scoped>
/*
 * A trilha e as setas. `min-width: 0`: no grid do cabeçalho, sem ele a largura mínima seria a da
 * fileira inteira, e a página ganharia rolagem de lado em vez de a fileira rolar.
 */
.abas-trilha {
  position: relative;
  min-width: 0;
}

.abas {
  /* Da borda da trilha até o lado de dentro da seta, e o esmaecido antes dela. */
  --abas-seta: 34px;
  --abas-esmaece: 40px;

  display: flex;
  gap: 6px;
  overflow-x: auto;
  border-bottom: 1px solid var(--linha);
  /* A aba focada pelo teclado para antes do esmaecido e da seta. */
  scroll-padding-inline: calc(var(--abas-seta) + var(--abas-esmaece));
  scrollbar-width: none;
}

.abas::-webkit-scrollbar {
  display: none;
}

/* A mão aberta só quando há o que arrastar; fechada durante o arraste, em cima de tudo. */
.abas--rola {
  cursor: grab;
  user-select: none;
}

.abas--arrastando,
.abas--arrastando * {
  cursor: grabbing;
}

/*
 * O lado que continua fora da vista esmaece e some de vez embaixo da seta: a aba cortada não
 * aparece pela metade atrás dela (no RTL o início fica à direita).
 */
.abas--corta-fim {
  mask-image: linear-gradient(
    to right,
    #000 calc(100% - var(--abas-seta) - var(--abas-esmaece)),
    transparent calc(100% - var(--abas-seta))
  );
}

.abas--corta-inicio {
  mask-image: linear-gradient(
    to left,
    #000 calc(100% - var(--abas-seta) - var(--abas-esmaece)),
    transparent calc(100% - var(--abas-seta))
  );
}

.abas--corta-inicio.abas--corta-fim {
  mask-image: linear-gradient(
    to right,
    transparent var(--abas-seta),
    #000 calc(var(--abas-seta) + var(--abas-esmaece)),
    #000 calc(100% - var(--abas-seta) - var(--abas-esmaece)),
    transparent calc(100% - var(--abas-seta))
  );
}

[dir='rtl'] .abas--corta-fim {
  mask-image: linear-gradient(
    to left,
    #000 calc(100% - var(--abas-seta) - var(--abas-esmaece)),
    transparent calc(100% - var(--abas-seta))
  );
}

[dir='rtl'] .abas--corta-inicio {
  mask-image: linear-gradient(
    to right,
    #000 calc(100% - var(--abas-seta) - var(--abas-esmaece)),
    transparent calc(100% - var(--abas-seta))
  );
}

/* Com os dois lados cortados o esmaecido é simétrico, mas precisa vencer as regras do RTL acima. */
[dir='rtl'] .abas--corta-inicio.abas--corta-fim {
  mask-image: linear-gradient(
    to right,
    transparent var(--abas-seta),
    #000 calc(var(--abas-seta) + var(--abas-esmaece)),
    #000 calc(100% - var(--abas-seta) - var(--abas-esmaece)),
    transparent calc(100% - var(--abas-seta))
  );
}

/*
 * A seta na borda cortada, no meio da altura das abas. Na faixa ela pega o botão de apoio da
 * faixa (`ui-na-faixa`: fio branco sobre a sálvia escurecida); fora dela, o secundário de sempre.
 * O ícone espelha sozinho no árabe (`main.css`).
 */
.abas__seta.p-button {
  position: absolute;
  z-index: 1;
  top: 50%;
  width: 32px;
  height: 32px;
  padding: 0;
  translate: 0 -50%;
}

.abas__seta--inicio.p-button {
  inset-inline-start: 0;
}

.abas__seta--fim.p-button {
  inset-inline-end: 0;
}

.abas__aba {
  position: relative;
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 8px;
  height: 46px;
  padding: 0 12px;
  color: var(--tinta-2);
  font-size: 14px;
  font-weight: 550;
  text-decoration: none;
  white-space: nowrap;
  transition: color var(--pj-tempo-curto) var(--pj-curva-chega);
}

.abas__aba:first-child {
  padding-left: 4px;
}

.abas__icone {
  color: var(--tinta-3);
  font-size: 17px;
  transition: color var(--pj-tempo-curto) var(--pj-curva-chega);
}

.abas__aba:hover {
  color: var(--tinta);
}

.abas__aba:hover::after {
  position: absolute;
  right: 12px;
  bottom: -1px;
  left: 12px;
  height: 2px;
  border-radius: 2px 2px 0 0;
  background: var(--linha-media);
  content: '';
}

.abas__aba:first-child:hover::after {
  left: 4px;
}

.abas__aba:focus-visible {
  border-radius: 6px;
  outline: 2px solid var(--pj-lugar, var(--musgo));
  outline-offset: -4px;
}

.abas__aba--atual,
.abas__aba--atual:hover {
  color: var(--tinta);
  font-weight: 650;
}

.abas__aba--atual .abas__icone {
  color: var(--pj-lugar-tinta, var(--musgo));
}

.abas__aba--atual::after,
.abas__aba--atual:hover::after {
  position: absolute;
  right: 12px;
  bottom: -1px;
  left: 12px;
  height: 3px;
  border-radius: 3px 3px 0 0;
  background: var(--pj-lugar, var(--musgo));
  content: '';
}

.abas__aba--atual:first-child::after {
  left: 4px;
}

.abas__selo {
  display: inline-grid;
  min-width: 22px;
  height: 20px;
  padding: 0 6px;
  place-items: center;
  border-radius: 999px;
  font-family: var(--font-dados);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  font-weight: 650;
}

.abas__selo--neutro {
  background: var(--neutro-fundo);
  color: var(--neutro-tinta);
}

.abas__selo--atencao {
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
}

.abas__selo--risco {
  background: var(--risco-fundo);
  color: var(--risco-tinta);
}

/* ------------------------------------------------------------------ orelhas de pasta (faixa)
 * As abas presas na borda de baixo da faixa, como as orelhas de uma pasta. A aberta tem a cor da
 * página e duas curvas para fora no pé, então ela e o conteúdo embaixo viram uma peça só. As outras
 * são orelhas de vidro (18%, o que leva o branco de 14 px a 4,6:1 sobre a sálvia).
 *
 * O vão entre as orelhas (10 px) é o lugar das curvas do pé da aberta, para elas não pisarem na
 * vizinha. A trilha ganha 10 px de cada lado pelo mesmo motivo: a rolagem de lado cortaria a curva
 * da primeira e da última.
 */

.abas--pasta {
  --pasta-curva: 10px;
  /* A trilha passa 10 px da borda de cada lado (as curvas): a seta fica 10 px para dentro dela. */
  --abas-seta: calc(34px + var(--pasta-curva));

  align-items: flex-end;
  gap: var(--pasta-curva);
  margin-inline: calc(var(--pasta-curva) * -1);
  padding-inline: var(--pasta-curva);
  border-bottom: 0;
}

.abas--pasta .abas__aba,
.abas--pasta .abas__aba:first-child {
  height: 44px;
  padding: 0 18px;
  border-radius: 14px 14px 0 0;
  background: rgb(0 0 0 / 18%);
  color: #fff;
  font-weight: 600;
  transition: background-color var(--pj-tempo-curto) var(--pj-curva-chega);
}

.abas--pasta .abas__icone {
  color: #fff;
}

.abas--pasta .abas__aba:hover {
  background: rgb(0 0 0 / 26%);
  color: #fff;
}

.abas--pasta .abas__aba::after,
.abas--pasta .abas__aba:hover::after {
  display: none;
}

.abas--pasta .abas__aba:focus-visible {
  border-radius: 14px 14px 0 0;
  outline: 2px solid #fff;
  outline-offset: -3px;
}

.abas--pasta .abas__aba.abas__aba--atual,
.abas--pasta .abas__aba.abas__aba--atual:hover {
  background: var(--app-fundo);
  color: var(--app-tinta);
  font-weight: 700;
}

.abas--pasta .abas__aba--atual .abas__icone {
  color: var(--app-salvia-texto);
}

.abas--pasta .abas__aba--atual:focus-visible {
  outline-color: var(--app-salvia-texto);
}

/* As duas curvas do pé: um quadrado da cor da página com um quarto de círculo vazado. */
.abas--pasta .abas__aba--atual::before,
.abas--pasta .abas__aba.abas__aba--atual::after,
.abas--pasta .abas__aba.abas__aba--atual:hover::after {
  position: absolute;
  bottom: 0;
  display: block;
  width: var(--pasta-curva);
  height: var(--pasta-curva);
  border-radius: 0;
  pointer-events: none;
  content: '';
}

.abas--pasta .abas__aba--atual::before {
  left: calc(var(--pasta-curva) * -1);
  background: radial-gradient(
    circle at 0 0,
    transparent calc(var(--pasta-curva) - 0.5px),
    var(--app-fundo) var(--pasta-curva)
  );
}

.abas--pasta .abas__aba.abas__aba--atual::after,
.abas--pasta .abas__aba.abas__aba--atual:hover::after {
  right: calc(var(--pasta-curva) * -1);
  left: auto;
  background: radial-gradient(
    circle at 100% 0,
    transparent calc(var(--pasta-curva) - 0.5px),
    var(--app-fundo) var(--pasta-curva)
  );
}

.abas--pasta .abas__selo {
  background: rgb(0 0 0 / 20%);
  color: #fff;
}

.abas--pasta .abas__aba--atual .abas__selo {
  background: var(--neutro-fundo);
  color: var(--neutro-tinta);
}

.abas--pasta .abas__selo--risco,
.abas--pasta .abas__aba--atual .abas__selo--risco {
  background: var(--risco-fundo);
  color: color-mix(in oklab, var(--risco-tinta) 75%, #000);
}

/* No escuro o rosa do risco é tinta clara sobre fundo fundo: escurecer só derrubaria o contraste. */
.app-dark .abas--pasta .abas__selo--risco,
.app-dark .abas--pasta .abas__aba--atual .abas__selo--risco {
  color: var(--risco-tinta);
}
</style>
