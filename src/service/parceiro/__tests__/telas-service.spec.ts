import { describe, expect, it } from 'vitest'

import { dadosDaParte, usoDaParte } from '@/service/parceiro/telas-service'

describe('usoDaParte (o que o pedaço da tela faz com a parte)', () => {
  it('com a parte, mostra os dados e não pede nada', () => {
    expect(usoDaParte({ ok: true, dados: { itens: [1] } })).toEqual({
      dados: { itens: [1] },
      naoLiberado: false,
      pedirARota: false,
    })
  })

  it('cortada, mostra o que veio e pede a rota de sempre do começo', () => {
    expect(usoDaParte({ ok: true, dados: { itens: [1] }, truncado: true })).toEqual({
      dados: { itens: [1] },
      naoLiberado: false,
      pedirARota: true,
    })
  })

  it('NAO_LIBERADO é um estado: sem dados e sem pedir de novo', () => {
    expect(usoDaParte({ ok: false, motivo: 'NAO_LIBERADO' })).toEqual({
      dados: null,
      naoLiberado: true,
      pedirARota: false,
    })
  })

  it('falhou, passou do tempo ou ocupado: a rota de sempre', () => {
    for (const motivo of ['FALHOU', 'TEMPO_ESGOTADO', 'OCUPADO'] as const) {
      expect(usoDaParte({ ok: false, motivo })).toEqual({
        dados: null,
        naoLiberado: false,
        pedirARota: true,
      })
    }
  })

  it('sem a parte (a tela não veio), o pedaço lê sozinho', () => {
    expect(usoDaParte(undefined)).toEqual({ dados: null, naoLiberado: false, pedirARota: true })
    expect(usoDaParte(null)).toEqual({ dados: null, naoLiberado: false, pedirARota: true })
  })
})

describe('dadosDaParte', () => {
  it('os dados só com ok', () => {
    expect(dadosDaParte({ ok: true, dados: 3 })).toBe(3)
    expect(dadosDaParte({ ok: false, motivo: 'FALHOU' })).toBeNull()
    expect(dadosDaParte(undefined)).toBeNull()
  })
})
