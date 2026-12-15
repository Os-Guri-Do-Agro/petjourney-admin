/**
 * A equipe do parceiro (E0-01): lista, convite por e-mail, convite aceito só pelo link, troca de
 * papel, remoção e saída. Guias no Nevo: "Portal do parceiro, onda 0" e o handoff do PJ-4BI7TE
 * (prévia do convite pelo token).
 *
 * O convite novo só se aceita pelo token do link do e-mail; a caixa (`meus-convites`) é aviso,
 * e só o convite antigo (`aceitaPor: 'CAIXA'`) aceita por lá.
 */
import { ApiError, apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  ConviteAceitoDto,
  ConviteCriadoDto,
  EquipeParceiroDto,
  MembroAtualizadoDto,
  MeuConviteDto,
  PapeisDoMembroDto,
  PreviaConviteDto,
} from '../contrato/openapi'
import type { PapelParceiro } from './types'

type ParceiroQuery = {
  parceiroId?: string | null
}

/** As funções operacionais da matriz de permissão (recepção, veterinário, enfermagem...). */
export type PapelOperacional = PapeisDoMembroDto['papeisOperacionais'][number]

const BASE = '/parceiro/portal/equipe'

function buildParceiroQuery(params?: ParceiroQuery) {
  return params?.parceiroId ? `?parceiroId=${encodeURIComponent(params.parceiroId)}` : ''
}

async function unwrap<T>(promise: Promise<ApiEnvelope<T>>) {
  const response = await promise

  return response.data
}

/* O id do convite antigo é `legado:<id>`: os dois-pontos vão codificados no caminho. */
function idNoCaminho(id: string) {
  return encodeURIComponent(id)
}

export function listarEquipe(params?: ParceiroQuery) {
  return unwrap(apiFetch<ApiEnvelope<EquipeParceiroDto>>(`${BASE}${buildParceiroQuery(params)}`))
}

export function convidarParaEquipe(
  payload: { email: string; papel: PapelParceiro },
  params?: ParceiroQuery,
) {
  return unwrap(
    apiFetch<ApiEnvelope<ConviteCriadoDto>>(`${BASE}/convites${buildParceiroQuery(params)}`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  )
}

/**
 * O teto de convites do dia (429 `CONVITE_LIMITE_DIARIO`, auto-cadastro de 10/12): a `message` da API
 * só diz "tente de novo amanhã". No teto do parceiro (`escopo: 'PARCEIRO'`: 5 por dia até um dono
 * ter a identidade aprovada, 30 depois) o número vai junto. O da plataforma (`'PLATAFORMA'`) soma
 * todos os parceiros ainda sem identidade e não diz nada a quem lê: fica só a frase.
 */
export function limiteDiarioDeConvites(err: unknown): number | null {
  if (!(err instanceof ApiError) || err.codigo !== 'CONVITE_LIMITE_DIARIO') return null
  if (err.detalhes.escopo !== 'PARCEIRO') return null

  const limite = Number(err.detalhes.limite)

  return Number.isInteger(limite) && limite > 0 ? limite : null
}

export function cancelarConvite(conviteId: string, params?: ParceiroQuery) {
  return apiFetch<void>(`${BASE}/convites/${idNoCaminho(conviteId)}${buildParceiroQuery(params)}`, {
    method: 'DELETE',
  })
}

export function reenviarConvite(conviteId: string, params?: ParceiroQuery) {
  return unwrap(
    apiFetch<ApiEnvelope<ConviteCriadoDto>>(
      `${BASE}/convites/${idNoCaminho(conviteId)}/reenviar${buildParceiroQuery(params)}`,
      { method: 'POST', body: JSON.stringify({}) },
    ),
  )
}

export function trocarPapelDoMembro(
  usuarioId: string,
  papel: PapelParceiro,
  params?: ParceiroQuery,
) {
  return unwrap(
    apiFetch<ApiEnvelope<MembroAtualizadoDto>>(
      `${BASE}/${idNoCaminho(usuarioId)}${buildParceiroQuery(params)}`,
      { method: 'PATCH', body: JSON.stringify({ papel }) },
    ),
  )
}

export function removerDaEquipe(usuarioId: string, params?: ParceiroQuery) {
  return apiFetch<void>(`${BASE}/${idNoCaminho(usuarioId)}${buildParceiroQuery(params)}`, {
    method: 'DELETE',
  })
}

export function sairDaEquipe(params?: ParceiroQuery) {
  return apiFetch<void>(`${BASE}/sair${buildParceiroQuery(params)}`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

/** Os convites que chegaram para a conta logada, mesmo sem ela ser membro de parceiro nenhum. */
export function listarMeusConvites() {
  return unwrap(apiFetch<ApiEnvelope<MeuConviteDto[]>>(`${BASE}/meus-convites`))
}

/** Só o convite antigo (`aceitaPor: 'CAIXA'`); o novo responde 403 `CONVITE_EXIGE_LINK`. */
export function aceitarConviteDaCaixa(conviteId: string) {
  return unwrap(
    apiFetch<ApiEnvelope<ConviteAceitoDto>>(
      `${BASE}/meus-convites/${idNoCaminho(conviteId)}/aceitar`,
      { method: 'POST', body: JSON.stringify({}) },
    ),
  )
}

export function recusarConviteDaCaixa(conviteId: string) {
  return apiFetch<void>(`${BASE}/meus-convites/${idNoCaminho(conviteId)}/recusar`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

/**
 * De que empresa é o convite, antes do aceite (PJ-4BI7TE): empresa, papel, quem convidou e prazo.
 * POST, e não GET, para o token não ir para o log de acesso. 404 `CONVITE_NAO_ENCONTRADO` e 410
 * `CONVITE_EXPIRADO`, como o aceite.
 */
export function previaDoConvitePorLink(token: string) {
  return unwrap(
    apiFetch<ApiEnvelope<PreviaConviteDto>>(`${BASE}/convites/previa-por-link`, {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),
  )
}

export function aceitarConvitePorLink(token: string) {
  return unwrap(
    apiFetch<ApiEnvelope<ConviteAceitoDto>>(`${BASE}/convites/aceitar-por-link`, {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),
  )
}

export function recusarConvitePorLink(token: string) {
  return apiFetch<void>(`${BASE}/convites/recusar-por-link`, {
    method: 'POST',
    body: JSON.stringify({ token }),
  })
}

/**
 * As funções do membro na clínica ou no hotel (E1-03): substitui a lista inteira. Só DONO.
 * OPERADOR sem função continua vendo só o portal comercial.
 */
export function definirFuncoesDoMembro(
  usuarioId: string,
  papeisOperacionais: PapelOperacional[],
  params?: ParceiroQuery,
) {
  return unwrap(
    apiFetch<ApiEnvelope<PapeisDoMembroDto>>(
      `${BASE}/${idNoCaminho(usuarioId)}/papeis${buildParceiroQuery(params)}`,
      { method: 'PUT', body: JSON.stringify({ papeisOperacionais }) },
    ),
  )
}
