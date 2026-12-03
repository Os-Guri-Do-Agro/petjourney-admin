/**
 * As regras da tela do fluxo de caixa (PJ-WYK9CU; guia "contas a pagar, caixa e banco, DRE e
 * fluxo", seção "Fluxo"): o período com a granularidade, os tetos e a leitura das faixas.
 *
 * A API já soma tudo (realizado pelo livro, previsto pelo vencimento de hoje em diante, saldo
 * projetado ao fim de cada faixa): a tela não refaz a conta, só escolhe o que pôr em destaque.
 */
import { somarDias, somarMeses } from '@/components/financeiro/a-pagar'
import {
  TETO_DO_FLUXO,
  type FaixaDoFluxo,
  type Fluxo,
  type GranularidadeDoFluxo,
} from '@/service/parceiro/financeiro-relatorios-service'

export type PeriodoDoFluxo = {
  /** `AAAA-MM-DD`. */
  de: string
  ate: string
  granularidade: GranularidadeDoFluxo
}

export type AtalhoDoFluxo = '30D' | '3M' | '12M'

export const ATALHOS_DO_FLUXO: readonly AtalhoDoFluxo[] = ['30D', '3M', '12M']

/** O último dia do mês de `mes` (`AAAA-MM`). */
export function ultimoDiaDoMes(mes: string) {
  return somarDias(`${somarMeses(mes, 1)}-01`, -1)
}

/**
 * Os atalhos olham para frente, a partir de hoje:
 * - 30 dias, por dia (de hoje até o 30º dia);
 * - 3 meses, por semana (de hoje até o 91º dia: 13 semanas);
 * - 12 meses, por mês (do primeiro dia deste mês ao último do 12º).
 */
export function periodoDoAtalho(atalho: AtalhoDoFluxo, hoje: string): PeriodoDoFluxo {
  if (atalho === '30D') return { de: hoje, ate: somarDias(hoje, 29), granularidade: 'DIA' }
  if (atalho === '3M') return { de: hoje, ate: somarDias(hoje, 90), granularidade: 'SEMANA' }
  const mes = hoje.slice(0, 7)
  return { de: `${mes}-01`, ate: ultimoDiaDoMes(somarMeses(mes, 11)), granularidade: 'MES' }
}

/** Quantos dias de `de` até `ate`, contando os dois. */
export function diasNoPeriodo(de: string, ate: string) {
  const [a1 = 0, m1 = 1, d1 = 1] = de.split('-').map(Number)
  const [a2 = 0, m2 = 1, d2 = 1] = ate.split('-').map(Number)
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86_400_000) + 1
}

/** Quantos meses de `de` até `ate` (dias ou meses), contando os dois. */
export function mesesNoPeriodoDoFluxo(de: string, ate: string) {
  const [a1 = 0, m1 = 1] = de.split('-').map(Number)
  const [a2 = 0, m2 = 1] = ate.split('-').map(Number)
  return (a2 - a1) * 12 + (m2 - m1) + 1
}

/** O tamanho do período na unidade do teto (dias por dia e por semana; meses por mês). */
export function tamanhoDoPeriodo({ de, ate, granularidade }: PeriodoDoFluxo) {
  return granularidade === 'MES' ? mesesNoPeriodoDoFluxo(de, ate) : diasNoPeriodo(de, ate)
}

export function passaDoTeto(periodo: PeriodoDoFluxo) {
  return tamanhoDoPeriodo(periodo) > TETO_DO_FLUXO[periodo.granularidade]
}

/* ---------------------------------------------------------------------------- as faixas */

export function temPrevisto(faixa: FaixaDoFluxo) {
  return faixa.previsto.entradasCentavos !== 0 || faixa.previsto.saidasCentavos !== 0
}

/** Nada vencendo no período: nenhuma faixa com previsto. */
export function semPrevisto(fluxo: Pick<Fluxo, 'faixas'>) {
  return !fluxo.faixas.some(temPrevisto)
}

/** A primeira faixa em que o saldo projetado fica abaixo de zero (onde vai faltar dinheiro). */
export function primeiraFaixaNegativa(fluxo: Pick<Fluxo, 'faixas'>) {
  return fluxo.faixas.find((f) => f.saldoProjetadoCentavos < 0) ?? null
}

/** O menor saldo projetado do período. */
export function menorSaldo(fluxo: Pick<Fluxo, 'faixas' | 'saldoInicialCentavos'>) {
  return fluxo.faixas.reduce(
    (menor, f) => Math.min(menor, f.saldoProjetadoCentavos),
    fluxo.faixas.length ? Number.POSITIVE_INFINITY : fluxo.saldoInicialCentavos,
  )
}

/** A faixa já passou toda (só realizado), contém hoje, ou é toda futura. */
export function tempoDaFaixa(faixa: Pick<FaixaDoFluxo, 'inicio' | 'fim'>, hoje: string) {
  if (faixa.fim < hoje) return 'passado' as const
  if (faixa.inicio > hoje) return 'futuro' as const
  return 'hoje' as const
}

/** A previsão acaba antes do fim do período (depois de `previstoAte` as faixas vêm sem previsto). */
export function previsaoAcabaAntes(fluxo: Pick<Fluxo, 'previstoAte' | 'ate'>) {
  return Boolean(fluxo.previstoAte && fluxo.previstoAte < fluxo.ate)
}
