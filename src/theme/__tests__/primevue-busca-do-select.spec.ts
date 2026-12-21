/**
 * A busca da lista do `Select` (21/12/2026): a lista guarda a altura com que abriu enquanto se
 * digita (o painel não pula de lado), e o clique que termina uma seleção de texto começada dentro
 * do painel não fecha a lista. O clique fora continua fechando.
 */
import { flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import Select from 'primevue/select'
import { afterEach, describe, expect, it } from 'vitest'

import { segurarABuscaDoSelect } from '../primevue-busca-do-select'

type SelectVm = {
  show: () => void
  overlayVisible: boolean
  filterValue: string | null
  onOverlayEnter: (el: HTMLElement) => void
  onOverlayAfterEnter: () => void
}

const montados: Array<{ unmount: () => void }> = []

function montarSelect(props: Record<string, unknown> = {}) {
  segurarABuscaDoSelect()
  const wrapper = mount(Select, {
    attachTo: document.body,
    global: { plugins: [PrimeVue] },
    props: { options: ['Antirrábica', 'V10', 'V8', 'Giárdia'], filter: true, ...props },
  })
  montados.push(wrapper)
  return wrapper
}

/**
 * Abre e chama à mão os dois ganchos da transição do painel: no jsdom a Transition do Vue não os
 * chama, e é neles que o PrimeVue alinha o painel (onEnter) e liga o clique fora (onAfterEnter).
 */
async function abrir(vm: SelectVm) {
  vm.show()
  await flushPromises()
  const el = painel()
  if (!el) throw new Error('o painel não abriu')
  vm.onOverlayEnter(el)
  vm.onOverlayAfterEnter()
}

function painel() {
  return document.querySelector<HTMLElement>('.p-select-overlay')
}

function listaDoPainel() {
  return painel()?.querySelector<HTMLElement>('[data-pc-section="listcontainer"]') ?? null
}

/* O `hide` do Select fecha num `setTimeout(0)`. */
const depoisDoHide = () => new Promise((resolve) => setTimeout(resolve, 0))

afterEach(() => {
  montados.splice(0).forEach((wrapper) => wrapper.unmount())
  document.body.innerHTML = ''
})

describe('a busca do Select', () => {
  it('com busca, a lista abre com a altura guardada (a de agora)', async () => {
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get() {
        return (this as HTMLElement).dataset.pcSection === 'listcontainer' ? 180 : 0
      },
    })
    try {
      const wrapper = montarSelect()
      await abrir(wrapper.vm as unknown as SelectVm)

      expect(listaDoPainel()?.style.minHeight).toBe('180px')
    } finally {
      if (original) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', original)
    }
  })

  it('aberta já com texto de uma busca anterior, guarda ao menos a altura máxima da lista', async () => {
    const wrapper = montarSelect({ scrollHeight: '200px' })
    const vm = wrapper.vm as unknown as SelectVm
    vm.filterValue = 'raiv'
    await abrir(vm)

    expect(listaDoPainel()?.style.minHeight).toBe('200px')
  })

  it('sem busca, a lista fica como o PrimeVue faz', async () => {
    const wrapper = montarSelect({ filter: false })
    await abrir(wrapper.vm as unknown as SelectVm)

    expect(listaDoPainel()?.style.minHeight).toBe('')
  })

  it('o clique que termina uma seleção de texto começada no painel não fecha a lista', async () => {
    const wrapper = montarSelect()
    const vm = wrapper.vm as unknown as SelectVm
    await abrir(vm)
    const busca = painel()?.querySelector('input')
    expect(busca).toBeTruthy()

    // Aperta no campo da busca, solta fora: o navegador manda o clique ao ancestral comum.
    busca?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true }))
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    await depoisDoHide()

    expect(vm.overlayVisible).toBe(true)
  })

  it('o clique fora, apertado fora, fecha como antes', async () => {
    const wrapper = montarSelect()
    const vm = wrapper.vm as unknown as SelectVm
    await abrir(vm)

    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true }))
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    await depoisDoHide()

    expect(vm.overlayVisible).toBe(false)
  })

  it('depois de uma seleção, o próximo clique fora fecha', async () => {
    const wrapper = montarSelect()
    const vm = wrapper.vm as unknown as SelectVm
    await abrir(vm)
    const busca = painel()?.querySelector('input')

    busca?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true }))
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true }))
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    await depoisDoHide()

    expect(vm.overlayVisible).toBe(false)
  })

  it('aplicar duas vezes não embrulha os métodos de novo', () => {
    segurarABuscaDoSelect()
    const metodos = (Select as unknown as { methods: Record<string, unknown> }).methods
    const antes = [metodos.onOverlayEnter, metodos.bindOutsideClickListener]
    segurarABuscaDoSelect()

    expect([metodos.onOverlayEnter, metodos.bindOutsideClickListener]).toEqual(antes)
  })
})
