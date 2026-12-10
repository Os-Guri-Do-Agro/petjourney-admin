import InputNumber from 'primevue/inputnumber'

type CampoDeDinheiro = {
  mode?: string
  readonly?: boolean
  disabled?: boolean
  parseValue: (texto: string) => number | null
}

type InputNumberComFoco = {
  methods: {
    onInputKeyPress: (this: CampoDeDinheiro, event: KeyboardEvent) => void
    onInputFocus: (this: CampoDeDinheiro, event: FocusEvent) => void
  }
}

type Ajustado = { dinheiro?: boolean }

/**
 * No `InputNumber` de dinheiro do PrimeVue, o campo com "R$ 0,00" não aceitava o algarismo digitado
 * depois do último zero: as duas casas já estavam cheias, a tecla sumia e parecia que o campo não
 * funcionava (teste do Luís, 10/12/2026, "Total pago até agora"). Vale para todo campo de dinheiro
 * do portal (`mode="currency"`), por isso o ajuste mora aqui, junto do ponto decimal:
 *
 * - **Zero dá lugar ao algarismo.** Com o valor zerado (ou vazio), o primeiro algarismo substitui o
 *   campo inteiro, onde quer que esteja o cursor: "R$ 0,00" + 3 vira "R$ 3,00", e o 6 seguinte, 36.
 * - **Entrar no campo seleciona o valor.** O clique ou o Tab marca o valor inteiro, e digitar troca
 *   tudo, como numa calculadora. O `mouseup` logo depois do foco é segurado: no Chrome ele desfaria
 *   a seleção e o PrimeVue poria o cursor no fim de novo.
 *
 * Campo que não é dinheiro (peso, porção, quantidade) fica como está.
 */
export function dinheiroQueAceitaDigitar() {
  const metodos = (InputNumber as unknown as InputNumberComFoco).methods
  const teclaOriginal = metodos.onInputKeyPress
  const focoOriginal = metodos.onInputFocus

  if ((teclaOriginal as Ajustado).dinheiro) {
    return
  }

  const tecla = function (this: CampoDeDinheiro, event: KeyboardEvent) {
    if (this.mode === 'currency' && !this.readonly && /^\d$/.test(event.key)) {
      const campo = event.target as HTMLInputElement | null
      const valor = campo ? this.parseValue(campo.value) : null

      if (campo && (valor === null || valor === 0) && campo.value.length) {
        campo.setSelectionRange(0, campo.value.length)
      }
    }

    teclaOriginal.call(this, event)
  }

  const foco = function (this: CampoDeDinheiro, event: FocusEvent) {
    focoOriginal.call(this, event)

    if (this.mode !== 'currency' || this.readonly || this.disabled) {
      return
    }

    const campo = event.target as HTMLInputElement | null

    if (!campo || !campo.value.length) {
      return
    }

    campo.select()
    const segurar = (clique: MouseEvent) => clique.preventDefault()
    campo.addEventListener('mouseup', segurar, { once: true })
    window.setTimeout(() => campo.removeEventListener('mouseup', segurar), 700)
  }

  ;(tecla as Ajustado).dinheiro = true
  metodos.onInputKeyPress = tecla
  metodos.onInputFocus = foco
}
