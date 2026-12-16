/**
 * As duas telas da LGPD (guia `lgpd-da-clinica.md`): Consentimentos e Pedidos do titular, como
 * abas da própria tela (a LGPD fica fora dos espaços do menu).
 *
 * A aba dos pedidos leva o contador `pedidosDoTitular` das pendências do portal (PJ-553BQ3): quantos
 * pedidos esperam resposta, em vermelho com algum vencido. O número e o tom vêm da API.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { tomDaPendencia, usePendenciasDoPortal } from '@/composables/usePendenciasDoPortal'
import type { Aba } from '@/navegacao/espacos'
import { useParceiroStore } from '@/stores/parceiro'

export const ROTA_DOS_CONSENTIMENTOS = '/lgpd/consentimentos'
export const ROTA_DOS_PEDIDOS_DO_TITULAR = '/lgpd/pedidos-do-titular'

const CONTADOR = 'pedidosDoTitular'

export function rotaDoPedidoDoTitular(id: string) {
  return `${ROTA_DOS_PEDIDOS_DO_TITULAR}/${encodeURIComponent(id)}`
}

export function useAbasDaLgpd() {
  const { t } = useI18n()
  const store = useParceiroStore()
  /* A mesma conferência dos selos do menu (uma chamada serve os dois). */
  const pendencias = usePendenciasDoPortal(
    () => store.loadState === 'ready' && !store.semAcessoParceiro && !store.cadastroSuspenso,
  )

  const contador = computed(() => {
    const item = pendencias.lista.value.find((pendencia) => pendencia.chave === CONTADOR)
    return item && (item.valor ?? 0) > 0 ? { total: item.valor ?? 0, tom: item.tom } : null
  })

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
      ...(contador.value
        ? {
            selo: contador.value.total,
            tom: tomDaPendencia(contador.value.tom),
            tituloDoSelo: t(
              `pendencias.contador.${CONTADOR}`,
              { total: contador.value.total },
              contador.value.total,
            ),
          }
        : {}),
    },
  ])
}
