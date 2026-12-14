/**
 * A ordem da procura no mapa do hotel (pedido do Luís, 14/12/2026: "tem uma ala disponível, mas ela
 * está no fim da fila"). O corredor com livre para o animal vem primeiro, o que serve mas está
 * cheio vem depois, e o que não serve fica à parte; dentro de cada grupo vale a ordem da casa.
 */
import { describe, expect, it } from 'vitest'

import type { Impedimento, VagaDoMapa } from '@/service/parceiro/hotel-reservas-service'

import {
  livreParaOAnimal,
  ordemDaProcura,
  porCorredor,
  semOsLimitesDoAnimal,
  serveAoAnimal,
  tipoQueAcrescenta,
} from '../mapa-do-hotel'

const vaga = (nome: string, blocoId: string, impedimentos: Impedimento[] = []): VagaDoMapa =>
  ({
    acomodacaoId: nome,
    nome,
    blocoId,
    tipoId: 't',
    situacao: impedimentos.includes('OCUPADA') ? 'OCUPADA' : 'LIVRE',
    impedimentos,
    conflitos: [],
  }) as VagaDoMapa

/* A casa da demonstração: Canil, Gatil, Ala VIP e Roedores, nessa ordem. */
const BLOCOS = [
  { id: 'canil', ordem: 0 },
  { id: 'gatil', ordem: 1 },
  { id: 'vip', ordem: 2 },
  { id: 'roedores', ordem: 3 },
]

const nomes = (corredores: { id: string }[]) => corredores.map((c) => c.id)

describe('serve e livre', () => {
  it('o porte, a espécie e a lotação são do animal; ocupada e higienização são do período', () => {
    expect(serveAoAnimal(vaga('a', 'b', ['OCUPADA']))).toBe(true)
    expect(serveAoAnimal(vaga('a', 'b', ['HIGIENIZACAO']))).toBe(true)
    expect(serveAoAnimal(vaga('a', 'b', ['ESPECIE', 'OCUPADA']))).toBe(false)
    expect(serveAoAnimal(vaga('a', 'b', ['CAPACIDADE']))).toBe(false)

    expect(livreParaOAnimal(vaga('a', 'b'))).toBe(true)
    expect(livreParaOAnimal(vaga('a', 'b', ['OCUPADA']))).toBe(false)
    expect(livreParaOAnimal(vaga('a', 'b', ['PORTE']))).toBe(false)
  })
})

describe('porCorredor', () => {
  it('agrupa na ordem da casa e conta as livres e as que servem', () => {
    const corredores = porCorredor(
      [
        vaga('Gaiola 1', 'roedores'),
        vaga('Baia 1', 'canil', ['ESPECIE', 'OCUPADA']),
        vaga('Suíte 2', 'canil', ['ESPECIE']),
        vaga('Gatil 1', 'gatil', ['ESPECIE', 'OCUPADA']),
      ],
      BLOCOS,
    )

    expect(nomes(corredores)).toEqual(['canil', 'gatil', 'roedores'])
    expect(corredores[0]).toMatchObject({ livres: 0, servem: 0 })
    expect(corredores[0]!.vagas.map((v) => v.nome)).toEqual(['Baia 1', 'Suíte 2'])
    expect(corredores[2]).toMatchObject({ livres: 1, servem: 1, bloco: BLOCOS[3] })
  })

  it('o corredor que a casa não tem vai no fim, sem cadastro', () => {
    const corredores = porCorredor([vaga('X', 'sumido'), vaga('Baia 1', 'canil')], BLOCOS)
    expect(nomes(corredores)).toEqual(['canil', 'sumido'])
    expect(corredores[1]!.bloco).toBeNull()
  })
})

describe('ordemDaProcura', () => {
  it('Mini, Roedor: os Roedores, no fim da casa, vêm primeiro; o resto fica à parte', () => {
    const { naFrente, semLugar } = ordemDaProcura(
      porCorredor(
        [
          vaga('Baia 1', 'canil', ['ESPECIE', 'OCUPADA']),
          vaga('Suíte 2', 'canil', ['ESPECIE']),
          vaga('Gatil 1', 'gatil', ['ESPECIE', 'OCUPADA']),
          vaga('Luxo 1', 'vip', ['ESPECIE', 'OCUPADA']),
          vaga('Gaiola 1', 'roedores'),
        ],
        BLOCOS,
      ),
    )

    expect(nomes(naFrente)).toEqual(['roedores'])
    expect(nomes(semLugar)).toEqual(['canil', 'gatil', 'vip'])
  })

  it('Médio, Cachorro: o corredor com livre na frente, o cheio atrás, o que não serve à parte', () => {
    const { naFrente, semLugar } = ordemDaProcura(
      porCorredor(
        [
          vaga('Baia 1', 'canil', ['OCUPADA']),
          vaga('Gatil 1', 'gatil', ['ESPECIE', 'OCUPADA']),
          vaga('Luxo 1', 'vip', ['OCUPADA']),
          vaga('Luxo 2', 'vip'),
          vaga('Gaiola 1', 'roedores', ['PORTE', 'ESPECIE']),
        ],
        BLOCOS,
      ),
    )

    expect(nomes(naFrente)).toEqual(['vip', 'canil'])
    expect(nomes(semLugar)).toEqual(['gatil', 'roedores'])
  })

  it('sem nenhuma livre, os que servem seguem a ordem da casa', () => {
    const { naFrente } = ordemDaProcura(
      porCorredor(
        [vaga('Luxo 1', 'vip', ['OCUPADA']), vaga('Baia 1', 'canil', ['HIGIENIZACAO'])],
        BLOCOS,
      ),
    )
    expect(nomes(naFrente)).toEqual(['canil', 'vip'])
  })

  it('nada serve: nenhum na frente, todos à parte (a tela mostra todos, na ordem da casa)', () => {
    const { naFrente, semLugar } = ordemDaProcura(
      porCorredor(
        [vaga('Baia 1', 'canil', ['PORTE']), vaga('Gatil 1', 'gatil', ['ESPECIE'])],
        BLOCOS,
      ),
    )
    expect(naFrente).toEqual([])
    expect(nomes(semLugar)).toEqual(['canil', 'gatil'])
  })
})

describe('semOsLimitesDoAnimal (o filtro limpo, a casa inteira)', () => {
  it('tira o porte, a espécie e a capacidade; a ocupação e a parada ficam', () => {
    expect(semOsLimitesDoAnimal(vaga('a', 'b', ['ESPECIE', 'OCUPADA'])).impedimentos).toEqual([
      'OCUPADA',
    ])
    expect(semOsLimitesDoAnimal(vaga('a', 'b', ['PORTE', 'CAPACIDADE'])).impedimentos).toEqual([])
    expect(semOsLimitesDoAnimal(vaga('a', 'b', ['INATIVA', 'ESPECIE'])).impedimentos).toEqual([
      'INATIVA',
    ])
  })

  it('a vaga sem limite do animal volta a mesma, sem cópia', () => {
    const v = vaga('a', 'b', ['HIGIENIZACAO'])
    expect(semOsLimitesDoAnimal(v)).toBe(v)
  })

  it('o Canil que não servia para Mini, Gato volta a contar a livre dele', () => {
    const [canil] = porCorredor(
      [vaga('Baia 1', 'canil', ['ESPECIE', 'OCUPADA']), vaga('Suíte 2', 'canil', ['ESPECIE'])].map(
        semOsLimitesDoAnimal,
      ),
      BLOCOS,
    )
    expect(canil).toMatchObject({ livres: 1, servem: 2 })
  })
})

describe('tipoQueAcrescenta', () => {
  it('some quando o nome já começa pelo tipo', () => {
    expect(tipoQueAcrescenta('Baia 1', 'Baia', 'pt-BR')).toBe('')
    expect(tipoQueAcrescenta('suíte 2', 'Suíte', 'pt-BR')).toBe('')
    expect(tipoQueAcrescenta('Gaiola 1', 'Suíte', 'pt-BR')).toBe('Suíte')
    expect(tipoQueAcrescenta('Luxo 1', 'Suíte Luxo', 'pt-BR')).toBe('Suíte Luxo')
    expect(tipoQueAcrescenta('Luxo 1', null, 'pt-BR')).toBe('')
  })
})
