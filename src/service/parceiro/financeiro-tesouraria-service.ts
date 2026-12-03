/**
 * A tesouraria da clínica (dezembro de 2026, guia "contas a pagar, caixa e banco, DRE e fluxo",
 * seção "Caixa e banco"): o saldo de cada conta até um dia, o extrato (o livro) e os ajustes feitos
 * nesta tela, e a transferência entre contas. Rotas em `/parceiro/portal/financeiro`, com
 * `?parceiroId=`. Ler é `financeiro.ler`; lançar e estornar o ajuste e a transferência,
 * `financeiro.gerir`.
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  AjustarSaldoDto,
  EstornarLancamentoDto,
  ExtratoDto,
  LancamentoDto,
  LinhaDoExtratoDto,
  SaldoDaContaDto,
  SaldosDto,
  TransferenciaDto,
  TransferirDto,
} from '../contrato/openapi'
import { comQuery, dados, doParceiro, FINANCEIRO, json } from './financeiro-service'

type ParceiroQuery = { parceiroId?: string | null }

export type Saldos = SaldosDto
export type SaldoDaConta = SaldoDaContaDto
export type Extrato = ExtratoDto
export type LinhaDoExtrato = LinhaDoExtratoDto
export type TipoDeLinhaDoExtrato = LinhaDoExtratoDto['tipo']
export type Lancamento = LancamentoDto
export type AjusteDeSaldo = AjustarSaldoDto
export type NovaTransferencia = TransferirDto
export type Transferencia = TransferenciaDto

/** O extrato vai até 366 dias; o padrão é 30 dias antes do "até". */
export const DIAS_DO_EXTRATO_MAX = 366
export const DIAS_DO_EXTRATO_PADRAO = 30
export const DESCRICAO_DO_AJUSTE_MIN = 3
export const DESCRICAO_DO_AJUSTE_MAX = 300
export const MOTIVO_DO_ESTORNO_DO_AJUSTE_MIN = 10
export const MOTIVO_DO_ESTORNO_DO_AJUSTE_MAX = 300
export const DESCRICAO_DA_TRANSFERENCIA_MIN = 3
export const DESCRICAO_DA_TRANSFERENCIA_MAX = 300

/**
 * `GET /saldos?ate` (financeiro.ler): o saldo de cada conta ao fim do dia (padrão hoje) e o total. É
 * o mesmo número do `saldoCentavos` da lista de contas (as duas leem a mesma fonte).
 */
export function obterSaldos(ate: string | null = null, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Saldos>>(
      comQuery(`${FINANCEIRO}/saldos`, { parceiroId: params?.parceiroId, ate }),
    ),
  )
}

/**
 * `GET /extrato?contaId&de&ate&cursor` (financeiro.ler): o livro de uma conta ou de todas, com o
 * saldo depois de cada linha e o saldo de antes do período. Até 366 dias; 50 por vez pelo cursor.
 */
export function listarExtrato(
  filtro: {
    contaId?: string | null
    de?: string | null
    ate?: string | null
    cursor?: string | null
    limit?: number | null
  } = {},
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<Extrato>>(
      comQuery(`${FINANCEIRO}/extrato`, {
        parceiroId: params?.parceiroId,
        contaId: filtro.contaId,
        de: filtro.de,
        ate: filtro.ate,
        cursor: filtro.cursor,
        limit: filtro.limit,
      }),
    ),
  )
}

/**
 * `POST /contas/:id/ajustes` (financeiro.gerir): o saldo inicial (sem categoria: vai para "Saldo
 * inicial", fora do DRE) ou a diferença do extrato (com a categoria). Positivo entra, negativo sai;
 * nunca zero. A gaveta do caixa não recebe ajuste (ela mexe pela sangria e pelo suprimento).
 */
export function lancarAjuste(contaId: string, corpo: AjusteDeSaldo, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Lancamento>>(
      doParceiro(`${FINANCEIRO}/contas/${encodeURIComponent(contaId)}/ajustes`, params),
      json('POST', corpo),
    ),
  )
}

/**
 * `POST /ajustes/:id/estornar` (financeiro.gerir): desfaz o ajuste feito em Caixa e banco
 * (`estornavelNaTesouraria`), com o motivo de 10 a 300 letras. O de outra tela se desfaz lá.
 */
export function estornarAjuste(id: string, motivo: string, params?: ParceiroQuery) {
  const corpo: EstornarLancamentoDto = { motivo }
  return dados(
    apiFetch<ApiEnvelope<Lancamento>>(
      doParceiro(`${FINANCEIRO}/ajustes/${encodeURIComponent(id)}/estornar`, params),
      json('POST', corpo),
    ),
  )
}

/**
 * `POST /transferencias` (financeiro.gerir): leva o dinheiro de uma conta para outra (o depósito do
 * cofre no banco), com o dia (até hoje, até 366 dias para trás) e a descrição. As duas pernas nascem
 * juntas, com a forma TRANSFERENCIA. A gaveta do caixa não entra (ela usa sangria e suprimento).
 * Recusas: `FINANCEIRO_CONTA_INVALIDA` (`MESMA_CONTA`, `INATIVA`, `GAVETA_PELO_CAIXA`),
 * `CONTA_FINANCEIRA_SEM_SALDO` (o cofre não fica negativo; `saldoCentavos`),
 * `FINANCEIRO_PERIODO_FECHADO`.
 */
export function transferir(corpo: NovaTransferencia, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Transferencia>>(
      doParceiro(`${FINANCEIRO}/transferencias`, params),
      json('POST', corpo),
    ),
  )
}

/**
 * `POST /transferencias/:id/estornar` (financeiro.gerir): desfaz as duas pernas, pelo id de
 * qualquer uma, com o motivo de 10 a 300 letras. `LANCAMENTO_JA_ESTORNADO`: alguém já desfez;
 * `CONTA_FINANCEIRA_SEM_SALDO`: o cofre que recebeu já gastou o dinheiro.
 */
export function estornarTransferencia(
  lancamentoId: string,
  motivo: string,
  params?: ParceiroQuery,
) {
  const corpo: EstornarLancamentoDto = { motivo }
  return dados(
    apiFetch<ApiEnvelope<Transferencia>>(
      doParceiro(
        `${FINANCEIRO}/transferencias/${encodeURIComponent(lancamentoId)}/estornar`,
        params,
      ),
      json('POST', corpo),
    ),
  )
}

/**
 * A linha do extrato é uma perna de transferência feita em Caixa e banco, e se desfaz aqui. A
 * sangria e o suprimento do caixa também gravam uma perna TRANSFERENCIA_* (no cofre), mas com a forma
 * DINHEIRO: essas se desfazem pelo caixa.
 */
export function transferenciaDaTesouraria(linha: LinhaDoExtrato) {
  return (
    (linha.tipo === 'TRANSFERENCIA_SAIDA' || linha.tipo === 'TRANSFERENCIA_ENTRADA') &&
    linha.forma === 'TRANSFERENCIA' &&
    Boolean(linha.parTransferenciaId)
  )
}
