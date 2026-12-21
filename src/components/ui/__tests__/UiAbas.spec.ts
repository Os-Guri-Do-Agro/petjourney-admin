/**
 * As abas do alto que não cabem (21/12/2026, teste do Luís no Financeiro: "poder arrastar as abas
 * para visualizar o resto delas"). A fileira rola de lado pela seta da borda cortada, pela roda
 * comum e pelo arraste do mouse, e o clique que termina um arraste não abre a aba.
 *
 * O jsdom não faz layout: a trilha tem 300 px e cada aba 100 px, desenhadas à mão a partir do
 * `scrollLeft`.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'

import i18n from '@/i18n'
import type { Aba } from '@/navegacao/espacos'

import UiAbas from '../UiAbas.vue'

i18n.global.locale.value = 'pt'

const LARGURA_DA_TRILHA = 300
const LARGURA_DA_ABA = 100

function abas(n: number): Aba[] {
  return Array.from({ length: n }, (_, i) => ({
    rotulo: `Aba ${i + 1}`,
    to: `/aba-${i + 1}`,
    icone: 'ph ph-circle',
  }))
}

function caixa(left: number, width: number): DOMRect {
  return {
    left,
    right: left + width,
    width,
    top: 0,
    bottom: 44,
    height: 44,
    x: left,
    y: 0,
    toJSON: () => ({}),
  }
}

let roteador: Router
const montados: VueWrapper[] = []

/** Monta com a trilha de 300 px e `n` abas de 100 px; o `scrollLeft` move as abas. */
async function montar(n: number) {
  roteador = createRouter({
    history: createMemoryHistory(),
    routes: abas(n).map((aba) => ({ path: aba.to, component: { render: () => null } })),
  })
  await roteador.push('/aba-1')
  await roteador.isReady()

  let rolado = 0
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.matches('nav.abas')) return caixa(0, LARGURA_DA_TRILHA)
    if (this.matches('.abas__aba')) {
      const indice = [...(this.parentElement?.children ?? [])].indexOf(this)
      return caixa(indice * LARGURA_DA_ABA - rolado, LARGURA_DA_ABA)
    }
    return caixa(0, 0)
  })

  const wrapper = mount(UiAbas, {
    attachTo: document.body,
    props: { abas: abas(n), atual: '/aba-1', rotulo: 'Financeiro', pasta: true },
    global: { plugins: [PrimeVue, i18n, roteador] },
  })
  montados.push(wrapper)

  const nav = wrapper.get('nav.abas').element as HTMLElement
  Object.defineProperty(nav, 'scrollLeft', {
    configurable: true,
    get: () => rolado,
    set: (valor: number) => {
      rolado = Math.max(0, Math.min(valor, n * LARGURA_DA_ABA - LARGURA_DA_TRILHA))
    },
  })
  Object.defineProperty(nav, 'clientWidth', { configurable: true, value: LARGURA_DA_TRILHA })
  Object.defineProperty(nav, 'scrollWidth', {
    configurable: true,
    value: Math.max(LARGURA_DA_TRILHA, n * LARGURA_DA_ABA),
  })
  await wrapper.get('nav.abas').trigger('scroll')

  return { wrapper, nav }
}

/** Um evento de ponteiro do mouse (o jsdom não tem `PointerEvent`). */
function ponteiro(tipo: string, clientX: number, pointerType = 'mouse') {
  return Object.assign(
    new MouseEvent(tipo, { bubbles: true, cancelable: true, clientX, button: 0 }),
    {
      pointerId: 1,
      pointerType,
    },
  )
}

beforeEach(() => {
  // Sem animação: a seta rola de uma vez.
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (consulta: string) =>
      ({ matches: consulta.includes('reduce'), media: consulta }) as unknown as MediaQueryList,
  )
})

afterEach(() => {
  montados.splice(0).forEach((wrapper) => wrapper.unmount())
  vi.restoreAllMocks()
})

describe('UiAbas que não cabem', () => {
  it('cabendo, sem seta, sem esmaecido e sem a mão de arrastar', async () => {
    const { wrapper } = await montar(3)

    expect(wrapper.findAll('.abas__seta')).toHaveLength(0)
    expect(wrapper.get('nav.abas').classes()).not.toContain('abas--rola')
    expect(wrapper.get('nav.abas').classes()).not.toContain('abas--corta-fim')
  })

  it('cortadas no fim: esmaece, mostra a seta do fim e a mão de arrastar', async () => {
    const { wrapper } = await montar(6)

    const classes = wrapper.get('nav.abas').classes()
    expect(classes).toContain('abas--corta-fim')
    expect(classes).toContain('abas--rola')
    expect(classes).not.toContain('abas--corta-inicio')
    expect(wrapper.find('.abas__seta--fim').exists()).toBe(true)
    expect(wrapper.find('.abas__seta--inicio').exists()).toBe(false)
  })

  it('a seta anda uma página e a do começo aparece', async () => {
    const { wrapper, nav } = await montar(6)

    await wrapper.get('.abas__seta--fim').trigger('click')
    await wrapper.get('nav.abas').trigger('scroll')

    expect(nav.scrollLeft).toBe(LARGURA_DA_TRILHA * 0.8)
    expect(wrapper.find('.abas__seta--inicio').exists()).toBe(true)
  })

  it('as setas ficam fora do Tab e do leitor de tela (o teclado chega às abas)', async () => {
    const { wrapper } = await montar(6)
    const seta = wrapper.get('.abas__seta--fim')

    expect(seta.attributes('tabindex')).toBe('-1')
    expect(seta.attributes('aria-hidden')).toBe('true')
  })

  it('a roda comum rola de lado enquanto há abas daquele lado; na ponta, é da página', async () => {
    const { wrapper, nav } = await montar(6)
    const trilha = wrapper.get('nav.abas').element

    const roda = new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true })
    trilha.dispatchEvent(roda)
    expect(roda.defaultPrevented).toBe(true)
    expect(nav.scrollLeft).toBe(120)

    // Para cima, no começo, volta a ser da página.
    nav.scrollLeft = 0
    await wrapper.get('nav.abas').trigger('scroll')
    const paraCima = new WheelEvent('wheel', { deltaY: -120, bubbles: true, cancelable: true })
    trilha.dispatchEvent(paraCima)
    expect(paraCima.defaultPrevented).toBe(false)
  })

  it('o gesto de lado do trackpad fica com o navegador', async () => {
    const { wrapper } = await montar(6)

    const deLado = new WheelEvent('wheel', {
      deltaX: 80,
      deltaY: 5,
      bubbles: true,
      cancelable: true,
    })
    wrapper.get('nav.abas').element.dispatchEvent(deLado)

    expect(deLado.defaultPrevented).toBe(false)
  })

  it('arrastar com o mouse rola a fileira, e o clique do fim do arraste não abre a aba', async () => {
    const { wrapper, nav } = await montar(6)
    const trilha = wrapper.get('nav.abas').element
    const aba = wrapper.findAll('.abas__aba')[2]!.element

    aba.dispatchEvent(ponteiro('pointerdown', 200))
    trilha.dispatchEvent(ponteiro('pointermove', 150))
    await flushPromises()
    expect(wrapper.get('nav.abas').classes()).toContain('abas--arrastando')
    trilha.dispatchEvent(ponteiro('pointermove', 80))
    trilha.dispatchEvent(ponteiro('pointerup', 80))
    const clique = new MouseEvent('click', { bubbles: true, cancelable: true })
    aba.dispatchEvent(clique)
    await flushPromises()

    expect(nav.scrollLeft).toBe(120)
    expect(clique.defaultPrevented).toBe(true)
    expect(roteador.currentRoute.value.path).toBe('/aba-1')
    expect(wrapper.get('nav.abas').classes()).not.toContain('abas--arrastando')
  })

  it('um clique sem arraste continua abrindo a aba', async () => {
    const { wrapper } = await montar(6)
    const aba = wrapper.findAll('.abas__aba')[2]!

    aba.element.dispatchEvent(ponteiro('pointerdown', 200))
    aba.element.dispatchEvent(ponteiro('pointermove', 197))
    aba.element.dispatchEvent(ponteiro('pointerup', 197))
    await aba.trigger('click')
    await flushPromises()

    expect(roteador.currentRoute.value.path).toBe('/aba-3')
  })

  it('o dedo rola sozinho (nativo): o arraste do mouse não entra', async () => {
    const { wrapper, nav } = await montar(6)
    const trilha = wrapper.get('nav.abas').element

    trilha.dispatchEvent(ponteiro('pointerdown', 200, 'touch'))
    trilha.dispatchEvent(ponteiro('pointermove', 100, 'touch'))
    await flushPromises()

    expect(nav.scrollLeft).toBe(0)
    expect(wrapper.get('nav.abas').classes()).not.toContain('abas--arrastando')
  })
})
