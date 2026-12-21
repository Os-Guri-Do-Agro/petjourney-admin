/**
 * A central de ajuda (PJ-QZF82Y, guia 1.1). Sem nenhum artigo publicado (21/12/2026, a API de dev),
 * a tela é o vazio de verdade: sem a busca, que só fingiria procurar, e com o "Falar com o suporte"
 * na primeira etapa. Com artigo, a lista e a busca de sempre.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import { useParceiroStore } from '@/stores/parceiro'

import CentralDeAjuda from '../CentralDeAjuda.vue'
import { esquecerCentralDaAjuda } from '../central-da-ajuda'

const listar = vi.hoisted(() => vi.fn<(...args: unknown[]) => Promise<unknown>>())

vi.mock('@/service/parceiro/ajuda-service', async (original) => ({
  ...(await original<typeof import('@/service/parceiro/ajuda-service')>()),
  listarArtigosDaAjuda: listar,
}))

i18n.global.locale.value = 'pt'

const ARTIGO = {
  id: 'a1',
  slug: 'como-marcar-um-horario',
  titulo: 'Como marcar um horário',
  resumo: 'Novo horário pela agenda.',
  telas: ['clinica.agenda'],
}

/** A folha da tela sem a moldura: o resumo, as ações e o conteúdo. */
const UiPaginaFalsa = {
  props: ['titulo', 'resumo'],
  template:
    '<div><h1>{{ titulo }}</h1><p class="resumo">{{ resumo }}</p><slot name="acoes" /><slot /></div>',
}

const montados: VueWrapper[] = []

async function montar() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:qualquer(.*)*', component: { template: '<div />' } }],
  })
  await router.push('/ajuda')
  await router.isReady()

  const wrapper = mount(CentralDeAjuda, {
    attachTo: document.body,
    global: { plugins: [i18n, PrimeVue, router], stubs: { UiPagina: UiPaginaFalsa } },
  })
  montados.push(wrapper)
  await flushPromises()

  return { wrapper, router }
}

beforeEach(() => {
  setActivePinia(createPinia())
  useParceiroStore().parceiroId = 'p1'
  listar.mockReset()
  esquecerCentralDaAjuda()
})

afterEach(() => {
  montados.splice(0).forEach((wrapper) => wrapper.unmount())
  document.body.innerHTML = ''
})

describe('CentralDeAjuda', () => {
  it('sem nenhum artigo: o vazio de verdade, sem a busca, com o suporte na primeira etapa', async () => {
    listar.mockResolvedValue([])

    const { wrapper, router } = await montar()

    expect(listar).toHaveBeenCalledWith({ limit: 50 }, { parceiroId: 'p1' })
    const texto = wrapper.text()
    expect(texto).toContain('A central ainda não tem artigos')
    expect(texto).toContain('Enquanto os artigos não chegam')
    expect(texto).toContain('Fale com o suporte')
    expect(texto).toContain('A resposta chega nos Avisos')
    expect(wrapper.find('input[type="search"]').exists()).toBe(false)
    expect(wrapper.find('.resumo').text()).toBe('')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)

    /* O suporte aparece uma vez só: a etapa, não o botão do cabeçalho. */
    const falar = wrapper.findAll('a, button').filter((el) => el.text() === 'Falar com o suporte')
    expect(falar).toHaveLength(1)
    expect(falar[0]!.element.tagName).toBe('A')
    await falar[0]!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/suporte/chamados')
    expect(router.currentRoute.value.query).toEqual({ novo: '1', tela: 'ajuda' })
  })

  it('com artigo: a lista, a busca e o suporte no cabeçalho', async () => {
    listar.mockResolvedValue([ARTIGO])

    const { wrapper } = await montar()

    expect(wrapper.text()).toContain('Como marcar um horário')
    expect(wrapper.text()).not.toContain('A central ainda não tem artigos')
    expect(wrapper.find('input[type="search"]').exists()).toBe(true)
    expect(wrapper.find('a[href="/ajuda/como-marcar-um-horario"]').exists()).toBe(true)
    expect(wrapper.find('.resumo').text()).not.toBe('')
  })

  it('a leitura que falhou não vira "central vazia": o erro com o "Tentar de novo"', async () => {
    listar.mockRejectedValue(new ApiError('Falha na rede', 500))

    const { wrapper } = await montar()

    expect(wrapper.find('[role="alert"]').text()).toContain('Falha na rede')
    expect(wrapper.text()).not.toContain('A central ainda não tem artigos')
    expect(wrapper.find('input[type="search"]').exists()).toBe(true)
  })
})
