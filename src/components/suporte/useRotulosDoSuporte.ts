/**
 * Os rótulos do suporte (guia 1.4, "Ciclo, para os rótulos"): o que dizer de cada status e de cada
 * categoria, e o tom do selo. Só o que pede a clínica (`AGUARDANDO_CLINICA`, "o suporte espera a sua
 * resposta") ganha cor de atenção; o resolvido, a de ok; o resto fica neutro.
 */
import { useI18n } from 'vue-i18n'

import type { Categoria, StatusDoChamado } from '@/service/parceiro/suporte-service'

export type TomDoStatus = 'atencao' | 'ok' | 'lugar' | null

export function tomDoStatus(status: StatusDoChamado): TomDoStatus {
  if (status === 'AGUARDANDO_CLINICA') return 'atencao'
  if (status === 'RESOLVIDO') return 'ok'
  if (status === 'EM_ATENDIMENTO') return 'lugar'
  return null
}

export function useRotulosDoSuporte() {
  const { t } = useI18n()

  return {
    status: (status: StatusDoChamado) => t(`suporteDoPortal.status.${status}`),
    categoria: (categoria: Categoria) => t(`suporteDoPortal.categoria.${categoria}`),
    tom: tomDoStatus,
  }
}
