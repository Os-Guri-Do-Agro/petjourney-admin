<script setup lang="ts">
/**
 * O gráfico do fluxo de caixa (PJ-WYK9CU), em SVG desenhado aqui (o Apex deste portal perde as
 * funções das opções). Dois painéis no mesmo eixo de tempo, cada um com a sua escala (nunca dois
 * eixos no mesmo painel):
 *
 * - em cima, o saldo projetado ao fim de cada faixa: linha cheia no que já passou, tracejada no que
 *   é projeção; abaixo de zero, a área ganha o tom de risco;
 * - embaixo, entradas para cima e saídas para baixo da linha do zero. O realizado fica junto da
 *   linha; o previsto, num tom mais claro, por cima dele.
 *
 * A cor não carrega sozinha: entrada e saída se separam pela direção, realizado e previsto pela
 * marca de hoje, e a tabela "Faixa a faixa" tem todos os valores. Passar o mouse (ou as setas,
 * com o gráfico em foco) mostra a faixa inteira.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { tempoDaFaixa } from '@/components/financeiro/fluxo'
import { useDinheiro } from '@/components/financeiro/regras-do-financeiro'
import type { FaixaDoFluxo } from '@/service/parceiro/financeiro-relatorios-service'

const props = defineProps<{
  faixas: FaixaDoFluxo[]
  /** O rótulo curto de cada faixa (eixo) e o longo (dica), na ordem das faixas. */
  rotulos: string[]
  rotulosLongos: string[]
  hoje: string
  /** Quando a previsão acaba antes do fim do período, a marca "Previsão até". */
  previstoAte: string | null
  rotuloDoPrevistoAte: string
}>()

const { t } = useI18n()
const { reais, intl } = useDinheiro()

/* ------------------------------------------------------------------------------ medidas */

const caixa = ref<HTMLElement | null>(null)
const largura = ref(800)
let observador: ResizeObserver | null = null

onMounted(() => {
  const el = caixa.value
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

const ESQUERDA = 76
const DIREITA = 12
const TOPO = 22
const ALTURA_SALDO = 132
const VAO = 34
const ALTURA_MOVIMENTO = 120
const EIXO = 28

const topoMovimento = TOPO + ALTURA_SALDO + VAO
const altura = topoMovimento + ALTURA_MOVIMENTO + EIXO

const areaUtil = computed(() => Math.max(largura.value - ESQUERDA - DIREITA, 120))
const banda = computed(() => areaUtil.value / Math.max(props.faixas.length, 1))
const larguraDaBarra = computed(() => Math.max(Math.min(24, banda.value * 0.62), 2))

function centro(i: number) {
  return ESQUERDA + banda.value * (i + 0.5)
}

/* ------------------------------------------------------------------------------ escalas */

/** Três marcas redondas que cobrem os valores (zero sempre entra). */
function escala(min: number, max: number) {
  const baixo = Math.min(min, 0)
  const alto = Math.max(max, 0)
  const amplitude = alto - baixo || 100_00
  const passoBruto = amplitude / 3
  const potencia = 10 ** Math.floor(Math.log10(passoBruto))
  const passo =
    [1, 2, 2.5, 5, 10].map((m) => m * potencia).find((p) => p >= passoBruto) ?? potencia * 10
  const inicio = Math.floor(baixo / passo) * passo
  const fim = Math.ceil(alto / passo) * passo || passo
  const marcas: number[] = []
  for (let v = inicio; v <= fim + passo / 2; v += passo) marcas.push(Math.round(v))
  return { inicio, fim, marcas }
}

const escalaDoSaldo = computed(() => {
  const valores = props.faixas.map((f) => f.saldoProjetadoCentavos)
  return escala(Math.min(...valores, 0), Math.max(...valores, 0))
})

const escalaDoMovimento = computed(() => {
  const entradas = props.faixas.map(
    (f) => f.realizado.entradasCentavos + f.previsto.entradasCentavos,
  )
  const saidas = props.faixas.map((f) => f.realizado.saidasCentavos + f.previsto.saidasCentavos)
  return escala(-Math.max(...saidas, 0), Math.max(...entradas, 0))
})

function ySaldo(v: number) {
  const { inicio, fim } = escalaDoSaldo.value
  return TOPO + ALTURA_SALDO - ((v - inicio) / (fim - inicio)) * ALTURA_SALDO
}

function yMovimento(v: number) {
  const { inicio, fim } = escalaDoMovimento.value
  return topoMovimento + ALTURA_MOVIMENTO - ((v - inicio) / (fim - inicio)) * ALTURA_MOVIMENTO
}

const compacto = computed(
  () =>
    new Intl.NumberFormat(intl() ?? undefined, {
      style: 'currency',
      currency: 'BRL',
      notation: 'compact',
      maximumFractionDigits: 1,
    }),
)

function rotuloDoEixo(centavos: number) {
  return Math.abs(centavos) < 1000_00
    ? reais(centavos).replace(/,00$/, '')
    : compacto.value.format(centavos / 100)
}

/* ------------------------------------------------------------------------- saldo (linha) */

const pontos = computed(() =>
  props.faixas.map((f, i) => ({
    x: centro(i),
    y: ySaldo(f.saldoProjetadoCentavos),
    tempo: tempoDaFaixa(f, props.hoje),
  })),
)

function caminho(lista: { x: number; y: number }[]) {
  return lista.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
}

/** Até a faixa de hoje (inclusive), a linha é o que já passou; dali em diante, projeção. */
const indiceDeHoje = computed(() =>
  props.faixas.findIndex((f) => tempoDaFaixa(f, props.hoje) !== 'passado'),
)

const linhaPassada = computed(() => {
  const ate = indiceDeHoje.value === -1 ? pontos.value.length : indiceDeHoje.value + 1
  return ate > 0 ? caminho(pontos.value.slice(0, ate)) : ''
})

const linhaProjetada = computed(() => {
  const de = indiceDeHoje.value
  return de === -1 ? '' : caminho(pontos.value.slice(Math.max(de, 0)))
})

const area = computed(() => {
  if (!pontos.value.length) return ''
  const zero = ySaldo(0).toFixed(1)
  const primeiro = pontos.value[0]!
  const ultimo = pontos.value[pontos.value.length - 1]!
  return `${caminho(pontos.value)} L${ultimo.x.toFixed(1)},${zero} L${primeiro.x.toFixed(1)},${zero} Z`
})

const temNegativo = computed(() => props.faixas.some((f) => f.saldoProjetadoCentavos < 0))

/* --------------------------------------------------------------------- movimento (barras) */

type Barra = { x: number; y: number; altura: number; classe: string }

const pxPorCentavo = computed(() => {
  const { inicio, fim } = escalaDoMovimento.value
  return ALTURA_MOVIMENTO / (fim - inicio)
})

/**
 * Para cima, as entradas; para baixo, as saídas. O realizado fica junto do zero e o previsto
 * continua a barra depois de um vão de 2 px.
 */
const barras = computed<Barra[]>(() => {
  const zero = yMovimento(0)
  const meia = larguraDaBarra.value / 2
  const lista: Barra[] = []
  props.faixas.forEach((f, i) => {
    const x = centro(i) - meia
    let topo = zero
    for (const [valor, classe] of [
      [f.realizado.entradasCentavos, 'gdf__barra--entrada'],
      [f.previsto.entradasCentavos, 'gdf__barra--entrada-prevista'],
    ] as const) {
      if (valor <= 0) continue
      const h = Math.max(valor * pxPorCentavo.value, 1)
      const y = topo - (topo === zero ? 0 : 2) - h
      lista.push({ x, y, altura: h, classe })
      topo = y
    }
    let fundo = zero
    for (const [valor, classe] of [
      [f.realizado.saidasCentavos, 'gdf__barra--saida'],
      [f.previsto.saidasCentavos, 'gdf__barra--saida-prevista'],
    ] as const) {
      if (valor <= 0) continue
      const h = Math.max(valor * pxPorCentavo.value, 1)
      const y = fundo + (fundo === zero ? 0 : 2)
      lista.push({ x, y, altura: h, classe })
      fundo = y + h
    }
  })
  return lista
})

/* -------------------------------------------------------------------------- eixo do tempo */

const quaisRotulos = computed(() => {
  const n = props.faixas.length
  const cabem = Math.max(Math.floor(areaUtil.value / 64), 1)
  const passo = Math.max(Math.ceil(n / cabem), 1)
  return new Set(Array.from({ length: n }, (_, i) => i).filter((i) => i % passo === 0))
})

/* -------------------------------------------------------------------------------- marcas */

const xDeHoje = computed(() => {
  const i = props.faixas.findIndex((f) => tempoDaFaixa(f, props.hoje) === 'hoje')
  return i === -1 ? null : centro(i)
})

const xDaPrevisao = computed(() => {
  if (!props.previstoAte) return null
  const i = props.faixas.findIndex(
    (f) => f.inicio <= props.previstoAte! && props.previstoAte! <= f.fim,
  )
  if (i === -1 || i === props.faixas.length - 1) return null
  return ESQUERDA + banda.value * (i + 1)
})

/* ------------------------------------------------------------------------- a faixa à vista */

const ativa = ref<number | null>(null)

function mover(passo: number) {
  const n = props.faixas.length
  if (!n) return
  const atual = ativa.value ?? (passo > 0 ? -1 : n)
  ativa.value = Math.min(Math.max(atual + passo, 0), n - 1)
}

const dica = computed(() => {
  const i = ativa.value
  if (i === null) return null
  const f = props.faixas[i]
  if (!f) return null
  const x = centro(i)
  return {
    rotulo: props.rotulosLongos[i] ?? '',
    faixa: f,
    esquerda: x > largura.value * 0.6,
    x,
  }
})
</script>

<template>
  <div
    ref="caixa"
    class="gdf"
    tabindex="0"
    role="group"
    :aria-label="t('financeiro.fluxo.grafico.rotulo')"
    data-grafico-do-fluxo
    @keydown.right.prevent="mover(1)"
    @keydown.left.prevent="mover(-1)"
    @keydown.home.prevent="ativa = 0"
    @keydown.end.prevent="ativa = faixas.length - 1"
    @blur="ativa = null"
    @pointerleave="ativa = null"
  >
    <svg
      class="gdf__svg"
      :width="largura"
      :height="altura"
      :viewBox="`0 0 ${largura} ${altura}`"
      aria-hidden="true"
    >
      <!-- painel do saldo -->
      <text class="gdf__titulo" :x="ESQUERDA" :y="12">
        {{ t('financeiro.fluxo.grafico.saldo') }}
      </text>
      <g v-for="m in escalaDoSaldo.marcas" :key="`s${m}`">
        <line
          class="gdf__grade"
          :class="{ 'gdf__grade--zero': m === 0 }"
          :x1="ESQUERDA"
          :x2="largura - DIREITA"
          :y1="ySaldo(m)"
          :y2="ySaldo(m)"
        />
        <text class="gdf__valor-do-eixo" :x="ESQUERDA - 8" :y="ySaldo(m) + 4">
          {{ rotuloDoEixo(m) }}
        </text>
      </g>
      <defs>
        <clipPath id="gdf-acima">
          <rect :x="0" :y="0" :width="largura" :height="Math.max(ySaldo(0), 0)" />
        </clipPath>
        <clipPath id="gdf-abaixo">
          <rect :x="0" :y="ySaldo(0)" :width="largura" :height="altura" />
        </clipPath>
      </defs>
      <path class="gdf__area" :d="area" clip-path="url(#gdf-acima)" />
      <path
        v-if="temNegativo"
        class="gdf__area gdf__area--negativa"
        :d="area"
        clip-path="url(#gdf-abaixo)"
      />
      <path v-if="linhaPassada" class="gdf__linha" :d="linhaPassada" />
      <path v-if="linhaProjetada" class="gdf__linha gdf__linha--projetada" :d="linhaProjetada" />

      <!-- painel das entradas e saídas -->
      <text class="gdf__titulo" :x="ESQUERDA" :y="topoMovimento - 12">
        {{ t('financeiro.fluxo.grafico.movimento') }}
      </text>
      <g v-for="m in escalaDoMovimento.marcas" :key="`m${m}`">
        <line
          class="gdf__grade"
          :class="{ 'gdf__grade--zero': m === 0 }"
          :x1="ESQUERDA"
          :x2="largura - DIREITA"
          :y1="yMovimento(m)"
          :y2="yMovimento(m)"
        />
        <text class="gdf__valor-do-eixo" :x="ESQUERDA - 8" :y="yMovimento(m) + 4">
          {{ rotuloDoEixo(Math.abs(m)) }}
        </text>
      </g>
      <rect
        v-for="(b, i) in barras"
        :key="`b${i}`"
        class="gdf__barra"
        :class="b.classe"
        :x="b.x"
        :y="b.y"
        :width="larguraDaBarra"
        :height="b.altura"
        :rx="Math.min(3, larguraDaBarra / 2)"
      />

      <!-- eixo do tempo -->
      <template v-for="(rotulo, i) in rotulos" :key="`x${i}`">
        <text
          v-if="quaisRotulos.has(i)"
          class="gdf__rotulo-do-tempo"
          :x="centro(i)"
          :y="topoMovimento + ALTURA_MOVIMENTO + 18"
        >
          {{ rotulo }}
        </text>
      </template>

      <!-- hoje e a previsão -->
      <g v-if="xDeHoje !== null" class="gdf__marca">
        <line :x1="xDeHoje" :x2="xDeHoje" :y1="TOPO - 4" :y2="topoMovimento + ALTURA_MOVIMENTO" />
        <text :x="xDeHoje + 4" :y="TOPO + 6">{{ t('financeiro.fluxo.grafico.hoje') }}</text>
      </g>
      <g v-if="xDaPrevisao !== null" class="gdf__marca gdf__marca--previsao" data-marca-da-previsao>
        <line
          :x1="xDaPrevisao"
          :x2="xDaPrevisao"
          :y1="TOPO - 4"
          :y2="topoMovimento + ALTURA_MOVIMENTO"
        />
        <text :x="xDaPrevisao - 4" :y="TOPO + 6" text-anchor="end">{{ rotuloDoPrevistoAte }}</text>
      </g>

      <!-- a faixa à vista -->
      <line
        v-if="dica"
        class="gdf__cursor"
        :x1="dica.x"
        :x2="dica.x"
        :y1="TOPO"
        :y2="topoMovimento + ALTURA_MOVIMENTO"
      />
      <circle
        v-if="dica"
        class="gdf__ponto"
        :cx="dica.x"
        :cy="ySaldo(dica.faixa.saldoProjetadoCentavos)"
        r="4.5"
      />
      <rect
        v-for="(f, i) in faixas"
        :key="`h${f.inicio}`"
        class="gdf__alvo"
        :x="ESQUERDA + banda * i"
        :y="0"
        :width="banda"
        :height="topoMovimento + ALTURA_MOVIMENTO"
        @pointerenter="ativa = i"
        @pointermove="ativa = i"
      />
    </svg>

    <div
      v-if="dica"
      class="gdf__dica"
      :class="{ 'gdf__dica--esquerda': dica.esquerda }"
      :style="{ left: `${dica.x}px` }"
      role="status"
      data-dica-do-fluxo
    >
      <p class="gdf__dica-titulo">{{ dica.rotulo }}</p>
      <dl>
        <div>
          <dt>
            <i class="gdf__chave gdf__chave--saldo" aria-hidden="true" />{{
              t('financeiro.fluxo.grafico.saldoAoFim')
            }}
          </dt>
          <dd class="ui-num">{{ reais(dica.faixa.saldoProjetadoCentavos) }}</dd>
        </div>
        <div>
          <dt>
            <i class="gdf__chave gdf__chave--entrada" aria-hidden="true" />{{
              t('financeiro.fluxo.colunas.entrou')
            }}
          </dt>
          <dd class="ui-num">{{ reais(dica.faixa.realizado.entradasCentavos) }}</dd>
        </div>
        <div>
          <dt>
            <i class="gdf__chave gdf__chave--saida" aria-hidden="true" />{{
              t('financeiro.fluxo.colunas.saiu')
            }}
          </dt>
          <dd class="ui-num">{{ reais(dica.faixa.realizado.saidasCentavos) }}</dd>
        </div>
        <div v-if="dica.faixa.previsto.entradasCentavos || dica.faixa.previsto.saidasCentavos">
          <dt>
            <i class="gdf__chave gdf__chave--entrada-prevista" aria-hidden="true" />{{
              t('financeiro.fluxo.colunas.aEntrar')
            }}
          </dt>
          <dd class="ui-num">{{ reais(dica.faixa.previsto.entradasCentavos) }}</dd>
        </div>
        <div v-if="dica.faixa.previsto.entradasCentavos || dica.faixa.previsto.saidasCentavos">
          <dt>
            <i class="gdf__chave gdf__chave--saida-prevista" aria-hidden="true" />{{
              t('financeiro.fluxo.colunas.aSair')
            }}
          </dt>
          <dd class="ui-num">{{ reais(dica.faixa.previsto.saidasCentavos) }}</dd>
        </div>
      </dl>
    </div>
  </div>
</template>

<style scoped>
.gdf {
  --gdf-entrada: var(--pets, #93c9b8);
  --gdf-saida: var(--dado-barro, #d6b7a3);
  --gdf-fundo: var(--app-fundo, var(--superficie, #fff));
  --gdf-entrada-prevista: color-mix(in oklab, var(--gdf-entrada) 42%, var(--gdf-fundo));
  --gdf-saida-prevista: color-mix(in oklab, var(--gdf-saida) 42%, var(--gdf-fundo));
  --gdf-saldo: var(--tinta, #1d3557);

  position: relative;
  border-radius: 0.75rem;
  outline: none;
}

.gdf:focus-visible {
  box-shadow: 0 0 0 2px var(--pj-foco, var(--tinta));
}

.gdf__svg {
  display: block;
  overflow: visible;
}

.gdf__titulo {
  fill: var(--tinta-2);
  font-size: 0.75rem;
  font-weight: 600;
}

.gdf__grade {
  stroke: var(--linha);
  stroke-width: 1;
  shape-rendering: crispEdges;
}

.gdf__grade--zero {
  stroke: var(--tinta-2);
  opacity: 0.55;
}

.gdf__valor-do-eixo {
  fill: var(--tinta-2);
  font-size: 0.6875rem;
  font-variant-numeric: tabular-nums;
  text-anchor: end;
}

.gdf__rotulo-do-tempo {
  fill: var(--tinta-2);
  font-size: 0.6875rem;
  text-anchor: middle;
}

.gdf__area {
  fill: color-mix(in oklab, var(--gdf-saldo) 6%, transparent);
}

.gdf__area--negativa {
  fill: color-mix(in oklab, var(--risco, #ee9f97) 35%, transparent);
}

.gdf__linha {
  fill: none;
  stroke: var(--gdf-saldo);
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;
}

.gdf__linha--projetada {
  stroke-dasharray: 5 4;
}

.gdf__barra--entrada {
  fill: var(--gdf-entrada);
}

.gdf__barra--entrada-prevista {
  fill: var(--gdf-entrada-prevista);
}

.gdf__barra--saida {
  fill: var(--gdf-saida);
}

.gdf__barra--saida-prevista {
  fill: var(--gdf-saida-prevista);
}

.gdf__marca line {
  stroke: var(--tinta-2);
  stroke-width: 1;
  opacity: 0.7;
}

.gdf__marca text {
  fill: var(--tinta-2);
  font-size: 0.6875rem;
  font-weight: 600;
}

.gdf__marca--previsao line {
  stroke: var(--atencao-tinta, #905204);
}

.gdf__marca--previsao text {
  fill: var(--atencao-tinta, #905204);
}

.gdf__cursor {
  stroke: var(--tinta-2);
  stroke-width: 1;
}

.gdf__ponto {
  fill: var(--gdf-saldo);
  stroke: var(--gdf-fundo);
  stroke-width: 2;
}

.gdf__alvo {
  fill: transparent;
}

.gdf__dica {
  position: absolute;
  top: 0.25rem;
  z-index: 2;
  min-width: 13rem;
  padding: 0.6rem 0.75rem;
  border: 1px solid var(--linha);
  border-radius: 0.75rem;
  background: var(--superficie);
  box-shadow: 0 6px 18px rgb(0 0 0 / 12%);
  transform: translateX(12px);
  pointer-events: none;
}

.gdf__dica--esquerda {
  transform: translateX(calc(-100% - 12px));
}

.gdf__dica-titulo {
  margin: 0 0 0.35rem;
  color: var(--tinta);
  font-size: 0.8125rem;
  font-weight: 600;
}

.gdf__dica dl {
  display: grid;
  gap: 0.2rem;
  margin: 0;
}

.gdf__dica dl > div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 1rem;
}

.gdf__dica dt {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  color: var(--tinta-2);
  font-size: 0.75rem;
}

.gdf__dica dd {
  margin: 0;
  color: var(--tinta);
  font-size: 0.8125rem;
  font-weight: 600;
}

.gdf__chave {
  display: inline-block;
  width: 0.75rem;
  height: 0.25rem;
  border-radius: 2px;
}

.gdf__chave--saldo {
  height: 2px;
  background: var(--gdf-saldo);
}

.gdf__chave--entrada {
  background: var(--gdf-entrada);
}

.gdf__chave--saida {
  background: var(--gdf-saida);
}

.gdf__chave--entrada-prevista {
  background: var(--gdf-entrada-prevista);
}

.gdf__chave--saida-prevista {
  background: var(--gdf-saida-prevista);
}
</style>
