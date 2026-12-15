/**
 * O auto-cadastro do parceiro (card PJ-CDAZ5T, guia `auto-cadastro.md`): o estabelecimento opera
 * desde o cadastro, e o `/eu` traz duas coisas que ficam pedindo até se resolverem.
 *
 * - **Termos do parceiro** (`termos`): enquanto nenhum DONO aceitou a versão vigente, o portal pede o
 *   aceite. Só o DONO aceita; os outros papéis veem o pedido sem o botão.
 * - **Verificação** (`verificado`): a identidade de um DONO aprovada (ou o credenciamento por uma
 *   pessoa da PetJourney). Sem ela, a página pública, o endereço dela e os convites para o app ficam
 *   fora do ar. O CNPJ ativo não verifica: prova a empresa, não quem se cadastrou.
 *
 * Nada do portal é bloqueado por um ou outro: pacientes, agenda, hotel e financeiro funcionam. Com a
 * API antiga, sem os dois campos, não há o que pedir.
 */
import { computed, ref } from 'vue'

import { ApiError } from '@/service/api'
import { aceitarTermosDoParceiro, obterEuNoParceiro } from '@/service/parceiro/acesso-service'
import { useParceiroStore } from '@/stores/parceiro'

/**
 * O que a pessoa faz pela verificação: o DONO verifica a própria identidade (ou espera a análise
 * dela); os outros papéis dependem de um dono.
 */
export type CaminhoDaVerificacao = 'verificar' | 'emAnalise' | 'comODono'

export function useAutoCadastro() {
  const store = useParceiroStore()

  const eu = computed(() => (store.loadState === 'ready' ? store.eu : null))
  const consulta = () => (store.parceiroId ? { parceiroId: store.parceiroId } : undefined)

  const termos = computed(() => eu.value?.termos ?? null)
  const termosPendentes = computed(() => termos.value?.aceita === false)
  const podeAceitarTermos = computed(() => store.isDono)

  const verificado = computed(() => eu.value?.verificado?.ok !== false)

  const caminhoDaVerificacao = computed<CaminhoDaVerificacao>(() => {
    if (!store.isDono) return 'comODono'

    return eu.value?.identidade?.status === 'EM_ANALISE' ? 'emAnalise' : 'verificar'
  })

  const aceitando = ref(false)
  const erroDoAceite = ref('')

  /**
   * Aceita a versão que a tela mostra. A versão mudou na API desde que o `/eu` foi lido (409
   * `PARCEIRO_TERMOS_VERSAO_DESATUALIZADA`): relê o `/eu`, e o pedido passa a mostrar a vigente.
   */
  async function aceitarTermos() {
    const versao = termos.value?.versaoAtual

    if (!versao || aceitando.value || !podeAceitarTermos.value) return

    aceitando.value = true
    erroDoAceite.value = ''

    try {
      const aceito = await aceitarTermosDoParceiro(versao, consulta())

      if (store.eu) {
        store.eu = {
          ...store.eu,
          termos: {
            versaoAtual: aceito.versaoAtual,
            url: aceito.url,
            aceita: true,
            aceitoEm: aceito.aceitoEm,
          },
        }
      }
    } catch (err) {
      erroDoAceite.value = err instanceof Error ? err.message : String(err)

      if (err instanceof ApiError && err.codigo === 'PARCEIRO_TERMOS_VERSAO_DESATUALIZADA') {
        const novo = await obterEuNoParceiro(consulta()).catch(() => null)
        if (novo) store.eu = novo
      }
    } finally {
      aceitando.value = false
    }
  }

  return {
    termos,
    termosPendentes,
    podeAceitarTermos,
    aceitando,
    erroDoAceite,
    aceitarTermos,
    verificado,
    caminhoDaVerificacao,
  }
}
