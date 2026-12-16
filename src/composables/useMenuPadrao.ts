/**
 * O menu padrão do estabelecimento (PJ-00PEYS, guia `menu-personalizavel.md`): o que vê quem ainda
 * não arrumou o próprio menu. Qualquer membro lê (no recorte dele); só o dono salva (`podeEditar`).
 *
 * Lido ao abrir a tela do padrão, sem guardar no navegador. As gravações vão uma de cada vez: a
 * `versao` de uma é a que a anterior devolveu. Com `MENU_VERSAO_MUDOU` (outro aparelho salvou o
 * padrão antes) relê e repassa o erro, como o menu da pessoa.
 */
import { ref } from 'vue'

import { ApiError } from '@/service/api'
import {
  lerPadraoDoMenu,
  salvarPadraoDoMenu,
  type PadraoDoMenu,
  type PreferenciasDoPadrao,
} from '@/service/parceiro/menu-service'
import { useParceiroStore } from '@/stores/parceiro'

export function useMenuPadrao() {
  const padrao = ref<PadraoDoMenu | null>(null)
  const store = useParceiroStore()
  let fila: Promise<unknown> = Promise.resolve()

  async function ler() {
    padrao.value = await lerPadraoDoMenu({ parceiroId: store.parceiroId })

    return padrao.value
  }

  function salvar(preferencias: Omit<PreferenciasDoPadrao, 'versao'>): Promise<PadraoDoMenu> {
    const tarefa = async () => {
      try {
        const salvo = await salvarPadraoDoMenu(
          { ...preferencias, versao: padrao.value?.versao ?? 0 },
          { parceiroId: store.parceiroId },
        )

        padrao.value = salvo

        return salvo
      } catch (erro) {
        if (erro instanceof ApiError && erro.codigo === 'MENU_VERSAO_MUDOU') {
          await ler().catch(() => undefined)
        }

        throw erro
      }
    }
    const vez = fila.then(tarefa, tarefa)

    fila = vez.catch(() => undefined)

    return vez
  }

  return { padrao, ler, salvar }
}
