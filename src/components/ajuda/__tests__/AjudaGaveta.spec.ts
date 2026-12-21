/**
 * O painel de ajuda (PJ-QZF82Y): pede os artigos da tela aberta, mostra a lista vazia sem erro (com
 * a busca e o "Falar com o suporte"), busca só a partir de 2 letras depois de 300 ms, e o suporte
 * abre com a tela de onde a pessoa veio. Com a central inteira vazia (21/12/2026), diz isso de uma
 * vez, sem a busca.
 */
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import i18n from '@/i18n'
import { useParceiroStore } from '@/stores/parceiro'

import AjudaGaveta from '../AjudaGaveta.vue'
import { esquecerCentralDaAjuda } from '../central-da-ajuda'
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

/** A conferência da central: sem tela e sem busca, um artigo só. */
const DA_CENTRAL = { limit: 1 }

/** A API: os artigos da tela pedida e se a central tem algum. */
function responder({ daTela = [] as unknown[], central = true } = {}) {
  listar.mockImplementation(async (...args: unknown[]) => {
    const filtro = args[0] as { tela?: string; busca?: string; limit?: number }
    if (filtro.tela) return daTela
    if (filtro.busca) return []
    return central ? [ARTIGO] : []
  })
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

function desmontar() {
  montado?.unmount()
  montado = null
  usePainelDaAjuda().fechar()
  document.body.innerHTML = ''
}

beforeEach(() => {
  setActivePinia(createPinia())
  const store = useParceiroStore()
  store.parceiroId = 'p1'
  listar.mockReset()
  esquecerCentralDaAjuda()
})

afterEach(() => {
  desmontar()
  vi.useRealTimers()
})

describe('AjudaGaveta', () => {
  it('pede os artigos da chave da tela e mostra cada um', async () => {
    responder({ daTela: [ARTIGO] })

    await montar('/clinica/agenda')

    expect(listar).toHaveBeenCalledWith({ tela: 'clinica.agenda' }, { parceiroId: 'p1' })
    expect(document.body.textContent).toContain('Como marcar um horário')
  })

  it('tela sem artigo: lista vazia sem erro, com a busca e o suporte', async () => {
    responder({ daTela: [] })

    await montar('/hotel/mapa')

    const texto = document.body.textContent ?? ''
    expect(texto).toContain('Esta tela ainda não tem artigo de ajuda')
    expect(texto).toContain('Falar com o suporte')
    expect(texto).toContain('Abrir a central de ajuda')
    expect(document.body.querySelector('input[type="search"]')).not.toBeNull()
    expect(document.body.querySelector('[role="alert"]')).toBeNull()
  })

  it('tela fora do catálogo não pede a tela (sem tela viria a central inteira)', async () => {
    responder()

    await montar('/clinica/orcamentos')

    const comTela = listar.mock.calls.filter(([filtro]) => 'tela' in (filtro as object))
    expect(comTela).toEqual([])
    expect(listar).toHaveBeenCalledWith(DA_CENTRAL, { parceiroId: 'p1' })
    expect(document.body.textContent).toContain('Esta tela ainda não tem artigo de ajuda')
  })

  it('a busca espera 300 ms e só pergunta a partir de 2 letras', async () => {
    responder()
    await montar('/clinica/agenda')
    listar.mockClear()
    vi.useFakeTimers()

    const campo = document.body.querySelector<HTMLInputElement>('input[type="search"]')!
    campo.value = 'a'
    campo.dispatchEvent(new Event('input'))
    await vi.advanceTimersByTimeAsync(400)
    expect(listar).not.toHaveBeenCalled()

    campo.value = 'agenda'
    campo.dispatchEvent(new Event('input'))
    await vi.advanceTimersByTimeAsync(250)
    expect(listar).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(60)
    expect(listar).toHaveBeenCalledWith({ busca: 'agenda', limit: 50 }, { parceiroId: 'p1' })
  })

  it('"Falar com o suporte" leva aos chamados com o formulário e a tela de origem', async () => {
    responder()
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

  it('sabendo que a central tem artigo, não pergunta de novo na tela seguinte', async () => {
    responder({ daTela: [] })
    await montar('/hotel/mapa')
    expect(listar).toHaveBeenCalledWith(DA_CENTRAL, { parceiroId: 'p1' })
    desmontar()
    listar.mockClear()

    await montar('/clinica/agenda')

    expect(listar).toHaveBeenCalledTimes(1)
    expect(listar).toHaveBeenCalledWith({ tela: 'clinica.agenda' }, { parceiroId: 'p1' })
  })
})

describe('a central inteira sem artigo', () => {
  it('diz isso de uma vez: sem a busca, sem o link da central, com o suporte', async () => {
    responder({ daTela: [], central: false })

    await montar('/clinica/agenda')

    const texto = document.body.textContent ?? ''
    expect(texto).toContain('A central ainda não tem artigos')
    expect(texto).toContain('A equipe PetJourney está escrevendo os artigos do portal')
    expect(texto).toContain('Falar com o suporte')
    expect(texto).not.toContain('Esta tela ainda não tem artigo de ajuda')
    expect(texto).not.toContain('Abrir a central de ajuda')
    expect(texto).not.toContain('Nesta tela')
    expect(texto).not.toContain('Os artigos desta tela, a busca')
    expect(document.body.querySelector('input[type="search"]')).toBeNull()
    expect(document.body.querySelector('[role="alert"]')).toBeNull()
  })

  it('a conferência falhando: a ajuda segue como sempre, com a busca', async () => {
    listar.mockImplementation(async (...args: unknown[]) => {
      const filtro = args[0] as { tela?: string }
      if (filtro.tela) return []
      throw new Error('rede')
    })

    await montar('/clinica/agenda')

    expect(document.body.textContent).toContain('Esta tela ainda não tem artigo de ajuda')
    expect(document.body.querySelector('input[type="search"]')).not.toBeNull()
  })

  it('a central vazia é perguntada de novo na visita seguinte ao painel (a equipe pode ter publicado)', async () => {
    responder({ daTela: [], central: false })
    await montar('/clinica/agenda')
    desmontar()

    responder({ daTela: [ARTIGO], central: true })
    await montar('/clinica/agenda')

    expect(document.body.textContent).toContain('Como marcar um horário')
    expect(document.body.querySelector('input[type="search"]')).not.toBeNull()
  })
})
