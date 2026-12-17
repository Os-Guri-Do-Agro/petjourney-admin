/**
 * O aviso da resposta do responsável (PJ-6S5B1U; guia `orcamento-aprovado.md`, "Notificações
 * novas"): o sino da equipe recebe `ORCAMENTO_RESPONDIDO` (`dados`: `parceiroId`, `orcamentoId`,
 * `numero`, `versao`, `decisao`) quando o dono aprova, aprova em parte ou recusa pelo app. O toque
 * abre o orçamento; sem o `orcamentoId`, a lista. O `ORCAMENTO_PARA_APROVAR` é do responsável e
 * fica só no app.
 */
export const AVISO_DE_ORCAMENTO_RESPONDIDO = 'ORCAMENTO_RESPONDIDO'

export const ICONE_DOS_AVISOS_DO_ORCAMENTO: Record<string, string> = {
  [AVISO_DE_ORCAMENTO_RESPONDIDO]: 'ph ph-receipt',
}

/** O toque de um aviso do orçamento; `null`: o aviso não é dele. */
export function rotaDoAvisoDoOrcamento(aviso: {
  tipo: string
  dados?: Record<string, unknown> | null
}): string | null {
  if (aviso.tipo !== AVISO_DE_ORCAMENTO_RESPONDIDO) return null
  const id = aviso.dados?.orcamentoId
  return typeof id === 'string' && id
    ? `/clinica/orcamentos/${encodeURIComponent(id)}`
    : '/clinica/orcamentos'
}
