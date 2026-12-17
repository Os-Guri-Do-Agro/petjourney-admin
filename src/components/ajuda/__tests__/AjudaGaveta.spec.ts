/**
 * O painel de ajuda (PJ-QZF82Y): pede os artigos da tela aberta, mostra a lista vazia sem erro (com
 * a busca e o "Falar com o suporte"), busca só a partir de 2 letras depois de 300 ms, e o suporte
 * abre com a tela de onde a pessoa veio.
 */
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import i18n from '@/i18n'
import { useParceiroStore } from '@/stores/parceiro'

import AjudaGaveta from '../AjudaGaveta.vue'
import { usePainelDaAjuda } from '../painel-da-ajuda'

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

let montado: { unmount: () => void } | null = null

async function montar(caminho: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:qualquer(.*)*', component: { template: '<div />' } }],
  })
  await router.push(caminho)
  await router.isReady()

  const wrapper = mount(AjudaGaveta, {
    attachTo: document.body,
    global: { plugins: [i18n, PrimeVue, router] },
  })
  montado = wrapper
  usePainelDaAjuda().abrir()
  await flushPromises()

  return { wrapper, router }
}

beforeEach(() => {
  setActivePinia(createPinia())
  const store = useParceiroStore()
  store.parceiroId = 'p1'
  listar.mockReset()
})

afterEach(() => {
  montado?.unmount()
  montado = null
  usePainelDaAjuda().fechar()
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('AjudaGaveta', () => {
  it('pede os artigos da chave da tela e mostra cada um', async () => {
    listar.mockResolvedValue([ARTIGO])

    await montar('/clinica/agenda')

    expect(listar).toHaveBeenCalledWith({ tela: 'clinica.agenda' }, { parceiroId: 'p1' })
    expect(document.body.textContent).toContain('Como marcar um horário')
  })

  it('tela sem artigo: lista vazia sem erro, com a busca e o suporte', async () => {
    listar.mockResolvedValue([])

    await montar('/hotel/mapa')

    const texto = document.body.textContent ?? ''
    expect(texto).toContain('Esta tela ainda não tem artigo de ajuda')
    expect(texto).toContain('Falar com o suporte')
    expect(document.body.querySelector('input[type="search"]')).not.toBeNull()
    expect(document.body.querySelector('[role="alert"]')).toBeNull()
  })

  it('tela fora do catálogo não pede nada (sem tela viria a central inteira)', async () => {
    await montar('/clinica/orcamentos')

    expect(listar).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Esta tela ainda não tem artigo de ajuda')
  })

  it('a busca espera 300 ms e só pergunta a partir de 2 letras', async () => {
    listar.mockResolvedValue([])
    await montar('/clinica/agenda')
    listar.mockClear()
    vi.useFakeTimers()

    const campo = document.body.querySelector<HTMLInputElement>('input[type="search"]')!
    campo.value = 'a'
    campo.dispatchEvent(new Event('input'))
    await vi.advanceTimersByTimeAsync(400)
    expect(listar).not.toHaveBeenCalled()

    listar.mockResolvedValue([ARTIGO])
    campo.value = 'agenda'
    campo.dispatchEvent(new Event('input'))
    await vi.advanceTimersByTimeAsync(250)
    expect(listar).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(60)
    expect(listar).toHaveBeenCalledWith({ busca: 'agenda', limit: 50 }, { parceiroId: 'p1' })
  })

  it('"Falar com o suporte" leva aos chamados com o formulário e a tela de origem', async () => {
    listar.mockResolvedValue([])
    const { router } = await montar('/clinica/agenda')

    const botao = [...document.body.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Falar com o suporte'),
    )!
    botao.click()
    await flushPromises()

    expect(router.currentRoute.value.path).toBe('/suporte/chamados')
    expect(router.currentRoute.value.query).toEqual({ novo: '1', tela: 'clinica.agenda' })
    expect(usePainelDaAjuda().aberta.value).toBe(false)
  })
})
