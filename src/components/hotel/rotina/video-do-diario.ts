/**
 * As regras do vídeo do diário que a tela confere antes de mandar (spec B4): MP4, MOV ou WebM, até
 * 100 MB e até 60 segundos. A duração sai de um `<video>` escondido que lê só os metadados; o HEVC
 * do iPhone às vezes não abre no Chrome do Windows, e aí a tela aceita e diz que o servidor confere
 * (ele responde 422 `VIDEO_INVALIDO` com `reason: DURACAO` se passar).
 */
import {
  VIDEO_DO_DIARIO_MAX_BYTES,
  VIDEO_DO_DIARIO_MAX_SEGUNDOS,
  type VideoDoDiario,
} from '@/service/parceiro/hotel-video-service'

export type MotivoDoVideoRecusado = 'TIPO' | 'TAMANHO' | 'DURACAO'

const TIPOS = ['video/mp4', 'video/quicktime', 'video/webm']
const EXTENSOES = /\.(mp4|m4v|mov|webm)$/i

type ArquivoEscolhido = { name: string; type: string; size: number }

/** O Windows às vezes manda o MOV sem tipo: a extensão decide. */
export function ehVideo(arquivo: Pick<ArquivoEscolhido, 'name' | 'type'>) {
  return arquivo.type.startsWith('video/') || EXTENSOES.test(arquivo.name)
}

/** `null` quando pode ir; a duração `null` (não deu para ler) passa e o servidor confere. */
export function conferirVideo(
  arquivo: ArquivoEscolhido,
  duracaoSeg: number | null,
): MotivoDoVideoRecusado | null {
  const tipoConhecido = TIPOS.includes(arquivo.type) || EXTENSOES.test(arquivo.name)
  if (!tipoConhecido) return 'TIPO'
  if (arquivo.size > VIDEO_DO_DIARIO_MAX_BYTES) return 'TAMANHO'
  /* Meio segundo de folga: o contêiner arredonda a duração para cima. */
  if (duracaoSeg !== null && duracaoSeg > VIDEO_DO_DIARIO_MAX_SEGUNDOS + 0.5) return 'DURACAO'
  return null
}

/** "0:20", "1:05": a duração na miniatura e na prévia. */
export function duracaoLegivel(segundos: number | null | undefined) {
  if (segundos === null || segundos === undefined || !Number.isFinite(segundos)) return ''
  const total = Math.max(0, Math.round(segundos))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/** Há vídeo sendo preparado: a lista volta a ler de tempos em tempos até ele ficar pronto. */
export function temVideoPreparando(itens: readonly { video?: VideoDoDiario | null }[]) {
  return itens.some((item) => item.video?.status === 'PROCESSANDO')
}

/** De quanto em quanto tempo a lista relê enquanto há vídeo preparando, e até quantas vezes. */
export const INTERVALO_DO_PREPARO_MS = 5000
export const RELEITURAS_DO_PREPARO_MAX = 24

/**
 * A duração do arquivo escolhido, lida só dos metadados. `null` quando o navegador não abre o
 * formato (o HEVC no Chrome do Windows) ou não responde em 8 segundos.
 */
export function lerDuracaoDoVideo(arquivo: Blob, esperaMs = 8000): Promise<number | null> {
  return new Promise((resolver) => {
    const video = document.createElement('video')
    const endereco = URL.createObjectURL(arquivo)
    let feito = false
    const terminar = (valor: number | null) => {
      if (feito) return
      feito = true
      clearTimeout(relogio)
      video.removeAttribute('src')
      video.load()
      URL.revokeObjectURL(endereco)
      resolver(valor)
    }
    const relogio = setTimeout(() => terminar(null), esperaMs)
    video.preload = 'metadata'
    video.muted = true
    video.onloadedmetadata = () =>
      terminar(Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null)
    video.onerror = () => terminar(null)
    video.src = endereco
  })
}
