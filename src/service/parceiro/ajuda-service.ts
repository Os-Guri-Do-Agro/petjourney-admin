/**
 * A ajuda do portal pela API (guia `ajuda-tour-e-suporte.md`, seções 1.1 a 1.3): os artigos de cada
 * tela, a busca, a central inteira, o artigo em blocos com o "Isso ajudou?" e os tours do primeiro
 * acesso. Rotas de quem é membro ativo, sem permissão da matriz, com `?parceiroId=`.
 *
 * A lista vazia é normal: nem toda tela tem artigo, e chave de tela desconhecida devolve vazio, sem
 * erro. O artigo indisponível (despublicado, inexistente ou fora do papel) responde 404
 * `AJUDA_ARTIGO_INDISPONIVEL`; a taxa, 429 `AJUDA_TAXA_EXCEDIDA` com `tenteDeNovoEmSegundos`.
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  ArtigoDaAjudaDto,
  BlocoDaAjudaDto,
  DestinoDoLinkDto,
  EstadoDoTour,
  EstadoDoTourGravadoDto,
  ListaDaAjudaDto,
  ResumoDoArtigoAjudaDto,
  TourDoPortalDto,
  ToursDoPortalDto,
  TrechoDaAjudaDto,
  VotoRegistradoDto,
} from '../contrato/openapi'

type ParceiroQuery = { parceiroId?: string | null }

const AJUDA = '/parceiro/portal/ajuda'

export type ResumoDoArtigo = ResumoDoArtigoAjudaDto
export type ArtigoDaAjuda = ArtigoDaAjudaDto
export type BlocoDaAjuda = BlocoDaAjudaDto
export type TrechoDaAjuda = TrechoDaAjudaDto
export type LinkDaAjuda = DestinoDoLinkDto
export type TourDoPortal = TourDoPortalDto
export type ToursDoPortal = ToursDoPortalDto
export type EstadoDoTourDoPortal = EstadoDoTour

/** Os tetos do guia: a busca começa em 2 letras, espera 300 ms de digitação, e o `limit` vai até 50. */
export const BUSCA_DA_AJUDA = { minimo: 2, esperaMs: 300, limite: 50 } as const

function comQuery(caminho: string, query: Record<string, string | number | null | undefined>) {
  const busca = new URLSearchParams()
  for (const [chave, valor] of Object.entries(query)) {
    if (valor !== undefined && valor !== null && valor !== '') busca.set(chave, String(valor))
  }
  const texto = busca.toString()

  return texto ? `${caminho}?${texto}` : caminho
}

async function dados<T>(promise: Promise<ApiEnvelope<T>>) {
  return (await promise).data
}

/**
 * Os artigos que a pessoa pode ler. Com `tela`, os daquela tela (na ordem do CMS); com `busca`, os
 * que casam com o texto; sem os dois, a central inteira.
 */
export async function listarArtigosDaAjuda(
  filtro: { tela?: string | null; busca?: string | null; limit?: number } = {},
  params?: ParceiroQuery,
): Promise<ResumoDoArtigo[]> {
  const lista = await dados(
    apiFetch<ApiEnvelope<ListaDaAjudaDto>>(
      comQuery(`${AJUDA}/artigos`, {
        parceiroId: params?.parceiroId,
        tela: filtro.tela,
        busca: filtro.busca,
        limit: filtro.limit,
      }),
    ),
  )

  return lista?.itens ?? []
}

/** O artigo em blocos, no idioma do pedido, com o meu voto (`meuVoto`). */
export function lerArtigoDaAjuda(slug: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ArtigoDaAjuda>>(
      comQuery(`${AJUDA}/artigos/${encodeURIComponent(slug)}`, { parceiroId: params?.parceiroId }),
    ),
  )
}

/** "Isso ajudou?": vale o último voto da pessoa. */
export function votarNoArtigoDaAjuda(slug: string, util: boolean, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<VotoRegistradoDto>>(
      comQuery(`${AJUDA}/artigos/${encodeURIComponent(slug)}/voto`, {
        parceiroId: params?.parceiroId,
      }),
      { method: 'PUT', body: JSON.stringify({ util }) },
    ),
  )
}

/** Os tours dos papéis da pessoa nesta clínica, na ordem, com `mostrarAgora` e os passos. */
export function listarToursDoPortal(params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ToursDoPortal>>(
      comQuery(`${AJUDA}/tours`, { parceiroId: params?.parceiroId }),
    ),
  )
}

/**
 * Grava o fim do tour: CONCLUIDO (último passo), PULADO ("Pular") ou VISTO (saiu no meio).
 * `keepalive`: o VISTO de quem fecha a aba sai mesmo com a página indo embora.
 */
export function gravarTourDoPortal(
  chave: string,
  estado: EstadoDoTourDoPortal,
  versao: number,
  params?: ParceiroQuery,
  opcoes: { keepalive?: boolean } = {},
) {
  return dados(
    apiFetch<ApiEnvelope<EstadoDoTourGravadoDto>>(
      comQuery(`${AJUDA}/tours/${encodeURIComponent(chave)}`, { parceiroId: params?.parceiroId }),
      {
        method: 'PUT',
        body: JSON.stringify({ estado, versao }),
        ...(opcoes.keepalive ? { keepalive: true } : {}),
      },
    ),
  )
}
