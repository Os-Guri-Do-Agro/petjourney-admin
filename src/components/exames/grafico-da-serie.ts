/**
 * A geometria do gráfico de um parâmetro na ficha (PJ-SIA2RA), em porcentagem da área: a tela desenha
 * em HTML e numa `polyline` que estica com a área (o Apex deste portal perde as funções das opções, e
 * o número sairia sem a vírgula do idioma).
 *
 * - Um parâmetro por gráfico: dois parâmetros nunca dividem o mesmo eixo.
 * - Os pontos vão em passos iguais, do mais antigo ao mais recente, cada um com a data embaixo: dois
 *   resultados do mesmo dia continuam dois pontos.
 * - A faixa é a do ponto mais recente que tem faixa (a do laboratório, quando digitada, ou a nossa);
 *   a de cada ponto aparece no detalhe dele.
 * - O eixo do valor cobre os valores e a faixa, com folga de um oitavo em cima e embaixo (nunca abaixo
 *   de zero quando tudo é positivo).
 */
import type { PontoDaSerie } from '@/service/parceiro/exames-service'

export type PontoNoGrafico = PontoDaSerie & { x: number; y: number }

export type GraficoDaSerie = {
  pontos: PontoNoGrafico[]
  /** `topo` e `altura` em porcentagem da área; nulo sem faixa. */
  faixa: { min: number; max: number; topo: number; altura: number } | null
  /** Os pontos da linha no `viewBox` 0 0 100 100. */
  linha: string
  eixo: { min: number; max: number }
}

const FOLGA = 1 / 8

export function faixaDaSerie(pontos: readonly PontoDaSerie[]) {
  for (let i = pontos.length - 1; i >= 0; i -= 1) {
    const ponto = pontos[i]!
    if (ponto.faixaMin !== null && ponto.faixaMax !== null) {
      return { min: ponto.faixaMin, max: ponto.faixaMax }
    }
  }
  return null
}

export function graficoDaSerie(pontos: readonly PontoDaSerie[]): GraficoDaSerie {
  const faixa = faixaDaSerie(pontos)
  const numeros = [...pontos.map((p) => p.valor), ...(faixa ? [faixa.min, faixa.max] : [])]
  let menor = numeros.length ? Math.min(...numeros) : 0
  let maior = numeros.length ? Math.max(...numeros) : 1
  if (menor === maior) {
    const meio = Math.max(Math.abs(menor) * 0.1, 1)
    menor -= meio
    maior += meio
  }
  const folga = (maior - menor) * FOLGA
  const min = menor >= 0 ? Math.max(0, menor - folga) : menor - folga
  const max = maior + folga

  const y = (valor: number) => ((max - valor) / (max - min)) * 100
  const x = (indice: number) => (pontos.length === 1 ? 50 : (indice / (pontos.length - 1)) * 100)

  const noGrafico = pontos.map((ponto, indice) => ({ ...ponto, x: x(indice), y: y(ponto.valor) }))

  return {
    pontos: noGrafico,
    faixa: faixa
      ? { ...faixa, topo: y(faixa.max), altura: Math.max(y(faixa.min) - y(faixa.max), 0.5) }
      : null,
    linha: noGrafico.map((p) => `${round(p.x)},${round(p.y)}`).join(' '),
    eixo: { min, max },
  }
}

const round = (n: number) => Math.round(n * 100) / 100
