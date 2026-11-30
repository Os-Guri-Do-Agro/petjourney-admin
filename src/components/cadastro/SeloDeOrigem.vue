<script setup lang="ts">
/**
 * O selo de origem de um valor da ficha (PJ-6FF6S8): "do app" ou "de casa, 25/11", com a
 * explicação do guia numa caixinha que abre com o mouse e com o toque.
 *
 * O portal é usado em tablet: a dica que só abre passando o mouse (o `v-tooltip`) nunca aparecia
 * no toque. Aqui o selo é um botão sem cara de botão, com a explicação no nome acessível:
 *
 * - mouse: passar por cima abre, sair fecha (como a dica de sempre); clicar não fecha;
 * - toque e teclado (Enter, espaço): cada toque abre ou fecha; tocar fora ou Esc fecha.
 *
 * O "tocar fora" tem um `pointerdown` próprio além do clique de fora do Popover: no Safari do iPad,
 * tocar num texto que não é clicável não dispara `click` no documento.
 */
import Button from 'primevue/button'
import Popover from 'primevue/popover'
import { onBeforeUnmount, ref } from 'vue'

const props = defineProps<{
  /** O que o selo diz: "do app", "de casa, 25/11". */
  rotulo: string
  /** A explicação: a dica do guia. */
  dica: string
  icone: string
}>()

const idDaCaixa = `selo-de-origem-${Math.random().toString(36).slice(2, 10)}`
const caixa = ref<InstanceType<typeof Popover> | null>(null)
const selo = ref<{ $el?: HTMLElement } | null>(null)
const aberta = ref(false)
/** Quem apertou por último (mouse, toque, caneta); o clique do teclado chega sem `pointerdown`. */
let ponteiro = ''

function elemento() {
  return selo.value?.$el ?? null
}

function abrir(evento: Event) {
  const alvo = elemento()
  if (alvo && !aberta.value) caixa.value?.show(evento, alvo)
}

function fechar() {
  caixa.value?.hide()
}

function aoEntrar(evento: PointerEvent) {
  if (evento.pointerType === 'mouse') abrir(evento)
}

function aoSair(evento: PointerEvent) {
  if (evento.pointerType === 'mouse') fechar()
}

function aoApertar(evento: PointerEvent) {
  ponteiro = evento.pointerType
}

/** Com o mouse a caixa já abriu ao passar: o clique só garante. Toque e teclado alternam. */
function aoClicar(evento: MouseEvent) {
  const doMouse = ponteiro === 'mouse'
  ponteiro = ''

  if (doMouse || !aberta.value) abrir(evento)
  else fechar()
}

function foraDoSelo(evento: PointerEvent) {
  const alvo = evento.target as Node | null
  const dentro =
    elemento()?.contains(alvo) || document.getElementById(idDaCaixa)?.contains(alvo) || false

  if (!dentro) fechar()
}

function aoAbrir() {
  aberta.value = true
  document.addEventListener('pointerdown', foraDoSelo, true)
}

function aoFechar() {
  aberta.value = false
  document.removeEventListener('pointerdown', foraDoSelo, true)
}

onBeforeUnmount(() => document.removeEventListener('pointerdown', foraDoSelo, true))
</script>

<template>
  <span class="selo-de-origem">
    <Button
      ref="selo"
      unstyled
      type="button"
      class="ui-selo ui-selo--contorno selo-de-origem__botao"
      :aria-label="`${props.rotulo}. ${props.dica}`"
      :aria-expanded="aberta"
      :aria-controls="aberta ? idDaCaixa : undefined"
      aria-haspopup="dialog"
      @pointerenter="aoEntrar"
      @pointerleave="aoSair"
      @pointerdown="aoApertar"
      @click="aoClicar"
    >
      <i :class="icone" aria-hidden="true" />
      <span>{{ rotulo }}</span>
    </Button>
    <Popover ref="caixa" :pt="{ root: { id: idDaCaixa } }" @show="aoAbrir" @hide="aoFechar">
      <p class="selo-de-origem__dica">{{ dica }}</p>
    </Popover>
  </span>
</template>

<style scoped>
.selo-de-origem {
  display: inline-flex;
}

/* O selo é recado, não dado: menor e mais apagado que o valor ao lado. */
.selo-de-origem .selo-de-origem__botao {
  position: relative;
  height: 20px;
  margin: 0;
  padding: 0 8px;
  font: inherit;
  font-size: 11.5px;
  font-weight: 550;
  cursor: help;
  appearance: none;
}

.selo-de-origem .selo-de-origem__botao i {
  font-size: 12.5px;
}

/* A área do toque passa da borda: o selo tem 20 px de altura, o dedo precisa de mais. */
.selo-de-origem .selo-de-origem__botao::after {
  position: absolute;
  inset: -8px -4px;
  content: '';
}

.selo-de-origem .selo-de-origem__botao:hover,
.selo-de-origem .selo-de-origem__botao[aria-expanded='true'] {
  border-color: var(--linha-forte);
  color: var(--tinta);
}

.selo-de-origem .selo-de-origem__botao:focus-visible {
  outline: 2px solid var(--pj-lugar, var(--musgo));
  outline-offset: 2px;
}

.selo-de-origem__dica {
  max-width: 17rem;
  margin: 0;
  color: var(--tinta);
  font-size: 12.5px;
  font-weight: 450;
  line-height: 1.45;
}
</style>
