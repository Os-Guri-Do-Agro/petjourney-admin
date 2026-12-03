/**
 * As regras da tela do DRE (PJ-FYDX01; guia "contas a pagar, caixa e banco, DRE e fluxo", seção
 * "DRE"): o período em meses e a arrumação das linhas da API nas seções do desenho
 *
 *   Receita bruta, (-) Descontos, (-) Impostos, = Receita líquida, (-) Custos, = Margem bruta,
 *   (-) Despesas variáveis, (-) Despesas fixas, = Resultado; "Fora do resultado" à parte.
 *
 * A API manda cada linha no sinal do grupo (despesa positiva = gastou) e já soma os totais de cada
 * mês: a tela não refaz a conta, só arruma. A linha de descontos vem no grupo RECEITA, mas é a seção
 * "Descontos"; a subcategoria fica embaixo da pai, e a pai soma as filhas.
 */
import { somarMeses } from '@/components/financeiro/a-pagar'
import type { Dre, LinhaDoDre, TotaisDoDre } from '@/service/parceiro/financeiro-relatorios-service'

/** As linhas sem categoria: a tela traduz pela chave. */
export const CHAVES_SINTETICAS = [
  'DESCONTOS_CONCEDIDOS',
  'CUSTO_DOS_ITENS_VENDIDOS',
  'JUROS_RECEBIDOS',
  'JUROS_E_MULTAS_PAGOS',
] as const

export type ChaveSintetica = (typeof CHAVES_SINTETICAS)[number]

export function ehChaveSintetica(chave: string | null | undefined): chave is ChaveSintetica {
  return (CHAVES_SINTETICAS as readonly string[]).includes(chave ?? '')
}

/* ---------------------------------------------------------------------------------- período */

export type PeriodoDoDre = { de: string; ate: string }

/** Quantos meses de `de` até `ate` (AAAA-MM), contando os dois. */
export function mesesNoPeriodo({ de, ate }: PeriodoDoDre) {
  const [anoDe = 0, mesDe = 0] = de.split('-').map(Number)
  const [anoAte = 0, mesAte = 0] = ate.split('-').map(Number)
  return (anoAte - anoDe) * 12 + (mesAte - mesDe) + 1
}

/** Os últimos `n` meses, terminando no mês de `hoje` (AAAA-MM-DD). */
export function ultimosMeses(hoje: string, n: number): PeriodoDoDre {
  const ate = hoje.slice(0, 7)
  return { de: somarMeses(ate, -(n - 1)), ate }
}

/** De janeiro até o mês de `hoje`. */
export function esteAno(hoje: string): PeriodoDoDre {
  return { de: `${hoje.slice(0, 4)}-01`, ate: hoje.slice(0, 7) }
}

/* ---------------------------------------------------------------------------------- seções */

export type IdDaSecao =
  | 'RECEITA'
  | 'DESCONTOS'
  | 'IMPOSTO'
  | 'RECEITA_LIQUIDA'
  | 'CUSTO'
  | 'MARGEM'
  | 'DESPESA_VARIAVEL'
  | 'DESPESA_FIXA'
  | 'RESULTADO'
  | 'FORA'

/** Uma linha da tabela: a categoria (ou a sintética), com as subcategorias embaixo. */
export type ItemDoDre = {
  id: string
  nome: string | null
  chave: string | null
  porMes: Record<string, number>
  totalCentavos: number
  filhas: ItemDoDre[]
}

export type SecaoDoDre = {
  id: IdDaSecao
  /** `grupo`: soma das linhas, abre e fecha; `conta`: o "=" que a API calcula. */
  tipo: 'grupo' | 'conta'
  /** O sinal no rótulo: soma, subtrai ou resulta. */
  sinal: '' | '-' | '='
  /** O total desta seção nos totais da API. */
  campo: keyof TotaisDoDre
  itens: ItemDoDre[]
}

type Desenho = Omit<SecaoDoDre, 'itens'> & { pega?: (linha: LinhaDoDre) => boolean }

const DESENHO: Desenho[] = [
  {
    id: 'RECEITA',
    tipo: 'grupo',
    sinal: '',
    campo: 'receitaBrutaCentavos',
    pega: (l) => l.grupo === 'RECEITA' && l.chave !== 'DESCONTOS_CONCEDIDOS',
  },
  /* Uma linha só (a sintética), que é o próprio total: não abre. */
  { id: 'DESCONTOS', tipo: 'grupo', sinal: '-', campo: 'descontosCentavos' },
  {
    id: 'IMPOSTO',
    tipo: 'grupo',
    sinal: '-',
    campo: 'impostosCentavos',
    pega: (l) => l.grupo === 'IMPOSTO',
  },
  { id: 'RECEITA_LIQUIDA', tipo: 'conta', sinal: '=', campo: 'receitaLiquidaCentavos' },
  {
    id: 'CUSTO',
    tipo: 'grupo',
    sinal: '-',
    campo: 'custosCentavos',
    pega: (l) => l.grupo === 'CUSTO',
  },
  { id: 'MARGEM', tipo: 'conta', sinal: '=', campo: 'margemBrutaCentavos' },
  {
    id: 'DESPESA_VARIAVEL',
    tipo: 'grupo',
    sinal: '-',
    campo: 'despesasVariaveisCentavos',
    pega: (l) => l.grupo === 'DESPESA_VARIAVEL',
  },
  {
    id: 'DESPESA_FIXA',
    tipo: 'grupo',
    sinal: '-',
    campo: 'despesasFixasCentavos',
    pega: (l) => l.grupo === 'DESPESA_FIXA',
  },
  { id: 'RESULTADO', tipo: 'conta', sinal: '=', campo: 'resultadoCentavos' },
  {
    id: 'FORA',
    tipo: 'grupo',
    sinal: '',
    campo: 'foraDoResultadoCentavos',
    pega: (l) => l.grupo === 'FORA_DO_RESULTADO',
  },
]

function item(linha: LinhaDoDre, meses: readonly string[]): ItemDoDre {
  return {
    id: `${linha.grupo}|${linha.categoriaId ?? ''}|${linha.chave ?? ''}`,
    nome: linha.nome ?? null,
    chave: linha.chave ?? null,
    porMes: Object.fromEntries(meses.map((m) => [m, linha.porMes[m] ?? 0])),
    totalCentavos: linha.totalCentavos,
    filhas: [],
  }
}

/**
 * As linhas de uma seção na ordem da API, com cada subcategoria embaixo da pai. A pai sem valor
 * próprio no período não vem da API: nasce aqui, com o nome do plano de contas, e soma as filhas.
 */
export function arrumarLinhas(
  linhas: readonly LinhaDoDre[],
  meses: readonly string[],
  nomesDasCategorias: ReadonlyMap<string, string> = new Map(),
): ItemDoDre[] {
  const topo: ItemDoDre[] = []
  const pais = new Map<string, ItemDoDre>()

  for (const linha of linhas) {
    if (linha.paiId) continue
    const novo = item(linha, meses)
    topo.push(novo)
    if (linha.categoriaId) pais.set(linha.categoriaId, novo)
  }

  for (const linha of linhas) {
    if (!linha.paiId) continue
    let pai = pais.get(linha.paiId)
    if (!pai) {
      pai = {
        id: `pai|${linha.paiId}`,
        nome: nomesDasCategorias.get(linha.paiId) ?? null,
        chave: null,
        porMes: Object.fromEntries(meses.map((m) => [m, 0])),
        totalCentavos: 0,
        filhas: [],
      }
      pais.set(linha.paiId, pai)
      topo.push(pai)
    }
    const filha = item(linha, meses)
    pai.filhas.push(filha)
    for (const m of meses) pai.porMes[m] = (pai.porMes[m] ?? 0) + (filha.porMes[m] ?? 0)
    pai.totalCentavos += filha.totalCentavos
  }

  return topo
}

/** As seções do desenho, cada uma com as suas linhas (vazias quando não houve movimento). */
export function montarSecoes(
  dre: Pick<Dre, 'meses' | 'linhas'>,
  nomesDasCategorias?: ReadonlyMap<string, string>,
): SecaoDoDre[] {
  return DESENHO.map(({ pega, ...secao }) => ({
    ...secao,
    itens: pega ? arrumarLinhas(dre.linhas.filter(pega), dre.meses, nomesDasCategorias) : [],
  }))
}

/** O item e as filhas, em sequência, com o nível (0 ou 1) para o recuo. */
export function emSequencia(itens: readonly ItemDoDre[]) {
  return itens.flatMap((i) => [
    { item: i, nivel: 0 as const },
    ...i.filhas.map((f) => ({ item: f, nivel: 1 as const })),
  ])
}
