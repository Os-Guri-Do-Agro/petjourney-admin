/**
 * O resultado digitado vira o corpo do PUT do rascunho (PJ-P5V8I0, guia "Exames estruturados",
 * "Corpos"): só a linha com valor vai; a faixa do laboratório vai inteira e só no numérico; o livre
 * leva nome, tipo e unidade; e a tela confere antes o que a API devolveria em 400.
 */
import { describe, expect, it } from 'vitest'

import type { Parametro, ValorDoResultado } from '@/service/parceiro/exames-service'

import {
  corpoDoRascunho,
  extrasDe,
  faixaQueVale,
  linhaLivre,
  montarLinhas,
  problemaDaLinha,
} from '../rascunho-do-resultado'

function parametro(parcial: Partial<Parametro> & Pick<Parametro, 'id' | 'codigo'>): Parametro {
  return {
    nome: parcial.codigo,
    tipoValor: 'NUMERICO',
    unidade: 'mg/dL',
    casas: 2,
    ordem: 1,
    daClinica: false,
    revisado: true,
    fonte: null,
    faixa: null,
    ...parcial,
  }
}

function valor(parcial: Partial<ValorDoResultado>): ValorDoResultado {
  return {
    ordem: 1,
    parametroId: null,
    codigo: null,
    nome: '',
    unidade: null,
    tipoValor: 'NUMERICO',
    casas: 2,
    valorNumero: null,
    valorTexto: null,
    faixaMin: null,
    faixaMax: null,
    faixaDoLaudo: false,
    criticoAbaixo: null,
    criticoAcima: null,
    fonteDaFaixa: null,
    flag: null,
    ...parcial,
  }
}

const faixaDoGato = {
  especie: 'GATO' as const,
  porte: null,
  faixaEtaria: null,
  min: 0.8,
  max: 1.8,
  criticoAbaixo: null,
  criticoAcima: 5,
  fonte: 'Referência da casa',
}

const creatinina = parametro({ id: 'p-cre', codigo: 'CREATININA', ordem: 2, faixa: faixaDoGato })
const ureia = parametro({ id: 'p-ure', codigo: 'UREIA', ordem: 1, revisado: false })
const semExtras = extrasDe(null)

describe('montarLinhas', () => {
  it('põe os parâmetros do catálogo na ordem dele, com a faixa do paciente ou sem referência', () => {
    const linhas = montarLinhas([creatinina, ureia], null)
    expect(linhas.map((linha) => linha.codigo)).toEqual(['UREIA', 'CREATININA'])
    expect(linhas[0]!.faixaNossa).toBeNull()
    expect(linhas[1]!.faixaNossa).toEqual({ min: 0.8, max: 1.8 })
    expect(linhas.every((linha) => linha.valorNumero === null && !linha.livre)).toBe(true)
  })

  it('no rascunho, traz o valor e a faixa do laudo digitada; o livre vem depois', () => {
    const linhas = montarLinhas([creatinina], {
      status: 'RASCUNHO',
      valores: [
        valor({ parametroId: 'p-cre', valorNumero: 2.4, faixaMin: 0.5, faixaMax: 1.6 }),
        valor({
          ordem: 2,
          nome: 'Cor da urina',
          tipoValor: 'TEXTO',
          casas: 0,
          valorTexto: 'amarela',
        }),
      ],
    })
    expect(linhas[0]).toMatchObject({ valorNumero: 2.4, faixaMin: 0.5, faixaMax: 1.6 })
    expect(linhas[1]).toMatchObject({ livre: true, nome: 'Cor da urina', valorTexto: 'amarela' })
  })

  it('no final, a faixa só conta como do laboratório quando veio do laudo', () => {
    const [linha] = montarLinhas([creatinina], {
      status: 'FINAL',
      valores: [valor({ parametroId: 'p-cre', valorNumero: 2.4, faixaMin: 0.8, faixaMax: 1.8 })],
    })
    expect(linha).toMatchObject({ faixaMin: null, faixaMax: null })
  })
})

describe('faixaQueVale', () => {
  it('a do laboratório, inteira, vale no lugar da nossa', () => {
    const [linha] = montarLinhas([creatinina], null)
    expect(faixaQueVale(linha!)).toEqual({ faixa: { min: 0.8, max: 1.8 }, doLaboratorio: false })
    expect(faixaQueVale({ ...linha!, faixaMin: 0.5 })).toEqual({
      faixa: { min: 0.8, max: 1.8 },
      doLaboratorio: false,
    })
    expect(faixaQueVale({ ...linha!, faixaMin: 0.5, faixaMax: 1.6 })).toEqual({
      faixa: { min: 0.5, max: 1.6 },
      doLaboratorio: true,
    })
  })
})

describe('problemaDaLinha', () => {
  const [linha] = montarLinhas([creatinina], null)

  it('pede as duas pontas da faixa do laboratório e a ordem certa', () => {
    expect(problemaDaLinha({ ...linha!, faixaMin: 0.5 })).toBe('FAIXA_INCOMPLETA')
    expect(problemaDaLinha({ ...linha!, faixaMin: 2, faixaMax: 1 })).toBe('FAIXA_INVERTIDA')
    expect(problemaDaLinha({ ...linha!, faixaMin: 0.5, faixaMax: 1.6 })).toBeNull()
  })

  it('o parâmetro livre precisa de nome e de valor juntos', () => {
    const livre = linhaLivre()
    expect(problemaDaLinha(livre)).toBeNull()
    expect(problemaDaLinha({ ...livre, valorNumero: 3 })).toBe('LIVRE_SEM_NOME')
    expect(problemaDaLinha({ ...livre, nome: 'Lactato' })).toBe('LIVRE_SEM_VALOR')
    expect(problemaDaLinha({ ...livre, nome: 'Lactato', valorNumero: 3 })).toBeNull()
  })
})

describe('corpoDoRascunho', () => {
  it('manda só as linhas com valor, na ordem, com a chave de cada uma para o 400', () => {
    const linhas = montarLinhas([creatinina, ureia], null)
    linhas[1]!.valorNumero = 2.4
    linhas[1]!.faixaMin = 0.5
    linhas[1]!.faixaMax = 1.6
    const { corpo, chaves } = corpoDoRascunho(linhas, semExtras, 3)
    expect(corpo).toEqual({
      versao: 3,
      valores: [{ parametroId: 'p-cre', valorNumero: 2.4, faixaMin: 0.5, faixaMax: 1.6 }],
      criticoManual: false,
    })
    expect(chaves).toEqual(['p-cre'])
  })

  it('zero é valor; faixa pela metade não vai', () => {
    const linhas = montarLinhas([ureia], null)
    linhas[0]!.valorNumero = 0
    linhas[0]!.faixaMin = 10
    const { corpo } = corpoDoRascunho(linhas, semExtras, 0)
    expect(corpo.valores).toEqual([{ parametroId: 'p-ure', valorNumero: 0 }])
  })

  it('o livre leva nome, tipo e unidade; a escala vai como texto e sem faixa', () => {
    const livre = {
      ...linhaLivre('ESCALA'),
      nome: ' Proteína ',
      valorTexto: '++',
      faixaMin: 1,
      faixaMax: 2,
    }
    const { corpo } = corpoDoRascunho([livre], semExtras, 0)
    expect(corpo.valores).toEqual([{ nome: 'Proteína', tipoValor: 'ESCALA', valorTexto: '++' }])
  })

  it('os campos do resultado só vão preenchidos', () => {
    const { corpo } = corpoDoRascunho(
      [],
      {
        dataDaColeta: '2026-12-14',
        dataDoResultado: null,
        laudoId: 'laudo-1',
        observacao: '  ',
        interpretacao: ' Função renal alterada. ',
        criticoManual: false,
      },
      1,
    )
    expect(corpo).toEqual({
      versao: 1,
      valores: [],
      criticoManual: false,
      dataDaColeta: '2026-12-14',
      laudoId: 'laudo-1',
      interpretacao: 'Função renal alterada.',
    })
  })
})
