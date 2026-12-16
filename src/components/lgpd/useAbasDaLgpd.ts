/**
 * As duas telas da LGPD (guia `lgpd-da-clinica.md`): Consentimentos e Pedidos do titular, como
 * abas da própria tela (a LGPD fica fora dos espaços do menu).
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import type { Aba } from '@/navegacao/espacos'

export const ROTA_DOS_CONSENTIMENTOS = '/lgpd/consentimentos'
export const ROTA_DOS_PEDIDOS_DO_TITULAR = '/lgpd/pedidos-do-titular'

export function rotaDoPedidoDoTitular(id: string) {
  return `${ROTA_DOS_PEDIDOS_DO_TITULAR}/${encodeURIComponent(id)}`
}

export function useAbasDaLgpd() {
  const { t } = useI18n()

  return computed<Aba[]>(() => [
    {
      rotulo: t('lgpd.consentimentos.titulo'),
      to: ROTA_DOS_CONSENTIMENTOS,
      icone: 'ph ph-shield-check',
    },
    {
      rotulo: t('lgpd.pedidos.titulo'),
      to: ROTA_DOS_PEDIDOS_DO_TITULAR,
      icone: 'ph ph-file-lock',
    },
  ])
}
