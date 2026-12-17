/**
 * O painel de ajuda é um só para o portal inteiro: o botão do pé da barra (ou do menu no alto) o
 * abre, e outras partes do portal (a central, o tour) também. O estado mora aqui, fora dos
 * componentes, para todos falarem do mesmo painel.
 *
 * `artigo` é o slug do artigo aberto dentro do painel (PJ-4QWZV3): o link de um artigo para outro
 * abre o outro ali mesmo, e "Voltar" volta para a lista da tela.
 */
import { ref } from 'vue'

const aberta = ref(false)
const artigo = ref<string | null>(null)

export function usePainelDaAjuda() {
  return {
    aberta,
    artigo,
    abrir() {
      aberta.value = true
    },
    fechar() {
      aberta.value = false
    },
    alternar() {
      aberta.value = !aberta.value
    },
    abrirArtigo(slug: string) {
      artigo.value = slug
      aberta.value = true
    },
    voltarAosArtigos() {
      artigo.value = null
    },
  }
}
