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
 * - A lista dos acompanhamentos (`agenda.ler`: a recepção, o veterinário, a enfermagem, quem gere),
 *   do disparo mais recente, por cursor, com os filtros de situação e de "sem contato". A resposta
 *   é sempre relato do responsável, nunca medição da clínica.
 * - Registrar o contato (`prontuario.escrever` com CRMV): a nota é interna, nunca vai ao app. Sem
 *   nota, o corpo é `{}` (corpo vazio com `content-type` dá 400 no Fastify).
 *
 * Os erros vêm com `codigo` (`PREPARO_ITENS_DEMAIS`, `PREPARO_ITEM_INVALIDO` com `reason` e
 * `indice`, `POLITICA_DIAS_INVALIDOS`, `ACOMPANHAMENTO_TAXA_EXCEDIDA`); a tela decide por ele e
 * mostra a `message`.
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  AcompanhamentoDaClinicaDto,
  ItemDePreparoDto,
  KindDePreparo,
  operations,
  PaginaDeAcompanhamentosDto,
  PoliticaDeAcompanhamentoDto,
  PreparoDoTipoDto,
  SalvarPoliticaDeAcompanhamentoDto,
  SalvarPreparoDto,
  SituacaoRelatada,
} from '../contrato/openapi'
import { comIdempotencia } from '../idempotencia'

type ParceiroQuery = { parceiroId?: string | null }

const CLINICA = '/parceiro/portal/clinica'

export type PreparoDoTipo = PreparoDoTipoDto
export type ItemDePreparo = ItemDePreparoDto
export type PoliticaDeAcompanhamento = PoliticaDeAcompanhamentoDto
export type PoliticaDeAcompanhamentoSalva = SalvarPoliticaDeAcompanhamentoDto
export type TipoAlvoDoAcompanhamento = SalvarPoliticaDeAcompanhamentoDto['tiposAlvo'][number]
export type Acompanhamento = AcompanhamentoDaClinicaDto
export type PaginaDeAcompanhamentos = PaginaDeAcompanhamentosDto
export type Situacao = SituacaoRelatada

type QueryDaLista = NonNullable<
  operations['AcompanhamentoParceiroController_listar']['parameters']['query']
>

export type FiltrosDosAcompanhamentos = {
  situacao?: Situacao | null
  /** `true`: só os sem contato registrado. */
  semContato?: boolean
  pacienteId?: string | null
  status?: QueryDaLista['status'] | null
}

export const SITUACOES: readonly Situacao[] = ['PIOR', 'IGUAL', 'MELHOR']

/** O selo `acompanhamentosComPiora` e o aviso de piora abrem a lista assim. */
export const ROTA_DA_PIORA = '/clinica/acompanhamentos?situacao=PIOR&semContato=true'

/** A nota do contato: até 500, interna. */
export const NOTA_DO_CONTATO_MAX = 500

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

/* ------------------------------------------------------------------------ acompanhamentos */

export function listarAcompanhamentos(
  filtros: FiltrosDosAcompanhamentos & { cursor?: string | null; limit?: number },
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PaginaDeAcompanhamentos>>(
      comQuery(`${CLINICA}/acompanhamentos`, {
        parceiroId: params?.parceiroId,
        status: filtros.status,
        situacao: filtros.situacao,
        semContato: filtros.semContato ? 'true' : undefined,
        pacienteId: filtros.pacienteId,
        cursor: filtros.cursor,
        limit: filtros.limit ? String(filtros.limit) : undefined,
      }),
    ),
  )
}

/**
 * "Já falei com o responsável": grava quem e quando, com a nota interna se houver. Sem nota, `{}`.
 * Responde o item da lista. O primeiro contato fica: o segundo é 409
 * `ACOMPANHAMENTO_CONTATO_JA_REGISTRADO`.
 */
export function registrarContatoDoAcompanhamento(
  id: string,
  nota: string,
  chave: string,
  params?: ParceiroQuery,
) {
  const texto = nota.trim()
  return dados(
    apiFetch<ApiEnvelope<Acompanhamento>>(
      comQuery(`${CLINICA}/acompanhamentos/${encodeURIComponent(id)}/contato`, {
        parceiroId: params?.parceiroId,
      }),
      comIdempotencia(chave, {
        method: 'POST',
        body: JSON.stringify(texto ? { nota: texto } : {}),
      }),
    ),
  )
}
