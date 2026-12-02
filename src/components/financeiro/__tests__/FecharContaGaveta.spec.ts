/**
 * Fechar a conta (PJ-61OAB0): paga, fecha sem crediário; com saldo e cliente, manda o crediário com
 * as parcelas e o primeiro vencimento; sem cliente, não oferece crediário (só receber o resto).
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import type { ContaDoCliente } from '@/service/parceiro/financeiro-service'

import FecharContaGaveta from '../FecharContaGaveta.vue'

type Servico = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({ fecharConta: vi.fn<Servico['fecharConta']>() }))

vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    parceiroQuery: () => ({ parceiroId: 'p1' }),
    store: { temPermissao: () => false },
  }),
}))

i18n.global.locale.value = 'pt'

function conta(extra: Partial<ContaDoCliente>): ContaDoCliente {
  return {
    id: 'c1',
    numero: 8,
    clienteId: 'cli1',
    totalCentavos: 30000,
    saldoCentavos: 0,
    ...extra,
  } as ContaDoCliente
}

const montados: VueWrapper[] = []

async function gaveta(c: ContaDoCliente) {
  const g = mount(FecharContaGaveta, {
    props: { visible: false, conta: c },
    global: {
      plugins: [i18n, PrimeVue, ToastService],
      stubs: { CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' } },
    },
  })
  montados.push(g)
  await g.setProps({ visible: true })
  await flushPromises()
  return g
}

beforeEach(() => {
  servico.fecharConta.mockReset()
  servico.fecharConta.mockResolvedValue({ comanda: {} as never, parcelaIds: [] })
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('rede desligada no teste'))),
  )
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
  vi.unstubAllGlobals()
})

describe('fechar a conta', () => {
  it('paga por inteiro, fecha sem crediário', async () => {
    const g = await gaveta(conta({}))
    expect(g.text()).toContain('Conta paga por inteiro')

    await g.find('form').trigger('submit')
    await flushPromises()

    expect(servico.fecharConta).toHaveBeenCalledWith('c1', null, { parceiroId: 'p1' })
  })

  it('com saldo, parcela no crediário em 3, com a prévia e o primeiro vencimento', async () => {
    const g = await gaveta(conta({ saldoCentavos: 30000 }))

    const previa = g.findAll('.fc2__parcelas li').map((li) => li.text().replace(/\s+/g, ' '))
    expect(previa).toHaveLength(3)
    expect(previa[0]).toMatch(/Parcela 1 de 3.*R\$\s100,00/)

    await g.find('form').trigger('submit')
    await flushPromises()

    const [, crediario] = servico.fecharConta.mock.calls[0]!
    expect(crediario).toMatchObject({ parcelas: 3 })
    expect(crediario!.primeiroVencimento).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('sem cliente, não oferece o crediário nem o botão de fechar com saldo', async () => {
    const g = await gaveta(conta({ saldoCentavos: 5000, clienteId: null }))

    expect(g.text()).toContain('não vai para o crediário')
    expect(g.find('#fc2-parcelas').exists()).toBe(false)
    expect(g.findAll('button').map((b) => b.text())).not.toContain('Fechar e parcelar')
  })
})
