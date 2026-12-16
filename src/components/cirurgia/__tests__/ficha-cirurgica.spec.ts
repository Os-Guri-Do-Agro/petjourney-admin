/**
 * As regras da ficha cirúrgica que a tela usa antes de mostrar um botão (PJ-NHSIRS): em que fase
 * cada checklist se marca, quem pode o quê em cada item e o resumo do que mudou quando a ficha volta
 * relida depois de um 409 `CIRURGIA_ALTERADA`.
 */
import { describe, expect, it } from 'vitest'

import {
  fichaAberta,
  fichaEditavel,
  momentoAberto,
  oQueMudou,
  situacoesDoItem,
  tamanho,
} from '../ficha-cirurgica'
import { fichaDeExemplo, marcacao } from './ficha-de-exemplo'

const TODOS = { emergencia: false, podeMonitorar: true, podeEscrever: true }

describe('as fases', () => {
  it('o checklist de antes só se marca no pré; o de depois no intra e na recuperação', () => {
    expect(momentoAberto({ fase: 'PRE_OPERATORIO' }, 'PRE')).toBe(true)
    expect(momentoAberto({ fase: 'PRE_OPERATORIO' }, 'POS')).toBe(false)
    expect(momentoAberto({ fase: 'INTRAOPERATORIO' }, 'PRE')).toBe(false)
    expect(momentoAberto({ fase: 'INTRAOPERATORIO' }, 'POS')).toBe(true)
    expect(momentoAberto({ fase: 'RECUPERACAO' }, 'POS')).toBe(true)
    expect(momentoAberto({ fase: 'ALTA' }, 'POS')).toBe(false)
    expect(momentoAberto({ fase: 'CANCELADA' }, 'PRE')).toBe(false)
  })

  it('procedimento e equipe mudam no pré e no intra; alta e cancelada fecham a ficha', () => {
    expect(fichaEditavel({ fase: 'PRE_OPERATORIO' })).toBe(true)
    expect(fichaEditavel({ fase: 'INTRAOPERATORIO' })).toBe(true)
    expect(fichaEditavel({ fase: 'RECUPERACAO' })).toBe(false)
    expect(fichaAberta({ fase: 'RECUPERACAO' })).toBe(true)
    expect(fichaAberta({ fase: 'ALTA' })).toBe(false)
    expect(fichaAberta({ fase: 'CANCELADA' })).toBe(false)
  })
})

describe('situacoesDoItem', () => {
  it('identificação, peso e alergias só se conferem: nunca se dispensam', () => {
    for (const item of [
      'IDENTIFICACAO_DO_PACIENTE',
      'PESO_CONFERIDO',
      'ALERGIAS_CONFERIDAS',
    ] as const) {
      expect(situacoesDoItem(marcacao('PRE', item), TODOS)).toEqual(['CONFERIDO'])
      expect(situacoesDoItem(marcacao('PRE', item), { ...TODOS, emergencia: true })).toEqual([
        'CONFERIDO',
      ])
    }
  })

  it('o termo só se dispensa na emergência', () => {
    const termo = marcacao('PRE', 'TERMO_ACEITO')
    expect(situacoesDoItem(termo, TODOS)).toEqual(['CONFERIDO', 'NAO_SE_APLICA'])
    expect(situacoesDoItem(termo, { ...TODOS, emergencia: true })).toEqual([
      'CONFERIDO',
      'NAO_SE_APLICA',
      'DISPENSADO',
    ])
  })

  it('a enfermagem confere sem dispensar e não troca o que um veterinário dispensou', () => {
    const enfermagem = { emergencia: false, podeMonitorar: true, podeEscrever: false }
    expect(situacoesDoItem(marcacao('PRE', 'ACESSO_VENOSO'), enfermagem)).toEqual([
      'CONFERIDO',
      'NAO_SE_APLICA',
    ])
    expect(
      situacoesDoItem(marcacao('PRE', 'ACESSO_VENOSO', { situacao: 'DISPENSADO' }), enfermagem),
    ).toEqual([])
  })

  it('quem não monitora não marca nada', () => {
    expect(
      situacoesDoItem(marcacao('PRE', 'ACESSO_VENOSO'), { ...TODOS, podeMonitorar: false }),
    ).toEqual([])
  })
})

describe('oQueMudou', () => {
  it('a ficha igual não mudou nada', () => {
    expect(oQueMudou(fichaDeExemplo(), fichaDeExemplo())).toEqual([])
  })

  it('conta a fase, a equipe e os itens do checklist marcados por outra pessoa', () => {
    const antes = fichaDeExemplo()
    const depois = fichaDeExemplo({
      fase: 'INTRAOPERATORIO',
      asa: 'III',
      equipe: [antes.equipe[0]!],
      checklist: {
        ...antes.checklist,
        pre: antes.checklist.pre.map((m) =>
          m.item === 'PESO_CONFERIDO' || m.item === 'JEJUM_DE_AGUA'
            ? { ...m, situacao: 'CONFERIDO', em: '2026-12-16T09:10:00-03:00' }
            : m,
        ),
      },
    })

    expect(oQueMudou(antes, depois)).toEqual([
      { tipo: 'fase', de: 'PRE_OPERATORIO', para: 'INTRAOPERATORIO' },
      { tipo: 'asa' },
      { tipo: 'equipe' },
      { tipo: 'checklist', itens: ['PESO_CONFERIDO', 'JEJUM_DE_AGUA'] },
    ])
  })

  it('o item marcado de novo, com a mesma situação e outra hora, também conta', () => {
    const antes = fichaDeExemplo()
    antes.checklist.pre[0] = { ...antes.checklist.pre[0]!, situacao: 'CONFERIDO', em: 'a' }
    const depois = fichaDeExemplo()
    depois.checklist.pre[0] = { ...depois.checklist.pre[0]!, situacao: 'CONFERIDO', em: 'b' }

    expect(oQueMudou(antes, depois)).toEqual([
      { tipo: 'checklist', itens: ['IDENTIFICACAO_DO_PACIENTE'] },
    ])
  })

  it('a mesma equipe em outra ordem não mudou', () => {
    const antes = fichaDeExemplo()
    const depois = fichaDeExemplo({ equipe: [...antes.equipe].reverse() })
    expect(oQueMudou(antes, depois)).toEqual([])
  })
})

describe('tamanho', () => {
  it('conta o que a pessoa vê: sem as pontas e com o acento como um caractere', () => {
    expect(tamanho('  sem jejum relatado  ')).toBe(18)
    expect(tamanho('ação')).toBe(4)
    expect(tamanho('🐕 cão')).toBe(5)
  })
})
