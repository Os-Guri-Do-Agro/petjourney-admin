import Select from 'primevue/select'

type SelectInterno = {
  $el: HTMLElement
  overlay: HTMLElement | null
  overlayVisible: boolean
  filter: boolean
  filterValue: string | null
  scrollHeight: string
  outsideClickListener: ((evento: MouseEvent) => void) | null
  /** O aperto do mouse que começou na lista ou no campo (o clique vem depois, no soltar). */
  apertoNoSelect?: ((evento: MouseEvent) => void) | null
  apertouDentro?: boolean
  hide: () => void
}

type MetodosDoSelect = {
  methods: {
    onOverlayEnter: (this: SelectInterno, el: HTMLElement) => void
    bindOutsideClickListener: (this: SelectInterno) => void
    unbindOutsideClickListener: (this: SelectInterno) => void
  }
}

type Ajustavel = { ajustado?: boolean }

/** A altura de `scrollHeight` ("14rem", "200px") em px, para o caso da busca já aberta com texto. */
function emPx(medida: string, el: HTMLElement) {
  const valor = Number.parseFloat(medida)
  if (!Number.isFinite(valor)) return 0
  if (medida.endsWith('rem')) {
    return valor * Number.parseFloat(getComputedStyle(document.documentElement).fontSize || '16')
  }
  if (medida.endsWith('em')) return valor * Number.parseFloat(getComputedStyle(el).fontSize || '16')
  return medida.endsWith('px') || /^[\d.]+$/.test(medida) ? valor : 0
}

/**
 * A busca da lista do `Select` (21/12/2026, teste do Luís no passo Vacinas da importação do
 * histórico): dois defeitos do PrimeVue 4.5 em toda lista com `filter`.
 *
 * 1. **A lista pulava de lado enquanto se digitava** ("a caixa de opções vai rodando na tela"). A
 *    cada letra o PrimeVue realinha o painel (`onFilterUpdated` → `alignOverlay`), e o lado (em
 *    cima ou embaixo do campo) sai da altura do momento: com "ra" a lista longa abria em cima; com
 *    "raiv", só "Nenhum resultado", cabia embaixo e o painel pulava para baixo. Em cima, encolher
 *    também descia o campo de busca debaixo do cursor. Agora a lista guarda, enquanto aberta, a
 *    altura com que abriu (a de `scrollHeight` se ela já abriu filtrada, de uma busca anterior):
 *    o painel não muda de tamanho e o realinhamento cai sempre no mesmo lugar.
 * 2. **Selecionar o texto da busca fechava a lista.** Arrastando para marcar o texto e soltando
 *    fora do painel, o navegador manda o clique ao ancestral comum (o `body`), e o PrimeVue lia
 *    como clique fora. O clique cujo aperto começou dentro do campo ou do painel não fecha mais.
 *
 * O `MultiSelect` tem o mesmo desenho e fica de fora deste ajuste (anotado no relatório de 21/12).
 */
export function segurarABuscaDoSelect() {
  const metodos = (Select as unknown as MetodosDoSelect).methods

  if ((metodos.onOverlayEnter as Ajustavel).ajustado) {
    return
  }

  const entrar = metodos.onOverlayEnter
  const ligarClique = metodos.bindOutsideClickListener
  const desligarClique = metodos.unbindOutsideClickListener

  const entrarParado = function (this: SelectInterno, el: HTMLElement) {
    entrar.call(this, el)
    if (!this.filter) return
    const lista = el.querySelector<HTMLElement>('[data-pc-section="listcontainer"]')
    if (!lista) return
    const aberta = lista.offsetHeight
    const teto = this.filterValue ? emPx(this.scrollHeight, lista) : 0
    const altura = Math.max(aberta, teto)
    if (altura > 0) lista.style.minHeight = `${altura}px`
  }

  const ligar = function (this: SelectInterno) {
    if (this.outsideClickListener) {
      return
    }
    ligarClique.call(this)
    /* Relido pelo tipo declarado: o `return` acima estreitaria o campo para `null`, mas a chamada do
     * PrimeVue acabou de preenchê-lo. */
    const doPrimeVue = (this as SelectInterno).outsideClickListener
    if (!doPrimeVue) return

    const dentro = (evento: Event) => {
      const caminho = evento.composedPath()
      return caminho.includes(this.$el) || (this.overlay !== null && caminho.includes(this.overlay))
    }

    this.apertoNoSelect = (evento: MouseEvent) => {
      this.apertouDentro = dentro(evento)
    }
    const ouvinte = (evento: MouseEvent) => {
      const apertouDentro = this.apertouDentro
      this.apertouDentro = false
      if (apertouDentro && !dentro(evento)) return
      doPrimeVue(evento)
    }

    document.removeEventListener('click', doPrimeVue, true)
    this.outsideClickListener = ouvinte
    document.addEventListener('mousedown', this.apertoNoSelect, true)
    document.addEventListener('click', ouvinte, true)
  }

  const desligar = function (this: SelectInterno) {
    desligarClique.call(this)
    if (this.apertoNoSelect) {
      document.removeEventListener('mousedown', this.apertoNoSelect, true)
      this.apertoNoSelect = null
    }
    this.apertouDentro = false
  }

  ;(entrarParado as Ajustavel).ajustado = true
  metodos.onOverlayEnter = entrarParado
  metodos.bindOutsideClickListener = ligar
  metodos.unbindOutsideClickListener = desligar
}
