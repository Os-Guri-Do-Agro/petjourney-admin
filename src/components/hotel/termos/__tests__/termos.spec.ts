/**
 * As regras dos termos da casa (spec B3): o que impede publicar, quando o rascunho faz nascer uma
 * versão nova, os parágrafos da leitura, o tom do contador e o modelo de "Começar de um modelo".
 */
import { describe, expect, it } from 'vitest'

import { TERMOS_TEXTO_MAX } from '@/service/parceiro/hotel-termos-service'

import { TEXTO_DO_MODELO, TITULO_DO_MODELO } from '../modelo-dos-termos'
import { mudouOTexto, paragrafos, problemasDosTermos, usoDoLimite } from '../termos'

describe('problemasDosTermos', () => {
  it('pede título de 3 a 120 caracteres, sem contar os espaços das pontas', () => {
    expect(problemasDosTermos({ titulo: '  ab ', texto: 'Texto' })).toEqual({
      titulo: 'tituloCurto',
    })
    expect(problemasDosTermos({ titulo: 't'.repeat(121), texto: 'Texto' })).toEqual({
      titulo: 'tituloLongo',
    })
  })

  it('pede o texto e para em 20.000 caracteres', () => {
    expect(problemasDosTermos({ titulo: 'Termos', texto: ' \n ' })).toEqual({
      texto: 'textoVazio',
    })
    expect(
      problemasDosTermos({ titulo: 'Termos', texto: 'x'.repeat(TERMOS_TEXTO_MAX + 1) }),
    ).toEqual({ texto: 'textoLongo' })
    expect(problemasDosTermos({ titulo: 'Termos', texto: 'x'.repeat(TERMOS_TEXTO_MAX) })).toEqual(
      {},
    )
  })
})

describe('mudouOTexto', () => {
  const publicados = { titulo: 'Termos de hospedagem', texto: 'Um.\n\nDois.', versao: 3 }

  it('nunca publicados: muda assim que há texto', () => {
    const nunca = { titulo: '', texto: '', versao: 0 }
    expect(mudouOTexto({ titulo: 'Termos', texto: '' }, nunca)).toBe(false)
    expect(mudouOTexto({ titulo: 'Termos', texto: 'Um.' }, nunca)).toBe(true)
  })

  it('publicados: só o título ou o texto contam, e espaço nas pontas não conta', () => {
    expect(
      mudouOTexto({ titulo: ' Termos de hospedagem ', texto: 'Um.\n\nDois.\n' }, publicados),
    ).toBe(false)
    expect(mudouOTexto({ titulo: 'Termos da casa', texto: 'Um.\n\nDois.' }, publicados)).toBe(true)
    expect(mudouOTexto({ titulo: 'Termos de hospedagem', texto: 'Um.\n\nTrês.' }, publicados)).toBe(
      true,
    )
  })
})

describe('paragrafos', () => {
  it('separa na linha em branco e guarda a quebra simples dentro do parágrafo', () => {
    expect(paragrafos('1. Saúde\nVacinas em dia.\r\n\r\n2. Pertences\n\n\n')).toEqual([
      '1. Saúde\nVacinas em dia.',
      '2. Pertences',
    ])
  })
})

describe('usoDoLimite', () => {
  it('vai de 0 a 1 e não passa de 1', () => {
    expect(usoDoLimite('')).toBe(0)
    expect(usoDoLimite('x'.repeat(18_000))).toBeCloseTo(0.9)
    expect(usoDoLimite('x'.repeat(TERMOS_TEXTO_MAX + 50))).toBe(1)
  })
})

describe('o modelo de "Começar de um modelo"', () => {
  it('publica do jeito que está: título e texto dentro das regras', () => {
    expect(problemasDosTermos({ titulo: TITULO_DO_MODELO, texto: TEXTO_DO_MODELO })).toEqual({})
  })

  it('cobre os sete assuntos da spec, um parágrafo para cada', () => {
    const titulos = paragrafos(TEXTO_DO_MODELO)
      .map((p) => p.split('\n')[0] ?? '')
      .filter((linha) => /^\d+\. /.test(linha))
    expect(titulos).toEqual([
      '1. Saúde e vacinas',
      '2. Pertences',
      '3. Alimentação e medicação',
      '4. Emergência veterinária',
      '5. Convivência',
      '6. Retirada do animal',
      '7. Cancelamento',
    ])
  })

  it('fala em animal, não em cão ou gato: a casa pode hospedar qualquer espécie', () => {
    expect(TEXTO_DO_MODELO).not.toMatch(/\b(cão|cães|cachorro|gato|gatos)\b/i)
  })
})
