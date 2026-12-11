import { describe, expect, it } from 'vitest'

import { datasDoPeriodo, horasDoDiaServem } from '../periodo-da-reserva'

const dia = (ano: number, mes: number, d: number) => new Date(ano, mes - 1, d)
const politica = { horarioDeEntrada: '08:00', horarioDeSaida: '12:00' }

describe('datasDoPeriodo (um toque no calendário já é período, 10/12/2026)', () => {
  it('sem a entrada, não há período', () => {
    expect(datasDoPeriodo(null, 'MESMO_DIA')).toBeNull()
    expect(datasDoPeriodo([], 'DIA_SEGUINTE')).toBeNull()
  })

  it('na reserva, um toque é a reserva de um dia: entra e sai no mesmo dia, com 1 diária', () => {
    expect(datasDoPeriodo([dia(2027, 1, 14)], 'MESMO_DIA')).toEqual({
      entrada: '2027-01-14',
      saida: '2027-01-14',
      umToque: true,
      diarias: 1,
    })
  })

  it('na espera, um toque é uma noite: a saída fica no dia seguinte, virando o mês', () => {
    expect(datasDoPeriodo([dia(2027, 1, 31)], 'DIA_SEGUINTE')).toEqual({
      entrada: '2027-01-31',
      saida: '2027-02-01',
      umToque: true,
      diarias: 1,
    })
  })

  it('com os dois toques, vale o intervalo escolhido e as meias-noites dele', () => {
    expect(datasDoPeriodo([dia(2027, 1, 14), dia(2027, 1, 17)], 'MESMO_DIA')).toEqual({
      entrada: '2027-01-14',
      saida: '2027-01-17',
      umToque: false,
      diarias: 3,
    })
  })

  it('o PrimeVue manda a saída nula entre o primeiro e o segundo toque', () => {
    expect(datasDoPeriodo([dia(2027, 1, 14), null], 'MESMO_DIA')?.saida).toBe('2027-01-14')
  })
})

describe('horasDoDiaServem', () => {
  it('em dias diferentes, qualquer hora serve', () => {
    expect(
      horasDoDiaServem({ entrada: '2027-01-14', saida: '2027-01-15' }, '18:00', '07:00', politica),
    ).toBe(true)
  })

  it('no mesmo dia, sem hora escrita, valem as da política (08:00 às 12:00)', () => {
    expect(horasDoDiaServem({ entrada: '2027-01-14', saida: '2027-01-14' }, '', '', politica)).toBe(
      true,
    )
  })

  it('no mesmo dia, a saída antes da entrada não serve', () => {
    const mesmoDia = { entrada: '2027-01-14', saida: '2027-01-14' }
    expect(horasDoDiaServem(mesmoDia, '14:00', '', politica)).toBe(false)
    expect(horasDoDiaServem(mesmoDia, '09:00', '09:00', politica)).toBe(false)
    expect(horasDoDiaServem(mesmoDia, '09:00', '18:00', politica)).toBe(true)
  })

  it('a política com a entrada depois da saída pede as horas no mesmo dia', () => {
    const tarde = { horarioDeEntrada: '14:00', horarioDeSaida: '12:00' }
    expect(horasDoDiaServem({ entrada: '2027-01-14', saida: '2027-01-14' }, '', '', tarde)).toBe(
      false,
    )
  })

  it('sem período, não há o que conferir', () => {
    expect(horasDoDiaServem(null, '', '', politica)).toBe(true)
  })
})
