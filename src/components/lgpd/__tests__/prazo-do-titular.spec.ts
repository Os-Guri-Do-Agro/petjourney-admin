import { describe, expect, it } from 'vitest'

import {
  diasCorridosEntre,
  momentoDoPrazo,
  prazoDoPedido,
  vencimentoDoPedido,
} from '../prazo-do-titular'

describe('prazo do pedido do titular (PJ-43IFYL)', () => {
  it('vence 15 dias corridos depois do pedido, virando o mês e o ano', () => {
    expect(vencimentoDoPedido('2026-12-15')).toBe('2026-12-30')
    expect(vencimentoDoPedido('2026-12-20')).toBe('2027-01-04')
    expect(vencimentoDoPedido('2027-02-20')).toBe('2027-03-07')
  })

  it('os momentos batem com os da API: 3 dias antes, no dia e depois', () => {
    expect(momentoDoPrazo('2026-12-15', '2026-12-30')).toBe('NENHUM')
    expect(momentoDoPrazo('2026-12-26', '2026-12-30')).toBe('NENHUM')
    expect(momentoDoPrazo('2026-12-27', '2026-12-30')).toBe('PERTO')
    expect(momentoDoPrazo('2026-12-30', '2026-12-30')).toBe('NO_DIA')
    expect(momentoDoPrazo('2026-12-31', '2026-12-30')).toBe('VENCIDO')
  })

  it('conta os dias pelo calendário, sem hora nem horário de verão', () => {
    expect(diasCorridosEntre('2026-12-15', '2026-12-30')).toBe(15)
    expect(diasCorridosEntre('2026-12-30', '2026-12-28')).toBe(-2)
    expect(diasCorridosEntre('2026-10-31', '2026-11-02')).toBe(2)
  })

  it('o vencido da API manda nos dois sentidos', () => {
    /* A API já venceu, o relógio de quem olha ainda está no dia: vencido. */
    expect(prazoDoPedido({ venceEm: '2026-12-15', vencido: true }, '2026-12-15')).toEqual({
      momento: 'VENCIDO',
      dias: -1,
    })
    /* O relógio de quem olha já virou, a API ainda não: no máximo o dia. */
    expect(prazoDoPedido({ venceEm: '2026-12-15', vencido: false }, '2026-12-16')).toEqual({
      momento: 'NO_DIA',
      dias: 0,
    })
    expect(prazoDoPedido({ venceEm: '2026-12-10', vencido: true }, '2026-12-15')).toEqual({
      momento: 'VENCIDO',
      dias: -5,
    })
    expect(prazoDoPedido({ venceEm: '2026-12-17', vencido: false }, '2026-12-15')).toEqual({
      momento: 'PERTO',
      dias: 2,
    })
  })
})
