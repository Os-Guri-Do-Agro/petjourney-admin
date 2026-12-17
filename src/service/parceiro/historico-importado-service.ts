/**
 * O histórico importado no prontuário (guia `importacao-historico-clinico.md`, "Leitura no
 * prontuário"): as consultas, os pesos e os anexos que a clínica trouxe de outro sistema, somente
 * leitura, do mais recente. As vacinas importadas não passam por aqui: entram na carteira como dose
 * de outro lugar.
 *
 * `titulo` e `texto` são texto puro, como vieram (o sistema antigo exporta HTML): a tela mostra
 * como texto, nunca interpreta. Quem lê: `prontuario.ler`.
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  PaginaRegistrosImportadosDto,
  RegistroImportadoDetalheDto,
  RegistroImportadoDto,
} from '../contrato/openapi'

export type RegistroImportado = RegistroImportadoDto
export type RegistroImportadoDetalhe = RegistroImportadoDetalheDto
export type PaginaDeRegistrosImportados = PaginaRegistrosImportadosDto
export type TipoDoRegistroImportado = RegistroImportadoDto['tipo']
export type CategoriaDoAnexoImportado = NonNullable<RegistroImportadoDto['categoria']>

/** A página vai até 50; a ficha pede poucos e o resto pelo cursor. */
export const REGISTROS_POR_PAGINA = 50

type ParceiroQuery = { parceiroId?: string | null }

function comQuery(
  caminho: string,
  query: Record<string, string | number | boolean | null | undefined>,
) {
  const busca = new URLSearchParams()
  for (const [chave, valor] of Object.entries(query)) {
    if (valor !== undefined && valor !== null && valor !== '') busca.set(chave, String(valor))
  }
  const texto = busca.toString()

  return texto ? `${caminho}?${texto}` : caminho
}

/** Do mais recente; `tipo` filtra (consulta, peso ou anexo). 400 `CURSOR_INVALIDO`. */
export async function listarHistoricoImportado(
  pacienteId: string,
  pagina: { tipo?: TipoDoRegistroImportado | null; limite?: number; cursor?: string | null } = {},
  params?: ParceiroQuery,
) {
  const resposta = await apiFetch<ApiEnvelope<PaginaDeRegistrosImportados>>(
    comQuery(`/parceiro/portal/pacientes/${encodeURIComponent(pacienteId)}/historico-importado`, {
      parceiroId: params?.parceiroId,
      tipo: pagina.tipo,
      limite: Math.min(pagina.limite ?? 20, REGISTROS_POR_PAGINA),
      cursor: pagina.cursor,
    }),
  )
  return resposta.data
}

/**
 * O registro com o `texto` da consulta e a `url` do anexo (assinada, 15 minutos). Sem a URL,
 * 503 `HISTORICO_ARQUIVO_INDISPONIVEL`: o resto do registro continua valendo.
 */
export async function obterRegistroImportado(id: string, params?: ParceiroQuery) {
  const resposta = await apiFetch<ApiEnvelope<RegistroImportadoDetalhe>>(
    comQuery(`/parceiro/portal/historico-importado/${encodeURIComponent(id)}`, {
      parceiroId: params?.parceiroId,
    }),
  )
  return resposta.data
}
