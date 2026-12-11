/**
 * As regras das perguntas da casa (spec B2), fora da tela para terem teste: o que cada campo
 * aceita, a pergunta como vai no `PUT` (a lista inteira, na ordem), os exemplos de um clique do
 * vazio e o que a API aponta no `QUESTIONARIO_INVALIDO`.
 *
 * A unidade, o mínimo e o máximo só valem para o número: nas outras, vão `null` (a API recusaria).
 */
import { ApiError } from '@/service/api'
import {
  PERGUNTA_AJUDA_MAX,
  PERGUNTA_TEXTO_MAX,
  PERGUNTA_TEXTO_MIN,
  PERGUNTA_UNIDADE_MAX,
  PERGUNTAS_ATIVAS_MAX,
  type PerguntaDaCasa,
  type PerguntaParaSalvar,
  type TipoDePergunta,
} from '@/service/parceiro/hotel-questionario-service'

/** A pergunta como está no formulário da gaveta. */
export type RascunhoDaPergunta = {
  texto: string
  tipo: TipoDePergunta
  obrigatoria: boolean
  ajuda: string
  unidade: string
  minimo: number | null
  maximo: number | null
}

export type CampoDaPergunta = 'texto' | 'tipo' | 'ajuda' | 'unidade' | 'minimo' | 'maximo'

export type ProblemaDaPergunta =
  | 'textoCurto'
  | 'textoLongo'
  | 'ajudaLonga'
  | 'unidadeLonga'
  | 'maximoMenor'

/** O desenho de cada tipo, na lista, na escolha e na prévia. */
export const ICONE_DO_TIPO: Record<TipoDePergunta, string> = {
  SIM_NAO: 'ph ph-check-square',
  NUMERO: 'ph ph-hash',
  TEXTO: 'ph ph-text-align-left',
}

export function rascunhoVazio(): RascunhoDaPergunta {
  return {
    texto: '',
    tipo: 'SIM_NAO',
    obrigatoria: true,
    ajuda: '',
    unidade: '',
    minimo: null,
    maximo: null,
  }
}

export function rascunhoDe(pergunta: PerguntaDaCasa): RascunhoDaPergunta {
  return {
    texto: pergunta.texto,
    tipo: pergunta.tipo,
    obrigatoria: pergunta.obrigatoria,
    ajuda: pergunta.ajuda ?? '',
    unidade: pergunta.unidade ?? '',
    minimo: pergunta.minimo,
    maximo: pergunta.maximo,
  }
}

/** O que está fora da regra em cada campo, na ordem da gaveta (vazio: pode salvar). */
export function problemasDaPergunta(
  rascunho: RascunhoDaPergunta,
): Partial<Record<CampoDaPergunta, ProblemaDaPergunta>> {
  const problemas: Partial<Record<CampoDaPergunta, ProblemaDaPergunta>> = {}
  const texto = rascunho.texto.trim()
  if (texto.length < PERGUNTA_TEXTO_MIN) problemas.texto = 'textoCurto'
  else if (texto.length > PERGUNTA_TEXTO_MAX) problemas.texto = 'textoLongo'
  if (rascunho.ajuda.trim().length > PERGUNTA_AJUDA_MAX) problemas.ajuda = 'ajudaLonga'
  if (rascunho.tipo === 'NUMERO') {
    if (rascunho.unidade.trim().length > PERGUNTA_UNIDADE_MAX) problemas.unidade = 'unidadeLonga'
    if (
      typeof rascunho.minimo === 'number' &&
      typeof rascunho.maximo === 'number' &&
      rascunho.maximo < rascunho.minimo
    )
      problemas.maximo = 'maximoMenor'
  }
  return problemas
}

const textoOuNulo = (texto: string) => texto.trim() || null

/** O rascunho como vai no `PUT`, com o `id` e o ligado da pergunta que ele edita. */
export function perguntaDoRascunho(
  rascunho: RascunhoDaPergunta,
  base?: Pick<PerguntaDaCasa, 'id' | 'ativa'> | null,
): PerguntaParaSalvar {
  const numero = rascunho.tipo === 'NUMERO'
  return {
    ...(base ? { id: base.id } : {}),
    texto: rascunho.texto.trim(),
    tipo: rascunho.tipo,
    obrigatoria: rascunho.obrigatoria,
    ajuda: textoOuNulo(rascunho.ajuda),
    unidade: numero ? textoOuNulo(rascunho.unidade) : null,
    minimo: numero ? rascunho.minimo : null,
    maximo: numero ? rascunho.maximo : null,
    ativa: base?.ativa ?? true,
  }
}

/** A pergunta que já existe, como vai no `PUT` (só os campos do contrato, na regra do tipo). */
export function perguntaParaSalvar(pergunta: PerguntaDaCasa | PerguntaParaSalvar) {
  const numero = pergunta.tipo === 'NUMERO'
  const salvar: PerguntaParaSalvar = {
    texto: pergunta.texto,
    tipo: pergunta.tipo,
    obrigatoria: pergunta.obrigatoria,
    ajuda: pergunta.ajuda ?? null,
    unidade: numero ? (pergunta.unidade ?? null) : null,
    minimo: numero ? (pergunta.minimo ?? null) : null,
    maximo: numero ? (pergunta.maximo ?? null) : null,
    ativa: pergunta.ativa,
  }
  return pergunta.id ? { id: pergunta.id, ...salvar } : salvar
}

/** Quantas estão ligadas (a API aceita até 20). */
export function ativas(perguntas: readonly Pick<PerguntaDaCasa, 'ativa'>[]) {
  return perguntas.filter((p) => p.ativa).length
}

export function cabeMaisUmaAtiva(perguntas: readonly Pick<PerguntaDaCasa, 'ativa'>[]) {
  return ativas(perguntas) < PERGUNTAS_ATIVAS_MAX
}

/** A lista com a pergunta de `indice` trocada de lugar com a vizinha. */
export function moverPergunta<T>(lista: readonly T[], indice: number, direcao: -1 | 1): T[] {
  const alvo = indice + direcao
  if (indice < 0 || indice >= lista.length || alvo < 0 || alvo >= lista.length) return [...lista]
  const nova = [...lista]
  ;[nova[indice], nova[alvo]] = [nova[alvo]!, nova[indice]!]
  return nova
}

/**
 * Os exemplos do vazio, um clique cada: o texto (e a unidade) vêm da tradução, a forma vem daqui.
 * Cobrem os três tipos, com e sem obrigação, como no aceite da spec.
 */
export const EXEMPLOS_DE_PERGUNTA = [
  { chave: 'convivencia', tipo: 'SIM_NAO', obrigatoria: true },
  { chave: 'refeicoes', tipo: 'NUMERO', obrigatoria: true, minimo: 1, maximo: 10 },
  { chave: 'medo', tipo: 'SIM_NAO', obrigatoria: false },
  { chave: 'maisAlgo', tipo: 'TEXTO', obrigatoria: false },
] as const satisfies readonly {
  chave: string
  tipo: TipoDePergunta
  obrigatoria: boolean
  minimo?: number
  maximo?: number
}[]

export type ExemploDePergunta = (typeof EXEMPLOS_DE_PERGUNTA)[number]

/** O exemplo como pergunta nova, com os textos já traduzidos. */
export function perguntaDoExemplo(
  exemplo: ExemploDePergunta,
  textos: { texto: string; ajuda?: string; unidade?: string },
): PerguntaParaSalvar {
  return perguntaDoRascunho({
    texto: textos.texto,
    tipo: exemplo.tipo,
    obrigatoria: exemplo.obrigatoria,
    ajuda: textos.ajuda ?? '',
    unidade: textos.unidade ?? '',
    minimo: 'minimo' in exemplo ? exemplo.minimo : null,
    maximo: 'maximo' in exemplo ? exemplo.maximo : null,
  })
}

export type CampoApontado = { indice: number; campo: CampoDaPergunta }

const CAMPOS: readonly string[] = ['texto', 'tipo', 'ajuda', 'unidade', 'minimo', 'maximo']

/** `QUESTIONARIO_INVALIDO`: os campos que a API apontou (`detalhes: { indice, campo }[]`). */
export function camposApontados(err: unknown): CampoApontado[] {
  if (!(err instanceof ApiError)) return []
  const lista = err.detalhes.detalhes
  if (!Array.isArray(lista)) return []
  return lista.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const { indice, campo } = item as { indice?: unknown; campo?: unknown }
    return typeof indice === 'number' && typeof campo === 'string' && CAMPOS.includes(campo)
      ? [{ indice, campo: campo as CampoDaPergunta }]
      : []
  })
}
