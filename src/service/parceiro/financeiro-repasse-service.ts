/**
 * O repasse por profissional (dezembro de 2026, guia "repasse, maquininhas, convênios e
 * conciliação", seção 1). Rotas em `/parceiro/portal/financeiro/repasse`, com `?parceiroId=`.
 *
 * O repasse é a **participação** do profissional sobre o que a clínica recebeu de verdade de cada
 * item. A regra que vale é a do dia em que a conta fechou, na precedência item da tabela >
 * categoria > padrão. Regra não se edita: mudar é criar outra com `substituir`.
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  CriarRegraDeRepasseDto,
  EncerramentoDeRegraDto,
  ListaDeRegrasDto,
  RegraDeRepasseDto,
  RegrasDoProfissionalDto,
} from '../contrato/openapi'
import { comQuery, dados, doParceiro, FINANCEIRO, json } from './financeiro-service'

type ParceiroQuery = { parceiroId?: string | null }

const REPASSE = `${FINANCEIRO}/repasse`

export type RegraDeRepasse = RegraDeRepasseDto
export type RegrasDoProfissional = RegrasDoProfissionalDto
export type ListaDeRegras = ListaDeRegrasDto
export type NovaRegraDeRepasse = CriarRegraDeRepasseDto
export type EncerramentoDeRegra = EncerramentoDeRegraDto
export type AlvoDaRegra = RegraDeRepasseDto['alvo']
export type ModoDaRegra = RegraDeRepasseDto['modo']

/** A regra começa até 366 dias para trás ou para a frente; percentual de 0,01% a 100%. */
export const DIAS_DA_VIGENCIA_MAX = 366
export const PERCENTUAL_BP_MAX = 10_000

/**
 * `GET /repasse/regras?profissionalId&incluirEncerradas` (financeiro.ler): por profissional, a
 * padrão, as por categoria e por item vigentes hoje, as futuras e (se pedir) as encerradas.
 */
export function listarRegrasDeRepasse(
  filtro: { profissionalId?: string | null; incluirEncerradas?: boolean } = {},
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ListaDeRegras>>(
      comQuery(`${REPASSE}/regras`, {
        parceiroId: params?.parceiroId,
        profissionalId: filtro.profissionalId,
        incluirEncerradas: filtro.incluirEncerradas ? true : undefined,
      }),
    ),
  )
}

/**
 * `POST /repasse/regras` (financeiro.gerir): sem item e sem categoria, a padrão do profissional.
 * Recusas: `REPASSE_REGRA_INVALIDA` (MODO, ITEM_E_CATEGORIA, TAXA_SO_NO_PERCENTUAL,
 * CATEGORIA_NAO_E_RECEITA, VIGENCIA, JA_VIGENTE com `regraId`, VIGENCIA_SOBREPOSTA,
 * VIGENCIA_EM_PERIODO_FECHADO com `fechadoAte`, JA_ENCERRADA) e `FINANCEIRO_LIMITE`.
 */
export function criarRegraDeRepasse(corpo: NovaRegraDeRepasse, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<RegraDeRepasse>>(
      doParceiro(`${REPASSE}/regras`, params),
      json('POST', corpo),
    ),
  )
}

/**
 * `POST /repasse/regras/:id/encerrar` (financeiro.gerir): o último dia da regra (padrão hoje). A
 * regra que ainda não começou é apagada (`apagada: true`, nunca valeu para nada).
 */
export function encerrarRegraDeRepasse(
  id: string,
  vigenteAte: string | null = null,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<EncerramentoDeRegra>>(
      doParceiro(`${REPASSE}/regras/${encodeURIComponent(id)}/encerrar`, params),
      json('POST', vigenteAte ? { vigenteAte } : {}),
    ),
  )
}
