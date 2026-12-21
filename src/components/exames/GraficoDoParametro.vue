<script setup lang="ts">
/**
 * A curva de um parâmetro no tempo, na ficha do paciente (PJ-SIA2RA): os pontos do mais antigo ao
 * mais recente num eixo proporcional ao tempo, a faixa de referência atrás da linha e, embaixo, o
 * detalhe do ponto escolhido (o mais recente ao abrir). Um parâmetro por gráfico: dois nunca dividem
 * o eixo.
 *
 * Refeito em 20/12/2026 ("melhorar a demonstração das evoluções"), para ler de relance:
 * - o valor escrito ao lado do mais recente, do maior e do menor; o ponto fora da faixa ganha a cor do
 *   estado e a seta (a cor nunca sozinha), o de dentro fica na tinta da linha;
 * - a faixa em verde claro (o "dentro"), com nome e números na legenda e nas marcas do eixo;
 * - a data uma vez por dia; dois resultados do mesmo dia ficam lado a lado sobre ela, e o detalhe
 *   diz qual é qual ("resultado 2 de 2 do dia") e quanto mudou desde o anterior.
 *
 * Em HTML e numa `polyline` (`grafico-da-serie.ts` diz por quê). O mouse mostra o ponto mais perto
 * no detalhe; o toque e o clique escolhem; com o gráfico em foco, as setas passam de um ponto ao
 * outro (só o escolhido entra no Tab). A tabela escondida lê a série inteira para o leitor de tela.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { CASAS_MAX, type SerieDoParametro } from '@/service/parceiro/exames-service'

import { graficoDaSerie, type PontoNoGrafico, type RotuloDoPonto } from './grafico-da-serie'
import { classeDoSelo, MARCA } from './marca-do-valor'

const props = defineProps<{ serie: SerieDoParametro }>()

const { t } = useI18n()
const rotulos = useRotulosDoCadastro()

/** A altura do plano em px (a mesma do CSS): a geometria afasta por ela o que encavalaria. */
const ALTURA = 160

/* ------------------------------------------------------------------------------ medidas */

const plano = ref<HTMLElement | null>(null)
const largura = ref(640)
let observador: ResizeObserver | null = null

onMounted(() => {
  const el = plano.value
  if (!el) return
  if (el.clientWidth > 0) largura.value = el.clientWidth
  if (typeof ResizeObserver === 'undefined') return
  observador = new ResizeObserver(([entrada]) => {
    const w = entrada?.contentRect.width ?? 0
    if (w > 0) largura.value = Math.round(w)
  })
  observador.observe(el)
})
onBeforeUnmount(() => observador?.disconnect())

const grafico = computed(() =>
  graficoDaSerie(props.serie.pontos, { largura: largura.value, altura: ALTURA }),
)

/* ------------------------------------------------------------------------- o escolhido */

const escolhido = ref(props.serie.pontos.length - 1)
/** O ponto sob o mouse: mostra o detalhe sem trocar o escolhido. */
const previa = ref<number | null>(null)
watch(
  () => props.serie,
  (serie) => {
    escolhido.value = serie.pontos.length - 1
    previa.value = null
  },
)

const ativo = computed(() => previa.value ?? escolhido.value)
const ponto = computed<PontoNoGrafico | null>(() => grafico.value.pontos[ativo.value] ?? null)

const elementosDosPontos = ref<HTMLElement[]>([])

function escolher(indice: number, focar = false) {
  const total = grafico.value.pontos.length
  if (!total) return
  escolhido.value = Math.min(Math.max(indice, 0), total - 1)
  previa.value = null
  if (focar) elementosDosPontos.value[escolhido.value]?.focus()
}

/** O ponto mais perto do ponteiro, pela posição no tempo (no `ar`, o tempo corre para a esquerda). */
function maisPerto(evento: MouseEvent) {
  const el = plano.value
  const pontos = grafico.value.pontos
  if (!el || !pontos.length) return null
  const caixa = el.getBoundingClientRect()
  if (caixa.width <= 0) return null
  const rtl = getComputedStyle(el).direction === 'rtl'
  const onde =
    ((rtl ? caixa.right - evento.clientX : evento.clientX - caixa.left) / caixa.width) * 100
  let melhor = 0
  pontos.forEach((p, i) => {
    if (Math.abs(p.x - onde) < Math.abs(pontos[melhor]!.x - onde)) melhor = i
  })
  return melhor
}

function passar(evento: PointerEvent) {
  /* Só o mouse: no toque, arrastar é rolar a ficha, e o toque já escolhe. */
  if (evento.pointerType !== 'mouse') return
  previa.value = maisPerto(evento)
}

function tocar(evento: MouseEvent) {
  const indice = maisPerto(evento)
  if (indice !== null) escolher(indice)
}

function teclar(evento: KeyboardEvent, indice: number) {
  const rtl = getComputedStyle(evento.currentTarget as HTMLElement).direction === 'rtl'
  const passo: Record<string, number> = {
    ArrowRight: rtl ? -1 : 1,
    ArrowLeft: rtl ? 1 : -1,
    ArrowUp: 1,
    ArrowDown: -1,
  }
  if (evento.key === 'Home') escolher(0, true)
  else if (evento.key === 'End') escolher(grafico.value.pontos.length - 1, true)
  else if (evento.key in passo) escolher(indice + passo[evento.key]!, true)
  else if (evento.key === 'Enter' || evento.key === ' ') escolher(indice)
  else return
  evento.preventDefault()
}

/* ---------------------------------------------------------------------------- os textos */

const casas = computed(() => Math.min(CASAS_MAX, Math.max(props.serie.casas, 0)))

function numero(valor: number, sinal = false) {
  const texto = new Intl.NumberFormat(rotulos.intl(), {
    minimumFractionDigits: 0,
    maximumFractionDigits: casas.value,
    signDisplay: sinal ? 'exceptZero' : 'auto',
  }).format(valor)
  /* A variação leva o sinal de menos de verdade (−0,6), não o hífen. */
  return sinal ? texto.replace('-', '\u2212') : texto
}

const unidade = computed(() => (props.serie.unidade ? ` ${props.serie.unidade}` : ''))

/** A série atravessa o ano: a data curta leva o ano, senão 17/12 de dois anos seria a mesma. */
const variosAnos = computed(() => {
  const pontos = props.serie.pontos
  return (
    pontos.length > 1 && pontos[0]!.data.slice(0, 4) !== pontos[pontos.length - 1]!.data.slice(0, 4)
  )
})

function dataCurta(data: string) {
  const [ano, mes, dia] = data.split('-').map(Number)
  return new Intl.DateTimeFormat(rotulos.intl(), {
    day: '2-digit',
    month: '2-digit',
    year: variosAnos.value ? '2-digit' : undefined,
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(ano!, mes! - 1, dia!)))
}

function faixaDe(p: { faixaMin: number | null; faixaMax: number | null }) {
  return p.faixaMin !== null && p.faixaMax !== null
    ? t('exames.resultado.faixaDe', { min: numero(p.faixaMin), max: numero(p.faixaMax) })
    : t('exames.resultado.semReferencia')
}

const legenda = computed(() => {
  const f = grafico.value.faixa
  return f
    ? t('exames.serie.legenda', { faixa: faixaDe({ faixaMin: f.min, faixaMax: f.max }) })
    : t('exames.serie.semFaixa')
})

/** "17 de dez. de 2026", e "resultado 2 de 2 do dia" quando o dia tem mais de um. */
function quando(p: PontoNoGrafico) {
  return [
    rotulos.dia(p.data),
    p.doDia > 1 ? t('exames.serie.noDia', { n: p.ordemNoDia, total: p.doDia }) : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

function descricao(p: PontoNoGrafico) {
  return [quando(p), `${numero(p.valor)}${unidade.value}`, p.flag ? t(`exames.flag.${p.flag}`) : '']
    .filter(Boolean)
    .join(' · ')
}

/** Quanto mudou desde o resultado anterior (o sinal diz para onde; a cor, não). */
const variacao = computed(() => {
  const atual = ponto.value
  const anterior = grafico.value.pontos[ativo.value - 1]
  if (!atual || !anterior) return ''
  const diferenca = atual.valor - anterior.valor
  if (Math.abs(diferenca) < 0.5 * 10 ** -casas.value) return t('exames.serie.igual')
  /* O número com sinal num isolamento da esquerda para a direita: no `ar`, o menos ia parar depois. */
  return t('exames.serie.variacao', {
    valor: `\u2066${numero(diferenca, true)}${unidade.value}\u2069`,
  })
})

/** A faixa do ponto só aparece no detalhe quando não é a do gráfico (uma faixa antiga, do laudo). */
const faixaDoPonto = computed(() => {
  const p = ponto.value
  const f = grafico.value.faixa
  if (!p || p.faixaMin === null || p.faixaMax === null) return ''
  if (f && f.min === p.faixaMin && f.max === p.faixaMax) return ''
  return t('exames.serie.faixa', { faixa: faixaDe(p) })
})

const metaDoDetalhe = computed(() =>
  ponto.value
    ? [quando(ponto.value), variacao.value, faixaDoPonto.value].filter(Boolean).join(' · ')
    : '',
)

function tomDoPonto(p: PontoNoGrafico) {
  return p.flag ? MARCA[p.flag].tom || 'sem' : 'sem'
}

/** O valor escrito ao lado do ponto, com a seta quando está fora da faixa. */
function rotuloDe(r: RotuloDoPonto) {
  const p = grafico.value.pontos[r.indice]!
  const marca = p.flag ? MARCA[p.flag] : null
  return {
    ...r,
    x: p.x,
    y: p.y,
    texto: numero(p.valor),
    seta: marca && marca.tom && marca.tom !== 'ok' ? marca.icone : '',
    tom: marca?.tom ?? '',
  }
}

const rotulosNoPlano = computed(() => grafico.value.rotulos.map(rotuloDe))

const resumo = computed(() =>
  t(
    'exames.serie.resumo',
    { nome: props.serie.nome, n: props.serie.pontos.length },
    props.serie.pontos.length,
  ),
)
</script>

<template>
  <article class="gp" :data-parametro="serie.codigo" :aria-labelledby="`gp-${serie.codigo}`">
    <header class="gp__cabeca">
      <span class="gp__nome">
        <strong :id="`gp-${serie.codigo}`">{{ serie.nome }}</strong>
        <small v-if="serie.unidade">{{ serie.unidade }}</small>
      </span>
      <span class="gp__legenda" data-legenda>
        <span
          class="gp__amostra"
          :class="{ 'gp__amostra--sem': !grafico.faixa }"
          aria-hidden="true"
        />
        {{ legenda }}
      </span>
    </header>

    <div class="gp__area">
      <ol class="gp__eixo" aria-hidden="true">
        <li
          v-for="marca in grafico.marcas"
          :key="marca.valor"
          class="ui-num"
          :style="{ top: `${marca.topo}%` }"
        >
          {{ numero(marca.valor) }}
        </li>
      </ol>

      <div
        ref="plano"
        class="gp__plano"
        role="group"
        :aria-label="resumo"
        :aria-describedby="`gp-${serie.codigo}-teclas`"
        @pointermove="passar"
        @pointerleave="previa = null"
        @click="tocar"
      >
        <div
          v-if="grafico.faixa"
          class="gp__banda"
          :style="{ top: `${grafico.faixa.topo}%`, height: `${grafico.faixa.altura}%` }"
          data-faixa
        />
        <span
          v-if="ponto"
          class="gp__guia"
          :style="{ insetInlineStart: `${ponto.x}%` }"
          aria-hidden="true"
        />
        <svg
          v-if="grafico.pontos.length > 1"
          class="gp__linha"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <polyline :points="grafico.linha" vector-effect="non-scaling-stroke" />
        </svg>
        <span
          v-for="r in rotulosNoPlano"
          :key="`rotulo-${r.indice}`"
          class="gp__ancora"
          :class="[`gp__ancora--${r.lado}`, `gp__ancora--${r.ancora}`]"
          :style="{ insetInlineStart: `${r.x}%`, top: `${r.y}%` }"
          aria-hidden="true"
          data-rotulo
        >
          <span class="gp__valor ui-num" :class="r.tom ? `gp__valor--${r.tom}` : ''">
            <i v-if="r.seta" :class="r.seta" />{{ r.texto }}
          </span>
        </span>
        <span
          v-for="(p, i) in grafico.pontos"
          :key="`${p.resultadoId}-${i}`"
          :ref="
            (el) => {
              if (el) elementosDosPontos[i] = el as HTMLElement
            }
          "
          class="gp__ponto"
          :class="[`gp__ponto--${tomDoPonto(p)}`, { 'gp__ponto--ativo': i === ativo }]"
          :style="{ insetInlineStart: `${p.x}%`, top: `${p.y}%` }"
          role="button"
          :tabindex="i === escolhido ? 0 : -1"
          :aria-pressed="i === escolhido"
          :aria-label="descricao(p)"
          data-ponto
          @click.stop="escolher(i)"
          @keydown="teclar($event, i)"
        />
      </div>

      <ol class="gp__datas" aria-hidden="true">
        <li
          v-for="d in grafico.datas"
          :key="d.data"
          class="gp__ancora gp__ancora--meio ui-num"
          :style="{ insetInlineStart: `${d.x}%` }"
        >
          <span>{{ dataCurta(d.data) }}</span>
        </li>
      </ol>
    </div>
    <span :id="`gp-${serie.codigo}-teclas`" class="sr-only">{{ t('exames.serie.teclas') }}</span>

    <div v-if="ponto" class="gp__detalhe" data-detalhe>
      <span class="gp__leitura">
        <strong class="gp__numero ui-num"
          >{{ numero(ponto.valor) }}<small>{{ unidade }}</small></strong
        >
        <span v-if="ponto.flag" class="ui-selo" :class="classeDoSelo(MARCA[ponto.flag])">
          <i :class="MARCA[ponto.flag].icone" aria-hidden="true" />
          {{ t(`exames.flag.${ponto.flag}`) }}
        </span>
      </span>
      <RouterLink :to="`/clinica/resultados/${ponto.resultadoId}`" class="gp__abrir">{{
        t('exames.serie.abrir')
      }}</RouterLink>
      <span class="gp__meta">{{ metaDoDetalhe }}</span>
    </div>

    <p v-if="serie.truncado" class="gp__nota">
      <i class="ph ph-info" aria-hidden="true" />
      {{ t('exames.serie.truncado', { n: serie.pontos.length }) }}
    </p>

    <div class="sr-only">
      <table>
        <caption>
          {{
            serie.nome
          }}
        </caption>
        <tbody>
          <tr v-for="(p, i) in grafico.pontos" :key="`${p.resultadoId}-${i}`">
            <th scope="row">{{ quando(p) }}</th>
            <td>{{ numero(p.valor) }}{{ unidade }}</td>
            <td>{{ faixaDe(p) }}</td>
            <td>{{ p.flag ? t(`exames.flag.${p.flag}`) : '' }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </article>
</template>

<style scoped>
.gp {
  /* A faixa é o "dentro": o verde claro do estado bom, nunca uma cor de enfeite. */
  --gp-faixa: color-mix(in oklab, var(--ok) 26%, transparent);
  --gp-faixa-borda: color-mix(in oklab, var(--ok) 70%, transparent);
  --gp-linha: var(--musgo);

  display: grid;
  gap: 12px;
  min-width: 0;
}

.gp__cabeca {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 16px;
}

.gp__nome {
  display: inline-flex;
  align-items: baseline;
  gap: 8px;
}

.gp__nome strong {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 650;
}

.gp__nome small {
  color: var(--tinta-2);
  font-size: 12.5px;
}

.gp__legenda {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--tinta-2);
  font-size: 12.5px;
}

.gp__amostra {
  width: 16px;
  height: 10px;
  border-block: 1px solid var(--gp-faixa-borda);
  background: var(--gp-faixa);
}

.gp__amostra--sem {
  border: 1px dashed var(--tinta-3);
  background: transparent;
}

/* A área: o eixo do valor no começo da linha, o plano ao lado, as datas embaixo. */
.gp__area {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  grid-template-rows: 160px 26px;
  column-gap: 10px;
}

.gp__eixo,
.gp__datas {
  position: relative;
  margin: 0;
  padding: 0;
  color: var(--tinta-2);
  font-size: 11.5px;
  list-style: none;
}

.gp__eixo {
  min-width: 2.25rem;
}

.gp__eixo li {
  position: absolute;
  inset-inline-end: 0;
  transform: translateY(-50%);
  white-space: nowrap;
}

.gp__datas {
  grid-column: 2;
  margin-inline: 20px;
}

.gp__datas .gp__ancora {
  top: 8px;
}

/* Os pontos param a 20 px das bordas: o círculo e a data do primeiro não saem do plano. */
.gp__plano {
  position: relative;
  margin-inline: 20px;
  border-bottom: 1px solid var(--linha);
  cursor: crosshair;
}

.gp__banda {
  position: absolute;
  inset-inline: -20px;
  border-block: 1px solid var(--gp-faixa-borda);
  background: var(--gp-faixa);
}

/* A guia vertical do ponto mostrado no detalhe: liga o ponto à data embaixo. */
.gp__guia {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 1px;
  margin-inline-start: -0.5px;
  background: color-mix(in oklab, var(--tinta-3) 40%, transparent);
  pointer-events: none;
}

.gp__linha {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}

/* No `ar` o tempo corre da direita para a esquerda, como os pontos e as datas. */
.gp__linha:dir(rtl) {
  transform: scaleX(-1);
}

.gp__linha polyline {
  fill: none;
  stroke: var(--gp-linha);
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 2;
}

/*
 * A âncora tem largura zero e fica no ponto: o texto cresce para os dois lados (meio) ou para dentro
 * do plano (perto da borda), nos dois sentidos de escrita, sem `translate`.
 */
.gp__ancora {
  position: absolute;
  display: flex;
  width: 0;
  height: 0;
  justify-content: center;
  pointer-events: none;
  white-space: nowrap;
}

.gp__ancora--inicio {
  justify-content: flex-start;
}

.gp__ancora--fim {
  justify-content: flex-end;
}

.gp__ancora--cima {
  align-items: flex-end;
}

.gp__ancora--cima > .gp__valor {
  margin-bottom: 14px;
}

.gp__ancora--baixo {
  align-items: flex-start;
}

.gp__ancora--baixo > .gp__valor {
  margin-top: 14px;
}

.gp__ancora--inicio > .gp__valor {
  margin-inline-start: -6px;
}

.gp__ancora--fim > .gp__valor {
  margin-inline-end: -6px;
}

/* O valor ao lado do ponto: tinta de texto, com um halo do papel para ler por cima da linha. */
.gp__valor {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  color: var(--tinta);
  font-size: 12px;
  font-weight: 650;
  line-height: 1.2;
  text-shadow:
    0 0 2px var(--superficie),
    0 0 2px var(--superficie),
    0 0 4px var(--superficie);
}

.gp__valor i {
  font-size: 12px;
}

.gp__valor--atencao i {
  color: var(--atencao-tinta);
}

.gp__valor--risco i {
  color: var(--risco-tinta);
}

/* O alvo de toque tem 32 px; o círculo, 10 (12 fora da faixa), com o anel do papel em volta. */
.gp__ponto {
  position: absolute;
  display: grid;
  width: 32px;
  height: 32px;
  margin-top: -16px;
  margin-inline-start: -16px;
  border-radius: 50%;
  cursor: pointer;
  outline: none;
  place-items: center;
}

.gp__ponto::after {
  width: 10px;
  height: 10px;
  box-sizing: border-box;
  border-radius: 50%;
  background: var(--gp-linha);
  box-shadow: 0 0 0 2px var(--superficie);
  content: '';
  transition:
    transform 150ms ease-out,
    box-shadow 150ms ease-out;
}

.gp__ponto--atencao::after {
  width: 12px;
  height: 12px;
  border: 2px solid var(--atencao-tinta);
  background: var(--atencao);
}

.gp__ponto--risco::after {
  width: 12px;
  height: 12px;
  border: 2px solid var(--risco-tinta);
  background: var(--risco);
}

.gp__ponto--sem::after {
  border: 2px solid var(--gp-linha);
  background: var(--superficie);
}

.gp__ponto--ativo::after {
  box-shadow:
    0 0 0 2px var(--superficie),
    0 0 0 5px color-mix(in oklab, var(--gp-linha) 28%, transparent);
  transform: scale(1.3);
}

.gp__ponto:focus-visible::after {
  box-shadow: var(--anel-foco);
}

@media (prefers-reduced-motion: reduce) {
  .gp__ponto::after {
    transition: none;
  }
}

/*
 * O detalhe: o valor na frente com o estado e "Abrir o resultado" na ponta; embaixo, o quando e
 * quanto mudou, em duas linhas fixas: o link não pula de lugar a cada ponto.
 */
.gp__detalhe {
  display: grid;
  grid-template-areas:
    'leitura abrir'
    'meta meta';
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 4px 16px;
  color: var(--tinta-2);
  font-size: 13px;
}

.gp__leitura {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  grid-area: leitura;
}

.gp__numero {
  color: var(--tinta);
  font-size: 15px;
  font-weight: 650;
}

.gp__numero small {
  color: var(--tinta-2);
  font-size: 12px;
  font-weight: 500;
}

.gp__meta {
  min-width: 0;
  grid-area: meta;
}

.gp__abrir {
  grid-area: abrir;
  color: var(--tinta);
  font-weight: 650;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.gp__nota {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 12.5px;
}
</style>
