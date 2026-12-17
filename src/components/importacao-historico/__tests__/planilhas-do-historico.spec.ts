import { describe, expect, it } from 'vitest'

import {
  emLotesDoHistorico,
  faltasDaPlanilha,
  hashDoConjunto,
  ligarColunaDoHistorico,
  ligarColunasDoHistorico,
  linhasDoHistorico,
  nomeDoConjunto,
  ordemDasDatasDoHistorico,
  resumoDaLinha,
} from '@/components/importacao-historico/planilhas-do-historico'
import type { PlanilhaLida } from '@/features/clinico/domain/planilha'
import type { LinhaDeHistoricoEnviada } from '@/service/parceiro/importacao-historico-service'

function planilha(cabecalhos: string[], linhas: string[][], arquivo = 'vacinas.csv'): PlanilhaLida {
  return {
    arquivo,
    formato: 'csv',
    linhaDoCabecalho: 1,
    cabecalhos,
    linhas,
    codificacao: 'utf-8',
    mescladas: new Set(),
  }
}

const VACINAS = planilha(
  ['Código', 'Animal', 'Tutor', 'Data da aplicação', 'Data de nascimento', 'Vacina', 'Lote', 'Obs'],
  [
    ['A-11', 'Pingo', 'Ana', '10/03/2025', '15/08/2019', 'V10', 'L1', ''],
    ['', '', '', '', '', '', '', ''],
    ['A-02', 'Mimi', 'Ana', '20/04/2025', '01/06/2021', 'Raiva', '', 'No ombro'],
  ],
)

describe('ligarColunasDoHistorico', () => {
  it('liga pelo título, e a data de nascimento não é a data do registro', () => {
    const campos = ligarColunasDoHistorico(VACINAS, 'VACINA').map((item) => item.campo)
    expect(campos).toEqual([
      'codigoAnimal',
      'animal',
      'responsavel',
      'data',
      null,
      'vacina',
      'lote',
      'observacao',
    ])
  })

  it('"Responsável técnico" é o profissional, não o dono', () => {
    const lida = planilha(['Microchip', 'Responsável técnico', 'Data', 'Peso (kg)'], [])
    const campos = ligarColunasDoHistorico(lida, 'PESO').map((item) => item.campo)
    expect(campos).toEqual(['microchip', 'profissional', 'data', 'peso'])
  })

  it('só liga campos do tipo da planilha', () => {
    const lida = planilha(['Animal', 'Lote', 'Peso'], [])
    const campos = ligarColunasDoHistorico(lida, 'ALERGIA').map((item) => item.campo)
    expect(campos).toEqual(['animal', null, null])
  })
})

describe('ligarColunaDoHistorico', () => {
  it('escolher um campo numa coluna tira o mesmo campo da outra', () => {
    const colunas = ligarColunasDoHistorico(VACINAS, 'VACINA')
    const novas = ligarColunaDoHistorico(colunas, 4, 'data')
    expect(novas[4]).toMatchObject({ campo: 'data', como: 'pessoa' })
    expect(novas[3]).toMatchObject({ campo: null, como: 'pessoa' })
    expect(novas[0]).toEqual(colunas[0])
  })
})

describe('faltasDaPlanilha', () => {
  it('pede um jeito de achar o animal, o campo principal e a data', () => {
    expect(faltasDaPlanilha('VACINA', [])).toEqual(['animal', 'vacina', 'data'])
  })

  it('o nome do animal sozinho não acha o animal: precisa do responsável', () => {
    const colunas = [
      { coluna: 0, campo: 'animal' as const, como: 'sozinho' as const },
      { coluna: 1, campo: 'peso' as const, como: 'sozinho' as const },
      { coluna: 2, campo: 'data' as const, como: 'sozinho' as const },
    ]
    expect(faltasDaPlanilha('PESO', colunas)).toEqual(['animal'])
  })

  it('a alergia não pede data', () => {
    const colunas = [
      { coluna: 0, campo: 'microchip' as const, como: 'sozinho' as const },
      { coluna: 1, campo: 'alergia' as const, como: 'sozinho' as const },
    ]
    expect(faltasDaPlanilha('ALERGIA', colunas)).toEqual([])
  })
})

describe('linhasDoHistorico', () => {
  it('manda toda linha, a em branco também, com o número que a pessoa vê no Excel', () => {
    const linhas = linhasDoHistorico('VACINA', VACINAS, ligarColunasDoHistorico(VACINAS, 'VACINA'))
    expect(linhas.map((linha) => linha.numeroLinha)).toEqual([2, 3, 4])
    expect(linhas[1]).toEqual({ tipo: 'VACINA', numeroLinha: 3, campos: {} })
    expect(linhas[0]!.campos).toEqual({
      codigoAnimal: 'A-11',
      animal: 'Pingo',
      responsavel: 'Ana',
      data: '10/03/2025',
      vacina: 'V10',
      lote: 'L1',
    })
  })
})

describe('resumoDaLinha', () => {
  it('o animal, o dado principal e a data', () => {
    const [linha] = linhasDoHistorico('VACINA', VACINAS, ligarColunasDoHistorico(VACINAS, 'VACINA'))
    expect(resumoDaLinha(linha!)).toBe('Pingo · V10 · 10/03/2025')
  })

  it('sem nome, o código ou o microchip; a anotação longa vem curta e numa linha só', () => {
    const texto = `Retorno\n${'a'.repeat(80)}`
    const linha: LinhaDeHistoricoEnviada = {
      tipo: 'CONSULTA',
      numeroLinha: 2,
      campos: { microchip: '985000', texto, data: '01/02/2024' },
    }
    const resumo = resumoDaLinha(linha)
    expect(resumo.startsWith('985000 · Retorno a')).toBe(true)
    expect(resumo).not.toContain('\n')
    expect(resumo.endsWith('… · 01/02/2024')).toBe(true)
  })
})

describe('emLotesDoHistorico', () => {
  const linha = (n: number, texto = 'x'): LinhaDeHistoricoEnviada => ({
    tipo: 'CONSULTA',
    numeroLinha: n,
    campos: { codigoAnimal: 'A', data: '01/01/2024', texto },
  })

  it('corta em lotes de até 500 linhas', () => {
    const linhas = Array.from({ length: 1201 }, (_, i) => linha(i + 2))
    expect(emLotesDoHistorico(linhas).map((lote) => lote.length)).toEqual([500, 500, 201])
  })

  it('a anotação longa manda menos linhas por lote, sem passar do teto de bytes', () => {
    const longa = 'á'.repeat(8000)
    const linhas = Array.from({ length: 200 }, (_, i) => linha(i + 2, longa))
    const lotes = emLotesDoHistorico(linhas, 500, 1_000_000)
    expect(lotes.length).toBeGreaterThan(1)
    for (const lote of lotes) {
      expect(new TextEncoder().encode(JSON.stringify(lote)).length).toBeLessThanOrEqual(1_000_000)
    }
    expect(lotes.flat()).toHaveLength(200)
  })

  it('uma linha maior que o teto vai sozinha', () => {
    const lotes = emLotesDoHistorico([linha(2), linha(3, 'b'.repeat(300)), linha(4)], 500, 200)
    expect(lotes.map((lote) => lote.map((item) => item.numeroLinha))).toEqual([[2], [3], [4]])
  })
})

describe('o conjunto', () => {
  it('o nome junta os arquivos na ordem dos tipos', () => {
    const pesos = planilha(['Peso'], [], 'pesos.csv')
    expect(nomeDoConjunto({ PESO: pesos, VACINA: VACINAS })).toBe('vacinas.csv + pesos.csv')
  })

  it('o mesmo conjunto dá o mesmo hash; trocar uma planilha muda o hash', async () => {
    const um = await hashDoConjunto({ VACINA: 'aa', PESO: 'bb' })
    expect(await hashDoConjunto({ PESO: 'bb', VACINA: 'aa' })).toBe(um)
    expect(await hashDoConjunto({ VACINA: 'aa', PESO: 'cc' })).not.toBe(um)
    expect(um).toMatch(/^[0-9a-f]{64}$/)
  })

  it('a ordem das datas sai das colunas de data de todas as planilhas', () => {
    const americana = planilha(['Microchip', 'Data', 'Peso'], [['1', '04/23/2019', '3']], 'p.csv')
    const colunas = {
      VACINA: ligarColunasDoHistorico(VACINAS, 'VACINA'),
      PESO: ligarColunasDoHistorico(americana, 'PESO'),
    }
    expect(ordemDasDatasDoHistorico({ VACINA: VACINAS }, colunas)).toBe('DMY')
    expect(ordemDasDatasDoHistorico({ PESO: americana }, colunas)).toBe('MDY')
    // Um 20/04 em outra planilha desmente: na dúvida, a brasileira.
    expect(ordemDasDatasDoHistorico({ VACINA: VACINAS, PESO: americana }, colunas)).toBe('DMY')
  })
})
