/**
 * O painel de ajuda é um só para o portal inteiro: o botão do pé da barra (ou do menu no alto) o
 * abre, e outras partes do portal (a central, o tour) também. O estado mora aqui, fora dos
 * componentes, para todos falarem do mesmo painel.
 */
import { ref } from 'vue'

const aberta = ref(false)

export function usePainelDaAjuda() {
  return {
    aberta,
    abrir() {
      aberta.value = true
    },
    fechar() {
      aberta.value = false
    },
    alternar() {
      aberta.value = !aberta.value
    },
  }
}
