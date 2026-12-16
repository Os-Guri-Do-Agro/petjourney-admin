/**
 * Quem abre a tela "Personalizar menu" (PJ-1DOHZZ): o menu da conta, Configurações → Aparência. A
 * gaveta mora na moldura (`AppShell`), para abrir sobre qualquer tela sem trocar de endereço.
 *
 * `pessoa` é o menu de quem está entrando; `padrao`, o menu padrão do estabelecimento (só o dono).
 */
import { readonly, ref } from 'vue'

export type QualMenu = 'pessoa' | 'padrao'

const aberta = ref<QualMenu | null>(null)

export function useGavetaDoMenu() {
  return {
    aberta: readonly(aberta),
    abrir(qual: QualMenu = 'pessoa') {
      aberta.value = qual
    },
    fechar() {
      aberta.value = null
    },
  }
}
