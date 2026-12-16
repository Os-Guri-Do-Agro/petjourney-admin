/**
 * O aviso da triagem (PJ-0S45CJ; guia `triagem.md`, "Notificação nova"): o sino da equipe clínica
 * recebe `TRIAGEM_EMERGENCIA_NA_SALA` (`dados`: `parceiroId`, `agendamentoId`, `pacienteNome`,
 * `motivo`, `cor`) quando a recepção chama, quando entra Vermelho ou Laranja e na emergência avulsa.
 * O toque abre o Meu dia (a sala de espera) com a triagem daquele horário em foco.
 */
export const AVISO_DA_SALA_DE_ESPERA = 'TRIAGEM_EMERGENCIA_NA_SALA'

export const ICONE_DOS_AVISOS_DA_TRIAGEM: Record<string, string> = {
  [AVISO_DA_SALA_DE_ESPERA]: 'ph ph-siren',
}

/** O toque de um aviso da triagem; `null`: o aviso não é dela. */
export function rotaDoAvisoDaTriagem(aviso: {
  tipo: string
  dados: Record<string, unknown>
}): string | null {
  if (aviso.tipo !== AVISO_DA_SALA_DE_ESPERA) return null
  const id = aviso.dados.agendamentoId
  return typeof id === 'string' && id
    ? `/clinica/meu-dia?triagem=${encodeURIComponent(id)}`
    : '/clinica/meu-dia'
}
