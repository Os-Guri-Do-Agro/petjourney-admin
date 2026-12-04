/**
 * A forma de um pagamento que entra junto com outra ação (PJ-OJJOMM, guia do financeiro integrado,
 * "Hotel: o pagamento com a forma"): o confirmar e o check-out do hotel mandam `pagamento` com os
 * mesmos campos do pagamento da conta, sem o valor (o valor é a diferença do total pago).
 *
 * Aqui ficam as regras sem tela: o que a pessoa escolheu, o que falta escolher e o corpo que vai à
 * API. A tela é a `FormaDoPagamento.vue`.
 */
import { centavosDeReais } from '@/components/financeiro/regras-do-financeiro'
import {
  FORMAS_DE_RECEBER,
  type Bandeira,
  type FormaDePagamento,
  type PagamentoNaConta,
} from '@/service/parceiro/financeiro-service'

/** O que se escolhe na tela (os valores em reais, como nos campos de dinheiro). */
export type EscolhaDaForma = {
  forma: FormaDePagamento
  /** Dinheiro: o que o cliente entregou, para o troco. */
  entregue: number | null
  maquininhaId: string | null
  bandeira: Bandeira | null
  parcelas: number | null
  nsu: string
  autorizacao: string
  contaFinanceiraId: string | null
  convenioId: string | null
}

/**
 * As formas que entram junto com outra ação: as do balcão, menos o crédito do cliente (a tela do
 * hotel não sabe o haver de quem paga; ele se usa na conta da reserva).
 */
export const FORMAS_JUNTO: readonly FormaDePagamento[] = FORMAS_DE_RECEBER.filter(
  (forma) => forma !== 'CREDITO_DO_CLIENTE',
)

export function escolhaVazia(): EscolhaDaForma {
  return {
    forma: 'DINHEIRO',
    entregue: null,
    maquininhaId: null,
    bandeira: null,
    parcelas: 1,
    nsu: '',
    autorizacao: '',
    contaFinanceiraId: null,
    convenioId: null,
  }
}

export function ehCartao(forma: FormaDePagamento) {
  return forma === 'CARTAO_CREDITO' || forma === 'CARTAO_DEBITO'
}

/** Pix, transferência, boleto e outro caem numa conta (banco). */
export function usaConta(forma: FormaDePagamento) {
  return forma === 'PIX' || forma === 'TRANSFERENCIA' || forma === 'BOLETO' || forma === 'OUTRO'
}

/** O troco do dinheiro: o que o cliente entregou além do que entra. */
export function trocoDaEscolha(escolha: EscolhaDaForma, valorCentavos: number) {
  const entregue = centavosDeReais(escolha.entregue)
  return escolha.forma === 'DINHEIRO' && entregue !== null && entregue > valorCentavos
    ? entregue - valorCentavos
    : 0
}

export type FaltaNaEscolha = '' | 'ENTREGUE_CURTO' | 'SEM_MAQUININHA' | 'SEM_CONVENIO'

/** O que impede mandar: o dinheiro entregue a menos, o cartão sem maquininha, o convênio sem qual. */
export function faltaNaEscolha(escolha: EscolhaDaForma, valorCentavos: number): FaltaNaEscolha {
  const entregue = centavosDeReais(escolha.entregue)
  if (escolha.forma === 'DINHEIRO' && entregue !== null && entregue < valorCentavos)
    return 'ENTREGUE_CURTO'
  if (ehCartao(escolha.forma) && !escolha.maquininhaId) return 'SEM_MAQUININHA'
  if (escolha.forma === 'CONVENIO' && !escolha.convenioId) return 'SEM_CONVENIO'
  return ''
}

/**
 * A chave do pagamento: um UUID, que nunca começa com os prefixos que a API guarda para si
 * (`hotel-` e `pix-`) e cabe nos 8 a 80 caracteres de letras, números e `-`.
 */
export function novaChaveDoPagamento() {
  return crypto.randomUUID()
}

/** O corpo de `pagamento`: só os campos da forma escolhida, nunca `null` (a API recusa nulos). */
export function pagamentoDaEscolha(escolha: EscolhaDaForma, chave: string): PagamentoNaConta {
  const base: PagamentoNaConta = { forma: escolha.forma, chaveIdempotencia: chave }
  const entregue = centavosDeReais(escolha.entregue)

  if (escolha.forma === 'DINHEIRO')
    return entregue ? { ...base, valorEntregueCentavos: entregue } : base

  if (ehCartao(escolha.forma)) {
    return {
      ...base,
      ...(escolha.maquininhaId ? { maquininhaId: escolha.maquininhaId } : {}),
      ...(escolha.bandeira ? { bandeira: escolha.bandeira } : {}),
      ...(escolha.forma === 'CARTAO_CREDITO' ? { parcelas: escolha.parcelas ?? 1 } : {}),
      ...(escolha.nsu.trim() ? { nsu: escolha.nsu.trim() } : {}),
      ...(escolha.autorizacao.trim() ? { autorizacao: escolha.autorizacao.trim() } : {}),
    }
  }

  if (usaConta(escolha.forma) && escolha.contaFinanceiraId)
    return { ...base, contaFinanceiraId: escolha.contaFinanceiraId }
  if (escolha.forma === 'CONVENIO' && escolha.convenioId)
    return { ...base, convenioId: escolha.convenioId }
  return base
}
