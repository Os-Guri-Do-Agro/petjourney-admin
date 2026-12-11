/**
 * As fotos e os vídeos do diário saem por URL assinada de 5 minutos (guia e7 43; spec B4). A
 * miniatura pede a URL quando aparece na tela e a guarda por até 4 minutos, ou até 30 segundos
 * antes de ela expirar, o que vier antes: rolar a página para cima e para baixo não pede de novo.
 * Passado esse tempo, ou se a imagem falhar (`esquecer`), o próximo pedido vai à API.
 *
 * Dois pedidos da mesma URL ao mesmo tempo (a foto no diário e no boletim) viram um só.
 */

/** Quanto a URL fica guardada, no máximo. */
export const VALIDADE_DA_URL_MS = 4 * 60 * 1000
/** A folga antes do `expiraEm` da API: a imagem que começa a baixar tem tempo de terminar. */
export const FOLGA_ANTES_DE_EXPIRAR_MS = 30 * 1000

export type UrlAssinada = { url: string; expiraEm?: string | null }

/** Até quando (epoch ms) a URL lida em `agora` pode ser usada. */
export function valeAte(expiraEm: string | null | undefined, agora: number): number {
  const teto = agora + VALIDADE_DA_URL_MS
  const expira = expiraEm ? Date.parse(expiraEm) : Number.NaN
  if (!Number.isFinite(expira)) return teto
  return Math.min(teto, expira - FOLGA_ANTES_DE_EXPIRAR_MS)
}

export type GuardaDeUrls<T extends UrlAssinada> = {
  /** A URL guardada, se ainda vale; senão, pede (e junta com o pedido em andamento). */
  ler: (chave: string) => Promise<T>
  /** A imagem falhou ou a URL venceu antes da hora: o próximo `ler` vai à API. */
  esquecer: (chave: string) => void
}

export function criarGuardaDeUrls<T extends UrlAssinada>(
  pedir: (chave: string) => Promise<T>,
  relogio: () => number = Date.now,
): GuardaDeUrls<T> {
  const guardadas = new Map<string, { valor: T; valeAte: number }>()
  const pedindo = new Map<string, Promise<T>>()

  function ler(chave: string): Promise<T> {
    const guardada = guardadas.get(chave)
    if (guardada && guardada.valeAte > relogio()) return Promise.resolve(guardada.valor)
    const emAndamento = pedindo.get(chave)
    if (emAndamento) return emAndamento
    const pedido = pedir(chave)
      .then((valor) => {
        guardadas.set(chave, { valor, valeAte: valeAte(valor.expiraEm, relogio()) })
        return valor
      })
      .finally(() => pedindo.delete(chave))
    pedindo.set(chave, pedido)
    return pedido
  }

  function esquecer(chave: string) {
    guardadas.delete(chave)
  }

  return { ler, esquecer }
}
