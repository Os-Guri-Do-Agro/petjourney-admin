/**
 * As linhas da faixa de doses da ficha. O que mais custa errar: uma coluna mais baixa que as
 * outras (a data do pé cai em cima das bolinhas, o "Otomax" do teste de 18/12/2026), a dose da
 * noite desenhada na linha da manhã, e duas doses na mesma linha, uma tapando a outra.
 */
import { describe, expect, it } from 'vitest'

import { diasDaFaixa, type FaixaDeDoses } from '@/service/parceiro/adesao-service'

import { linhasDaFaixa } from '../linhas-da-faixa'

function faixa(minutos: number[]): FaixaDeDoses {
  return {
    desde: '2026-11-09T03:00:00.000Z',
    minutos,
    estados: 'S'.repeat(minutos.length),
    quem: '-'.repeat(minutos.length),
  } as FaixaDeDoses
}

const hora = (dia: number, h: number, m = 0) => dia * 1440 + h * 60 + m

function linhasPorDia(minutos: number[]) {
  const grade = linhasDaFaixa(diasDaFaixa(faixa(minutos)))
  return { linhas: grade.linhas, dias: grade.dias.map((dia) => dia.doses.map((d) => d.linha)) }
}

describe('linhas da faixa de doses', () => {
  it('a cada 12 horas começando à noite: a dose do primeiro dia fica na linha da noite', () => {
    /* O Otomax da Fubá: 18:00 no primeiro dia, depois 06:00 e 18:00 por nove dias. */
    const minutos = [hora(0, 18)]
    for (let dia = 1; dia <= 9; dia++) minutos.push(hora(dia, 6), hora(dia, 18))

    const { linhas, dias } = linhasPorDia(minutos)

    expect(linhas).toBe(2)
    expect(dias[0]).toEqual([2])
    expect(dias[1]).toEqual([1, 2])
    expect(dias).toHaveLength(10)
  })

  it('o último dia com a dose da manhã só fica na linha de cima', () => {
    const { dias } = linhasPorDia([hora(0, 8), hora(0, 20), hora(1, 8)])

    expect(dias).toEqual([[1, 2], [1]])
  })

  it('uma dose por dia: uma linha só', () => {
    const minutos = Array.from({ length: 26 }, (_, dia) => hora(dia, 6, 30))

    const { linhas, dias } = linhasPorDia(minutos)

    expect(linhas).toBe(1)
    expect(dias.every((dia) => dia.length === 1 && dia[0] === 1)).toBe(true)
  })

  it('a cada 4 horas: seis linhas, uma por horário', () => {
    const minutos: number[] = []
    for (const h of [10, 14, 18, 22]) minutos.push(hora(0, h))
    for (let dia = 1; dia < 4; dia++)
      for (const h of [2, 6, 10, 14, 18, 22]) minutos.push(hora(dia, h))

    const { linhas, dias } = linhasPorDia(minutos)

    expect(linhas).toBe(6)
    expect(dias[0]).toEqual([3, 4, 5, 6])
    expect(dias[1]).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('horário que anda pelo relógio (a cada 5 horas): as doses descem na ordem do dia', () => {
    const minutos: number[] = []
    for (let m = hora(0, 9); m < hora(3, 0); m += 5 * 60) minutos.push(m)

    const { linhas, dias } = linhasPorDia(minutos)

    expect(linhas).toBe(Math.max(...dias.map((dia) => dia.length)))
    for (const dia of dias) expect(dia).toEqual(dia.map((_, i) => i + 1))
  })

  it('duas doses no mesmo minuto do mesmo dia nunca dividem a linha', () => {
    const { dias } = linhasPorDia([hora(0, 8), hora(0, 8), hora(1, 8), hora(1, 20)])

    for (const dia of dias) expect(new Set(dia).size).toBe(dia.length)
  })

  it('o dia sem dose no meio continua lá, e toda coluna tem ao menos uma linha', () => {
    const grade = linhasDaFaixa(diasDaFaixa(faixa([hora(0, 8), hora(2, 8)])))

    expect(grade.linhas).toBe(1)
    expect(grade.dias.map((dia) => dia.doses.length)).toEqual([1, 0, 1])
  })

  it('faixa vazia: nenhuma coluna, uma linha', () => {
    expect(linhasDaFaixa([])).toEqual({ linhas: 1, dias: [] })
  })
})
