/**
 * A resposta de uma ação da casa vai direto para a tela (teste do hotel, 1.1): salvar troca o item
 * no lugar (ou põe no fim), apagar tira, mover põe a lista na ordem nova, e `arrumarCasa` refaz na
 * hora as contagens e os nomes que dependem das acomodações.
 */
import { describe, expect, it } from 'vitest'

import type { CasaDoHotel } from '@/service/parceiro/hotel-casa-service'

import { arrumarCasa, ordenarNaCasa, salvarNaCasa, tirarDaCasa } from '../mudancas-da-casa'

/* Só os campos que as mudanças leem: o resto do DTO não importa aqui. */
function casa(): CasaDoHotel {
  return {
    blocos: [
      { id: 'b1', nome: 'Corredor A', quantidadeDeAcomodacoes: 0 },
      { id: 'b2', nome: 'Corredor B', quantidadeDeAcomodacoes: 0 },
    ],
    tipos: [
      { id: 't1', nome: 'Suíte', quantidadeDeAcomodacoes: 0 },
      { id: 't2', nome: 'Baia', quantidadeDeAcomodacoes: 0 },
    ],
    tarifas: [{ id: 'r1', nome: 'Padrão', quantidadeDeAcomodacoes: 0 }],
    acomodacoes: [
      { id: 'a1', nome: 'Suíte 1', blocoId: 'b1', tipoId: 't1', tarifaId: 'r1' },
      { id: 'a2', nome: 'Suíte 2', blocoId: 'b1', tipoId: 't1', tarifaId: null },
      { id: 'a3', nome: 'Baia 1', blocoId: 'b2', tipoId: 't2', tarifaId: 'r1' },
    ],
    servicos: [
      { id: 's1', nome: 'Banho', ativo: true },
      { id: 's2', nome: 'Tosa', ativo: true },
    ],
  } as unknown as CasaDoHotel
}

describe('salvarNaCasa e tirarDaCasa', () => {
  it('o item salvo fica no lugar do antigo, na mesma posição', () => {
    const tosa = { id: 's2', nome: 'Tosa', ativo: false } as unknown as NonNullable<
      CasaDoHotel['servicos']
    >[number]
    const depois = salvarNaCasa('servicos', tosa)(casa())
    expect(depois.servicos?.map((s) => [s.id, s.ativo])).toEqual([
      ['s1', true],
      ['s2', false],
    ])
  })

  it('o item novo vai para o fim, e a casa de antes não muda', () => {
    const antes = casa()
    const hidratacao = { id: 's3', nome: 'Hidratação', ativo: true } as unknown as NonNullable<
      CasaDoHotel['servicos']
    >[number]
    const depois = salvarNaCasa('servicos', hidratacao)(antes)
    expect(depois.servicos?.map((s) => s.id)).toEqual(['s1', 's2', 's3'])
    expect(antes.servicos?.map((s) => s.id)).toEqual(['s1', 's2'])
  })

  it('o item apagado sai da lista', () => {
    expect(tirarDaCasa('acomodacoes', 'a2')(casa()).acomodacoes.map((a) => a.id)).toEqual([
      'a1',
      'a3',
    ])
  })

  it('mover põe a lista inteira na ordem nova', () => {
    const atual = casa()
    const invertidos = [...atual.tipos].reverse()
    expect(ordenarNaCasa('tipos', invertidos)(atual).tipos.map((t) => t.id)).toEqual(['t2', 't1'])
  })
})

describe('arrumarCasa', () => {
  it('reconta as acomodações de cada corredor, tipo e tabela', () => {
    const arrumada = arrumarCasa(casa())
    expect(arrumada.blocos.map((b) => b.quantidadeDeAcomodacoes)).toEqual([2, 1])
    expect(arrumada.tipos.map((t) => t.quantidadeDeAcomodacoes)).toEqual([2, 1])
    expect(arrumada.tarifas?.map((t) => t.quantidadeDeAcomodacoes)).toEqual([2])
  })

  it('apagar uma acomodação já baixa a contagem (o apagar do corredor depende dela)', () => {
    const arrumada = arrumarCasa(tirarDaCasa('acomodacoes', 'a3')(casa()))
    expect(arrumada.blocos.find((b) => b.id === 'b2')?.quantidadeDeAcomodacoes).toBe(0)
  })

  it('o nome novo do corredor, do tipo e da tabela chega em cada acomodação', () => {
    const renomeada = salvarNaCasa('blocos', {
      id: 'b1',
      nome: 'Ala do jardim',
      quantidadeDeAcomodacoes: 2,
    } as unknown as CasaDoHotel['blocos'][number])(casa())
    const arrumada = arrumarCasa(renomeada)
    expect(arrumada.acomodacoes.map((a) => [a.id, a.blocoNome, a.tipoNome])).toEqual([
      ['a1', 'Ala do jardim', 'Suíte'],
      ['a2', 'Ala do jardim', 'Suíte'],
      ['a3', 'Corredor B', 'Baia'],
    ])
    expect(arrumada.acomodacoes[0]).toMatchObject({ tarifaNome: 'Padrão' })
    expect(arrumada.acomodacoes[1]).not.toHaveProperty('tarifaNome')
  })
})
