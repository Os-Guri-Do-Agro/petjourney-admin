<script setup lang="ts">
/**
 * A curva de um parâmetro no tempo, na ficha do paciente (PJ-SIA2RA): os pontos do mais antigo ao
 * mais recente, a faixa em véu atrás da linha e, embaixo, o detalhe do ponto escolhido (o mais
 * recente ao abrir). Um parâmetro por gráfico: dois nunca dividem o eixo.
 *
 * Em HTML e numa `polyline` (`grafico-da-serie.ts` diz por quê). O ponto se escolhe com o toque ou o
 * teclado: no tablet não há "passar o mouse". A cor do ponto repete a marca do valor, que o detalhe
 * escreve com ícone e texto; a tabela escondida lê a série inteira para o leitor de tela.
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { CASAS_MAX, type SerieDoParametro } from '@/service/parceiro/exames-service'

import { graficoDaSerie, type PontoNoGrafico } from './grafico-da-serie'
import { classeDoSelo, MARCA } from './marca-do-valor'

const props = defineProps<{ serie: SerieDoParametro }>()

const { t } = useI18n()
const rotulos = useRotulosDoCadastro()

const grafico = computed(() => graficoDaSerie(props.serie.pontos))
const escolhido = ref(props.serie.pontos.length - 1)
watch(
  () => props.serie,
  (serie) => {
    escolhido.value = serie.pontos.length - 1
  },
)

const ponto = computed<PontoNoGrafico | null>(() => grafico.value.pontos[escolhido.value] ?? null)

function numero(valor: number) {
  return new Intl.NumberFormat(rotulos.intl(), {
    minimumFractionDigits: 0,
    maximumFractionDigits: Math.min(CASAS_MAX, Math.max(props.serie.casas, 0)),
  }).format(valor)
}

const unidade = computed(() => (props.serie.unidade ? ` ${props.serie.unidade}` : ''))

function dataCurta(data: string) {
  const [ano, mes, dia] = data.split('-').map(Number)
  return new Intl.DateTimeFormat(rotulos.intl(), {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(ano!, mes! - 1, dia!)))
}

function faixaDe(p: { faixaMin: number | null; faixaMax: number | null }) {
  return p.faixaMin !== null && p.faixaMax !== null
    ? t('exames.resultado.faixaDe', { min: numero(p.faixaMin), max: numero(p.faixaMax) })
    : t('exames.resultado.semReferencia')
}

function descricao(p: PontoNoGrafico) {
  return [
    rotulos.dia(p.data),
    `${numero(p.valor)}${unidade.value}`,
    p.flag ? t(`exames.flag.${p.flag}`) : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

/** A data embaixo de cada ponto quando cabem (até oito); com mais, a primeira e a última. */
const datas = computed(() => {
  const pontos = grafico.value.pontos
  return pontos
    .map((p, i) => ({ x: p.x, texto: dataCurta(p.data), i }))
    .filter((d) => pontos.length <= 8 || d.i === 0 || d.i === pontos.length - 1)
})

/** O eixo do valor diz só as pontas da faixa (ou, sem ela, o menor e o maior valor). */
const marcasDoEixo = computed(() => {
  const g = grafico.value
  if (g.faixa) {
    return [
      { valor: g.faixa.max, topo: g.faixa.topo },
      { valor: g.faixa.min, topo: g.faixa.topo + g.faixa.altura },
    ]
  }
  const valores = g.pontos.map((p) => p.valor)
  const maior = Math.max(...valores)
  const menor = Math.min(...valores)
  const topo = (v: number) => ((g.eixo.max - v) / (g.eixo.max - g.eixo.min)) * 100
  return maior === menor
    ? [{ valor: maior, topo: topo(maior) }]
    : [
        { valor: maior, topo: topo(maior) },
        { valor: menor, topo: topo(menor) },
      ]
})

function tomDoPonto(p: PontoNoGrafico) {
  return p.flag ? MARCA[p.flag].tom || 'sem' : 'sem'
}

function escolher(indice: number) {
  escolhido.value = indice
}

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
      <strong :id="`gp-${serie.codigo}`">{{ serie.nome }}</strong>
      <small v-if="serie.unidade">{{ serie.unidade }}</small>
      <span v-if="grafico.faixa" class="gp__faixa-texto">
        <span class="gp__amostra" aria-hidden="true" />
        {{
          t('exames.serie.faixa', {
            faixa: faixaDe({ faixaMin: grafico.faixa.min, faixaMax: grafico.faixa.max }),
          })
        }}
      </span>
    </header>

    <div class="gp__area">
      <ol class="gp__eixo" aria-hidden="true">
        <li
          v-for="marca in marcasDoEixo"
          :key="marca.valor"
          class="ui-num"
          :style="{ top: `${marca.topo}%` }"
        >
          {{ numero(marca.valor) }}
        </li>
      </ol>

      <div class="gp__plano" role="group" :aria-label="resumo">
        <div
          v-if="grafico.faixa"
          class="gp__banda"
          :style="{ top: `${grafico.faixa.topo}%`, height: `${grafico.faixa.altura}%` }"
          data-faixa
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
          v-for="(p, i) in grafico.pontos"
          :key="`${p.resultadoId}-${i}`"
          class="gp__ponto"
          :class="[`gp__ponto--${tomDoPonto(p)}`, { 'gp__ponto--escolhido': i === escolhido }]"
          :style="{ left: `${p.x}%`, top: `${p.y}%` }"
          role="button"
          tabindex="0"
          :aria-pressed="i === escolhido"
          :aria-label="descricao(p)"
          data-ponto
          @click="escolher(i)"
          @keydown.enter.prevent="escolher(i)"
          @keydown.space.prevent="escolher(i)"
        />
      </div>

      <ol class="gp__datas" aria-hidden="true">
        <li v-for="d in datas" :key="d.i" class="ui-num" :style="{ left: `${d.x}%` }">
          {{ d.texto }}
        </li>
      </ol>
    </div>

    <p v-if="ponto" class="gp__detalhe" aria-live="polite" data-detalhe>
      <span class="gp__quando">{{ rotulos.dia(ponto.data) }}</span>
      <strong class="ui-num"
        >{{ numero(ponto.valor) }}<small>{{ unidade }}</small></strong
      >
      <span v-if="ponto.flag" class="ui-selo" :class="classeDoSelo(MARCA[ponto.flag])">
        <i :class="MARCA[ponto.flag].icone" aria-hidden="true" />
        {{ t(`exames.flag.${ponto.flag}`) }}
      </span>
      <span v-if="ponto.faixaMin !== null && ponto.faixaMax !== null" class="gp__faixa-do-ponto">{{
        t('exames.serie.faixa', { faixa: faixaDe(ponto) })
      }}</span>
      <RouterLink :to="`/clinica/resultados/${ponto.resultadoId}`" class="gp__abrir">{{
        t('exames.serie.abrir')
      }}</RouterLink>
    </p>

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
          <tr v-for="(p, i) in serie.pontos" :key="`${p.resultadoId}-${i}`">
            <th scope="row">{{ rotulos.dia(p.data) }}</th>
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
  display: grid;
  gap: 10px;
  min-width: 0;
}

.gp__cabeca {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 8px;
}

.gp__cabeca strong {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 650;
}

.gp__cabeca small {
  color: var(--tinta-2);
  font-size: 12.5px;
}

.gp__faixa-texto {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-inline-start: auto;
  color: var(--tinta-2);
  font-size: 12.5px;
}

.gp__amostra {
  width: 14px;
  height: 10px;
  border-radius: 3px;
  background: color-mix(in oklab, var(--salvia) 35%, transparent);
}

/* A área: o eixo do valor à esquerda, o plano no meio, as datas embaixo. */
.gp__area {
  position: relative;
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr);
  grid-template-rows: 150px 22px;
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

.gp__eixo li {
  position: absolute;
  inset-inline-end: 0;
  transform: translateY(-50%);
  white-space: nowrap;
}

.gp__datas {
  grid-column: 2;
  margin-inline: 12px;
}

.gp__datas li {
  position: absolute;
  top: 6px;
  transform: translateX(-50%);
  white-space: nowrap;
}

/* Os pontos param a 12 px das bordas, para o círculo não sair do plano. */
.gp__plano {
  position: relative;
  margin-inline: 12px;
  border-bottom: 1px solid var(--linha-suave);
}

.gp__banda {
  position: absolute;
  inset-inline: -12px;
  border-block: 1px dashed color-mix(in oklab, var(--salvia) 70%, transparent);
  background: color-mix(in oklab, var(--salvia) 22%, transparent);
}

.gp__linha {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}

.gp__linha polyline {
  fill: none;
  stroke: var(--musgo);
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 2;
}

/* O círculo de 12 px com o alvo de toque de 32 px em volta. */
.gp__ponto {
  position: absolute;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  cursor: pointer;
  transform: translate(-50%, -50%);
}

.gp__ponto::after {
  position: absolute;
  inset: 10px;
  border: 2px solid var(--superficie);
  border-radius: 50%;
  background: var(--musgo);
  content: '';
  transition: inset 150ms ease-out;
}

.gp__ponto--atencao::after {
  background: var(--atencao);
}

.gp__ponto--risco::after {
  background: var(--risco);
}

.gp__ponto--sem::after {
  border-color: var(--musgo);
  background: var(--superficie);
}

.gp__ponto--escolhido::after {
  inset: 8px;
  box-shadow: 0 0 0 3px color-mix(in oklab, var(--musgo) 30%, transparent);
}

.gp__ponto:focus-visible {
  outline: 2px solid var(--anel-foco);
  outline-offset: -4px;
}

@media (prefers-reduced-motion: reduce) {
  .gp__ponto::after {
    transition: none;
  }
}

.gp__detalhe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 13px;
}

.gp__detalhe strong {
  color: var(--tinta);
  font-size: 15px;
  font-weight: 650;
}

.gp__detalhe strong small {
  color: var(--tinta-2);
  font-size: 12px;
  font-weight: 500;
}

.gp__abrir {
  margin-inline-start: auto;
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
