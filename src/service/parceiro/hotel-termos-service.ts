/**
 * Os termos da casa aceitos no pedido de hospedagem (spec B3, Nevo PJ-7TH43K): a casa escreve os
 * termos em "A casa › Termos" e liga ou desliga a exigência do aceite. Cada vez que o título ou o
 * texto muda, nasce uma versão nova; o pedido guarda a versão aceita.
 *
 * - `GET /parceiro/portal/hotel/termos` (`hotel.ler`) e `PUT` (`{ ativo, titulo, texto }`, quem
 *   edita a casa). Só `ativo` mudou: a versão fica. Ligado com o texto vazio: 422
 *   `TERMOS_SEM_TEXTO`; título de 3 a 120 e texto até 20.000: 422 `TERMOS_INVALIDOS`.
 * - `GET .../termos/versoes` (mais nova primeiro) e `GET .../termos/versoes/:versao` (com o
 *   texto), para ler o que alguém aceitou.
 *
 * Enquanto a API não tem a rota, ela responde 404 (`semRotaAinda` do questionário): a aba some na
 * produção. Os tipos são daqui porque o contrato gerado ainda não os tem.
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'

export type TermosDaCasa = {
  /** Exigir o aceite no pedido. */
  ativo: boolean
  /** "Termos de hospedagem" por padrão. */
  titulo: string
  /** Texto simples com quebras de linha, até 20.000 caracteres. */
  texto: string
  /** 0: nunca publicado. */
  versao: number
  publicadoEm: string | null
  publicadoPorNome: string | null
}

export type TermosParaSalvar = Pick<TermosDaCasa, 'ativo' | 'titulo' | 'texto'>

export type VersaoDosTermos = {
  versao: number
  titulo: string
  publicadoEm: string
  publicadoPorNome: string | null
}

export type VersaoDosTermosComTexto = VersaoDosTermos & { texto: string }

/** O aceite guardado no pedido e na reserva. */
export type AceiteDosTermos = {
  versao: number
  titulo: string
  aceitoEm: string
  canal: 'APP' | 'LINK'
  aceitoPorNome: string
}

export const TERMOS_TITULO_MIN = 3
export const TERMOS_TITULO_MAX = 120
export const TERMOS_TEXTO_MAX = 20_000

type ParceiroQuery = { parceiroId?: string | null }

const CAMINHO = '/parceiro/portal/hotel/termos'

function comParceiro(caminho: string, params?: ParceiroQuery) {
  return params?.parceiroId
    ? `${caminho}?${new URLSearchParams({ parceiroId: params.parceiroId })}`
    : caminho
}

export async function lerTermos(params?: ParceiroQuery) {
  return (await apiFetch<ApiEnvelope<TermosDaCasa>>(comParceiro(CAMINHO, params))).data
}

export async function salvarTermos(corpo: TermosParaSalvar, params?: ParceiroQuery) {
  return (
    await apiFetch<ApiEnvelope<TermosDaCasa>>(comParceiro(CAMINHO, params), {
      method: 'PUT',
      body: JSON.stringify(corpo),
    })
  ).data
}

export async function listarVersoesDosTermos(params?: ParceiroQuery) {
  return (await apiFetch<ApiEnvelope<VersaoDosTermos[]>>(comParceiro(`${CAMINHO}/versoes`, params)))
    .data
}

export async function lerVersaoDosTermos(versao: number, params?: ParceiroQuery) {
  return (
    await apiFetch<ApiEnvelope<VersaoDosTermosComTexto>>(
      comParceiro(`${CAMINHO}/versoes/${encodeURIComponent(String(versao))}`, params),
    )
  ).data
}
