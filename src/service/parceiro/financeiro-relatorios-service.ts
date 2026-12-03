/**
 * Os relatórios da gestão do financeiro (dezembro de 2026, guia "contas a pagar, caixa e banco, DRE
 * e fluxo", seção "Relatórios e arquivos"): o DRE mês a mês, o fluxo de caixa, o atraso e os arquivos
 * para o contador. Rotas em `/parceiro/portal/financeiro`,
 * com `?parceiroId=`; ler é `financeiro.ler`.
 */
import { apiFetch, apiFetchArquivo } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  AtrasoDto,
  DreDto,
  FaixaDeAtrasoDto,
  LadoDoAtrasoDto,
  FaixaDoFluxoDto,
  FluxoDto,
  LinhaDoDreDto,
  MovimentoDaFaixaDto,
  TotaisDoDreDto,
} from '../contrato/openapi'
import { comQuery, dados, FINANCEIRO } from './financeiro-service'

type ParceiroQuery = { parceiroId?: string | null }

/*
 * O contrato tipa os mapas por mês como `Record<string, never>` (o Swagger não diz o que vai dentro):
 * aqui eles ganham o tipo de verdade, centavos por mês e os totais de cada mês.
 */
export type TotaisDoDre = TotaisDoDreDto
export type GrupoDoDre = LinhaDoDreDto['grupo']
export type LinhaDoDre = Omit<LinhaDoDreDto, 'porMes'> & { porMes: Record<string, number> }
export type Dre = Omit<DreDto, 'linhas' | 'totaisPorMes'> & {
  linhas: LinhaDoDre[]
  totaisPorMes: Record<string, TotaisDoDre>
}

/** O DRE vai até 24 meses (mais que isso: `FINANCEIRO_PERIODO_INVALIDO` `LONGO_DEMAIS`). */
export const MESES_DO_DRE_MAX = 24

/**
 * `GET /relatorios/dre?de=AAAA-MM&ate=AAAA-MM` (financeiro.ler): o DRE por competência, mês a mês,
 * com as linhas por grupo e categoria (as sintéticas vêm com `nome: null` e a `chave`), os totais de
 * cada mês e do período, e o mês corrente marcado em `mesParcial`. Recusa:
 * `FINANCEIRO_PERIODO_INVALIDO` (`INVERTIDO`, `LONGO_DEMAIS` com `maxMeses`).
 */
export function obterDre(de: string, ate: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Dre>>(
      comQuery(`${FINANCEIRO}/relatorios/dre`, { parceiroId: params?.parceiroId, de, ate }),
    ),
  )
}

/* ------------------------------------------------------------------------- fluxo de caixa */

export type GranularidadeDoFluxo = FluxoDto['granularidade']
export type MovimentoDaFaixa = MovimentoDaFaixaDto
export type FaixaDoFluxo = FaixaDoFluxoDto
export type Fluxo = Omit<FluxoDto, 'previstoAte' | 'contaId'> & {
  contaId: string | null
  previstoAte: string | null
}

/** Os tetos do fluxo: por dia até 92 dias, por semana até 371 dias, por mês até 24 meses. */
export const TETO_DO_FLUXO = { DIA: 92, SEMANA: 371, MES: 24 } as const

export type PedidoDoFluxo = {
  /** `AAAA-MM-DD`. */
  de: string
  ate: string
  granularidade: GranularidadeDoFluxo
  /** Só uma conta: só o realizado dela (o previsto ainda não tem conta). */
  contaId?: string | null
}

/**
 * `GET /relatorios/fluxo?de&ate&granularidade&contaId` (financeiro.ler): faixas com o realizado (o
 * livro), o previsto (o que vence em aberto de hoje em diante, mais as recorrências ainda não
 * geradas) e o saldo projetado; o vencido em aberto vem à parte. Sem conta é o consolidado, sem as
 * transferências entre contas. `previstoAte`: o último dia que o previsto cobre (`null` sem
 * previsto). Recusa: `FINANCEIRO_PERIODO_INVALIDO` (`INVERTIDO`, `LONGO_DEMAIS` com `maxDias` ou
 * `maxMeses`).
 */
export async function obterFluxo(pedido: PedidoDoFluxo, params?: ParceiroQuery): Promise<Fluxo> {
  const lido = await dados(
    apiFetch<ApiEnvelope<FluxoDto>>(
      comQuery(`${FINANCEIRO}/relatorios/fluxo`, {
        parceiroId: params?.parceiroId,
        de: pedido.de,
        ate: pedido.ate,
        granularidade: pedido.granularidade,
        contaId: pedido.contaId ?? undefined,
      }),
    ),
  )
  return { ...lido, contaId: lido.contaId ?? null, previstoAte: lido.previstoAte ?? null }
}

/* -------------------------------------------------------------------------------- atraso */

export type Atraso = AtrasoDto
export type LadoDoAtraso = LadoDoAtrasoDto
export type FaixaDeAtraso = FaixaDeAtrasoDto
export type NomeDaFaixaDeAtraso = FaixaDeAtrasoDto['faixa']
export type TipoDoAReceber = AtrasoDto['aReceber']['porTipo'][number]['tipo']

/** As faixas na ordem do quadro: a vencer (hoje ou depois) e os dias depois do vencimento. */
export const FAIXAS_DE_ATRASO: readonly NomeDaFaixaDeAtraso[] = [
  'A_VENCER',
  'ATE_30',
  'DE_31_A_60',
  'DE_61_A_90',
  'MAIS_DE_90',
]

/**
 * `GET /relatorios/atraso` (financeiro.ler): a posição de hoje das parcelas em aberto, a receber
 * (também por crediário, cartão e convênio) e a pagar, nas cinco faixas, com quantidade e valor.
 * O vencido e o a vencer de cada lado vêm somados.
 */
export function obterAtraso(params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Atraso>>(
      comQuery(`${FINANCEIRO}/relatorios/atraso`, { parceiroId: params?.parceiroId }),
    ),
  )
}

/* ------------------------------------------------------------------- arquivos do contador */

/** Os arquivos para o contador: o livro de caixa, as contas a pagar e o DRE. */
export type ArquivoDoContador = 'livro' | 'contas-a-pagar' | 'dre'

/** Quantas vezes a tela tenta de novo sozinha quando a API está gerando outros arquivos. */
export const TENTATIVAS_DA_EXPORTACAO = 2
/** A espera padrão antes de tentar de novo, quando a API não manda `tenteDeNovoEmSegundos`. */
export const ESPERA_DA_EXPORTACAO_S = 30

const ROTA_DO_ARQUIVO: Record<ArquivoDoContador, string> = {
  livro: 'livro.csv',
  'contas-a-pagar': 'contas-a-pagar.csv',
  dre: 'dre.csv',
}

export type PedidoDoArquivo = {
  arquivo: ArquivoDoContador
  /** `AAAA-MM-DD` no livro e nas contas a pagar; `AAAA-MM` no DRE. */
  de: string
  ate: string
  /** Só o livro: uma conta (sem ela, todas). */
  contaId?: string | null
}

/**
 * `GET /exportar/livro.csv?de&ate&contaId?`, `/exportar/contas-a-pagar.csv?de&ate` e
 * `/exportar/dre.csv?de=AAAA-MM&ate=AAAA-MM` (financeiro.ler): o CSV do contador (`;`, vírgula
 * decimal, toda célula entre aspas, fórmula neutralizada). Vem em fluxo, sem tamanho: a tela espera
 * o arquivo inteiro (o `blob()`); se a conexão cai no meio, o fetch falha e nada se salva. Baixado
 * com o token (link direto não leva). Erros: `FINANCEIRO_PERIODO_INVALIDO` (até 366 dias; DRE 24
 * meses), `FINANCEIRO_RELATORIO_GRANDE_DEMAIS` (422, `LINHAS` ou `BYTES`) e
 * `FINANCEIRO_EXPORTACAO_OCUPADA` (503, `tenteDeNovoEmSegundos`).
 */
export function baixarArquivoDoContador(pedido: PedidoDoArquivo, params?: ParceiroQuery) {
  return apiFetchArquivo(
    comQuery(`${FINANCEIRO}/exportar/${ROTA_DO_ARQUIVO[pedido.arquivo]}`, {
      parceiroId: params?.parceiroId,
      de: pedido.de,
      ate: pedido.ate,
      contaId: pedido.arquivo === 'livro' ? pedido.contaId : undefined,
    }),
  )
}
