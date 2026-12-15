/**
 * O erro do PDF lido pela API (ttl-nao-e-teto, PJ-V7KGUO): o que a tela mostra e quando oferece
 * "Tentar de novo". Guia `dezembro/guias/ttl-nao-e-teto.md`, tabela de erros.
 */

import { describe, expect, it } from 'vitest'

import { ApiError } from '@/service/api'

import { lerErroDoPdf } from '../pdf-pela-api'

const TEXTOS = {
  naoEncontrado: 'Não encontrado.',
  emInstantes: 'Tente de novo em instantes.',
  generico: 'Não deu para abrir o PDF.',
}

function erroDaApi(status: number, codigo: string, message: string, reason?: string) {
  return new ApiError(message, status, 'Erro', reason, { codigo })
}

describe('lerErroDoPdf', () => {
  it('429 OCUPADO: a frase da API e o botão "Tentar de novo"', () => {
    const lido = lerErroDoPdf(
      erroDaApi(429, 'PDF_LEITURA_TAXA_EXCEDIDA', 'Muitos PDFs abrindo agora.', 'OCUPADO'),
      TEXTOS,
    )
    expect(lido).toEqual({ mensagem: 'Muitos PDFs abrindo agora.', tentarDeNovo: true })
  })

  it('429 POR_HORA: a frase da API, sem o botão (a espera vai até 1 h)', () => {
    const lido = lerErroDoPdf(
      erroDaApi(429, 'PDF_LEITURA_TAXA_EXCEDIDA', 'Você abriu 60 PDFs nesta hora.', 'POR_HORA'),
      TEXTOS,
    )
    expect(lido).toEqual({ mensagem: 'Você abriu 60 PDFs nesta hora.', tentarDeNovo: false })
  })

  it('429 ATENDIMENTO_TAXA_EXCEDIDA: "Tente de novo em instantes"', () => {
    const lido = lerErroDoPdf(
      erroDaApi(429, 'ATENDIMENTO_TAXA_EXCEDIDA', 'Too many requests'),
      TEXTOS,
    )
    expect(lido).toEqual({ mensagem: 'Tente de novo em instantes.', tentarDeNovo: true })
  })

  it('403 OWNERSHIP_FORBIDDEN: "Não encontrado", sem dizer de quem é', () => {
    const lido = lerErroDoPdf(erroDaApi(403, 'OWNERSHIP_FORBIDDEN', 'Sem acesso.'), TEXTOS)
    expect(lido).toEqual({ mensagem: 'Não encontrado.', tentarDeNovo: false })
  })

  it('503 PDF_INDISPONIVEL_NA_LEITURA: a frase da API', () => {
    const lido = lerErroDoPdf(
      erroDaApi(503, 'PDF_INDISPONIVEL_NA_LEITURA', 'O arquivo não está disponível agora.'),
      TEXTOS,
    )
    expect(lido).toEqual({ mensagem: 'O arquivo não está disponível agora.', tentarDeNovo: false })
  })

  it('erro sem frase: o texto da casa', () => {
    expect(lerErroDoPdf(new Error(''), TEXTOS)).toEqual({
      mensagem: 'Não deu para abrir o PDF.',
      tentarDeNovo: false,
    })
  })
})
