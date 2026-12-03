/**
 * A agenda de recebíveis do cartão e do convênio (dezembro de 2026, guia "repasse, maquininhas,
 * convênios e conciliação", seção 4). Rotas em `/parceiro/portal/financeiro/recebiveis`, com
 * `?parceiroId=`. Ler é `financeiro.ler`.
 *
 * A agenda é a previsão do **líquido** (bruto menos a taxa da maquininha ou a glosa prevista do
 * convênio) por dia e por origem; as parcelas trazem NSU, autorização e bandeira da venda para achar
 * no extrato, e a conta pelo número.
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  AgendaDeRecebiveisDto,
  DiaDeRecebiveisDto,
  GrupoDeRecebiveisDto,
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
