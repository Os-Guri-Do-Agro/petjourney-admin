/**
 * A foto do diário do app que a clínica abre (PJ-AQ3HHT, guia `upload-de-imagem.md`, "A foto do
 * app lida pela clínica"): o que dizer quando ela não abre.
 *
 * - URL nula com `motivo`: o formato que o portal não abre (HEIC), a foto grande demais para
 *   preparar (`IMAGEM_GRANDE_DEMAIS`, novo) ou o registro antigo fora do storage. Não adianta tentar
 *   de novo.
 * - 503 `UPLOAD_PROCESSAMENTO_OCUPADO`: a fila de imagens está cheia (antes isso virava
 *   `FORMATO_NAO_SUPORTADO` de vez, e a foto parecia perdida). O corpo traz `tenteDeNovoEmSegundos`,
 *   o mesmo número do `Retry-After` (que o navegador não deixa a tela ler: a API não o expõe no
 *   CORS). A tela deixa tentar de novo depois desse tempo, sem tentar sozinha.
 */
import { ApiError } from '@/service/api'
import type { UrlDaFoto } from '@/service/parceiro/leitura-do-app-service'

/** O tempo da fila de imagens da API, quando a resposta não diz. */
export const ESPERA_PADRAO_DA_FOTO_S = 10

/** O texto da foto que veio sem URL. */
export function chaveDoMotivoDaFoto(motivo: UrlDaFoto['motivo']) {
  switch (motivo) {
    case 'FORMATO_NAO_SUPORTADO':
      return 'leituraApp.foto.formato'
    case 'IMAGEM_GRANDE_DEMAIS':
      return 'leituraApp.foto.grandeDemais'
    default:
      return 'leituraApp.foto.indisponivel'
  }
}

/** A fila de imagens cheia: quantos segundos esperar. `null` quando o erro é outro. */
export function esperaDaFilaDeImagens(err: unknown): number | null {
  if (!(err instanceof ApiError)) return null
  if (
    err.codigo !== 'UPLOAD_PROCESSAMENTO_OCUPADO' &&
    err.reason !== 'UPLOAD_PROCESSAMENTO_OCUPADO'
  )
    return null

  const segundos = Number(err.detalhes.tenteDeNovoEmSegundos)
  return Number.isFinite(segundos) && segundos > 0 ? Math.ceil(segundos) : ESPERA_PADRAO_DA_FOTO_S
}
