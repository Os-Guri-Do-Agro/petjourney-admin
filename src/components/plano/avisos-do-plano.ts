/**
 * O aviso de passo vencido do plano (PJ-BHCK89; guia `plano-cronico.md`, "Notificação da equipe"):
 * o sino recebe `PLANO_PASSO_VENCIDO` (`dados`: `planoId`, `passoId`, `pacienteId`,
 * `pacienteNome`, `parceiroId`) quando um passo passa da tolerância. O toque abre o plano; sem o
 * `planoId`, a ficha do paciente.
 */
export const AVISO_DE_PASSO_VENCIDO = 'PLANO_PASSO_VENCIDO'

export const ICONE_DOS_AVISOS_DO_PLANO: Record<string, string> = {
  [AVISO_DE_PASSO_VENCIDO]: 'ph ph-calendar-x',
}

function texto(valor: unknown) {
  return typeof valor === 'string' && valor ? valor : null
}

/** O toque de um aviso do plano; `null`: o aviso não é dele. */
export function rotaDoAvisoDoPlano(aviso: {
  tipo: string
  dados?: Record<string, unknown> | null
}): string | null {
  if (aviso.tipo !== AVISO_DE_PASSO_VENCIDO) return null
  const planoId = texto(aviso.dados?.planoId)
  if (planoId) return `/clinica/planos/${encodeURIComponent(planoId)}`
  const pacienteId = texto(aviso.dados?.pacienteId)
  return pacienteId ? `/clinica/ficha/${encodeURIComponent(pacienteId)}` : '/clinica/atividades'
}
