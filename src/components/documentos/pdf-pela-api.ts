/**
 * O erro do PDF lido pela API (ttl-nao-e-teto, PJ-V7KGUO): o do documento anulado e o da receita
 * cancelada. Guia `dezembro/guias/ttl-nao-e-teto.md`, tabela de erros.
 *
 * - 429 `PDF_LEITURA_TAXA_EXCEDIDA` com `reason` `OCUPADO` (o servidor já abre 6 PDFs ao mesmo
 *   tempo): a frase da API e "Tentar de novo". A tela nunca repete sozinha.
 * - 429 `PDF_LEITURA_TAXA_EXCEDIDA` com `POR_HORA` (60 por hora por pessoa; a espera vai até 1 h):
 *   a frase da API, sem o botão.
 * - 429 `ATENDIMENTO_TAXA_EXCEDIDA`: "Tente de novo em instantes", com o botão.
 * - 403 `OWNERSHIP_FORBIDDEN`: "não encontrado" (de outra clínica ou inexistente, o mesmo 403).
 * - 503 `PDF_INDISPONIVEL_NA_LEITURA` e o resto: a frase da API.
 */
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { ApiError } from '@/service/api'

export type ErroDoPdf = { mensagem: string; tentarDeNovo: boolean }

export type TextosDoErroDoPdf = {
  naoEncontrado: string
  emInstantes: string
  generico: string
}

export function lerErroDoPdf(err: unknown, textos: TextosDoErroDoPdf): ErroDoPdf {
  const lido = lerErroDoCadastro(err, textos.generico)
  const reason = err instanceof ApiError ? err.reason : undefined

  if (lido.codigo === 'PDF_LEITURA_TAXA_EXCEDIDA') {
    return { mensagem: lido.mensagem, tentarDeNovo: reason === 'OCUPADO' }
  }
  if (lido.codigo === 'ATENDIMENTO_TAXA_EXCEDIDA') {
    return { mensagem: textos.emInstantes, tentarDeNovo: true }
  }
  if (lido.codigo === 'OWNERSHIP_FORBIDDEN') {
    return { mensagem: textos.naoEncontrado, tentarDeNovo: false }
  }
  return { mensagem: lido.mensagem, tentarDeNovo: false }
}
