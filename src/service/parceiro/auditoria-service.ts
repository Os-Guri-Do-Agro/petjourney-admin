/**
 * A trilha de auditoria do estabelecimento (E1-05): quem leu, escreveu, publicou ou exportou dado
 * clínico, quando e em nome de quem. Nunca traz o conteúdo, só o nome dos campos; a exceção é o
 * `DADOS_DO_APP` (PJ-6FF6S8), que traz em `mudancas` o antes e o depois do que o cadastro do pet no
 * app preencheu na ficha, só para quem tem `paciente.ler`.
 *
 * Abre para quem tem `auditoria.ler` (dono e gestão). A trilha de um paciente só (`/pacientes/:id/
 * auditoria`) abre pela ficha, em "Ver na auditoria".
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type { EventoTrilhaDto, PaginaTrilhaDto } from '../contrato/openapi'

export type EventoDaTrilha = EventoTrilhaDto
export type AcaoDaTrilha = EventoTrilhaDto['acao']

export type FiltrosDaTrilha = {
  usuarioId?: string | null
  profissionalId?: string | null
  pacienteId?: string | null
  acao?: AcaoDaTrilha | null
  /** Instantes ISO: a API compara com `em`. */
  de?: string | null
  ate?: string | null
}

export const ACOES_DA_TRILHA: AcaoDaTrilha[] = [
  'LER',
  'CRIAR',
  'ALTERAR',
  'EXCLUIR',
  'FINALIZAR',
  'ANULAR',
  'PUBLICAR',
  'IMPRIMIR',
  'EXPORTAR',
  'LER_DADO_DO_APP',
  'DADOS_DO_APP',
]

type PedidoDaTrilha = FiltrosDaTrilha & { cursor?: string | null; limit?: number }

function comFiltros(caminho: string, entradas: Record<string, unknown>) {
  const search = new URLSearchParams()

  for (const [chave, valor] of Object.entries(entradas)) {
    if (valor != null && valor !== '') {
      search.set(chave, String(valor))
    }
  }

  const query = search.toString()

  return `${caminho}${query ? `?${query}` : ''}`
}

export async function listarTrilha(
  filtros: PedidoDaTrilha,
  params?: { parceiroId?: string | null },
): Promise<PaginaTrilhaDto> {
  const response = await apiFetch<ApiEnvelope<PaginaTrilhaDto>>(
    comFiltros('/parceiro/portal/auditoria', { parceiroId: params?.parceiroId, ...filtros }),
  )

  return response.data
}

/** A trilha de um paciente só: os mesmos filtros e o mesmo cursor, com o paciente no caminho. */
export async function listarTrilhaDoPaciente(
  pacienteId: string,
  filtros: Omit<PedidoDaTrilha, 'pacienteId'>,
  params?: { parceiroId?: string | null },
): Promise<PaginaTrilhaDto> {
  const response = await apiFetch<ApiEnvelope<PaginaTrilhaDto>>(
    comFiltros(`/parceiro/portal/pacientes/${encodeURIComponent(pacienteId)}/auditoria`, {
      parceiroId: params?.parceiroId,
      ...filtros,
    }),
  )

  return response.data
}
