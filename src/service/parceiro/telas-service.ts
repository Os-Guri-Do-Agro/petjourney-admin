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
import type { TelaDaAgendaDto, TelaDaFichaDto, TelaDoPainelDoHotelDto } from '../contrato/openapi'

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

/* ---------------------------------------------------------------------------- agenda do dia */

export type TelaDaAgenda = TelaDaAgendaDto

/**
 * A agenda do dia (seção 2): o dia (igual a `agenda/dia`), os tipos, as salas, quem atende na
 * agenda (`equipe`, no lugar de `profissionais?ativo=true&atendeNaAgenda=true`), os seis números da
 * política e, só com `caixa.operar`, a conta de cada atendimento do dia (`contas`). Leva `ETag`.
 */
export function lerTelaDaAgenda(
  filtro: { data: string; agrupar: 'PROFISSIONAL' | 'SALA' },
  params?: ParceiroQuery,
) {
  return ler<TelaDaAgenda>('/parceiro/portal/clinica/telas/agenda', {
    data: filtro.data,
    agrupar: filtro.agrupar,
    parceiroId: params?.parceiroId,
  })
}

/* -------------------------------------------------------------------------- ficha do paciente */

export type TelaDaFicha = TelaDaFichaDto
export type PartesDaFicha = TelaDaFichaDto['partes']
export type NomeDaParteDaFicha = TelaDaFichaDto['semPermissao'][number]
export type ParteDaFicha<K extends keyof PartesDaFicha> = NonNullable<PartesDaFicha[K]>

/**
 * A ficha do paciente (seção 5): o paciente (igual a `GET .../pacientes/:id`) e as partes da
 * ficha, cada uma igual à rota de sempre dela. As cinco do prontuário (resumo do app, resumo dos
 * documentos, linha do tempo, tratamentos, documentos) só com `prontuario.ler`: sem ela, nem vêm
 * e aparecem em `semPermissao`. `Cache-Control: no-store`.
 */
export function lerTelaDaFicha(pacienteId: string, params?: ParceiroQuery) {
  return ler<TelaDaFicha>(
    `/parceiro/portal/clinica/telas/ficha/${encodeURIComponent(pacienteId)}`,
    { parceiroId: params?.parceiroId },
  )
}

/**
 * O que um pedaço da tela faz com a parte que recebeu:
 * - `dados`: o que mostrar já (a lista cortada também);
 * - `naoLiberado`: `NAO_LIBERADO`, o estado "não liberado" que o pedaço já tem, sem "tentar de novo";
 * - `pedirARota`: sem a parte (a tela não veio), com `ok: false` por outro motivo, ou cortada
 *   (`truncado`, a lista inteira vem da rota de sempre, do começo).
 */
export function usoDaParte<T>(parte: ParteDaTela<T> | undefined | null): {
  dados: T | null
  naoLiberado: boolean
  pedirARota: boolean
} {
  if (!parte) return { dados: null, naoLiberado: false, pedirARota: true }
  if (parte.ok && parte.dados !== undefined) {
    return { dados: parte.dados, naoLiberado: false, pedirARota: Boolean(parte.truncado) }
  }
  if (parte.motivo === 'NAO_LIBERADO') return { dados: null, naoLiberado: true, pedirARota: false }
  return { dados: null, naoLiberado: false, pedirARota: true }
}
