/**
 * O aviso (toast) que leva aonde se resolve: além do texto, um botão (pedido de 20/12/2026, no
 * grupo de reports: o "Sem canal no app: ligue para o responsável" era só uma notificação, e o
 * veterinário queria clicar nela e resolver). `UiAvisos` desenha o botão quando o `detail` do
 * `toast.add` vem daqui; o aviso some ao clicar.
 */
export type AcaoDoAviso = {
  rotulo: string
  /** Classe do Phosphor, como `ph ph-chat-circle-text`. */
  icone?: string
  executar: () => void
}

export type DetalheComAcao = { texto?: string; acao: AcaoDoAviso }

export function detalheComAcao(texto: string | undefined, acao: AcaoDoAviso): DetalheComAcao {
  return { texto: texto || undefined, acao }
}

export function ehDetalheComAcao(detalhe: unknown): detalhe is DetalheComAcao {
  if (typeof detalhe !== 'object' || detalhe === null || !('acao' in detalhe)) return false
  const { acao } = detalhe as { acao: unknown }

  return (
    typeof acao === 'object' &&
    acao !== null &&
    typeof (acao as AcaoDoAviso).executar === 'function' &&
    typeof (acao as AcaoDoAviso).rotulo === 'string'
  )
}
