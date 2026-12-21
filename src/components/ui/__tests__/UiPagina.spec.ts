/**
 * O voltar que a folha põe sozinha nas telas de detalhe (20/12/2026, pedido do Luís: "estou
 * sentindo falta do botão de voltar ao acessar uma tela interna").
 *
 * - Detalhe é a tela que mora num destino sem ser aba dele (a ficha, o resultado de um exame).
 * - Com a entrada anterior do histórico sendo deste portal, volta nela, com o nome de lá.
 * - Sem ela (link colado, guia nova), vai para a tela-mãe: a aba que lista aquele item.
 * - Aba de destino não ganha voltar, e a tela que passa o `#voltar` fica com o dela.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'

import type { AppNavigationSection } from '@/composables/useAppNavigation'
import i18n from '@/i18n'
import { localizar, montarEspacos } from '@/navegacao/espacos'

import UiPagina from '../UiPagina.vue'

i18n.global.locale.value = 'pt'

const item = (to: string) => ({ label: to, to, icon: 'ph ph-circle' })

const SECOES: AppNavigationSection[] = [
  {
    id: 'clinical',
    label: 'Clínica',
    icon: 'ph ph-stethoscope',
    items: [
      item('/clinica/agenda'),
      item('/clinica/pedidos'),
      item('/clinica/atendimentos'),
      item('/clinica/exames'),
    ],
  },
  { id: 'patients', label: 'Pets', icon: 'ph ph-paw-print', items: [item('/clinica/pacientes')] },
]

const ESPACOS = montarEspacos(SECOES, (chave) => i18n.global.t(chave))

let roteador: Router

/* O mapa de teste no lugar do da moldura: `aqui` acompanha a rota, como na tela. */
vi.mock('@/navegacao/espacos', async (original) => {
  const modulo = await original<typeof import('@/navegacao/espacos')>()

  return {
    ...modulo,
    useEspacos: () => ({
      espacos: computed(() => ESPACOS),
      aqui: computed(() => modulo.localizar(ESPACOS, roteador.currentRoute.value.path)),
    }),
  }
})

const montados: VueWrapper[] = []

async function abrir(caminho: string, slots: Record<string, string> = {}) {
  await roteador.push(caminho)
  const wrapper = mount(UiPagina, {
    props: { titulo: 'Tela' },
    slots,
    global: { plugins: [i18n, PrimeVue, roteador] },
  })
  montados.push(wrapper)
  await flushPromises()

  return wrapper
}

beforeEach(async () => {
  setActivePinia(createPinia())
  roteador = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:caminho(.*)*', component: { render: () => null } }],
  })
  await roteador.push('/inicio')
  window.history.replaceState(null, '')
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
  window.history.replaceState(null, '')
})

describe('o voltar automático da UiPagina', () => {
  it('o mapa de teste trata a ficha como detalhe de Pacientes', () => {
    const ficha = localizar(ESPACOS, '/clinica/ficha/pet-1')

    expect(ficha.destino?.id).toBe('pacientes')
    expect(ficha.aba).toBeNull()
  })

  it('sem histórico do portal, leva à tela-mãe com o nome dela', async () => {
    const wrapper = await abrir('/clinica/ficha/pet-1')
    const voltar = wrapper.find('a[data-voltar]')

    expect(voltar.exists()).toBe(true)
    expect(voltar.attributes('href')).toBe('/clinica/pacientes')
    expect(voltar.text()).toBe('Pacientes')
    expect(voltar.attributes('aria-label')).toBe('Voltar para Pacientes')

    await voltar.trigger('click', { button: 0 })
    await flushPromises()

    expect(roteador.currentRoute.value.path).toBe('/clinica/pacientes')
  })

  it('o resultado de um exame volta para a fila de Exames', async () => {
    const wrapper = await abrir('/clinica/resultados/r-1')

    expect(wrapper.find('a[data-voltar]').attributes('href')).toBe('/clinica/exames')
  })

  it('com a entrada anterior do portal, volta no histórico com o nome de lá', async () => {
    await roteador.push('/clinica/pedidos')
    /* O roteador de verdade guarda a anterior em `history.state.back`; o de memória, não. */
    window.history.replaceState({ back: '/clinica/pedidos?dia=hoje' }, '')
    const wrapper = await abrir('/clinica/ficha/pet-1')
    const voltar = wrapper.find('a[data-voltar]')

    expect(voltar.attributes('href')).toBe('/clinica/pedidos?dia=hoje')
    expect(voltar.text()).toBe(i18n.global.t('espacos.abas.pedidos'))

    await voltar.trigger('click', { button: 0 })
    await flushPromises()

    expect(roteador.currentRoute.value.path).toBe('/clinica/pedidos')
  })

  it('vindo de outro detalhe, diz só "Voltar"', async () => {
    window.history.replaceState({ back: '/clinica/resultados/r-1' }, '')
    const wrapper = await abrir('/clinica/ficha/pet-1')

    expect(wrapper.find('a[data-voltar]').text()).toBe('Voltar')
  })

  it('a entrada anterior de fora do portal (o login) não conta', async () => {
    window.history.replaceState({ back: '/auth/login' }, '')
    const wrapper = await abrir('/clinica/ficha/pet-1')

    expect(wrapper.find('a[data-voltar]').attributes('href')).toBe('/clinica/pacientes')
  })

  it('aba de destino e tela fora do mapa não ganham voltar', async () => {
    expect((await abrir('/clinica/agenda')).find('.pagina__voltar').exists()).toBe(false)
    expect((await abrir('/inicio')).find('.pagina__voltar').exists()).toBe(false)
  })

  it('a tela que passa o #voltar fica com o dela', async () => {
    const wrapper = await abrir('/clinica/ficha/pet-1', {
      voltar: '<a class="proprio" href="/clinica/atendimentos">Atendimentos</a>',
    })

    expect(wrapper.find('a.proprio').exists()).toBe(true)
    expect(wrapper.find('a[data-voltar]').exists()).toBe(false)
  })
})
