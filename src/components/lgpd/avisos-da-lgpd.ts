/**
 * O aviso e o contador dos pedidos do titular (PJ-553BQ3; guia `lgpd-da-clinica.md`, "Aviso e
 * contador").
 *
 * - O sino recebe `EXPORTACAO_DO_TITULAR_PRAZO` três dias antes do vencimento e de novo no dia,
 *   para quem tem `lgpd.gerir`, com `dados: { parceiroId, pedidoId, venceEm }`. O toque abre o
 *   pedido (`/lgpd/pedidos-do-titular/:pedidoId`); sem o id, a lista.
 * - `GET /parceiro/portal/pendencias` traz o contador `pedidosDoTitular` (módulo PORTAL, rota
 *   `/lgpd/pedidos-do-titular`): os pedidos ainda abertos, RISCO com algum vencido e ATENCAO no dia
 *   ou depois do aviso. A tela não conta nada: o número e o tom são da API.
 */
import { ROTA_DOS_PEDIDOS_DO_TITULAR, rotaDoPedidoDoTitular } from './useAbasDaLgpd'

export const AVISO_DO_PRAZO_DO_TITULAR = 'EXPORTACAO_DO_TITULAR_PRAZO'

export const ICONE_DOS_AVISOS_DA_LGPD: Record<string, string> = {
  [AVISO_DO_PRAZO_DO_TITULAR]: 'ph ph-file-lock',
}

/** O toque de um aviso da LGPD; `null`: o aviso não é da LGPD. */
export function rotaDoAvisoDaLgpd(aviso: {
  tipo: string
  dados: Record<string, unknown>
}): string | null {
  if (aviso.tipo !== AVISO_DO_PRAZO_DO_TITULAR) return null

  const id = aviso.dados?.pedidoId

  return typeof id === 'string' && id ? rotaDoPedidoDoTitular(id) : ROTA_DOS_PEDIDOS_DO_TITULAR
}
