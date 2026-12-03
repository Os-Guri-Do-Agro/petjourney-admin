/**
 * O crédito do cliente (PJ-316WWE): o saldo e os movimentos com o nome de cada tipo; sem nada, o
 * saldo zero e "nenhum movimento"; "Registrar adiantamento" abre a gaveta de receber no modo
 * adiantamento, com o cliente; depois de registrar, o haver relê.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import type { HaverDoCliente as Haver } from '@/service/parceiro/financeiro-service'

import HaverDoCliente from '../HaverDoCliente.vue'

type Servico = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({
  obterHaverDoCliente: vi.fn<Servico['obterHaverDoCliente']>(),
}))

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

const ReceberGavetaFalsa = {
  name: 'ReceberGaveta',
  props: ['visible', 'adiantamento'],
  emits: ['recebido', 'mudou', 'update:visible'],
  template: '<div v-if="visible" class="gaveta-receber">{{ adiantamento?.clienteNome }}</div>',
}

const montados: VueWrapper[] = []

async function montar() {
  const wrapper = mount(HaverDoCliente, {
    props: { clienteId: 'cli1', clienteNome: 'Gustavo' },
    global: { plugins: [i18n, PrimeVue], stubs: { ReceberGaveta: ReceberGavetaFalsa } },
  })
  montados.push(wrapper)
  await flushPromises()

  return wrapper
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
})

describe('Crédito do cliente', () => {
  it('sem crédito: saldo zero e nenhum movimento', async () => {
    servico.obterHaverDoCliente.mockResolvedValue({
      clienteId: 'cli1',
      saldoCentavos: 0,
      movimentos: [],
    })
    const wrapper = await montar()

    expect(servico.obterHaverDoCliente).toHaveBeenCalledWith('cli1', { parceiroId: 'p1' })
    expect(wrapper.find('[data-saldo]').text()).toMatch(/R\$\s0,00/)
    expect(wrapper.text()).toContain('Nenhum movimento de crédito ainda.')
  })

  it('mostra o saldo e os movimentos com o nome de cada tipo', async () => {
    servico.obterHaverDoCliente.mockResolvedValue({
      clienteId: 'cli1',
      saldoCentavos: 5000,
      movimentos: [
        {
          id: 'm3',
          tipo: 'TROCO_COMO_CREDITO',
          valorCentavos: 1000,
          registradoEm: '2026-12-02T15:00:00Z',
        },
        {
          id: 'm2',
          tipo: 'USO_EM_COMANDA',
          valorCentavos: -6000,
          registradoEm: '2026-12-02T14:00:00Z',
        },
        {
          id: 'm1',
          tipo: 'ADIANTAMENTO',
          valorCentavos: 10000,
          registradoEm: '2026-12-02T13:00:00Z',
        },
      ],
    } as unknown as Haver)
    const wrapper = await montar()

    expect(wrapper.find('[data-saldo]').text()).toMatch(/R\$\s50,00/)
    const lista = wrapper.find('[data-movimentos]').text()
    expect(lista).toContain('Troco deixado como crédito')
    expect(lista).toContain('Usado em uma conta')
    expect(lista).toContain('Adiantamento')
    expect(lista).toMatch(/\+R\$\s100,00/)
    expect(lista).toMatch(/-R\$\s60,00/)
  })

  it('"Registrar adiantamento" abre a gaveta com o cliente e relê o haver depois', async () => {
    servico.obterHaverDoCliente.mockResolvedValue({
      clienteId: 'cli1',
      saldoCentavos: 0,
      movimentos: [],
    })
    const wrapper = await montar()

    await wrapper.find('[data-adiantamento]').trigger('click')
    expect(wrapper.find('.gaveta-receber').text()).toBe('Gustavo')

    wrapper.findComponent({ name: 'ReceberGaveta' }).vm.$emit('recebido')
    await flushPromises()
    expect(servico.obterHaverDoCliente).toHaveBeenCalledTimes(2)
  })
})
