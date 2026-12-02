/**
 * O financeiro da clínica pela API (dezembro de 2026, guia "financeiro da clínica (núcleo)").
 *
 * - Existe para todo parceiro com módulo Clínica **ou** Hotel, sem ativação. Todas as rotas aceitam
 *   `?parceiroId=` quando a pessoa tem mais de um parceiro.
 * - Todo valor vai e volta em **centavos** (inteiro); percentual em pontos-base (`1000` = 10%).
 * - Datas de negócio (`competencia`, `vencimento`, `dia`, `de`, `ate`) são `AAAA-MM-DD` no fuso da
 *   clínica.
 * - A mensagem do erro (`message`) já vem no idioma do pedido; a tela decide pelo `codigo`.
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  ContaFinanceiraDto,
  CriarContaFinanceiraDto,
  CriarItemCobravelDto,
  EditarItemCobravelDto,
  ItemCobravelDto,
  PaginaDePrecosDto,
  ServicoDoHotelNaTabelaDto,
} from '../contrato/openapi'

type ParceiroQuery = { parceiroId?: string | null }

export const FINANCEIRO = '/parceiro/portal/financeiro'

/* ------------------------------------------------------------------------- tabela de preços */

export type ItemDePreco = ItemCobravelDto
export type PaginaDePrecos = PaginaDePrecosDto
export type ServicoDoHotelNaTabela = ServicoDoHotelNaTabelaDto
export type NovoItemDePreco = CriarItemCobravelDto
export type EdicaoDoItemDePreco = EditarItemCobravelDto
export type TipoDeItem = ItemCobravelDto['tipo']

/** Os tipos que a clínica cadastra na tabela. A diária do hotel tem preço na casa do hotel. */
export const TIPOS_DE_ITEM: readonly TipoDeItem[] = [
  'SERVICO',
  'PROCEDIMENTO',
  'VACINA',
  'PRODUTO',
  'OUTRO',
]

/** Preço e custo vão de 0 a R$ 1.000.000,00 (em centavos). */
export const PRECO_MAX_CENTAVOS = 100_000_000
/** Nome até 120 letras, código até 40, unidade até 10. */
export const NOME_DO_ITEM_MAX = 120
export const CODIGO_DO_ITEM_MAX = 40
export const UNIDADE_DO_ITEM_MAX = 10
/** A lista vem em páginas de 100 itens, por nome. */
export const PRECOS_POR_PAGINA = 100

/* ------------------------------------------------------------------------------- utilidades */

export function comQuery(
  caminho: string,
  query: Record<string, string | number | boolean | null | undefined>,
) {
  const busca = new URLSearchParams()

  for (const [chave, valor] of Object.entries(query)) {
    if (valor !== undefined && valor !== null && valor !== '') busca.set(chave, String(valor))
  }

  const texto = busca.toString()

  return texto ? `${caminho}?${texto}` : caminho
}

export function doParceiro(caminho: string, params?: ParceiroQuery) {
  return comQuery(caminho, { parceiroId: params?.parceiroId })
}

export async function dados<T>(promise: Promise<ApiEnvelope<T>>) {
  return (await promise).data
}

export function json(metodo: string, corpo: unknown): RequestInit {
  return { method: metodo, body: JSON.stringify(corpo) }
}

/* ------------------------------------------------------------------------------------ rotas */

/**
 * `GET /financeiro/precos` (caixa.operar): 100 por página, por nome, com `temMais`. O custo só vem
 * para `precos.gerir` ou `financeiro.ler` (ausente para o resto). Os serviços do hotel vêm à parte,
 * em `doHotel`, só leitura.
 */
export function listarPrecos(
  filtro: {
    q?: string
    tipo?: TipoDeItem | null
    incluirInativos?: boolean
    pagina?: number
  },
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PaginaDePrecos>>(
      comQuery(`${FINANCEIRO}/precos`, {
        parceiroId: params?.parceiroId,
        q: filtro.q?.trim(),
        tipo: filtro.tipo,
        incluirInativos: filtro.incluirInativos ? true : undefined,
        pagina: filtro.pagina && filtro.pagina > 1 ? filtro.pagina : undefined,
      }),
    ),
  )
}

/** `POST /financeiro/precos` (precos.gerir): até 5.000 itens por clínica. */
export function criarItemDePreco(corpo: NovoItemDePreco, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ItemDePreco>>(
      doParceiro(`${FINANCEIRO}/precos`, params),
      json('POST', corpo),
    ),
  )
}

/**
 * `PATCH /financeiro/precos/:id` (precos.gerir): só o que mudou. Preço e custo vão ao histórico (as
 * contas já lançadas ficam com o preço da hora). `ativo: false` desativa, não apaga.
 */
export function editarItemDePreco(id: string, corpo: EdicaoDoItemDePreco, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ItemDePreco>>(
      doParceiro(`${FINANCEIRO}/precos/${encodeURIComponent(id)}`, params),
      json('PATCH', corpo),
    ),
  )
}

/* -------------------------------------------------------------- contas da clínica (cofre e bancos) */

export type ContaFinanceira = ContaFinanceiraDto
export type NovaContaFinanceira = CriarContaFinanceiraDto
export type TipoDeContaFinanceira = ContaFinanceiraDto['tipo']

/** A ordem em que a tela mostra e oferece os tipos: banco é o que a clínica mais cadastra. */
export const TIPOS_DE_CONTA: readonly TipoDeContaFinanceira[] = ['BANCO', 'COFRE', 'CAIXA', 'OUTRA']

/** Nome até 60 letras, agência até 10, número até 20; até 50 contas por clínica. */
export const NOME_DA_CONTA_MAX = 60
export const AGENCIA_MAX = 10
export const NUMERO_DA_CONTA_MAX = 20

/**
 * `GET /financeiro/contas` (caixa.operar): a gaveta, o cofre e os bancos (as iniciais nascem
 * sozinhas). É a lista para **escolher** a conta (recebimento, pagamento, transferência); o
 * `saldoCentavos` só vem para `financeiro.ler`.
 */
export function listarContasFinanceiras(params?: ParceiroQuery) {
  return dados(apiFetch<ApiEnvelope<ContaFinanceira[]>>(doParceiro(`${FINANCEIRO}/contas`, params)))
}

/** `POST /financeiro/contas` (financeiro.gerir): `padrao` tira a padrão anterior do mesmo tipo. */
export function criarContaFinanceira(corpo: NovaContaFinanceira, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ContaFinanceira>>(
      doParceiro(`${FINANCEIRO}/contas`, params),
      json('POST', corpo),
    ),
  )
}
