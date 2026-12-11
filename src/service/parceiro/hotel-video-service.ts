/**
 * O vídeo do diário da estadia (spec B4, `docs/hotel/ajustes-2026-12-10/spec-B4-video-no-diario.md`,
 * card PJ-2440VK). O registro do diário aceita um vídeo, além da foto ou no lugar dela; o servidor
 * converte para MP4 H.264 até 720p e tira o pôster. Com "Tirar o som", o som sai **do arquivo**: a
 * conversa da equipe e o barulho do canil não chegam ao responsável.
 *
 * Enquanto a API não tem a rota, a lista do diário vem sem o campo `video` e o portal não oferece o
 * vídeo (`apiAceitaVideo`). Os tipos estendem os do contrato até ele ganhar os campos.
 *
 * - Ler a URL: `hotel.ler`. Enviar, tirar o som e apagar: quem escreve no diário (`hotel.rotina`).
 * - Erros: 409 `REGISTRO_JA_TEM_VIDEO`, 422 `VIDEO_INVALIDO` (`reason`: TIPO, TAMANHO ou DURACAO),
 *   409 `ESTADIA_ENCERRADA`; no boletim, 422 `BOLETIM_VIDEOS_DEMAIS`.
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  ComporBoletimDoHotelDto,
  EntradaDoDiarioParaOBoletimDto,
  ItemDoDiarioDto,
  RegistroDoDiarioDto,
} from '../contrato/openapi'

export type StatusDoVideo = 'PROCESSANDO' | 'PRONTO' | 'FALHOU'

export type VideoDoDiario = {
  status: StatusDoVideo
  duracaoSeg: number | null
  semSom: boolean
  motivoDaFalha: string | null
}

/** O campo vem sempre (com `null` sem vídeo) quando a API já aceita vídeo. */
export type ItemDoDiarioComVideo = ItemDoDiarioDto & { video?: VideoDoDiario | null }
export type RegistroDoDiarioComVideo = RegistroDoDiarioDto & { video?: VideoDoDiario | null }
/** `videoDisponivel`: só o vídeo PRONTO pode ir no boletim. */
export type EntradaDoBoletimComVideo = EntradaDoDiarioParaOBoletimDto & {
  videoDisponivel?: boolean
}
export type ComporBoletimComVideo = ComporBoletimDoHotelDto & { videoDiarioIds?: string[] }

/** URLs assinadas de 5 minutos: o vídeo e o pôster (JPEG do primeiro segundo). */
export type UrlDoVideoDoDiario = {
  url: string
  posterUrl: string | null
  expiraEm: string
  duracaoSeg: number | null
  semSom: boolean
}

/* As faixas da spec B4. */
export const VIDEO_DO_DIARIO_MAX_BYTES = 100 * 1024 * 1024
export const VIDEO_DO_DIARIO_MAX_SEGUNDOS = 60
/** MP4, MOV (o HEVC do iPhone) e WebM; a extensão cobre o navegador que não conhece o tipo do MOV. */
export const VIDEO_DO_DIARIO_ACEITA = 'video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm'
export const VIDEOS_DO_BOLETIM_MAX = 1

type ParceiroQuery = { parceiroId?: string | null }

const BASE = '/parceiro/portal/hotel'
const doVideo = (hospedagemId: string, registroId: string, resto = '') =>
  `${BASE}/hospedagens/${encodeURIComponent(hospedagemId)}/diario/${encodeURIComponent(registroId)}/video${resto}`

function comParceiro(caminho: string, params?: ParceiroQuery) {
  return params?.parceiroId
    ? `${caminho}?${new URLSearchParams({ parceiroId: params.parceiroId }).toString()}`
    : caminho
}

/** A API já aceita vídeo quando os itens do diário trazem o campo `video` (mesmo `null`). */
export function apiAceitaVideo(itens: readonly object[]): boolean {
  return itens.some((item) => 'video' in item)
}

/** 202 com o registro em `PROCESSANDO`. `semSom` tira o som do arquivo no servidor. */
export async function enviarVideoDoDiario(
  hospedagemId: string,
  registroId: string,
  arquivo: File,
  semSom: boolean,
  params?: ParceiroQuery,
) {
  const form = new FormData()
  form.set('video', arquivo)
  form.set('semSom', semSom ? 'true' : 'false')
  const resposta = await apiFetch<ApiEnvelope<RegistroDoDiarioComVideo>>(
    comParceiro(doVideo(hospedagemId, registroId), params),
    { method: 'POST', body: form },
  )
  return resposta.data
}

/** As URLs assinadas do vídeo e do pôster: peça ao mostrar, não guarde além do prazo. */
export async function urlDoVideoDoDiario(
  hospedagemId: string,
  registroId: string,
  params?: ParceiroQuery,
) {
  const resposta = await apiFetch<ApiEnvelope<UrlDoVideoDoDiario>>(
    comParceiro(doVideo(hospedagemId, registroId, '/url'), params),
    { method: 'GET' },
  )
  return resposta.data
}

/** Tira o som de um vídeo já enviado: 202 com o registro em `PROCESSANDO`; o original some. */
export async function tirarSomDoVideo(
  hospedagemId: string,
  registroId: string,
  params?: ParceiroQuery,
) {
  const resposta = await apiFetch<ApiEnvelope<RegistroDoDiarioComVideo>>(
    comParceiro(doVideo(hospedagemId, registroId, '/sem-som'), params),
    { method: 'POST' },
  )
  return resposta.data
}

/** 204. O registro e o texto ficam; só o vídeo sai. */
export async function apagarVideoDoDiario(
  hospedagemId: string,
  registroId: string,
  params?: ParceiroQuery,
) {
  await apiFetch<unknown>(comParceiro(doVideo(hospedagemId, registroId), params), {
    method: 'DELETE',
  })
}
