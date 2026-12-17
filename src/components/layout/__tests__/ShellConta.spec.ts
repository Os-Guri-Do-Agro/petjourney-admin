/**
 * O menu da conta avisa que existe o app no celular (PJ-O5ZOSN): o nome do app e as duas lojas, com
 * os endereços do site, abrindo em outra aba.
 */

import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import i18n from '@/i18n'

import ShellConta from '../ShellConta.vue'

i18n.global.locale.value = 'pt'

async function abrirMenu() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:qualquer(.*)*', component: { template: '<div />' } }],
  })
  const wrapper = mount(ShellConta, {
    props: { recolhida: false },
    attachTo: document.body,
    global: { plugins: [i18n, PrimeVue, router] },
  })
  await wrapper.find('.conta__botao').trigger('click')
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  setActivePinia(createPinia())
})

afterEach(() => {
  document.body.innerHTML = ''
})

describe('ShellConta: o app no celular', () => {
  it('mostra o app e as duas lojas, cada uma abrindo em outra aba', async () => {
    const wrapper = await abrirMenu()

    const bloco = document.body.querySelector('.conta__app')
    expect(bloco?.textContent).toContain('App no celular')
    expect(bloco?.textContent).toContain('PetJourney, com a mesma conta')

    const lojas = [...document.body.querySelectorAll<HTMLAnchorElement>('.conta__loja')]
    expect(lojas.map((a) => a.textContent?.trim())).toEqual(['App Store', 'Google Play'])
    expect(lojas.map((a) => a.getAttribute('href'))).toEqual([
      'https://apps.apple.com/us/app/petjourney/id6762289622',
      'https://play.google.com/store/apps/details?id=com.petjourney.app',
    ])
    for (const a of lojas) {
      expect(a.getAttribute('target')).toBe('_blank')
      expect(a.getAttribute('rel')).toContain('noopener')
    }
    expect(lojas[0]?.getAttribute('aria-label')).toBe(
      'App Store: o app PetJourney (abre em outra aba)',
    )

    wrapper.unmount()
  })
})
