/**
 * Onde o balão do tour fica (PJ-1R0O6T): no primeiro lado da preferência em que cabe, no sentido da
 * leitura (no árabe o fim é a esquerda), e sempre dentro da tela.
 */
import { describe, expect, it } from 'vitest'

import { posicionarBalao } from '../posicao-do-balao'

const TELA = { width: 1440, height: 900 }
const BALAO = { width: 320, height: 190 }

describe('posicionarBalao', () => {
  it('embaixo do elemento, alinhado ao começo dele, quando cabe', () => {
    const alvo = { top: 100, left: 400, width: 200, height: 40 }

    expect(posicionarBalao(alvo, BALAO, TELA, ['baixo', 'cima'])).toEqual({
      lado: 'baixo',
      top: 154,
      left: 400,
    })
  })

  it('sem espaço embaixo, vai para cima', () => {
    const alvo = { top: 800, left: 400, width: 200, height: 40 }

    expect(posicionarBalao(alvo, BALAO, TELA, ['baixo', 'cima'])).toEqual({
      lado: 'cima',
      top: 800 - 14 - 190,
      left: 400,
    })
  })

  it('o menu do lado (alto): o balão vai para fora dele, rente ao topo', () => {
    const menu = { top: 100, left: 0, width: 272, height: 640 }

    expect(posicionarBalao(menu, BALAO, TELA, ['fim', 'cima', 'baixo'])).toEqual({
      lado: 'fim',
      top: 100,
      left: 272 + 14,
    })
  })

  it('item baixo ao lado: o balão fica no meio da altura dele', () => {
    const item = { top: 740, left: 12, width: 248, height: 48 }
    const posicao = posicionarBalao(item, BALAO, TELA, ['fim'])

    expect(posicao.lado).toBe('fim')
    expect(posicao.top).toBe(740 + 24 - 95)
  })

  it('no árabe, o fim é a esquerda e o alinhamento começa pela direita', () => {
    const menu = { top: 100, left: 1168, width: 272, height: 640 }

    expect(posicionarBalao(menu, BALAO, TELA, ['fim'], true)).toEqual({
      lado: 'fim',
      top: 100,
      left: 1168 - 14 - 320,
    })

    const botao = { top: 100, left: 1000, width: 200, height: 40 }
    expect(posicionarBalao(botao, BALAO, TELA, ['baixo'], true).left).toBe(1200 - 320)
  })

  it('sem lado que caiba, o de mais espaço, empurrado para dentro da tela', () => {
    const tela = { width: 400, height: 300 }
    const alvo = { top: 20, left: 300, width: 90, height: 200 }
    const posicao = posicionarBalao(alvo, BALAO, tela, ['baixo', 'cima', 'fim', 'inicio'])

    expect(posicao.lado).toBe('inicio')
    expect(posicao.left).toBeGreaterThanOrEqual(12)
    expect(posicao.top).toBeGreaterThanOrEqual(12)
    expect(posicao.top).toBeLessThanOrEqual(tela.height - BALAO.height - 12)
  })
})
