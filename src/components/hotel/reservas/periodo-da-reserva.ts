/**
 * O período escolhido no calendário de intervalo das gavetas (Nova reserva, Editar, Pôr na espera)
 * e do mapa. Teste do Luís, 10/12/2026 (8.1): "caso a reserva seja de somente um dia e eu não clicar
 * duas vezes no mesmo dia no calendário o select de acomodação não funciona [...] se ele não clicou
 * duas vezes significa que a reserva é de um dia somente".
 *
 * Um toque só (o calendário com a entrada e sem a saída) já é um período:
 *
 * - na reserva e no mapa, **o mesmo dia** (a API de dev, 10/12/2026: entrada e saída no mesmo dia
 *   simulam com 1 diária, das 08:00 às 12:00 da política, sem impedimento);
 * - na lista de espera, **a noite seguinte**: a API recusa a espera com menos de uma noite
 *   (`ESPERA_INVALIDA`, `PERIODO`).
 *
 * O segundo toque continua escolhendo a saída, como sempre.
 */
import { diasEntre, isoDoDia, somarDias } from './lista-de-reservas'

export type UmToque = 'MESMO_DIA' | 'DIA_SEGUINTE'

export type DatasDoPeriodo = {
  /** `AAAA-MM-DD`. */
  entrada: string
  /** `AAAA-MM-DD`. */
  saida: string
  /** Só a entrada foi tocada. */
  umToque: boolean
  /** Meias-noites atravessadas, com piso de 1 (a conta da API). */
  diarias: number
}

/** As datas do período do calendário (o `v-model` do `DatePicker` em `range`), ou `null` sem entrada. */
export function datasDoPeriodo(
  periodo: readonly (Date | null | undefined)[] | null | undefined,
  umToque: UmToque,
): DatasDoPeriodo | null {
  const [inicio, fim] = periodo ?? []
  if (!inicio) return null
  const entrada = isoDoDia(inicio)
  const saida = fim ? isoDoDia(fim) : umToque === 'MESMO_DIA' ? entrada : somarDias(entrada, 1)
  return { entrada, saida, umToque: !fim, diarias: Math.max(1, diasEntre(entrada, saida)) }
}

/**
 * No mesmo dia a saída precisa vir depois da entrada. Sem hora escrita valem as da política, e a
 * política pode ter a entrada depois da saída (entrada às 14:00, saída às 12:00): aí o balcão
 * escreve as horas. Horas em `HH:mm`.
 */
export function horasDoDiaServem(
  datas: Pick<DatasDoPeriodo, 'entrada' | 'saida'> | null,
  entradaHora: string,
  saidaHora: string,
  politica: { horarioDeEntrada: string; horarioDeSaida: string },
) {
  if (!datas || datas.entrada !== datas.saida) return true
  const entrada = entradaHora || politica.horarioDeEntrada
  const saida = saidaHora || politica.horarioDeSaida
  return entrada < saida
}
