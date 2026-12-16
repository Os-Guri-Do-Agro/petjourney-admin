/**
 * O assistente abre sozinho no primeiro acesso do dono (PJ-JIZWGB): quando o `/eu` chega com a
 * configuração por concluir e a visita começou no Início, a moldura troca o Início pelo assistente.
 *
 * Uma vez por visita (carregar a página ou entrar de novo): quem sai pelo "Fazer depois" volta ao
 * Início e fica nele. Visita que começou noutra tela (link salvo) não é desviada. Sem o `/eu` do
 * onboarding (`indisponivel`), nada abre.
 *
 * Não espera o `/eu` no roteador: o portal de quem já usa (configuração concluída) abre como sempre,
 * sem um instante a mais.
 */
import { watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { authSessionVersion } from '@/service/auth/auth-session'
import { useParceiroStore } from '@/stores/parceiro'

import { CAMINHO_DO_ASSISTENTE, deveAbrirOAssistente } from './passos'

/** A visita já decidiu (abriu, ou não era caso): até a próxima entrada, nada mais abre sozinho. */
let decidido = false
let sessao = -1

export function useAberturaDoAssistente() {
  const store = useParceiroStore()
  const route = useRoute()
  const router = useRouter()

  watch(
    () => [store.eu?.onboarding, authSessionVersion.value] as const,
    ([onboarding, versao]) => {
      if (versao !== sessao) {
        sessao = versao
        decidido = false
      }

      if (decidido || !onboarding) return

      decidido = true

      if (route.path === '/inicio' && deveAbrirOAssistente(onboarding)) {
        void router.replace(CAMINHO_DO_ASSISTENTE)
      }
    },
    { immediate: true },
  )
}

/** Zera a decisão da visita. Existe para o teste. */
export function esquecerAberturaDoAssistente() {
  decidido = false
  sessao = -1
}
