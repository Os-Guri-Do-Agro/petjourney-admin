/**
 * Os relatórios da gestão do financeiro (dezembro de 2026, guia "contas a pagar, caixa e banco, DRE
 * e fluxo", seção "Relatórios e arquivos"): o DRE mês a mês. Rotas em `/parceiro/portal/financeiro`,
 * com `?parceiroId=`; ler é `financeiro.ler`.
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type { DreDto, LinhaDoDreDto, TotaisDoDreDto } from '../contrato/openapi'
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
