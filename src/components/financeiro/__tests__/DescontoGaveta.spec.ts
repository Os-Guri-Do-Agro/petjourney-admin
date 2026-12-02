/**
 * Desconto na conta (PJ-5WR5ZA): manda o desconto geral com motivo, mostra o percentual da conta
 * inteira (itens + geral) e, acima do teto, a frase da API com o limite e o pedido.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { ContaDoCliente } from '@/service/parceiro/financeiro-service'

import DescontoGaveta from '../DescontoGaveta.vue'

type Servico = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({ darDesconto: vi.fn<Servico['darDesconto']>() }))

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

const CONTA = {
  id: 'c1',
  subtotalCentavos: 20000,
  descontoCentavos: 0,
  descontoMotivo: null,
  itens: [{ descontoCentavos: 0 }],
} as unknown as ContaDoCliente

const montados: VueWrapper[] = []

async function gaveta() {
  const g = mount(DescontoGaveta, {
    props: { visible: false, conta: CONTA },
    global: {
      plugins: [i18n, PrimeVue, ToastService],
      stubs: { CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' } },
    },
  })
  montados.push(g)
  await g.setProps({ visible: true })
  return g
}

async function digitar(g: VueWrapper, seletor: string, valor: string) {
  const campo = g.find(seletor)
  await campo.setValue(valor)
  await campo.trigger('blur')
}

beforeEach(() => {
  servico.darDesconto.mockReset()
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('rede desligada no teste'))),
  )
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
  vi.unstubAllGlobals()
})

describe('desconto na conta', () => {
  it('R$ 15,00 numa conta de R$ 200,00 são 7,5% e vão com o motivo', async () => {
    servico.darDesconto.mockResolvedValue({} as never)
    const g = await gaveta()

    await digitar(g, '#dc-valor', '15')
    expect(g.text()).toMatch(/Desconto total da conta: 7,5\s?%/)
    expect(g.text()).toMatch(/até R\$\s20,00/)

    await g.find('#dc-motivo').setValue('Cliente antigo')
    await g.find('form').trigger('submit')
    await flushPromises()

    expect(servico.darDesconto).toHaveBeenCalledWith(
      'c1',
      { descontoCentavos: 1500, motivo: 'Cliente antigo' },
      { parceiroId: 'p1' },
    )
  })

  it('sem motivo, não manda', async () => {
    const g = await gaveta()
    await digitar(g, '#dc-valor', '15')
    await g.find('form').trigger('submit')
    await flushPromises()

    expect(servico.darDesconto).not.toHaveBeenCalled()
    expect(g.text()).toContain('Diga o motivo do desconto.')
  })

  it('acima do teto, mostra a frase da API com o limite e o pedido', async () => {
    servico.darDesconto.mockRejectedValue(
      new ApiError(
        'Este desconto passa do limite que a recepção pode dar.',
        403,
        undefined,
        undefined,
        {
          codigo: 'DESCONTO_ACIMA_DO_LIVRE',
          detalhes: { limiteBp: 1000, pedidoBp: 1500 },
        },
      ),
    )
    const g = await gaveta()
    await digitar(g, '#dc-valor', '30')
    await g.find('#dc-motivo').setValue('Pedido do dono')
    await g.find('form').trigger('submit')
    await flushPromises()

    expect(g.text()).toContain('Este desconto passa do limite que a recepção pode dar.')
    expect(g.text()).toMatch(/Limite livre: 10\s?% · este desconto: 15\s?%/)
  })
})
