/**
 * Os rótulos de uma tarefa da prancheta fora da ronda dela (o cartão do hóspede, a gaveta das
 * atrasadas, o aviso depois de marcar): "Água 18:00", "Água ontem, 18:00", "Água 8 de dez., 18:00".
 * O dia vem da parede da casa (o offset do próprio ISO da tarefa), nunca do fuso do aparelho.
 */
import { useI18n } from 'vue-i18n'

import { useRotulosDasReservas } from '@/components/hotel/reservas/useRotulosDasReservas'
import type { TarefaDaPrancheta } from '@/service/parceiro/hotel-rotina-service'

import { diasEntre, paredeAgora } from './rotina-do-hotel'

export type TarefaComHora = Pick<TarefaDaPrancheta, 'kind' | 'dia' | 'hora' | 'previstaPara'>

export function useRotulosDaRotina() {
  const { t } = useI18n()
  const rotulos = useRotulosDasReservas()

  const kind = (valor: TarefaDaPrancheta['kind']) => t(`rotinaDoHotel.kind.${valor}`)

  /** "18:00" quando é de hoje; "ontem, 18:00"; "8 de dez., 18:00" antes disso. */
  function quando(tarefa: TarefaComHora, hoje?: string) {
    const diaDeHoje = hoje ?? paredeAgora(tarefa.previstaPara, Date.now()).dia
    const distancia = diasEntre(diaDeHoje, tarefa.dia)
    if (distancia === 0) return tarefa.hora
    if (distancia === -1) return t('rotinaDoHotel.atrasadas.ontemAs', { hora: tarefa.hora })
    return rotulos.quando(tarefa.previstaPara)
  }

  /** "Água 18:00": o tipo e a hora, como a pessoa procura na prancheta. */
  function tarefa(item: TarefaComHora, hoje?: string) {
    return t('rotinaDoHotel.atrasadas.item', {
      tarefa: kind(item.kind),
      quando: quando(item, hoje),
    })
  }

  return { kind, quando, tarefa }
}
