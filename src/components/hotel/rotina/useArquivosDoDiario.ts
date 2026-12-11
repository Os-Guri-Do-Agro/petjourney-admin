/**
 * As URLs assinadas das fotos e dos vídeos do diário, guardadas para a tela inteira (a mesma foto
 * aparece no diário e no boletim): `guarda-de-urls.ts` explica por quanto tempo. A chave leva o
 * parceiro, a estadia e o registro.
 */
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { urlDaFotoDoDiario } from '@/service/parceiro/hotel-ocorrencias-service'
import { urlDoVideoDoDiario } from '@/service/parceiro/hotel-video-service'

import { criarGuardaDeUrls } from './guarda-de-urls'

const SEPARADOR = '|'

function partes(chave: string) {
  const [parceiroId = '', hospedagemId = '', registroId = ''] = chave.split(SEPARADOR)
  return { hospedagemId, registroId, params: parceiroId ? { parceiroId } : undefined }
}

const fotos = criarGuardaDeUrls((chave) => {
  const { hospedagemId, registroId, params } = partes(chave)
  return urlDaFotoDoDiario(hospedagemId, registroId, params)
})

const videos = criarGuardaDeUrls((chave) => {
  const { hospedagemId, registroId, params } = partes(chave)
  return urlDoVideoDoDiario(hospedagemId, registroId, params)
})

export function useArquivosDoDiario() {
  const { parceiroQuery } = useParceiroPortal()
  const chave = (hospedagemId: string, registroId: string) =>
    [parceiroQuery()?.parceiroId ?? '', hospedagemId, registroId].join(SEPARADOR)

  return {
    foto: (hospedagemId: string, registroId: string) => fotos.ler(chave(hospedagemId, registroId)),
    esquecerFoto: (hospedagemId: string, registroId: string) =>
      fotos.esquecer(chave(hospedagemId, registroId)),
    video: (hospedagemId: string, registroId: string) =>
      videos.ler(chave(hospedagemId, registroId)),
    /** Depois de tirar o som ou apagar, a URL velha não serve mais. */
    esquecerVideo: (hospedagemId: string, registroId: string) =>
      videos.esquecer(chave(hospedagemId, registroId)),
  }
}
