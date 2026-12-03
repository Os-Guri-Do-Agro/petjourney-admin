/**
 * As contas a pagar da clínica (dezembro de 2026, guia "contas a pagar, caixa e banco, DRE e fluxo",
 * seção "Contas a pagar"). Rotas em `/parceiro/portal/financeiro/contas-a-pagar`, com `?parceiroId=`.
 *
 * Ler é `financeiro.ler`; lançar, mudar e cancelar, `financeiro.gerir`. Valor em centavos; datas
 * `AAAA-MM-DD` no fuso da clínica. A lista é de **parcelas** (uma linha por parcela), por
 * vencimento, com os totais do filtro.
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  AnexoDto,
  CancelarContaAPagarDto,
  ContaAPagarDto,
  CriarContaAPagarDto,
  EditarContaAPagarDto,
  EditarParcelaAPagarDto,
  EstornarLancamentoDto,
  ItemAPagarDto,
  PaginaDeContasAPagarDto,
  PagarParcelaDto,
  ParcelaAPagarDto,
  ParcelaInformadaDto,
  TotaisAPagarDto,
  UrlDoAnexoDaContaDto,
} from '../contrato/openapi'
import { comIdempotencia } from '../idempotencia'
import { comQuery, dados, doParceiro, FINANCEIRO, json } from './financeiro-service'

type ParceiroQuery = { parceiroId?: string | null }

const CONTAS = `${FINANCEIRO}/contas-a-pagar`

function daConta(id: string, resto = '') {
  return `${CONTAS}/${encodeURIComponent(id)}${resto}`
}

export type ContaAPagar = ContaAPagarDto
export type ParcelaAPagar = ParcelaAPagarDto
export type ParcelaNaLista = ItemAPagarDto
export type TotaisAPagar = TotaisAPagarDto
export type PaginaDeContasAPagar = PaginaDeContasAPagarDto
export type NovaContaAPagar = CriarContaAPagarDto
export type ParcelaInformada = ParcelaInformadaDto
export type EdicaoDaContaAPagar = EditarContaAPagarDto
export type EdicaoDaParcelaAPagar = EditarParcelaAPagarDto
export type SituacaoDaParcelaAPagar = ItemAPagarDto['situacao']
export type SituacaoDaContaAPagar = ContaAPagarDto['situacao']

/** O filtro da lista: "Abertas" inclui as vencidas. */
export type FiltroDeSituacaoAPagar = 'ABERTAS' | 'VENCIDAS' | 'PAGAS' | 'CANCELADAS' | 'TODAS'
export const FILTROS_DE_SITUACAO_A_PAGAR: readonly FiltroDeSituacaoAPagar[] = [
  'ABERTAS',
  'VENCIDAS',
  'PAGAS',
  'CANCELADAS',
  'TODAS',
]

/** Descrição até 200; documento até 60; observação até 500; de 1 a 120 parcelas. */
export const DESCRICAO_DA_CONTA_A_PAGAR_MAX = 200
export const DOCUMENTO_DA_CONTA_A_PAGAR_MAX = 60
export const OBSERVACAO_DA_CONTA_A_PAGAR_MAX = 500
export const PARCELAS_A_PAGAR_MAX = 120
export const MOTIVO_DO_CANCELAMENTO_A_PAGAR_MIN = 3
export const MOTIVO_DO_CANCELAMENTO_A_PAGAR_MAX = 300
export const BUSCA_A_PAGAR_MAX = 60

/** O Pix copia e cola começa com o indicador de formato "000201"; o resto é linha digitável. */
export function ehPixCopiaECola(codigo: string) {
  return codigo.trim().startsWith('000201')
}

/**
 * `GET /contas-a-pagar` (financeiro.ler): as parcelas por vencimento, 20 por página pelo cursor
 * (com os mesmos filtros), os `totais` do filtro inteiro e o `hoje` da clínica.
 */
export function listarContasAPagar(
  filtro: {
    situacao?: FiltroDeSituacaoAPagar | null
    de?: string | null
    ate?: string | null
    fornecedorId?: string | null
    categoriaId?: string | null
    busca?: string | null
    cursor?: string | null
  } = {},
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PaginaDeContasAPagar>>(
      comQuery(CONTAS, {
        parceiroId: params?.parceiroId,
        situacao: filtro.situacao,
        de: filtro.de,
        ate: filtro.ate,
        fornecedorId: filtro.fornecedorId,
        categoriaId: filtro.categoriaId,
        busca: filtro.busca?.trim() || undefined,
        cursor: filtro.cursor,
      }),
    ),
  )
}

/** `GET /contas-a-pagar/:id` (financeiro.ler): a conta com as parcelas, o pagamento e os anexos. */
export function obterContaAPagar(id: string, params?: ParceiroQuery) {
  return dados(apiFetch<ApiEnvelope<ContaAPagar>>(doParceiro(daConta(id), params)))
}

/**
 * `POST /contas-a-pagar` (financeiro.gerir), com `Idempotency-Key` (o clique duplo lança uma só).
 * Vai `parcelas` (à vista ou boleto a boleto) **ou** `parcelamento` (N iguais, o centavo que sobra
 * na última). Recusas: `CONTA_A_PAGAR_PARCELAMENTO_INVALIDO` (`SOMA_DIFERENTE`, `PARCELAS_DEMAIS`,
 * `VENCIMENTOS_FORA_DE_ORDEM`, `FORMA`, `VALOR_POR_PARCELA`), `CATEGORIA_INVALIDA` (`GRUPO_ERRADO`,
 * `INATIVA`), `FORNECEDOR_INATIVO`, `FINANCEIRO_LIMITE`.
 */
export function lancarContaAPagar(corpo: NovaContaAPagar, chave: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ContaAPagar>>(
      doParceiro(CONTAS, params),
      comIdempotencia(chave, json('POST', corpo)),
    ),
  )
}

/**
 * `PATCH /contas-a-pagar/:id` (financeiro.gerir): descrição, fornecedor, documento e observação;
 * categoria e competência só sem parcela paga (`CONTA_A_PAGAR_NAO_EDITAVEL`). Com a `versao` lida:
 * outra pessoa mexeu antes, `FINANCEIRO_ALTERADO`.
 */
export function editarContaAPagar(id: string, corpo: EdicaoDaContaAPagar, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ContaAPagar>>(doParceiro(daConta(id), params), json('PATCH', corpo)),
  )
}

/**
 * `PATCH /contas-a-pagar/:id/parcelas/:parcelaId` (financeiro.gerir): vencimento, linha digitável e
 * Pix; o valor só com a conta sem parcela paga (o total passa a ser a nova soma). O número de
 * parcelas não muda.
 */
export function editarParcelaAPagar(
  contaId: string,
  parcelaId: string,
  corpo: EdicaoDaParcelaAPagar,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ContaAPagar>>(
      doParceiro(daConta(contaId, `/parcelas/${encodeURIComponent(parcelaId)}`), params),
      json('PATCH', corpo),
    ),
  )
}

/** `POST /contas-a-pagar/:id/cancelar` (financeiro.gerir): `{ motivo }` de 3 a 300 letras. */
export function cancelarContaAPagar(id: string, motivo: string, params?: ParceiroQuery) {
  const corpo: CancelarContaAPagarDto = { motivo }
  return dados(
    apiFetch<ApiEnvelope<ContaAPagar>>(
      doParceiro(daConta(id, '/cancelar'), params),
      json('POST', corpo),
    ),
  )
}

/* --------------------------------------------------------------------------------- pagar */

export type PagamentoDaParcela = PagarParcelaDto
export type FormaDePagar = NonNullable<PagarParcelaDto['forma']>

/** As formas de pagar uma conta (a padrão é a transferência). */
export const FORMAS_DE_PAGAR: readonly FormaDePagar[] = [
  'TRANSFERENCIA',
  'PIX',
  'BOLETO',
  'DINHEIRO',
  'CARTAO_DEBITO',
  'CARTAO_CREDITO',
  'OUTRO',
]

/** O pagamento vai até um ano para trás; nunca no futuro. */
export const DIAS_PARA_TRAS_NO_PAGAMENTO = 366
export const MOTIVO_DO_ESTORNO_A_PAGAR_MIN = 10
export const MOTIVO_DO_ESTORNO_A_PAGAR_MAX = 300

/** O que sai do caixa: o valor da parcela mais juros e multa, menos o desconto. */
export function totalQueSai(valorCentavos: number, juros: number, multa: number, desconto: number) {
  return valorCentavos + juros + multa - desconto
}

/**
 * `POST /contas-a-pagar/:id/parcelas/:parcelaId/pagar` (financeiro.gerir): quita a parcela (sem
 * pagamento parcial). `valorPagoCentavos` é a conferência do que a tela calculou. Recusas:
 * `PAGAMENTO_DE_CONTA_INVALIDO` (`DESCONTO_ACIMA`, `VALOR_NAO_FECHA`, `ENCARGOS_ACIMA`,
 * `VALOR_PAGO_ACIMA`), `LANCAMENTO_DATA_INVALIDA` (`DATA_FUTURA`, `DATA_ANTIGA`, `CAIXA_SO_HOJE`),
 * `CONTA_FINANCEIRA_SEM_SALDO` (o cofre), `SANGRIA_ACIMA_DO_SALDO` (a gaveta), `CAIXA_NAO_ABERTO`,
 * `FINANCEIRO_CONTA_INVALIDA`, `FINANCEIRO_PERIODO_FECHADO`, `PARCELA_A_PAGAR_NAO_ABERTA`.
 */
export function pagarParcelaAPagar(
  contaId: string,
  parcelaId: string,
  corpo: PagamentoDaParcela,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ContaAPagar>>(
      doParceiro(daConta(contaId, `/parcelas/${encodeURIComponent(parcelaId)}/pagar`), params),
      json('POST', corpo),
    ),
  )
}

/**
 * `POST /pagamentos/:id/estornar` (financeiro.gerir; `id` = `pagamento.lancamentoId`): o inverso
 * entra no livro hoje e a parcela volta a aberta. Motivo de 10 a 300. `LANCAMENTO_JA_ESTORNADO`.
 */
export function estornarPagamentoAPagar(
  lancamentoId: string,
  motivo: string,
  params?: ParceiroQuery,
) {
  const corpo: EstornarLancamentoDto = { motivo }
  return dados(
    apiFetch<ApiEnvelope<ContaAPagar>>(
      doParceiro(`${FINANCEIRO}/pagamentos/${encodeURIComponent(lancamentoId)}/estornar`, params),
      json('POST', corpo),
    ),
  )
}

/* -------------------------------------------------------------------------------- anexos */

export type AnexoDaContaAPagar = AnexoDto
export type UrlDoAnexoDaConta = UrlDoAnexoDaContaDto

/** O boleto ou a nota: PDF, JPG ou PNG, até 10 MB e 5 por conta. */
export const ANEXOS_POR_CONTA_A_PAGAR = 5
export const TAMANHO_MAX_DO_ANEXO_A_PAGAR = 10 * 1024 * 1024
export const TIPOS_DE_ANEXO_A_PAGAR = ['application/pdf', 'image/jpeg', 'image/png']

/**
 * `POST /contas-a-pagar/:id/anexos` (financeiro.gerir; multipart, só o campo `file`). Recusas:
 * `ANEXO_FINANCEIRO_INVALIDO` (`TIPO`, `TAMANHO`, `ANEXOS_DEMAIS`, `PIXELS`, `ILEGIVEL`),
 * `IMAGEM_GRANDE_DEMAIS` (422) e `CONTA_A_PAGAR_CANCELADA`.
 */
export function anexarNaContaAPagar(contaId: string, arquivo: File, params?: ParceiroQuery) {
  const form = new FormData()
  form.append('file', arquivo)
  return dados(
    apiFetch<ApiEnvelope<AnexoDaContaAPagar>>(doParceiro(daConta(contaId, '/anexos'), params), {
      method: 'POST',
      body: form,
    }),
  )
}

/** `GET .../anexos/:anexoId/url` (financeiro.ler): o link curto do arquivo (bucket privado). */
export function urlDoAnexoDaContaAPagar(contaId: string, anexoId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<UrlDoAnexoDaConta>>(
      doParceiro(daConta(contaId, `/anexos/${encodeURIComponent(anexoId)}/url`), params),
    ),
  )
}

/** `DELETE .../anexos/:anexoId` (financeiro.gerir): tira o anexo (204). */
export async function removerAnexoDaContaAPagar(
  contaId: string,
  anexoId: string,
  params?: ParceiroQuery,
) {
  await apiFetch<unknown>(
    doParceiro(daConta(contaId, `/anexos/${encodeURIComponent(anexoId)}`), params),
    { method: 'DELETE' },
  )
}
