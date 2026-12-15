/**
 * O que vale para todo envio de imagem do portal (guia "Upload de imagem", decisão de 01/12).
 *
 * - **Teto pelo tipo:** a foto de celular de 108 ou 200 MP tem de 25 a 30 MB, e a API aceita o JPEG
 *   até 30 MB nas rotas que reduzem a imagem antes de gravar. O que a API guarda como chegou (PDF,
 *   HEIC e, fora das rotas que sempre reduzem, PNG e WebP) segue com o teto de antes. Cada tela diz
 *   os tetos dela; a conferência é a mesma.
 * - **Recusa clara:** o que não cabe na memória de decodificar volta `422 IMAGEM_GRANDE_DEMAIS`
 *   (com `formato` e, na identidade, `campo`). A tela mostra o `message` da API, que já vem no
 *   idioma da sessão, ao lado do campo do arquivo, sem limpar o resto do formulário. Trate pelo
 *   código, nunca pelo texto.
 */
import { ApiError } from '@/service/api'

export const MB = 1024 * 1024
/** O teto do JPEG nas rotas que reduzem a foto. */
export const FOTO_JPEG_MAX_BYTES = 30 * MB

export type TetosDoArquivo = {
  /** A foto em JPEG. */
  jpeg: number
  /** Os outros tipos de imagem que a rota aceita (PNG, WebP, HEIC). */
  imagem: number
  /** O PDF, quando a rota aceita. */
  pdf?: number
}

type Arquivo = Pick<File, 'name' | 'size' | 'type'>

/** JPEG pelo tipo; sem tipo (o navegador nem sempre diz), pela extensão. */
export function ehJpeg(arquivo: Pick<File, 'name' | 'type'>) {
  if (arquivo.type) return arquivo.type === 'image/jpeg' || arquivo.type === 'image/pjpeg'
  return /\.(jpe?g|jfif)$/i.test(arquivo.name)
}

/** PDF pelo tipo ou pela extensão. */
export function ehPdf(arquivo: Pick<File, 'name' | 'type'>) {
  return arquivo.type === 'application/pdf' || /\.pdf$/i.test(arquivo.name)
}

/** O teto que vale para este arquivo, pelo tipo dele. */
export function tetoDoArquivo(arquivo: Pick<File, 'name' | 'type'>, tetos: TetosDoArquivo) {
  if (ehPdf(arquivo)) return tetos.pdf ?? tetos.imagem
  return ehJpeg(arquivo) ? tetos.jpeg : tetos.imagem
}

/** O arquivo passa do teto do tipo dele: a tela recusa antes de mandar. */
export function passaDoTeto(arquivo: Arquivo, tetos: TetosDoArquivo) {
  return arquivo.size > tetoDoArquivo(arquivo, tetos)
}

/** O teto em MB, para o texto ("passa de 30 MB"). */
export function emMb(bytes: number) {
  return Math.round(bytes / MB)
}

/**
 * O que a tela diz do arquivo que passa do teto: o teto dele, em MB, e, quando ele é uma imagem
 * fora do JPEG com teto menor, o teto do JPEG, para sugerir a foto em JPEG. `null` quando cabe.
 */
export function excessoDoArquivo(
  arquivo: Arquivo,
  tetos: TetosDoArquivo,
): { teto: number; jpeg: number | null } | null {
  const teto = tetoDoArquivo(arquivo, tetos)
  if (arquivo.size <= teto) return null
  const outraImagem = !ehJpeg(arquivo) && !ehPdf(arquivo)
  return { teto: emMb(teto), jpeg: outraImagem && tetos.jpeg > teto ? emMb(tetos.jpeg) : null }
}

/** O `422 IMAGEM_GRANDE_DEMAIS`: a imagem não cabe na memória de decodificar. */
export function ehImagemGrandeDemais(err: unknown): err is ApiError {
  return err instanceof ApiError && err.codigo === 'IMAGEM_GRANDE_DEMAIS'
}
