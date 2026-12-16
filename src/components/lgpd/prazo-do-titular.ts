/**
 * O prazo do pedido de dados do titular (guia `lgpd-da-clinica.md`, seção 2): 15 dias corridos do
 * pedido, no dia da clínica (LGPD, art. 19). A API diz se venceu (`vencido`); a tela diz quanto
 * falta, contando do dia de hoje no fuso da clínica.
 *
 * Os momentos são os da API (`momentoDoPrazoDoTitular`): 3 dias antes é PERTO, o próprio dia é
 * NO_DIA, depois é VENCIDO.
 */
import { DIAS_DO_AVISO, DIAS_DO_PRAZO, type PedidoDoTitular } from '@/service/parceiro/lgpd-service'

export type MomentoDoPrazo = 'NENHUM' | 'PERTO' | 'NO_DIA' | 'VENCIDO'

const DIA_MS = 24 * 60 * 60 * 1000

/** `AAAA-MM-DD` mais `n` dias corridos. */
export function somarDiasCorridos(dia: string, n: number) {
  return new Date(Date.parse(`${dia}T12:00:00Z`) + n * DIA_MS).toISOString().slice(0, 10)
}

/** Dias corridos de `de` até `ate` (negativo quando `ate` já passou). */
export function diasCorridosEntre(de: string, ate: string) {
  return Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / DIA_MS)
}

/** O vencimento de um pedido registrado em `dia` (o que a API vai gravar). */
export function vencimentoDoPedido(dia: string) {
  return somarDiasCorridos(dia, DIAS_DO_PRAZO)
}

export function momentoDoPrazo(hoje: string, venceEm: string): MomentoDoPrazo {
  if (hoje > venceEm) return 'VENCIDO'
  if (hoje === venceEm) return 'NO_DIA'
  return hoje >= somarDiasCorridos(venceEm, -DIAS_DO_AVISO) ? 'PERTO' : 'NENHUM'
}

/**
 * O prazo de um pedido em aberto, para a tela. `vencido` da API manda: se ela disse que venceu, é
 * vencido, mesmo que o relógio de quem olha ainda esteja no dia anterior; e o contrário também.
 */
export function prazoDoPedido(
  pedido: Pick<PedidoDoTitular, 'venceEm' | 'vencido'>,
  hoje: string,
): { momento: MomentoDoPrazo; dias: number } {
  const dias = diasCorridosEntre(hoje, pedido.venceEm)
  if (pedido.vencido) return { momento: 'VENCIDO', dias: Math.min(dias, -1) }
  const momento = momentoDoPrazo(hoje, pedido.venceEm)
  /* A API ainda não venceu o pedido: no máximo, é o dia. */
  if (momento === 'VENCIDO') return { momento: 'NO_DIA', dias: 0 }
  return { momento, dias }
}
