/**
 * O aviso de piora do acompanhamento (PJ-WRVOH6; guia `preparo-e-acompanhamento.md`, "Selo, aviso
 * e linha do tempo"): o sino recebe `ACOMPANHAMENTO_COM_PIORA` (`dados`: `parceiroId`,
 * `acompanhamentoId`, `atendimentoId`, `pacienteId`, `pacienteNome`) quando o responsável responde
 * "pior". O toque abre a lista com o filtro de piora sem contato, o mesmo do selo.
 */
import { ROTA_DA_PIORA } from '@/service/parceiro/acompanhamento-service'

export const AVISO_DE_PIORA = 'ACOMPANHAMENTO_COM_PIORA'

export const ICONE_DOS_AVISOS_DO_ACOMPANHAMENTO: Record<string, string> = {
  [AVISO_DE_PIORA]: 'ph ph-trend-down',
}

/** O toque de um aviso do acompanhamento; `null`: o aviso não é dele. */
export function rotaDoAvisoDoAcompanhamento(aviso: { tipo: string }): string | null {
  return aviso.tipo === AVISO_DE_PIORA ? ROTA_DA_PIORA : null
}
