import { describe, expect, it } from 'vitest'

import { autorizacoesDaFicha, type AutorizacaoDaFicha } from '../ficha-da-entrada'

function autorizacao(parcial: Partial<AutorizacaoDaFicha>): AutorizacaoDaFicha {
  return {
    kind: 'BANHO',
    concedida: true,
    limiteCentavos: null,
    registradaEm: '2026-12-09T21:28:00-03:00',
    ...parcial,
  }
}

describe('as autorizações da ficha da entrada (item 13.1)', () => {
  it('reparte em sim e não, na ordem do check-in', () => {
    const { sim, nao } = autorizacoesDaFicha([
      autorizacao({ kind: 'TRANSPORTE', concedida: false }),
      autorizacao({ kind: 'ATENDIMENTO_VETERINARIO', limiteCentavos: 50_000 }),
      autorizacao({ kind: 'BANHO' }),
      autorizacao({ kind: 'FOTO_EM_REDE_SOCIAL', concedida: false }),
    ])
    expect(sim.map((a) => a.kind)).toEqual(['BANHO', 'ATENDIMENTO_VETERINARIO'])
    expect(nao.map((a) => a.kind)).toEqual(['FOTO_EM_REDE_SOCIAL', 'TRANSPORTE'])
    expect(sim[1]!.limiteCentavos).toBe(50_000)
  })

  it('a mesma autorização gravada duas vezes vale a mais nova', () => {
    const { sim, nao } = autorizacoesDaFicha([
      autorizacao({ kind: 'BANHO', concedida: true, registradaEm: '2026-12-09T21:28:00-03:00' }),
      autorizacao({ kind: 'BANHO', concedida: false, registradaEm: '2026-12-10T08:00:00-03:00' }),
    ])
    expect(sim).toEqual([])
    expect(nao.map((a) => a.concedida)).toEqual([false])
  })

  it('sem autorização, as duas listas vazias', () => {
    expect(autorizacoesDaFicha([])).toEqual({ sim: [], nao: [] })
  })
})
