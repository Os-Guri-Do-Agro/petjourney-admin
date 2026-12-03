/**
 * Pix sem provedor (dezembro de 2026, guia "Pix sem provedor e recibo"): a clínica gera o QR com a
 * própria chave (BR Code estático com valor e txid), o cliente paga e a recepção confirma quando o
 * dinheiro cai. As rotas moram em `/parceiro/portal/financeiro/pix` e aceitam `?parceiroId=`.
 * As chaves Pix (cadastro) ficam no serviço do núcleo (`financeiro-service.ts`).
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  CobrancaPixConfirmadaDto,
  CobrancaPixDto,
  CobrancaPixGeradaDto,
  ComprovanteDePixDto,
  ConfirmarCobrancaPixDto,
  GerarCobrancaPixDto,
  ListaDeComprovantesDePixDto,
  PaginaDeCobrancasPixDto,
  UrlDoComprovanteDto,
} from '../contrato/openapi'
import { comQuery, dados, doParceiro, FINANCEIRO, json } from './financeiro-service'

type ParceiroQuery = { parceiroId?: string | null }

const COBRANCAS = `${FINANCEIRO}/pix/cobrancas`

/* O `qrSvg` vem como texto (o contrato o descreve como objeto): a tela trata como string. */
export type CobrancaPix = Omit<CobrancaPixDto, 'qrSvg'> & { qrSvg: string | null }
export type CobrancaPixGerada = Omit<CobrancaPixGeradaDto, 'qrSvg'> & {
  qrSvg: string | null
  avisoNoApp?: boolean
  substituidas?: number
}
export type PedidoDeCobrancaPix = GerarCobrancaPixDto
export type StatusDaCobrancaPix = CobrancaPixDto['status']

/** No balcão, com o cliente na frente, 30 minutos bastam; para pagar de casa, o padrão de 24 h. */
export const VALIDADE_NO_BALCAO_MIN = 30
export const VALIDADE_DE_CASA_MIN = 1440

/**
 * `POST /financeiro/pix/cobrancas` (caixa.operar): a cobrança da conta (`comandaId`, o valor padrão é
 * tudo o que falta; pode ser menos) ou de uma parcela do crediário (`parcelaAReceberId`, o valor é o
 * que falta mais juros e multa de hoje). Gerar de novo cancela a anterior da mesma dívida
 * (`substituidas`). Recusas: `PIX_SEM_CHAVE`, `PIX_COBRANCA_INVALIDA` (com `reason`),
 * `RECEBIMENTO_ACIMA_DO_SALDO`, `COMANDA_NAO_ABERTA`, `PARCELA_NAO_ABERTA`.
 */
export function gerarCobrancaPix(corpo: PedidoDeCobrancaPix, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<CobrancaPixGerada>>(doParceiro(COBRANCAS, params), json('POST', corpo)),
  )
}

/* ---------------------------------------------------------------------------------- lista */

export type PaginaDeCobrancasPix = Omit<PaginaDeCobrancasPixDto, 'itens'> & {
  itens: CobrancaPix[]
}

export const STATUS_DA_COBRANCA_PIX: readonly StatusDaCobrancaPix[] = [
  'PENDENTE',
  'CONFIRMADA',
  'EXPIRADA',
  'CANCELADA',
]

/** O período da lista conta para trás a partir de hoje: de 1 a 366 dias (padrão 30). */
export const PERIODOS_DA_LISTA_PIX = [1, 7, 30, 90] as const
export const PERIODO_PADRAO_DA_LISTA_PIX = 30

/**
 * `GET /financeiro/pix/cobrancas` (caixa.operar): 20 por página (até 50), pelo cursor
 * (`proximoCursor`, com os mesmos filtros). O `status` é o efetivo: a pendente que passou do
 * prazo já vem EXPIRADA. A lista não traz o QR (`qrSvg: null`): o detalhe traz.
 */
export function listarCobrancasPix(
  filtro: {
    status?: StatusDaCobrancaPix | null
    comandaId?: string | null
    dias?: number | null
    cursor?: string | null
    limit?: number | null
  } = {},
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PaginaDeCobrancasPix>>(
      comQuery(COBRANCAS, {
        parceiroId: params?.parceiroId,
        status: filtro.status,
        comandaId: filtro.comandaId,
        dias: filtro.dias,
        cursor: filtro.cursor,
        limit: filtro.limit,
      }),
    ),
  )
}

/**
 * Vale como pendente só até o `expiraEm`: a API já devolve EXPIRADA, mas a tela aberta há minutos
 * também precisa deixar de mostrar como pendente a que venceu depois que a lista chegou.
 */
export function statusNaHora(cobranca: Pick<CobrancaPix, 'status' | 'expiraEm'>, agora: number) {
  if (cobranca.status !== 'PENDENTE' || !cobranca.expiraEm) return cobranca.status
  return new Date(cobranca.expiraEm).getTime() <= agora ? 'EXPIRADA' : 'PENDENTE'
}

/** `GET /financeiro/pix/cobrancas/:id`: a cobrança, com o copia e cola e (se ainda vale) o QR. */
export function obterCobrancaPix(id: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<CobrancaPix>>(
      doParceiro(`${COBRANCAS}/${encodeURIComponent(id)}`, params),
    ),
  )
}

export type CobrancaPixConfirmada = Omit<CobrancaPixConfirmadaDto, 'qrSvg'> & {
  qrSvg: string | null
}
export type ConfirmacaoDePix = ConfirmarCobrancaPixDto

/**
 * `POST /financeiro/pix/cobrancas/:id/confirmar` (caixa.operar): a recepção conferiu no extrato que o
 * Pix caiu; registra o pagamento PIX na conta (ou na parcela) e no livro, hoje. Idempotente: o
 * segundo clique volta `repetido: true` com o mesmo pagamento. Vencida ou cancelada:
 * `PIX_COBRANCA_NAO_PENDENTE` (com `status`); o dinheiro que caiu depois se registra como pagamento
 * PIX comum.
 */
export function confirmarCobrancaPix(
  id: string,
  corpo: ConfirmacaoDePix = {},
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<CobrancaPixConfirmada>>(
      doParceiro(`${COBRANCAS}/${encodeURIComponent(id)}/confirmar`, params),
      json('POST', corpo),
    ),
  )
}

/** `POST /financeiro/pix/cobrancas/:id/cancelar`: a cobrança pendente deixa de valer (o QR some do app). */
export function cancelarCobrancaPix(id: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<CobrancaPix>>(
      doParceiro(`${COBRANCAS}/${encodeURIComponent(id)}/cancelar`, params),
      { method: 'POST' },
    ),
  )
}

/* ------------------------------------------------------------------------------ comprovantes */

export type ComprovanteDePix = ComprovanteDePixDto
export type UrlDoComprovante = UrlDoComprovanteDto

/** Até 5 comprovantes por cobrança, de até 10 MB: foto (JPG, PNG, WEBP) ou PDF do extrato. */
export const COMPROVANTES_POR_COBRANCA = 5
export const TAMANHO_MAX_DO_COMPROVANTE = 10 * 1024 * 1024
export const TIPOS_DE_COMPROVANTE = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']

function dosComprovantes(id: string, resto = '') {
  return `${COBRANCAS}/${encodeURIComponent(id)}/comprovantes${resto}`
}

/** `GET .../comprovantes`: os comprovantes da cobrança (sem o arquivo; a URL se pede um a um). */
export function listarComprovantesPix(id: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ListaDeComprovantesDePixDto>>(doParceiro(dosComprovantes(id), params)),
  )
}

/**
 * `POST .../comprovantes` (multipart, só o campo `file`): na cobrança pendente ou confirmada. A API
 * lê o tipo pelo conteúdo e regrava a foto em JPEG sem metadados. Recusas:
 * `ANEXO_FINANCEIRO_INVALIDO` (TIPO, TAMANHO, PIXELS, ILEGIVEL, ANEXOS_DEMAIS),
 * `IMAGEM_GRANDE_DEMAIS` (422) e `PIX_COBRANCA_NAO_PENDENTE`.
 */
export function anexarComprovantePix(id: string, arquivo: File, params?: ParceiroQuery) {
  const form = new FormData()
  form.append('file', arquivo)
  return dados(
    apiFetch<ApiEnvelope<ComprovanteDePix>>(doParceiro(dosComprovantes(id), params), {
      method: 'POST',
      body: form,
    }),
  )
}

/** `GET .../comprovantes/:comprovanteId/url`: o link de 15 minutos do arquivo (bucket privado). */
export function urlDoComprovantePix(id: string, comprovanteId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<UrlDoComprovante>>(
      doParceiro(dosComprovantes(id, `/${encodeURIComponent(comprovanteId)}/url`), params),
    ),
  )
}
