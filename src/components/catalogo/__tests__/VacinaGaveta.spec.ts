/**
 * A vacina da clínica (20/12/2026): a nova nasce sem espécie, e só sai com a espécie escolhida.
 * Antes vinha com Cachorro marcado, e uma "Fiv/Felv" cadastrada sem mexer no campo virou vacina de
 * cão: o plano vacinal sugeria FIV/FeLV para cachorro.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import MultiSelect from 'primevue/multiselect'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import type { Vacina } from '@/service/parceiro/catalogos-service'

import VacinaGaveta from '../VacinaGaveta.vue'

type Servico = typeof import('@/service/parceiro/catalogos-service')

const servico = vi.hoisted(() => ({
  criarAcrescimo: vi.fn<Servico['criarAcrescimo']>(),
  editarAcrescimo: vi.fn<Servico['editarAcrescimo']>(),
}))

vi.mock('@/service/parceiro/catalogos-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))

i18n.global.locale.value = 'pt'

const montados: VueWrapper[] = []

/** Abre como a lista abre: fechada primeiro, e a gaveta lê a vacina ao abrir. */
async function abrir(vacina: Vacina | null, nomeInicial: string | null = null) {
  const wrapper = mount(VacinaGaveta, {
    props: { vacina, nomeInicial, visible: false },
    global: {
      plugins: [i18n, PrimeVue],
      stubs: { CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' } },
    },
  })
  montados.push(wrapper)
  await wrapper.setProps({ visible: true })
  await flushPromises()
  return wrapper
}

const especies = (wrapper: VueWrapper) =>
  wrapper.findAllComponents(MultiSelect)[0]!.props('modelValue') as string[]

beforeEach(() => {
  servico.criarAcrescimo.mockReset()
  servico.editarAcrescimo.mockReset()
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
})

describe('VacinaGaveta', () => {
  it('a vacina nova nasce sem espécie e pede para escolher', async () => {
    const wrapper = await abrir(null, 'Fiv/Felv')

    expect(especies(wrapper)).toEqual([])
    expect(wrapper.findAllComponents(MultiSelect)[0]!.props('placeholder')).toBe(
      'Escolha as espécies',
    )
  })

  it('sem espécie, não salva e mostra o que falta', async () => {
    const wrapper = await abrir(null, 'Fiv/Felv')

    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(servico.criarAcrescimo).not.toHaveBeenCalled()
    expect(wrapper.find('.eg__erro').exists()).toBe(true)
  })

  it('com Gato escolhido, a vacina sai só para gato', async () => {
    servico.criarAcrescimo.mockResolvedValue({ id: 'v1' } as Vacina)
    const wrapper = await abrir(null, 'Fiv/Felv')

    wrapper.findAllComponents(MultiSelect)[0]!.vm.$emit('update:modelValue', ['GATO'])
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(servico.criarAcrescimo).toHaveBeenCalledWith(
      'vacinas',
      expect.objectContaining({ nome: 'Fiv/Felv', especies: ['GATO'] }),
      expect.anything(),
      expect.anything(),
    )
  })

  it('a vacina que já existe abre com as espécies dela', async () => {
    const wrapper = await abrir({
      id: 'v1',
      nome: 'V10',
      especies: ['CACHORRO'],
      vias: ['SUBCUTANEA'],
    } as unknown as Vacina)

    expect(especies(wrapper)).toEqual(['CACHORRO'])
  })
})
