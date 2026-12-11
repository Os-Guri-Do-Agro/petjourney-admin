/**
 * O comprovante mandado pelo responsável, do lado da casa (B1, spec de 10/12/2026,
 * `docs/hotel/ajustes-2026-12-10/spec-B1-comprovante-pelo-responsavel.md`, itens 7 a 10).
 *
 * O responsável manda a foto ou o PDF de uma exigência pelo app ou pelo link do pedido. O envio
 * fica em análise até a casa conferir: aceitar vira comprovante de verdade (com a validade
 * calculada como no balcão) e recusar devolve o motivo ao responsável, que manda de novo.
 *
 * Cada item de `ReservaDetalheDto.admissao` ganha `envioDoResponsavel` (só o último). Enquanto o
 * contrato gerado não traz o campo, os tipos daqui o acrescentam aos DTOs, e a tela só mostra o
 * envio quando a chave vem na resposta.
 *
 * - Abrir o documento: `hotel.ler`. Aceitar e recusar: `hotel.reserva`.
 * - Aceitar e recusar devolvem o `ReservaDetalheDto` atualizado. Envio que já foi respondido dá 409
 *   `ENVIO_JA_RESPONDIDO`.
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type { ItemDaAdmissaoDto, ReservaDetalheDto } from '../contrato/openapi'

type ParceiroQuery = { parceiroId?: string | null }

export type StatusDoEnvio = 'EM_ANALISE' | 'ACEITO' | 'RECUSADO'
export type CanalDoEnvio = 'APP' | 'LINK'
export type MotivoDaRecusa = 'ILEGIVEL' | 'DOCUMENTO_ERRADO' | 'VENCIDO' | 'OUTRO'

export type EnvioParaConferir = {
  id: string
  status: StatusDoEnvio
  canal: CanalDoEnvio
  /** ISO com o offset da casa. */
  enviadoEm: string
  enviadoPorNome: string
  /** `AAAA-MM-DD`: a data da aplicação ou da emissão que o responsável informou. */
  apresentadoEm: string
  documento: { tipo: 'FOTO' | 'PDF'; bytes: number }
  observacao: string | null
  recusa: { motivo: MotivoDaRecusa; mensagem: string | null } | null
  respondidoEm: string | null
  respondidoPorNome: string | null
}

/** O item da admissão com o último envio do responsável (o campo novo da B1). */
export type ItemComEnvio = ItemDaAdmissaoDto & { envioDoResponsavel?: EnvioParaConferir | null }

export const MOTIVOS_DA_RECUSA: readonly MotivoDaRecusa[] = [
  'ILEGIVEL',
  'DOCUMENTO_ERRADO',
  'VENCIDO',
  'OUTRO',
]

export const MENSAGEM_DA_RECUSA_MAX = 300

/** O último envio do item, quando a API já manda o campo; senão, `null`. */
export function envioDoItem(item: ItemDaAdmissaoDto): EnvioParaConferir | null {
  return (item as ItemComEnvio).envioDoResponsavel ?? null
}

export type CorpoDoAceite = {
  /** `AAAA-MM-DD`: a data lida no documento, quando a casa corrige a que o responsável informou. */
  apresentadoEm?: string
  referencia?: string
}

export type CorpoDaRecusa = {
  motivo: MotivoDaRecusa
  /** Até 300 caracteres; obrigatória no `OUTRO`. O responsável lê no app. */
  mensagem?: string
}

const BASE = '/parceiro/portal/hotel/envios-do-responsavel'
const doEnvio = (id: string, resto: string) => `${BASE}/${encodeURIComponent(id)}${resto}`

function comParceiro(caminho: string, params?: ParceiroQuery) {
  return params?.parceiroId
    ? `${caminho}?${new URLSearchParams({ parceiroId: params.parceiroId }).toString()}`
    : caminho
}

async function chamar<T>(caminho: string, init: RequestInit, params?: ParceiroQuery) {
  return (await apiFetch<ApiEnvelope<T>>(comParceiro(caminho, params), init)).data
}

/** A URL assinada do documento (vale pouco tempo: peça na hora de mostrar ou de abrir). */
export function lerUrlDoEnvio(envioId: string, params?: ParceiroQuery) {
  return chamar<{ url: string; expiraEm: string }>(
    doEnvio(envioId, '/documento/url'),
    { method: 'GET' },
    params,
  )
}

/** Vira comprovante (`fonte: APP_RESPONSAVEL`, com documento) e devolve a reserva atualizada. */
export function aceitarEnvio(envioId: string, corpo: CorpoDoAceite, params?: ParceiroQuery) {
  return chamar<ReservaDetalheDto>(
    doEnvio(envioId, '/aceitar'),
    { method: 'POST', body: JSON.stringify(corpo) },
    params,
  )
}

/** O responsável vê o motivo e a mensagem e pode mandar de novo. Devolve a reserva atualizada. */
export function recusarEnvio(envioId: string, corpo: CorpoDaRecusa, params?: ParceiroQuery) {
  return chamar<ReservaDetalheDto>(
    doEnvio(envioId, '/recusar'),
    { method: 'POST', body: JSON.stringify(corpo) },
    params,
  )
}
