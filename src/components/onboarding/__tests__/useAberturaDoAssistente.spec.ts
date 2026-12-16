/**
 * O assistente abre sozinho no primeiro acesso do dono (PJ-JIZWGB): só quando a visita começou no
 * Início e o `/eu` traz a configuração por concluir; uma vez por visita; nunca para quem já usava o
 * portal (concluída) nem quando o onboarding não pôde ser lido.
 */
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { defineComponent, nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

import { authSessionVersion } from '@/service/auth/auth-session'
import type { EuNoParceiro } from '@/service/parceiro/acesso-service'
import type { OnboardingNoEu } from '@/service/parceiro/onboarding-service'
import { useParceiroStore } from '@/stores/parceiro'

import { esquecerAberturaDoAssistente, useAberturaDoAssistente } from '../useAberturaDoAssistente'

const Moldura = defineComponent({
  setup() {
    useAberturaDoAssistente()
    return () => null
  },
})

const PORFAZER: OnboardingNoEu = {
  estado: 'EM_ANDAMENTO',
  concluido: false,
  passoAtual: 'AREAS',
  pendentes: ['AREAS'],
  areas: [],
  podeGerir: true,
}

async function montar(caminho: string) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:qualquer(.*)*', component: { template: '<div />' } }],
  })

  await router.push(caminho)
  mount(Moldura, { global: { plugins: [router, pinia] } })

  return { router, store: useParceiroStore() }
}

async function chegaOEu(store: ReturnType<typeof useParceiroStore>, onboarding: OnboardingNoEu) {
  store.eu = { parceiroId: 'parceiro-1', onboarding } as unknown as EuNoParceiro
  await nextTick()
  await flushPromises()
}

/* Uma moldura por vez, como no portal: a decisão é da visita, não de cada tela montada. */
enableAutoUnmount(afterEach)

beforeEach(() => {
  esquecerAberturaDoAssistente()
})

describe('useAberturaDoAssistente', () => {
  it('o dono com a configuração por concluir, chegando ao Início, cai no assistente', async () => {
    const { router, store } = await montar('/inicio')

    await chegaOEu(store, PORFAZER)

    expect(router.currentRoute.value.path).toBe('/onboarding')
  })

  it('quem já usava o portal (concluída) fica no Início', async () => {
    const { router, store } = await montar('/inicio')

    await chegaOEu(store, { ...PORFAZER, estado: 'CONCLUIDO', concluido: true, passoAtual: null })

    expect(router.currentRoute.value.path).toBe('/inicio')
  })

  it('sem leitura do onboarding (indisponivel), nada abre', async () => {
    const { router, store } = await montar('/inicio')

    await chegaOEu(store, { ...PORFAZER, indisponivel: true })

    expect(router.currentRoute.value.path).toBe('/inicio')
  })

  it('visita que começou noutra tela (link salvo) não é desviada', async () => {
    const { router, store } = await montar('/agenda')

    await chegaOEu(store, PORFAZER)

    expect(router.currentRoute.value.path).toBe('/agenda')
  })

  it('uma vez por visita: quem sai pelo "Fazer depois" fica no Início; entrar de novo abre outra vez', async () => {
    const { router, store } = await montar('/inicio')

    await chegaOEu(store, PORFAZER)
    expect(router.currentRoute.value.path).toBe('/onboarding')

    await router.push('/inicio')
    await chegaOEu(store, { ...PORFAZER, passoAtual: 'ESTABELECIMENTO' })
    expect(router.currentRoute.value.path).toBe('/inicio')

    /* Sair e entrar de novo é outra visita. */
    authSessionVersion.value += 1
    await chegaOEu(store, { ...PORFAZER, passoAtual: 'ESTABELECIMENTO' })
    expect(router.currentRoute.value.path).toBe('/onboarding')
  })
})
