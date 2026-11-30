/**
 * O selo de origem da ficha (PJ-6FF6S8): a explicação do guia abre com o mouse (passar por cima) e
 * com o toque (tocar), fecha ao tocar fora e ao tocar de novo, e vai no nome acessível do botão.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, describe, expect, it } from 'vitest'

import SeloDeOrigem from '../SeloDeOrigem.vue'

const DICA =
  'Veio do cadastro do pet no app do responsável. Muda quando ele mudar no app, até alguém da equipe editar.'

const montados: VueWrapper[] = []

function montar() {
  const wrapper = mount(SeloDeOrigem, {
    props: { rotulo: 'do app', dica: DICA, icone: 'ph ph-device-mobile' },
    attachTo: document.body,
    /* A transição de verdade: é nela que o Popover avisa que abriu e fechou. */
    global: { plugins: [PrimeVue], stubs: { transition: false } },
  })
  montados.push(wrapper)

  return wrapper
}

/** A explicação está na tela? (O Popover vai para o `body`.) */
function dicaAberta() {
  return document.body.textContent?.includes('Muda quando ele mudar no app') ?? false
}

async function esperar() {
  await flushPromises()
  await new Promise((fim) => setTimeout(fim, 80))
  await flushPromises()
}

afterEach(() => {
  montados.splice(0).forEach((w) => w.unmount())
  document.body.innerHTML = ''
})

describe('SeloDeOrigem', () => {
  it('é um botão com o rótulo à vista e a explicação no nome acessível', () => {
    const botao = montar().get('button')

    expect(botao.text()).toBe('do app')
    expect(botao.attributes('aria-label')).toBe(`do app. ${DICA}`)
    expect(botao.attributes('aria-expanded')).toBe('false')
  })

  it('no toque: tocar abre, tocar fora fecha', async () => {
    const botao = montar().get('button')

    await botao.trigger('pointerdown', { pointerType: 'touch' })
    await botao.trigger('click')
    await esperar()
    expect(dicaAberta()).toBe(true)
    expect(botao.attributes('aria-expanded')).toBe('true')

    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await esperar()
    expect(dicaAberta()).toBe(false)
    expect(botao.attributes('aria-expanded')).toBe('false')
  })

  it('no toque: tocar de novo no selo fecha', async () => {
    const botao = montar().get('button')

    await botao.trigger('pointerdown', { pointerType: 'touch' })
    await botao.trigger('click')
    await esperar()
    expect(dicaAberta()).toBe(true)

    await botao.trigger('pointerdown', { pointerType: 'touch' })
    await botao.trigger('click')
    await esperar()
    expect(dicaAberta()).toBe(false)
  })

  it('com o mouse: passar por cima abre, o clique não fecha, sair fecha', async () => {
    const botao = montar().get('button')

    await botao.trigger('pointerenter', { pointerType: 'mouse' })
    await esperar()
    expect(dicaAberta()).toBe(true)

    await botao.trigger('pointerdown', { pointerType: 'mouse' })
    await botao.trigger('click')
    await esperar()
    expect(dicaAberta()).toBe(true)

    await botao.trigger('pointerleave', { pointerType: 'mouse' })
    await esperar()
    expect(dicaAberta()).toBe(false)
  })

  it('o toque não abre pelo "passar por cima" (só o mouse abre assim)', async () => {
    const botao = montar().get('button')

    await botao.trigger('pointerenter', { pointerType: 'touch' })
    await esperar()
    expect(dicaAberta()).toBe(false)
  })
})
