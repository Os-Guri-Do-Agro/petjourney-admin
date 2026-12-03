/**
 * A agenda de recebíveis do cartão e do convênio e a conciliação com o que caiu no banco (dezembro
 * de 2026, guia "repasse, maquininhas, convênios e conciliação", seções 4 e 5). Rotas em
 * `/parceiro/portal/financeiro/recebiveis` e `/conciliacao`, com `?parceiroId=`. Ler é
 * `financeiro.ler`; liquidar, desfazer e ler o extrato são `financeiro.gerir`.
 *
 * A agenda é a previsão do **líquido** (bruto menos a taxa da maquininha ou a glosa prevista do
 * convênio) por dia e por origem; as parcelas trazem NSU, autorização e bandeira da venda para achar
 * no extrato, e a conta pelo número.
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  AgendaDeRecebiveisDto,
  CasamentoDoExtratoDto,
  DesfazerConciliacaoDto,
  DesfazerConciliacaoRespostaDto,
  DiaDeRecebiveisDto,
  ExtratoDaAdquirenteDto,
  GrupoDeRecebiveisDto,
  LiquidacaoDto,
  LiquidarDto,
  ResultadoDoExtratoDto,
  SugestaoDoExtratoDto,
} from '../contrato/openapi'
import { comQuery, dados, FINANCEIRO, type Bandeira } from './financeiro-service'

type ParceiroQuery = { parceiroId?: string | null }

const RECEBIVEIS = `${FINANCEIRO}/recebiveis`

export type AgendaDeRecebiveis = AgendaDeRecebiveisDto
export type DiaDeRecebiveis = DiaDeRecebiveisDto
export type GrupoDeRecebiveis = GrupoDeRecebiveisDto
export type TipoDeRecebivel = GrupoDeRecebiveisDto['tipo']

/**
 * A parcela da agenda como a API devolve e o guia descreve. O contrato ainda declara a página como
 * a do crediário (`ParcelaAReceberDto`, sem NSU, autorização, bandeira, maquininha, convênio e a
 * conta): o tipo fica aqui até o contrato ganhar o dele.
 */
export type ParcelaDoRecebivel = {
  id: string
  tipo: TipoDeRecebivel
  numero: number
  deTotal: number
  /** @example 2027-01-02 */
  vencimento: string
  status: 'ABERTA' | 'LIQUIDADA' | 'CANCELADA'
  valorCentavos: number
  taxaCentavos: number
  liquidoCentavos: number
  recebidoCentavos: number
  liquidadaEm?: string | null
  maquininha?: { id: string; nome: string } | null
  convenio?: { id: string; nome: string } | null
  bandeira?: Bandeira | null
  nsu?: string | null
  autorizacao?: string | null
  comanda?: { id: string; numero: number } | null
}

export type PaginaDeParcelasDoRecebivel = {
  itens: ParcelaDoRecebivel[]
  proximoCursor?: string | null
}

/** De onde vem o dinheiro: todas, uma maquininha ou um convênio. */
export type OrigemDoRecebivel =
  | { tipo: null }
  | { tipo: 'CARTAO'; maquininhaId: string }
  | { tipo: 'CONVENIO'; convenioId: string }

/** Os períodos da agenda, em dias a partir de hoje (padrão 60; a API aceita até 366). */
export const PERIODOS_DA_AGENDA = [30, 60, 90, 180, 365] as const
export const PERIODO_PADRAO_DA_AGENDA = 60
export const PARCELAS_POR_PAGINA = 100

function daOrigem(origem: OrigemDoRecebivel) {
  return {
    tipo: origem.tipo ?? undefined,
    maquininhaId: origem.tipo === 'CARTAO' ? origem.maquininhaId : undefined,
    convenioId: origem.tipo === 'CONVENIO' ? origem.convenioId : undefined,
  }
}

/**
 * `GET /recebiveis?de&ate&tipo&maquininhaId&convenioId` (financeiro.ler): o líquido por dia e por
 * origem, os totais do período, as vencidas sem conciliação e o quadro por maquininha e convênio.
 */
export function agendaDeRecebiveis(
  filtro: { de: string; ate: string; origem: OrigemDoRecebivel },
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<AgendaDeRecebiveis>>(
      comQuery(RECEBIVEIS, {
        parceiroId: params?.parceiroId,
        de: filtro.de,
        ate: filtro.ate,
        ...daOrigem(filtro.origem),
      }),
    ),
  )
}

/**
 * `GET /recebiveis/parcelas?de&ate&tipo&maquininhaId&convenioId&status&cursor&limit`
 * (financeiro.ler): as parcelas, por vencimento. Padrão da API: abertas, de 30 dias atrás a 90 à
 * frente.
 */
export function parcelasDosRecebiveis(
  filtro: {
    de: string
    ate: string
    origem: OrigemDoRecebivel
    status?: ParcelaDoRecebivel['status']
    cursor?: string | null
  },
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PaginaDeParcelasDoRecebivel>>(
      comQuery(`${RECEBIVEIS}/parcelas`, {
        parceiroId: params?.parceiroId,
        de: filtro.de,
        ate: filtro.ate,
        ...daOrigem(filtro.origem),
        status: filtro.status ?? 'ABERTA',
        cursor: filtro.cursor,
        limit: PARCELAS_POR_PAGINA,
      }),
    ),
  )
}

/** Lê todas as páginas das parcelas do filtro (o lote de um dia cabe em poucas páginas). */
export async function todasAsParcelasDosRecebiveis(
  filtro: {
    de: string
    ate: string
    origem: OrigemDoRecebivel
    status?: ParcelaDoRecebivel['status']
  },
  params?: ParceiroQuery,
) {
  const itens: ParcelaDoRecebivel[] = []
  let cursor: string | null = null
  /* Um teto alto contra um cursor que nunca acaba: 50 páginas de 100 parcelas. */
  for (let pagina = 0; pagina < 50; pagina += 1) {
    const lida: PaginaDeParcelasDoRecebivel = await parcelasDosRecebiveis(
      { ...filtro, cursor },
      params,
    )
    itens.push(...lida.itens)
    cursor = lida.proximoCursor ?? null
    if (!cursor) break
  }
  return itens
}

/* ------------------------------------------------------------------------ a conciliação */

const CONCILIACAO = `${FINANCEIRO}/conciliacao`

export type Liquidar = LiquidarDto
export type Liquidacao = LiquidacaoDto
export type DesfazerConciliacao = DesfazerConciliacaoDto
export type ConciliacaoDesfeita = DesfazerConciliacaoRespostaDto

/** Parcelas por liquidação (acima, `FINANCEIRO_LIMITE`: a tela divide em blocos). */
export const PARCELAS_POR_LIQUIDACAO = 50
/** Parcelas por vez ao desfazer (mais que isso, em blocos). */
export const PARCELAS_POR_DESFAZER = 25
/** Diferença que passa sem confirmar: até R$ 1,00. Acima, `CONCILIACAO_DIVERGENTE`. */
export const DIFERENCA_SEM_CONFIRMAR_CENTAVOS = 100
export const MOTIVO_DO_DESFAZER_MIN = 10
export const MOTIVO_DO_DESFAZER_MAX = 300
/** A data do crédito vai até 366 dias para trás. */
export const DIAS_PARA_TRAS_DO_CREDITO = 366

/**
 * `POST /conciliacao/liquidar` (financeiro.gerir): dá baixa no que caiu no banco, pelas parcelas
 * escolhidas (1 a 50) ou pelo lote do dia de uma maquininha ou de um convênio. O previsto que a
 * tela mostrou vai sempre junto: se o lote mudou, 409 `FINANCEIRO_ALTERADO` com o previsto atual.
 */
export function liquidarRecebiveis(corpo: Liquidar, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Liquidacao>>(
      comQuery(`${CONCILIACAO}/liquidar`, { parceiroId: params?.parceiroId }),
      { method: 'POST', body: JSON.stringify(corpo) },
    ),
  )
}

/**
 * `POST /conciliacao/desfazer` (financeiro.gerir): estorna hoje os lançamentos da liquidação (nunca
 * apaga) e as parcelas voltam a ABERTA. Até 25 parcelas por vez; motivo de 10 a 300 letras.
 */
export function desfazerConciliacao(corpo: DesfazerConciliacao, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ConciliacaoDesfeita>>(
      comQuery(`${CONCILIACAO}/desfazer`, { parceiroId: params?.parceiroId }),
      { method: 'POST', body: JSON.stringify(corpo) },
    ),
  )
}

/** Um pedaço da liquidação por parcelas: até 50 parcelas, com o previsto e o recebido dele. */
export type BlocoDaLiquidacao = {
  parcelaIds: string[]
  previstoCentavos: number
  valorRecebidoCentavos: number
}

/**
 * Divide a liquidação em blocos de até 50 parcelas (guia, seção 5): os primeiros blocos vão com o
 * previsto exato e a diferença entre o que caiu e o previsto inteiro vai no último.
 */
export function blocosDaLiquidacao(
  parcelas: Pick<ParcelaDoRecebivel, 'id' | 'liquidoCentavos'>[],
  recebidoCentavos: number,
  tamanho: number = PARCELAS_POR_LIQUIDACAO,
): BlocoDaLiquidacao[] {
  const blocos: BlocoDaLiquidacao[] = []
  for (let i = 0; i < parcelas.length; i += tamanho) {
    const pedaco = parcelas.slice(i, i + tamanho)
    const previsto = pedaco.reduce((soma, p) => soma + p.liquidoCentavos, 0)
    blocos.push({
      parcelaIds: pedaco.map((p) => p.id),
      previstoCentavos: previsto,
      valorRecebidoCentavos: previsto,
    })
  }
  const ultimo = blocos[blocos.length - 1]
  if (ultimo) {
    const antes = blocos.slice(0, -1).reduce((soma, b) => soma + b.previstoCentavos, 0)
    ultimo.valorRecebidoCentavos = recebidoCentavos - antes
  }
  return blocos
}

/** Divide uma lista em pedaços de um tamanho (o desfazer vai de 25 em 25). */
export function emPedacos<T>(lista: readonly T[], tamanho: number): T[][] {
  const pedacos: T[][] = []
  for (let i = 0; i < lista.length; i += tamanho) pedacos.push(lista.slice(i, i + tamanho))
  return pedacos
}

/* ------------------------------------------------------------------------------ o extrato */

export type FormatoDoExtrato = ExtratoDaAdquirenteDto['formato']
export type ResultadoDoExtrato = ResultadoDoExtratoDto
export type LinhaDoExtrato = SugestaoDoExtratoDto
export type CasamentoDoExtrato = CasamentoDoExtratoDto

/** Os limites do extrato: 300 mil caracteres, 3.000 lançamentos e 120 dias. */
export const EXTRATO_MAX_CARACTERES = 300_000
export const EXTRATO_MAX_LANCAMENTOS = 3_000
export const EXTRATO_MAX_DIAS = 120

/** OFX pelo conteúdo (o cabeçalho ou a marca `<OFX>`) ou pela extensão; o resto vai como CSV. */
export function formatoDoExtrato(nome: string, conteudo: string): FormatoDoExtrato {
  const inicio = conteudo.slice(0, 2000).toUpperCase()
  if (inicio.includes('OFXHEADER') || inicio.includes('<OFX>')) return 'OFX'
  return /\.ofx$/i.test(nome) ? 'OFX' : 'CSV'
}

/**
 * `POST /conciliacao/extrato` (financeiro.gerir): lê o texto do extrato (OFX ou CSV) e sugere, para
 * cada linha, o lote ou a parcela que casa. **Não grava nada**: a baixa é o `/liquidar` de cada
 * linha, no clique.
 */
export function lerExtrato(
  corpo: { formato: FormatoDoExtrato; conteudo: string },
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ResultadoDoExtrato>>(
      comQuery(`${CONCILIACAO}/extrato`, { parceiroId: params?.parceiroId }),
      { method: 'POST', body: JSON.stringify(corpo) },
    ),
  )
}
