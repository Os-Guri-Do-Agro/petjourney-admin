/**
 * As regras da tela do atraso (PJ-SKSSL9; guia "contas a pagar, caixa e banco, DRE e fluxo",
 * seção "Atraso"): a ordem das faixas, o total de cada lado e o que está vencido.
 *
 * A API manda as cinco faixas já somadas; a tela só soma as faixas para o "Total em aberto" (que
 * tem de bater com o vencido mais o a vencer que a API manda).
 */
import {
  FAIXAS_DE_ATRASO,
  type FaixaDeAtraso,
  type NomeDaFaixaDeAtraso,
} from '@/service/parceiro/financeiro-relatorios-service'

/** As faixas na ordem do quadro, com zero nas que a API não mandou. */
export function faixasEmOrdem(faixas: readonly FaixaDeAtraso[]): FaixaDeAtraso[] {
  return FAIXAS_DE_ATRASO.map(
    (faixa) => faixas.find((f) => f.faixa === faixa) ?? { faixa, quantidade: 0, valorCentavos: 0 },
  )
}

/** A soma das faixas: o total em aberto do lado. */
export function totalDasFaixas(faixas: readonly FaixaDeAtraso[]) {
  return faixas.reduce(
    (total, f) => ({
      quantidade: total.quantidade + f.quantidade,
      valorCentavos: total.valorCentavos + f.valorCentavos,
    }),
    { quantidade: 0, valorCentavos: 0 },
  )
}

export function ehVencida(faixa: NomeDaFaixaDeAtraso) {
  return faixa !== 'A_VENCER'
}

/** Quantas parcelas já venceram (todas as faixas menos a vencer). */
export function parcelasVencidas(faixas: readonly FaixaDeAtraso[]) {
  return faixas.filter((f) => ehVencida(f.faixa)).reduce((n, f) => n + f.quantidade, 0)
}
