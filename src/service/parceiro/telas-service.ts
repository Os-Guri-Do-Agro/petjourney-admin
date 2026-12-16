/**
 * As telas numa resposta (guia `bff-telas.md`, dezembro de 2026).
 *
 * Algumas telas abriam com 5 a 12 pedidos à API, alguns esperando outros. Cada uma agora tem uma rota
 * que traz tudo de uma vez, montada pelo servidor com as mesmas regras das rotas de sempre, que
 * continuam valendo. Toda parte opcional vem com `ok`: com `ok: false`, só aquela parte faltou, e a
 * tela pede a rota de sempre daquela parte (ou mostra "não carregou" naquele pedaço).
 *
 * O painel do hotel e a agenda do dia levam `ETag` (`private, no-cache`): o navegador manda o
 * `If-None-Match` sozinho na releitura e, sem mudança, usa a cópia dele (a API responde 304 sem
 * corpo). Por isso nada aqui guarda a resposta em outro cache.
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type { TelaDoPainelDoHotelDto } from '../contrato/openapi'

type ParceiroQuery = { parceiroId?: string | null }

function comQuery(caminho: string, query: Record<string, string | number | null | undefined>) {
  const busca = new URLSearchParams()
  for (const [chave, valor] of Object.entries(query)) {
    if (valor !== undefined && valor !== null && valor !== '') busca.set(chave, String(valor))
  }
  const texto = busca.toString()
  return texto ? `${caminho}?${texto}` : caminho
}

async function ler<T>(caminho: string, query: Record<string, string | number | null | undefined>) {
  const resposta = await apiFetch<ApiEnvelope<T>>(comQuery(caminho, query))
  return resposta.data
}

/** Uma parte opcional de uma tela: `dados` com `ok: true`; o `motivo` com `ok: false`. */
export type ParteDaTela<T> = {
  ok: boolean
  dados?: T
  truncado?: boolean
  motivo?: 'FALHOU' | 'TEMPO_ESGOTADO' | 'OCUPADO' | 'NAO_LIBERADO'
}

/** Os dados da parte, ou `null` quando ela faltou (qualquer motivo) ou nem veio (sem permissão). */
export function dadosDaParte<T>(parte: ParteDaTela<T> | undefined | null): T | null {
  return parte?.ok && parte.dados !== undefined ? parte.dados : null
}

/* -------------------------------------------------------------------------- painel do hotel */

export type TelaDoPainelDoHotel = TelaDoPainelDoHotelDto
export type SaidaDoPainel = NonNullable<TelaDoPainelDoHotelDto['saidas']['dados']>['itens'][number]
export type ImpedimentoDaSaida = SaidaDoPainel['impedimentos'][number]

/**
 * O painel do hotel (seção 8): hóspedes, prancheta do dia, passagem (só com `hotel.rotina`),
 * reservas de hoje e as saídas com os impedimentos do check-out e o saldo (só com `hotel.valores`).
 * O catálogo continua em `GET .../hotel/catalogos`.
 */
export function lerTelaDoPainelDoHotel(params?: ParceiroQuery) {
  return ler<TelaDoPainelDoHotel>('/parceiro/portal/hotel/telas/painel', {
    parceiroId: params?.parceiroId,
  })
}
