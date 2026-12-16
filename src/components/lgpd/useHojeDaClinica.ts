/**
 * Hoje (`AAAA-MM-DD`) no dia da clínica, para o prazo do pedido do titular: às 23h em São Paulo,
 * um computador em outro fuso já estaria no dia seguinte. Sem o fuso da clínica (sem perfil ou
 * enquanto lê), o dia do computador, como as outras telas.
 */
import { computed } from 'vue'

import { hojeNoFuso } from '@/components/parceiro/estabelecimento/horario'
import { useFusoDaClinica } from '@/composables/useFusoDaClinica'

function fusoDoComputador() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo'
  } catch {
    return 'America/Sao_Paulo'
  }
}

export function useHojeDaClinica() {
  const fuso = useFusoDaClinica()
  return computed(() => hojeNoFuso(fuso.value ?? fusoDoComputador()))
}
