/**
 * As regras dos arquivos para o contador (PJ-7TTKDY; guia "contas a pagar, caixa e banco, DRE e
 * fluxo", seção "Relatórios e arquivos"): o período em meses inteiros, o que cada arquivo pede à API,
 * o nome do arquivo e o teto de cada um.
 *
 * O contador fecha por mês: a tela escolhe meses (de um mês até outro) e cada arquivo leva o mesmo
 * período. O livro de caixa e as contas a pagar vão por dia, do primeiro dia do primeiro mês ao
 * último dia do último (até 366 dias, que dá 12 meses inteiros); o DRE vai por mês (até 24).
 */
import { somarMeses } from '@/components/financeiro/a-pagar'
import { mesesNoPeriodo } from '@/components/financeiro/dre'
import { ultimoDiaDoMes } from '@/components/financeiro/fluxo'
import type { ArquivoDoContador } from '@/service/parceiro/financeiro-relatorios-service'

export const ARQUIVOS_DO_CONTADOR: readonly ArquivoDoContador[] = ['livro', 'contas-a-pagar', 'dre']

export type AtalhoDoArquivo = 'MES_PASSADO' | 'ESTE_MES' | 'ESTE_ANO' | 'OUTRO'
export const ATALHOS_DO_ARQUIVO: readonly AtalhoDoArquivo[] = [
  'MES_PASSADO',
  'ESTE_MES',
  'ESTE_ANO',
  'OUTRO',
]

/** O período escolhido, em meses (`AAAA-MM`, os dois inclusive). */
export type MesesDoArquivo = { de: string; ate: string }

/** Quantos meses cabem em cada arquivo: 366 dias são 12 meses inteiros; o DRE vai a 24. */
export const TETO_EM_MESES: Record<ArquivoDoContador, number> = {
  livro: 12,
  'contas-a-pagar': 12,
  dre: 24,
}

/** O período de cada atalho, a partir de hoje (`AAAA-MM-DD`). "Outro" começa no mês passado. */
export function mesesDoAtalho(atalho: AtalhoDoArquivo, hoje: string): MesesDoArquivo {
  const mes = hoje.slice(0, 7)
  if (atalho === 'ESTE_MES') return { de: mes, ate: mes }
  if (atalho === 'ESTE_ANO') return { de: `${mes.slice(0, 4)}-01`, ate: `${mes.slice(0, 4)}-12` }
  const passado = somarMeses(mes, -1)
  return { de: passado, ate: passado }
}

export function quantosMeses(meses: MesesDoArquivo) {
  return mesesNoPeriodo(meses)
}

/** O que vai para a API: dias no livro e nas contas a pagar, meses no DRE. */
export function periodoDoArquivo(arquivo: ArquivoDoContador, meses: MesesDoArquivo) {
  if (arquivo === 'dre') return { de: meses.de, ate: meses.ate }
  return { de: `${meses.de}-01`, ate: ultimoDiaDoMes(meses.ate) }
}

/** O nome do arquivo, o mesmo que a API manda: o tipo e o período, sem dado da clínica. */
export function nomeDoArquivo(arquivo: ArquivoDoContador, periodo: { de: string; ate: string }) {
  const tipo = arquivo === 'livro' ? 'livro-caixa' : arquivo
  return `${tipo}_${periodo.de}_${periodo.ate}.csv`
}

/** O período passa do que o arquivo aceita (a API recusa; a tela avisa antes). */
export function passaDoTeto(arquivo: ArquivoDoContador, meses: MesesDoArquivo) {
  return quantosMeses(meses) > TETO_EM_MESES[arquivo]
}

/** O período está ao contrário (o fim antes do começo). */
export function invertido(meses: MesesDoArquivo) {
  return meses.ate < meses.de
}
