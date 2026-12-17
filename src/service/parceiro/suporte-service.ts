/**
 * Os chamados de suporte pela API (guia `ajuda-tour-e-suporte.md`, 1.4 e 1.5): abrir com protocolo
 * SUP, anexar na mensagem, a lista (os meus ou, com `suporte.gerir`, os da clínica), a conversa com
 * as 50 mensagens mais novas e as anteriores pelo cursor, responder, marcar como resolvido e abrir
 * o anexo pela URL assinada de 15 minutos. Rotas de membro ativo, com `?parceiroId=`.
 *
 * O envio do chamado é em dois passos: o chamado (com `Idempotency-Key`, para o duplo clique não
 * abrir dois) e depois cada anexo na primeira mensagem, um arquivo por pedido, até 30 minutos depois
 * dela. Os erros vêm com `codigo` (`SUPORTE_LIMITE_DE_ABERTOS`, `SUPORTE_LIMITE_DE_ANEXOS`,
 * `UPLOAD_TIPO_NAO_PERMITIDO`, `SUPORTE_TAXA_EXCEDIDA`...): a tela decide por ele e mostra a
 * `message`, que já vem no idioma.
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  AbrirChamadoDto,
  AnexoDoChamadoDto,
  CategoriaChamado,
  ChamadoDoPortalDto,
  ListaDeChamadosDto,
  MensagemDoChamadoRespostaDto,
  PaginaDeMensagensDto,
  ResumoDoChamadoDto,
  StatusChamado,
  UrlDoAnexoDto,
} from '../contrato/openapi'
import { comIdempotencia } from '../idempotencia'
import { MB, type TetosDoArquivo } from './upload-de-imagem'

type ParceiroQuery = { parceiroId?: string | null }

const CHAMADOS = '/parceiro/portal/suporte/chamados'

export type Categoria = CategoriaChamado
export type StatusDoChamado = StatusChamado
export type ResumoDoChamado = ResumoDoChamadoDto
export type Chamado = ChamadoDoPortalDto
export type MensagemDoChamado = MensagemDoChamadoRespostaDto
export type AnexoDoChamado = AnexoDoChamadoDto
export type NovoChamado = AbrirChamadoDto
export type ListaDeChamados = ListaDeChamadosDto
export type PaginaDeMensagens = PaginaDeMensagensDto
export type UrlDoAnexo = UrlDoAnexoDto

/** As categorias, na ordem do formulário (os rótulos moram no i18n). */
export const CATEGORIAS_DO_CHAMADO: readonly Categoria[] = [
  'DUVIDA',
  'PROBLEMA',
  'SUGESTAO',
  'FINANCEIRO',
  'ACESSO_E_EQUIPE',
  'DADOS_E_PRIVACIDADE',
  'OUTRO',
]

/** Os tetos do guia (1.4) e da API. */
export const LIMITES_DO_CHAMADO = {
  assuntoMin: 3,
  assuntoMax: 120,
  descricaoMin: 10,
  descricaoMax: 5000,
  /** A resposta na conversa (o mesmo teto da descrição). */
  respostaMax: 5000,
  /** Anexos por chamado novo; a clínica ainda não aprovada, 1. */
  anexos: 3,
  anexosNaoAprovada: 1,
} as const

/** JPEG até 30 MB (a API reduz); PNG, WebP e PDF até 10 MB, lidos dos bytes pela API. */
export const TETOS_DO_ANEXO: TetosDoArquivo = { jpeg: 30 * MB, imagem: 10 * MB, pdf: 10 * MB }
export const TIPOS_DO_ANEXO = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const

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

function doChamado(id: string, resto = '') {
  return `${CHAMADOS}/${encodeURIComponent(id)}${resto}`
}

/** Abre o chamado. Uma chave por envio (`Idempotency-Key`): o duplo clique não abre dois. */
export function abrirChamado(corpo: NovoChamado, chave: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Chamado>>(
      comQuery(CHAMADOS, { parceiroId: params?.parceiroId }),
      comIdempotencia(chave, { method: 'POST', body: JSON.stringify(corpo) }),
    ),
  )
}

/** Um anexo na minha mensagem (multipart, campo `file`), até 30 minutos depois dela. */
export function anexarNoChamado(
  chamadoId: string,
  mensagemId: string,
  arquivo: File,
  params?: ParceiroQuery,
) {
  const corpo = new FormData()
  corpo.append('file', arquivo)

  return dados(
    apiFetch<ApiEnvelope<AnexoDoChamado>>(
      comQuery(doChamado(chamadoId, `/mensagens/${encodeURIComponent(mensagemId)}/anexos`), {
        parceiroId: params?.parceiroId,
      }),
      { method: 'POST', body: corpo },
    ),
  )
}

/** O chamado com as 50 mensagens mais novas; `maisAntigas` é o cursor das anteriores. */
export function lerChamado(chamadoId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Chamado>>(
      comQuery(doChamado(chamadoId), { parceiroId: params?.parceiroId }),
    ),
  )
}

/** As mensagens anteriores a `antesDe` (o `maisAntigas`), na ordem de leitura. */
export function mensagensAnteriores(
  chamadoId: string,
  antesDe: string,
  params?: ParceiroQuery,
  limit = 50,
) {
  return dados(
    apiFetch<ApiEnvelope<PaginaDeMensagens>>(
      comQuery(doChamado(chamadoId, '/mensagens'), {
        parceiroId: params?.parceiroId,
        antesDe,
        limit,
      }),
    ),
  )
}

/**
 * Responde (texto puro), com `Idempotency-Key`. Responder um resolvido reabre até `reabrirAte`;
 * devolve o chamado de novo, já com as 50 mais novas.
 */
export function responderChamado(
  chamadoId: string,
  texto: string,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<Chamado>>(
      comQuery(doChamado(chamadoId, '/mensagens'), { parceiroId: params?.parceiroId }),
      comIdempotencia(chave, { method: 'POST', body: JSON.stringify({ texto }) }),
    ),
  )
}

/** "Meu problema foi resolvido" (só quando `podeResolver`). */
export function resolverChamado(chamadoId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Chamado>>(
      comQuery(doChamado(chamadoId, '/resolver'), { parceiroId: params?.parceiroId }),
      { method: 'POST' },
    ),
  )
}

/** A URL assinada do anexo (15 minutos): abrir na hora, sem guardar. */
export function urlDoAnexoDoChamado(chamadoId: string, anexoId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<UrlDoAnexo>>(
      comQuery(doChamado(chamadoId, `/anexos/${encodeURIComponent(anexoId)}/url`), {
        parceiroId: params?.parceiroId,
      }),
    ),
  )
}

/** Os meus chamados (ou, com `escopo: 'clinica'` e `suporte.gerir`, os da clínica). */
export function listarChamados(
  filtro: {
    escopo?: 'meus' | 'clinica'
    status?: StatusDoChamado | 'EM_ANDAMENTO' | null
    page?: number
    limit?: number
  } = {},
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ListaDeChamados>>(
      comQuery(CHAMADOS, {
        parceiroId: params?.parceiroId,
        escopo: filtro.escopo,
        status: filtro.status,
        page: filtro.page,
        limit: filtro.limit,
      }),
    ),
  )
}
