/**
 * Os avisos do chamado de suporte no sino (PJ-N6I3HU; guia `ajuda-tour-e-suporte.md`, 1.7): o
 * suporte respondeu (`SUPORTE_CHAMADO_RESPONDIDO`) ou marcou como resolvido
 * (`SUPORTE_CHAMADO_RESOLVIDO`). `dados`: `parceiroId`, `chamadoId`, `protocolo`, `idioma` e, no
 * resolvido, `prazoLocal` (o fim do prazo de reabertura, já escrito pela API no idioma do chamado).
 *
 * O toque abre a conversa do chamado; sem o `chamadoId`, a lista. A `dados.url` do aviso é a rota
 * do app (a central de avisos), e o portal não navega por ela.
 */
import { ref } from 'vue'

export const AVISO_DO_SUPORTE_RESPONDEU = 'SUPORTE_CHAMADO_RESPONDIDO'
export const AVISO_DO_SUPORTE_RESOLVEU = 'SUPORTE_CHAMADO_RESOLVIDO'

export const ICONE_DOS_AVISOS_DO_SUPORTE: Record<string, string> = {
  [AVISO_DO_SUPORTE_RESPONDEU]: 'ph ph-lifebuoy',
  [AVISO_DO_SUPORTE_RESOLVEU]: 'ph ph-check-circle',
}

type AvisoDoSino = { tipo: string; dados?: Record<string, unknown> | null }

function ehDoSuporte(aviso: AvisoDoSino) {
  return aviso.tipo === AVISO_DO_SUPORTE_RESPONDEU || aviso.tipo === AVISO_DO_SUPORTE_RESOLVEU
}

function chamadoDoAviso(aviso: AvisoDoSino): string | null {
  const id = aviso.dados?.chamadoId
  return typeof id === 'string' && id ? id : null
}

/** O toque de um aviso do suporte; `null`: o aviso não é dele. */
export function rotaDoAvisoDoSuporte(aviso: AvisoDoSino): string | null {
  if (!ehDoSuporte(aviso)) return null
  const id = chamadoDoAviso(aviso)
  return id ? `/suporte/chamados/${encodeURIComponent(id)}` : '/suporte/chamados'
}

/** O prazo de reabertura do aviso de resolvido, como a API escreveu; `null` nos outros avisos. */
export function prazoDoAvisoDoSuporte(aviso: AvisoDoSino): string | null {
  if (aviso.tipo !== AVISO_DO_SUPORTE_RESOLVEU) return null
  const prazo = aviso.dados?.prazoLocal
  return typeof prazo === 'string' && prazo.trim() ? prazo.trim() : null
}

/**
 * O toque num aviso do chamado que já está aberto na tela: a rota não muda, então a conversa
 * relê por este sinal, e a resposta nova aparece. `vez` muda a cada toque.
 */
export const chamadoAvisado = ref<{ id: string; vez: number } | null>(null)

export function avisarConversaDoChamado(aviso: AvisoDoSino) {
  const id = chamadoDoAviso(aviso)
  if (!ehDoSuporte(aviso) || !id) return
  chamadoAvisado.value = { id, vez: (chamadoAvisado.value?.vez ?? 0) + 1 }
}
