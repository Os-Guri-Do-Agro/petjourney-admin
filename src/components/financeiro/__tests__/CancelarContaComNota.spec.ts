/**
 * Cancelar a conta com nota fiscal viva (PJ-KTUUW0): a recusa `COMANDA_COM_NOTA_FISCAL` diz
 * "Cancele a nota fiscal antes" e leva até a nota (`/clinica/notas-fiscais?nota=<id>`).
 */
import { flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { ContaDoCliente } from '@/service/parceiro/financeiro-service'

import CancelarContaGaveta from '../CancelarContaGaveta.vue'

type Servico = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({ cancelarConta: vi.fn<Servico['cancelarConta']>() }))

vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }), store: {} }),
}))

i18n.global.locale.value = 'pt'

const conta = {
  id: 'c88',
  numero: 88,
  status: 'FECHADA',
  totalCentavos: 16100,
  recebidoCentavos: 0,
  recebimentos: [],
} as unknown as ContaDoCliente

describe('CancelarContaGaveta com nota viva', () => {
  it('diz para cancelar a nota antes e leva até ela', async () => {
    servico.cancelarConta.mockRejectedValue(
      new ApiError('A conta tem nota fiscal.', 409, undefined, undefined, {
        codigo: 'COMANDA_COM_NOTA_FISCAL',
        detalhes: { notaFiscalId: 'n1', statusDaNota: 'AUTORIZADA' },
      }),
    )
    const w = mount(CancelarContaGaveta, {
      props: { visible: true, conta },
      global: {
        plugins: [i18n, PrimeVue],
        stubs: {
          CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' },
          RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
        },
      },
    })
    await w.find('#cn-motivo').setValue('Teste do cancelamento com nota')
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(w.text()).toContain('Cancele a nota fiscal antes.')
    expect(w.find('[data-abrir-nota]').attributes('href')).toBe('/clinica/notas-fiscais?nota=n1')
    w.unmount()
  })
})
