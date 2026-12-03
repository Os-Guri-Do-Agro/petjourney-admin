/**
 * As regras do relatório "O que ficou sem cobrar" (PJ-XD55WI), sem tela: o período padrão e o teto,
 * e o nome do item que saiu da conta.
 */
import { somarDias } from '@/components/financeiro/a-pagar'
import { dataDoDia } from '@/components/financeiro/regras-do-financeiro'
import {
  DIAS_DAS_PENDENCIAS_MAX,
  DIAS_DAS_PENDENCIAS_PADRAO,
  type TipoDePendencia,
} from '@/service/parceiro/financeiro-integracoes-service'

/** O período padrão: os 30 dias até hoje (o mesmo da API quando `de` e `ate` não vão). */
export function periodoPadrao(hoje: string): [Date, Date] {
  return [dataDoDia(somarDias(hoje, -DIAS_DAS_PENDENCIAS_PADRAO)), dataDoDia(hoje)]
}

/** Quantos dias vão de um dia ao outro (o "até" menos o "de"), como a API conta. */
export function diasEntre(de: Date, ate: Date) {
  return Math.round((ate.getTime() - de.getTime()) / 86_400_000)
}

/** Passa dos 92 dias: a API recusaria (`LONGO_DEMAIS`), então a tela avisa antes de pedir. */
export function passaDoTeto(de: Date, ate: Date) {
  return diasEntre(de, ate) > DIAS_DAS_PENDENCIAS_MAX
}

/** A aba usa o período? As falhas são as da fila agora, sem período. */
export const usaPeriodo = (tipo: TipoDePendencia) => tipo !== 'FALHAS'

/**
 * O que a integração tinha lançado e alguém tirou (`referenciaTipo` da API), como a chave do texto:
 * "tirou a consulta", "tirou a vacina", "tirou uma diária"... O que a tela não conhece vira "um
 * item".
 */
export type ItemTirado =
  | 'consulta'
  | 'procedimento'
  | 'vacina'
  | 'diaria'
  | 'servicoDoHotel'
  | 'sinal'
  | 'item'

const ITEM_TIRADO: Record<string, ItemTirado> = {
  'perna-do-atendimento': 'consulta',
  atendimento: 'consulta',
  'ato-clinico': 'procedimento',
  'aplicacao-de-vacina': 'vacina',
  'diaria-da-hospedagem': 'diaria',
  'servico-do-hotel': 'servicoDoHotel',
  'sinal-da-reserva': 'sinal',
}

export function itemTirado(referenciaTipo: string | null | undefined): ItemTirado {
  return (referenciaTipo && ITEM_TIRADO[referenciaTipo]) || 'item'
}
