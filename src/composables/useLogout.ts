import { useRouter } from 'vue-router'

import { clearAuthSession } from '@/service/auth/auth-session'
import { avisarSaidaNaApi } from '@/service/auth/auth-service'
import { useParceiroStore } from '@/stores/parceiro'
import { useUsuarioPerfilStore } from '@/stores/usuario-perfil'

/** Saída da conta em um lugar só: shell e tela de acesso encerrado limpam o mesmo estado. */
export function useLogout() {
  const router = useRouter()
  const parceiroStore = useParceiroStore()
  const usuarioPerfilStore = useUsuarioPerfilStore()

  /**
   * Esquece a conta: a empresa (na memória e no navegador), o perfil e os tokens. Serve ao "Sair" e
   * à sessão que caiu sozinha: sem isto, quem entrava depois com outra conta abria o portal na
   * clínica da conta anterior.
   */
  function limparConta() {
    parceiroStore.reset()
    usuarioPerfilStore.clear()
    clearAuthSession()
  }

  async function logout() {
    /* Antes de limpar, enquanto o refresh token existe. */
    avisarSaidaNaApi()

    limparConta()
    await router.replace('/auth/login')
  }

  return { logout, limparConta }
}
