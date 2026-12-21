/**
 * A busca da ajuda (guia 1.1): espera 300 ms de digitação e só pergunta à API a partir de 2 letras.
 * A resposta de uma busca velha que chega depois da nova é ignorada.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import { ApiError } from '@/service/api'
import {
  BUSCA_DA_AJUDA,
  listarArtigosDaAjuda,
  type ResumoDoArtigo,
} from '@/service/parceiro/ajuda-service'
import { useParceiroStore } from '@/stores/parceiro'

import { marcarCentralDaAjuda } from './central-da-ajuda'

export function useBuscaDaAjuda() {
  const store = useParceiroStore()

  const texto = ref('')
  const resultados = ref<ResumoDoArtigo[]>([])
  const buscando = ref(false)
  const erro = ref('')
  /** O texto que a lista na tela respondeu (a lista vazia só diz "nada" depois de responder). */
  const respondido = ref<string | null>(null)

  const termo = computed(() => texto.value.trim())
  const ativa = computed(() => termo.value.length >= BUSCA_DA_AJUDA.minimo)

  let espera: ReturnType<typeof setTimeout> | undefined
  let pedido = 0

  async function buscar(busca: string) {
    const meu = ++pedido
    buscando.value = true
    erro.value = ''

    try {
      const itens = await listarArtigosDaAjuda(
        { busca, limit: BUSCA_DA_AJUDA.limite },
        store.parceiroId ? { parceiroId: store.parceiroId } : undefined,
      )
      if (meu !== pedido) return
      resultados.value = itens
      respondido.value = busca
      if (itens.length) marcarCentralDaAjuda(store.parceiroId, true)
    } catch (e) {
      if (meu !== pedido) return
      resultados.value = []
      respondido.value = busca
      erro.value = e instanceof ApiError ? e.message : String(e)
    } finally {
      if (meu === pedido) buscando.value = false
    }
  }

  watch(termo, (agora) => {
    clearTimeout(espera)

    if (agora.length < BUSCA_DA_AJUDA.minimo) {
      pedido++
      resultados.value = []
      respondido.value = null
      buscando.value = false
      erro.value = ''
      return
    }

    espera = setTimeout(() => void buscar(agora), BUSCA_DA_AJUDA.esperaMs)
  })

  onBeforeUnmount(() => clearTimeout(espera))

  function limpar() {
    texto.value = ''
  }

  return { texto, termo, ativa, resultados, buscando, erro, respondido, limpar }
}
