/**
 * A geometria do gráfico de um parâmetro (PJ-SIA2RA): passos iguais do mais antigo ao mais recente,
 * a faixa do ponto mais recente que tem faixa, e o eixo que cobre valores e faixa com folga.
 */
import { describe, expect, it } from 'vitest'

import type { PontoDaSerie } from '@/service/parceiro/exames-service'

import { faixaDaSerie, graficoDaSerie } from '../grafico-da-serie'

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

describe('graficoDaSerie', () => {
  it('põe os pontos em passos iguais e a faixa atrás deles, dentro do eixo', () => {
    const g = graficoDaSerie([ponto(1.6), ponto(2.2, { data: '2026-12-17', flag: 'ACIMA' })])

    expect(g.pontos.map((p) => p.x)).toEqual([0, 100])
    expect(g.faixa).toMatchObject({ min: 0.8, max: 1.8 })
    /* O 2,2 fica acima do topo da faixa (y menor), o 1,6 dentro dela. */
    expect(g.pontos[1]!.y).toBeLessThan(g.faixa!.topo)
    expect(g.pontos[0]!.y).toBeGreaterThan(g.faixa!.topo)
    expect(g.pontos[0]!.y).toBeLessThan(g.faixa!.topo + g.faixa!.altura)
    expect(g.eixo.min).toBeLessThan(0.8)
    expect(g.eixo.max).toBeGreaterThan(2.2)
    expect(g.linha).toBe(`0,${round(g.pontos[0]!.y)} 100,${round(g.pontos[1]!.y)}`)
  })

  it('um ponto só fica no meio; sem faixa, o eixo cobre só os valores', () => {
    const g = graficoDaSerie([
      ponto(75, { faixaMin: null, faixaMax: null, flag: 'SEM_REFERENCIA' }),
    ])

    expect(g.pontos[0]!.x).toBe(50)
    expect(g.faixa).toBeNull()
    expect(g.eixo.min).toBeLessThan(75)
    expect(g.eixo.max).toBeGreaterThan(75)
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
