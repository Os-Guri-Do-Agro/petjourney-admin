/**
 * Preparo e acompanhamento pós-atendimento (guia `preparo-e-acompanhamento.md`), módulo CLÍNICA,
 * com `?parceiroId=`.
 *
 * - O preparo de cada tipo de atendimento: o que o responsável faz antes (jejum com as horas, o que
 *   levar), até 8 itens, na ordem da clínica. O `PUT` substitui a lista inteira; `itens: []` apaga.
 *   Ler e salvar pedem `estabelecimento.editar` (o dono e o gestor).
 * - A política do acompanhamento: ligado ou não, em quais dias depois (de 1 a 3, cada um de 1 a 14)
 *   e para quais tipos. Também `estabelecimento.editar` para ler e salvar. Vale para os
 *   atendimentos finalizados dali em diante; desligar também segura os já agendados.
 *
 * Os erros vêm com `codigo` (`PREPARO_ITENS_DEMAIS`, `PREPARO_ITEM_INVALIDO` com `reason` e
 * `indice`, `POLITICA_DIAS_INVALIDOS`, `ACOMPANHAMENTO_TAXA_EXCEDIDA`); a tela decide por ele e
 * mostra a `message`.
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  ItemDePreparoDto,
  KindDePreparo,
  PoliticaDeAcompanhamentoDto,
  PreparoDoTipoDto,
  SalvarPoliticaDeAcompanhamentoDto,
  SalvarPreparoDto,
} from '../contrato/openapi'

type ParceiroQuery = { parceiroId?: string | null }

const CLINICA = '/parceiro/portal/clinica'

export type PreparoDoTipo = PreparoDoTipoDto
export type ItemDePreparo = ItemDePreparoDto
export type PoliticaDeAcompanhamento = PoliticaDeAcompanhamentoDto
export type PoliticaDeAcompanhamentoSalva = SalvarPoliticaDeAcompanhamentoDto
export type TipoAlvoDoAcompanhamento = SalvarPoliticaDeAcompanhamentoDto['tiposAlvo'][number]
/** Os itens do preparo, na ordem em que a tela os oferece. */
export const KINDS_DE_PREPARO: readonly KindDePreparo[] = [
  'JEJUM_ALIMENTO',
  'JEJUM_AGUA',
  'TRAZER_EXAMES',
  'TRAZER_AMOSTRA',
  'TRANSPORTE',
  'SUSPENDER_MEDICACAO',
  'OUTRO',
]

/** Os jejuns pedem as horas; nenhum outro item as aceita (400 `HORAS_SO_NO_JEJUM`). */
export const KINDS_COM_HORAS: readonly KindDePreparo[] = ['JEJUM_ALIMENTO', 'JEJUM_AGUA']

/** Cada item aparece uma vez, menos a orientação livre. */
export const KIND_LIVRE: KindDePreparo = 'OUTRO'

export function pedeHoras(kind: KindDePreparo) {
  return KINDS_COM_HORAS.includes(kind)
}

function comQuery(caminho: string, query: Record<string, string | null | undefined>) {
  const busca = new URLSearchParams()
  for (const [chave, valor] of Object.entries(query)) {
    if (valor !== undefined && valor !== null && valor !== '') busca.set(chave, valor)
  }
  const texto = busca.toString()

  return texto ? `${caminho}?${texto}` : caminho
}

async function dados<T>(promise: Promise<ApiEnvelope<T>>) {
  return (await promise).data
}

function put(corpo: unknown): RequestInit {
  return { method: 'PUT', body: JSON.stringify(corpo) }
}

/* -------------------------------------------------------------------------------- preparo */

export function obterPreparo(tipoId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<PreparoDoTipo>>(
      comQuery(`${CLINICA}/tipos-de-atendimento/${encodeURIComponent(tipoId)}/preparo`, {
        parceiroId: params?.parceiroId,
      }),
    ),
  )
}

/** Substitui a lista inteira, na ordem enviada; `itens: []` apaga o preparo. */
export function salvarPreparo(tipoId: string, corpo: SalvarPreparoDto, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<PreparoDoTipo>>(
      comQuery(`${CLINICA}/tipos-de-atendimento/${encodeURIComponent(tipoId)}/preparo`, {
        parceiroId: params?.parceiroId,
      }),
      put(corpo),
    ),
  )
}

/* ------------------------------------------------------------- política do acompanhamento */

export function obterPoliticaDeAcompanhamento(params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<PoliticaDeAcompanhamento>>(
      comQuery(`${CLINICA}/politica-de-acompanhamento`, { parceiroId: params?.parceiroId }),
    ),
  )
}

export function salvarPoliticaDeAcompanhamento(
  politica: PoliticaDeAcompanhamentoSalva,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PoliticaDeAcompanhamento>>(
      comQuery(`${CLINICA}/politica-de-acompanhamento`, { parceiroId: params?.parceiroId }),
      put(politica),
    ),
  )
}
