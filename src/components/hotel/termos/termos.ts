/**
 * As regras dos termos da casa (spec B3), fora da tela para terem teste: o que o título e o texto
 * aceitam para publicar, se o rascunho mudou o que está publicado (mudar o título ou o texto faz
 * nascer uma versão nova; só ligar ou desligar o aceite não faz) e os parágrafos da leitura.
 */
import {
  TERMOS_TEXTO_MAX,
  TERMOS_TITULO_MAX,
  TERMOS_TITULO_MIN,
  type TermosDaCasa,
} from '@/service/parceiro/hotel-termos-service'

export type RascunhoDosTermos = { titulo: string; texto: string }

export type ProblemaDosTermos = 'tituloCurto' | 'tituloLongo' | 'textoVazio' | 'textoLongo'

/** O que impede publicar, campo a campo (vazio: pode publicar). */
export function problemasDosTermos(rascunho: RascunhoDosTermos) {
  const problemas: Partial<Record<'titulo' | 'texto', ProblemaDosTermos>> = {}
  const titulo = rascunho.titulo.trim()
  if (titulo.length < TERMOS_TITULO_MIN) problemas.titulo = 'tituloCurto'
  else if (titulo.length > TERMOS_TITULO_MAX) problemas.titulo = 'tituloLongo'
  const texto = rascunho.texto.trim()
  if (!texto) problemas.texto = 'textoVazio'
  else if (texto.length > TERMOS_TEXTO_MAX) problemas.texto = 'textoLongo'
  return problemas
}

/** O rascunho muda o que está publicado (e publicar faria nascer a versão seguinte)? */
export function mudouOTexto(
  rascunho: RascunhoDosTermos,
  publicados: Pick<TermosDaCasa, 'titulo' | 'texto' | 'versao'>,
) {
  if (publicados.versao === 0) return Boolean(rascunho.texto.trim())
  return (
    rascunho.titulo.trim() !== publicados.titulo.trim() ||
    rascunho.texto.trim() !== publicados.texto.trim()
  )
}

/** Os parágrafos do texto (separados por linha em branco); a quebra simples fica dentro deles. */
export function paragrafos(texto: string) {
  return texto
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
}

/** Quanto do limite o texto já usa, de 0 a 1 (o contador muda de tom perto do fim). */
export function usoDoLimite(texto: string) {
  return Math.min(1, texto.length / TERMOS_TEXTO_MAX)
}
