/**
 * A geometria do gráfico de um parâmetro (PJ-SIA2RA; refeita em 20/12/2026): o tempo proporcional,
 * os resultados do mesmo dia lado a lado com a data uma vez só, a faixa do ponto mais recente que
 * tem faixa, o eixo que cobre valores e faixa com folga, e o valor escrito só em poucos pontos.
 */
import { describe, expect, it } from 'vitest'

import type { PontoDaSerie } from '@/service/parceiro/exames-service'

import { faixaDaSerie, graficoDaSerie, PASSO_MIN, posicoesNoTempo } from '../grafico-da-serie'

function ponto(valor: number, extra: Partial<PontoDaSerie> = {}): PontoDaSerie {
  return {
    data: '2026-12-10',
    valor,
    faixaMin: 0.8,
    faixaMax: 1.8,
    flag: 'DENTRO',
    resultadoId: `r-${valor}`,
    ...extra,
  }
}

const MEDIDAS = { largura: 600, altura: 160 }
const emPx = (x: number) => (x / 100) * MEDIDAS.largura

describe('graficoDaSerie', () => {
  it('põe a faixa atrás dos pontos, dentro do eixo, e a linha passa por eles', () => {
    const g = graficoDaSerie(
      [ponto(1.6), ponto(2.2, { data: '2026-12-17', flag: 'ACIMA' })],
      MEDIDAS,
    )

    expect(g.pontos.map((p) => p.x)).toEqual([0, 100])
    expect(g.faixa).toMatchObject({ min: 0.8, max: 1.8 })
    /* O 2,2 fica acima do topo da faixa (y menor), o 1,6 dentro dela. */
    expect(g.pontos[1]!.y).toBeLessThan(g.faixa!.topo)
    expect(g.pontos[0]!.y).toBeGreaterThan(g.faixa!.topo)
    expect(g.pontos[0]!.y).toBeLessThan(g.faixa!.topo + g.faixa!.altura)
    expect(g.eixo.min).toBeLessThan(0.8)
    expect(g.eixo.max).toBeGreaterThan(2.2)
    expect(g.linha).toBe(`0,${round(g.pontos[0]!.y)} 100,${round(g.pontos[1]!.y)}`)
    /* As marcas do eixo são as pontas da faixa. */
    expect(g.marcas.map((m) => m.valor)).toEqual([1.8, 0.8])
  })

  it('o tempo é proporcional: três meses ocupam mais que três dias', () => {
    const g = graficoDaSerie(
      [
        ponto(1, { data: '2026-09-01' }),
        ponto(1.2, { data: '2026-11-30' }),
        ponto(1.4, { data: '2026-12-03' }),
      ],
      MEDIDAS,
    )
    const [a, b, c] = g.pontos.map((p) => emPx(p.x))
    expect(a).toBe(0)
    expect(c).toBe(MEDIDAS.largura)
    expect(b! - a!).toBeGreaterThan(c! - b!)
    /* Os três dias viram o passo mínimo, para cada ponto ter o seu alvo de toque. */
    expect(c! - b!).toBeCloseTo(PASSO_MIN)
  })

  it('dois resultados do mesmo dia: pontos separados, na ordem do dia, e a data uma vez só', () => {
    const g = graficoDaSerie(
      [
        ponto(2.2, { data: '2026-12-17', flag: 'ACIMA', resultadoId: 'r1' }),
        ponto(1.6, { data: '2026-12-17', resultadoId: 'r2' }),
      ],
      MEDIDAS,
    )

    const [a, b] = g.pontos
    expect(a!.x).toBeLessThan(b!.x)
    /* Um dia só: lado a lado no meio do plano, não um em cada ponta. */
    expect((a!.x + b!.x) / 2).toBeCloseTo(50)
    expect(a!.x).toBeGreaterThan(10)
    expect(b!.x).toBeLessThan(90)
    expect(g.pontos.map((p) => [p.ordemNoDia, p.doDia])).toEqual([
      [1, 2],
      [2, 2],
    ])
    expect(g.datas).toEqual([{ data: '2026-12-17', x: 50 }])
  })

  it('a ordem no dia conta só os do mesmo dia', () => {
    const g = graficoDaSerie(
      [
        ponto(1, { data: '2026-12-01' }),
        ponto(1.1, { data: '2026-12-17' }),
        ponto(1.2, { data: '2026-12-17' }),
        ponto(1.3, { data: '2026-12-17' }),
      ],
      MEDIDAS,
    )
    expect(g.pontos.map((p) => `${p.ordemNoDia}/${p.doDia}`)).toEqual(['1/1', '1/3', '2/3', '3/3'])
    /* Cada ponto do dia longe do vizinho pelo menos o passo mínimo. */
    const xs = g.pontos.map((p) => emPx(p.x))
    for (let i = 1; i < xs.length; i += 1) {
      expect(xs[i]! - xs[i - 1]!).toBeGreaterThanOrEqual(PASSO_MIN - 0.001)
    }
  })

  it('quando nem o passo mínimo cabe, os pontos vão em passos iguais', () => {
    const datas = Array.from({ length: 24 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`)
    const x = posicoesNoTempo(datas, 300)
    expect(x[0]).toBe(0)
    expect(x[23]).toBe(300)
    expect(x[1]! - x[0]!).toBeCloseTo(300 / 23)
  })

  it('as datas que encavalariam saem; a mais recente sempre fica', () => {
    const g = graficoDaSerie(
      [
        ponto(1, { data: '2026-12-01' }),
        ponto(1.1, { data: '2026-12-02' }),
        ponto(1.2, { data: '2026-12-03' }),
        ponto(1.3, { data: '2026-12-30' }),
      ],
      MEDIDAS,
    )
    const datas = g.datas.map((d) => d.data)
    expect(datas[datas.length - 1]).toBe('2026-12-30')
    expect(datas).toContain('2026-12-01')
    for (let i = 1; i < g.datas.length; i += 1) {
      expect(emPx(g.datas[i]!.x) - emPx(g.datas[i - 1]!.x)).toBeGreaterThanOrEqual(56)
    }
  })

  it('o valor vai escrito no mais recente, no maior e no menor, sem encavalar', () => {
    const faixa = { faixaMin: 58, faixaMax: 80 }
    const g = graficoDaSerie(
      [
        ponto(60, { data: '2026-06-01', ...faixa }),
        ponto(95, { data: '2026-08-01', flag: 'ACIMA', ...faixa }),
        ponto(62, { data: '2026-09-01', ...faixa }),
        ponto(55, { data: '2026-10-01', flag: 'ABAIXO', ...faixa }),
        ponto(70, { data: '2026-12-01', ...faixa }),
      ],
      MEDIDAS,
    )
    expect(g.rotulos.map((r) => r.indice).sort()).toEqual([1, 3, 4])
    /* O vale (55) leva o texto embaixo; o pico (95), em cima. */
    expect(g.rotulos.find((r) => r.indice === 3)!.lado).toBe('baixo')
    expect(g.rotulos.find((r) => r.indice === 1)!.lado).toBe('cima')
    /* O mais recente encosta na ponta: o texto cresce para dentro. */
    expect(g.rotulos.find((r) => r.indice === 4)!.ancora).toBe('fim')
  })

  it('um ponto só fica no meio, com o valor escrito; sem faixa, o eixo cobre só os valores', () => {
    const g = graficoDaSerie(
      [ponto(75, { faixaMin: null, faixaMax: null, flag: 'SEM_REFERENCIA' })],
      MEDIDAS,
    )

    expect(g.pontos[0]!.x).toBe(50)
    expect(g.faixa).toBeNull()
    expect(g.eixo.min).toBeLessThan(75)
    expect(g.eixo.max).toBeGreaterThan(75)
    expect(g.rotulos).toEqual([{ indice: 0, lado: 'cima', ancora: 'meio' }])
    expect(g.marcas).toEqual([{ valor: 75, topo: g.pontos[0]!.y }])
  })

  it('faixa estreita num eixo largo: as duas marcas se afastam até não encavalar', () => {
    const g = graficoDaSerie([ponto(400, { flag: 'CRITICO_ACIMA' }), ponto(1.2)], MEDIDAS)
    const [alta, baixa] = g.marcas
    expect(((baixa!.topo - alta!.topo) / 100) * MEDIDAS.altura).toBeGreaterThanOrEqual(13.99)
  })

  it('a faixa é a do ponto mais recente que tem faixa', () => {
    expect(
      faixaDaSerie([
        ponto(1, { faixaMin: 1, faixaMax: 2 }),
        ponto(1.5, { faixaMin: 0.5, faixaMax: 1.6 }),
        ponto(1.7, { faixaMin: null, faixaMax: null }),
      ]),
    ).toEqual({ min: 0.5, max: 1.6 })
  })

  it('valor positivo não leva o eixo abaixo de zero', () => {
    const g = graficoDaSerie([ponto(0.1, { faixaMin: 0, faixaMax: 0.2 }), ponto(0.15)])
    expect(g.eixo.min).toBe(0)
  })
})

const round = (n: number) => Math.round(n * 100) / 100
