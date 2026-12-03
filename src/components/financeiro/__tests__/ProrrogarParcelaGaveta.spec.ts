/**
 * Prorrogar a parcela (PJ-QSSABI): o calendário começa no vencimento de hoje da parcela; sem mudar
 * a data o botão fica travado; com a data nova, manda AAAA-MM-DD e avisa a lista.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import DatePicker from 'primevue/datepicker'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import type { ParcelaAReceber } from '@/service/parceiro/financeiro-service'

import ProrrogarParcelaGaveta from '../ProrrogarParcelaGaveta.vue'

type Servico = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({ prorrogarParcela: vi.fn<Servico['prorrogarParcela']>() }))

vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }), store: {} }),
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})

i18n.global.locale.value = 'pt'

const PARCELA = {
  id: 'pa1',
  tipo: 'CREDIARIO',
  clienteNome: 'Bruno Alves',
  numero: 2,
  deTotal: 3,
  vencimento: '2027-01-31',
  restanteCentavos: 10000,
} as ParcelaAReceber

const GavetaFalsa = {
  props: ['visible', 'titulo', 'icone', 'largura'],
  template: '<div v-if="visible"><slot /><footer><slot name="pe" /></footer></div>',
}

const montados: VueWrapper[] = []

async function abrir() {
  const wrapper = mount(ProrrogarParcelaGaveta, {
    props: { parcela: PARCELA, hoje: '2026-12-02', visible: true },
    global: { plugins: [i18n, PrimeVue], stubs: { CadastroGaveta: GavetaFalsa } },
  })
  montados.push(wrapper)
  await flushPromises()

  return wrapper
}

function prorrogar(wrapper: VueWrapper) {
  return wrapper.findAll('footer button').find((b) => b.text() === 'Prorrogar')!
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
})

describe('Prorrogar a parcela', () => {
  it('sem mudar a data, o botão fica travado; o calendário não deixa antes de hoje', async () => {
    const wrapper = await abrir()

    expect(prorrogar(wrapper).attributes('disabled')).toBeDefined()
    const calendario = wrapper.findComponent(DatePicker)
    expect((calendario.props('minDate') as Date).getDate()).toBe(2)
    expect(wrapper.text()).toContain('vence em 31/01/2027')
  })

  it('com a data nova, manda AAAA-MM-DD e avisa a lista', async () => {
    servico.prorrogarParcela.mockResolvedValue({ ...PARCELA, vencimento: '2027-02-15' })
    const wrapper = await abrir()

    wrapper.findComponent(DatePicker).vm.$emit('update:modelValue', new Date(2027, 1, 15))
    await flushPromises()
    expect(wrapper.text()).toContain('A parcela passa a vencer em 15/02/2027.')

    await prorrogar(wrapper).trigger('click')
    await flushPromises()

    expect(servico.prorrogarParcela).toHaveBeenCalledWith('pa1', '2027-02-15', { parceiroId: 'p1' })
    expect(wrapper.emitted('prorrogada')?.[0]?.[0]).toMatchObject({ vencimento: '2027-02-15' })
  })
})
