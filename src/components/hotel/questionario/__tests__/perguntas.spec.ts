/**
 * As regras das perguntas da casa (spec B2): o que cada campo aceita, a pergunta como vai no `PUT`
 * (unidade, mínimo e máximo só no número), a ordem, o teto de 20 ligadas, os exemplos do vazio e
 * os campos que a API aponta no `QUESTIONARIO_INVALIDO`.
 */
import { describe, expect, it } from 'vitest'

import { ApiError } from '@/service/api'
import type { PerguntaDaCasa } from '@/service/parceiro/hotel-questionario-service'

import {
  ativas,
  cabeMaisUmaAtiva,
  camposApontados,
  EXEMPLOS_DE_PERGUNTA,
  moverPergunta,
  perguntaDoExemplo,
  perguntaDoRascunho,
  perguntaParaSalvar,
  problemasDaPergunta,
  rascunhoDe,
  rascunhoVazio,
} from '../perguntas'

function pergunta(parte: Partial<PerguntaDaCasa> = {}): PerguntaDaCasa {
  return {
    id: 'p1',
    texto: 'Convive bem com outros animais?',
    tipo: 'SIM_NAO',
    obrigatoria: true,
    ajuda: null,
    unidade: null,
    minimo: null,
    maximo: null,
    ativa: true,
    ...parte,
  }
}

describe('problemasDaPergunta', () => {
  it('pede ao menos 3 letras e no máximo 200 na pergunta, sem contar os espaços das pontas', () => {
    expect(problemasDaPergunta({ ...rascunhoVazio(), texto: '  ab  ' })).toEqual({
      texto: 'textoCurto',
    })
    expect(problemasDaPergunta({ ...rascunhoVazio(), texto: 'x'.repeat(201) })).toEqual({
      texto: 'textoLongo',
    })
    expect(problemasDaPergunta({ ...rascunhoVazio(), texto: 'Tem medo de trovão?' })).toEqual({})
  })

  it('limita a ajuda a 200 caracteres', () => {
    expect(
      problemasDaPergunta({ ...rascunhoVazio(), texto: 'Pergunta', ajuda: 'a'.repeat(201) }),
    ).toEqual({ ajuda: 'ajudaLonga' })
  })

  it('no número, confere a unidade e a faixa; nos outros tipos, ignora os dois', () => {
    const numero = {
      ...rascunhoVazio(),
      texto: 'Quantas refeições por dia?',
      tipo: 'NUMERO' as const,
      unidade: 'u'.repeat(21),
      minimo: 5,
      maximo: 2,
    }
    expect(problemasDaPergunta(numero)).toEqual({ unidade: 'unidadeLonga', maximo: 'maximoMenor' })
    expect(problemasDaPergunta({ ...numero, tipo: 'TEXTO' })).toEqual({})
    expect(problemasDaPergunta({ ...numero, unidade: 'vezes ao dia', maximo: 5 })).toEqual({})
    expect(problemasDaPergunta({ ...numero, unidade: '', minimo: null })).toEqual({})
  })
})

describe('a pergunta como vai no PUT', () => {
  it('a nova sai ligada, sem id, com os textos aparados e a ajuda vazia como null', () => {
    expect(
      perguntaDoRascunho({
        ...rascunhoVazio(),
        texto: '  Tem medo de trovão ou fogos?  ',
        ajuda: '   ',
      }),
    ).toEqual({
      texto: 'Tem medo de trovão ou fogos?',
      tipo: 'SIM_NAO',
      obrigatoria: true,
      ajuda: null,
      unidade: null,
      minimo: null,
      maximo: null,
      ativa: true,
    })
  })

  it('a editada guarda o id e o ligado de antes', () => {
    const salva = perguntaDoRascunho(
      { ...rascunhoDe(pergunta({ ativa: false })), texto: 'Convive bem com gatos?' },
      { id: 'p1', ativa: false },
    )
    expect(salva).toMatchObject({ id: 'p1', texto: 'Convive bem com gatos?', ativa: false })
  })

  it('unidade, mínimo e máximo só vão no número', () => {
    const rascunho = {
      ...rascunhoVazio(),
      texto: 'Quantas refeições por dia?',
      unidade: ' vezes ao dia ',
      minimo: 1,
      maximo: 10,
    }
    expect(perguntaDoRascunho({ ...rascunho, tipo: 'NUMERO' })).toMatchObject({
      unidade: 'vezes ao dia',
      minimo: 1,
      maximo: 10,
    })
    expect(perguntaDoRascunho({ ...rascunho, tipo: 'SIM_NAO' })).toMatchObject({
      unidade: null,
      minimo: null,
      maximo: null,
    })
  })

  it('a que já existe vai só com os campos do contrato, o id primeiro', () => {
    const lida = { ...pergunta({ unidade: 'sobrou', minimo: 1 }), extra: 'da API' }
    const salvar = perguntaParaSalvar(lida)
    expect(Object.keys(salvar)[0]).toBe('id')
    expect(salvar).toEqual({
      id: 'p1',
      texto: 'Convive bem com outros animais?',
      tipo: 'SIM_NAO',
      obrigatoria: true,
      ajuda: null,
      unidade: null,
      minimo: null,
      maximo: null,
      ativa: true,
    })
  })

  it('rascunhoDe devolve o formulário da gaveta com textos vazios no lugar de null', () => {
    expect(rascunhoDe(pergunta())).toEqual({
      texto: 'Convive bem com outros animais?',
      tipo: 'SIM_NAO',
      obrigatoria: true,
      ajuda: '',
      unidade: '',
      minimo: null,
      maximo: null,
    })
  })
})

describe('ordem e teto', () => {
  it('troca a pergunta com a vizinha e não sai das pontas', () => {
    expect(moverPergunta(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b'])
    expect(moverPergunta(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c'])
    expect(moverPergunta(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c'])
    expect(moverPergunta(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c'])
  })

  it('conta só as ligadas e para em 20', () => {
    const lista = [
      ...Array.from({ length: 19 }, () => ({ ativa: true })),
      { ativa: false },
      { ativa: false },
    ]
    expect(ativas(lista)).toBe(19)
    expect(cabeMaisUmaAtiva(lista)).toBe(true)
    expect(cabeMaisUmaAtiva([...lista, { ativa: true }])).toBe(false)
  })
})

describe('os exemplos do vazio', () => {
  it('cobrem os três tipos, com e sem obrigação', () => {
    expect(new Set(EXEMPLOS_DE_PERGUNTA.map((e) => e.tipo))).toEqual(
      new Set(['SIM_NAO', 'NUMERO', 'TEXTO']),
    )
    expect(EXEMPLOS_DE_PERGUNTA.some((e) => e.obrigatoria)).toBe(true)
    expect(EXEMPLOS_DE_PERGUNTA.some((e) => !e.obrigatoria)).toBe(true)
  })

  it('o de refeições vira um número com a unidade e a faixa de 1 a 10', () => {
    const refeicoes = EXEMPLOS_DE_PERGUNTA.find((e) => e.chave === 'refeicoes')!
    expect(
      perguntaDoExemplo(refeicoes, {
        texto: 'Quantas refeições por dia?',
        unidade: 'vezes ao dia',
      }),
    ).toEqual({
      texto: 'Quantas refeições por dia?',
      tipo: 'NUMERO',
      obrigatoria: true,
      ajuda: null,
      unidade: 'vezes ao dia',
      minimo: 1,
      maximo: 10,
      ativa: true,
    })
  })
})

describe('camposApontados', () => {
  it('lê o índice e o campo que a API apontou e descarta o que não conhece', () => {
    const err = new ApiError('A unidade passou do tamanho.', 422, undefined, undefined, {
      codigo: 'QUESTIONARIO_INVALIDO',
      detalhes: {
        detalhes: [
          { indice: 1, campo: 'unidade' },
          { indice: 0, campo: 'cor' },
          { indice: '2', campo: 'texto' },
          null,
        ],
      },
    })
    expect(camposApontados(err)).toEqual([{ indice: 1, campo: 'unidade' }])
  })

  it('sem detalhes ou sem ApiError, não aponta nada', () => {
    expect(camposApontados(new ApiError('Falhou.', 500))).toEqual([])
    expect(camposApontados(new Error('rede'))).toEqual([])
  })
})
