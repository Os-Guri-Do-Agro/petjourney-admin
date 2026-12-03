/**
 * Cancelar a conta (PJ-U19V0Y): o motivo vai de 10 a 300 letras; a conta com pagamento já avisa
 * antes e a recusa da API (COMANDA_COM_RECEBIMENTO) aparece; a nota fiscal viva ganha a frase do
 * guia conforme o estado (emitindo, rascunho, autorizada); cancelada, a gaveta avisa a conta.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { ContaDoCliente, ResumoDaConta } from '@/service/parceiro/financeiro-service'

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

function conta(extra: Partial<ContaDoCliente> = {}) {
  return {
    id: 'c1',
    numero: 45,
    status: 'ABERTA',
    totalCentavos: 5000,
    recebidoCentavos: 0,
    saldoCentavos: 5000,
    ...extra,
  } as ContaDoCliente
}

const GavetaFalsa = {
  props: ['visible', 'titulo', 'icone', 'largura'],
  template:
    '<div v-if="visible"><h2>{{ titulo }}</h2><slot /><footer><slot name="pe" /></footer></div>',
}

const montados: VueWrapper[] = []

async function abrir(c: ContaDoCliente = conta()) {
  const wrapper = mount(CancelarContaGaveta, {
    props: { conta: c, visible: true },
    global: {
      plugins: [i18n, PrimeVue],
      stubs: {
        CadastroGaveta: GavetaFalsa,
        RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()

  return wrapper
}

function confirmar(wrapper: VueWrapper) {
  return wrapper.findAll('footer button').find((b) => b.text() === 'Cancelar a conta')!
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
})

describe('Cancelar a conta', () => {
  it('motivo curto não chama a API e pede de 10 a 300', async () => {
    const wrapper = await abrir()

    expect(wrapper.find('h2').text()).toBe('Cancelar a conta nº 45')
    await wrapper.find('#cn-motivo').setValue('engano')
    await confirmar(wrapper).trigger('click')
    await flushPromises()

    expect(servico.cancelarConta).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Escreva o motivo com 10 a 300 letras.')
  })

  it('cancela com o motivo e avisa a conta', async () => {
    servico.cancelarConta.mockResolvedValue({ id: 'c1', status: 'CANCELADA' } as ResumoDaConta)
    const wrapper = await abrir()

    await wrapper.find('#cn-motivo').setValue('  Conta aberta por engano  ')
    await confirmar(wrapper).trigger('click')
    await flushPromises()

    expect(servico.cancelarConta).toHaveBeenCalledWith('c1', 'Conta aberta por engano', {
      parceiroId: 'p1',
    })
    expect(wrapper.emitted('cancelada')?.[0]?.[0]).toMatchObject({ status: 'CANCELADA' })
  })

  it('com pagamento avisa antes e mostra a recusa da API', async () => {
    servico.cancelarConta.mockRejectedValue(
      new ApiError(
        'Esta conta tem pagamentos registrados. Estorne os pagamentos antes de cancelar a conta.',
        409,
        undefined,
        undefined,
        { codigo: 'COMANDA_COM_RECEBIMENTO' },
      ),
    )
    const wrapper = await abrir(conta({ recebidoCentavos: 2000 }))

    expect(wrapper.text()).toMatch(/Esta conta tem R\$\s20,00 pagos/)
    await wrapper.find('#cn-motivo').setValue('Tentando com pagamento')
    await confirmar(wrapper).trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('Esta conta tem pagamentos registrados.')
    expect(wrapper.emitted('cancelada')).toBeUndefined()
  })

  it.each([
    ['EMITINDO', 'Espere a nota terminar de emitir e cancele-a.'],
    ['RASCUNHO', 'Descarte o rascunho da nota fiscal antes de cancelar a conta.'],
    ['AUTORIZADA', 'Cancele a nota fiscal antes.'],
  ])('nota fiscal viva (%s) ganha a frase do guia', async (statusDaNota, frase) => {
    servico.cancelarConta.mockRejectedValue(
      new ApiError('A conta tem nota fiscal.', 409, undefined, undefined, {
        codigo: 'COMANDA_COM_NOTA_FISCAL',
        detalhes: { notaFiscalId: 'n1', statusDaNota },
      }),
    )
    const wrapper = await abrir()

    await wrapper.find('#cn-motivo').setValue('Conta com nota fiscal')
    await confirmar(wrapper).trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('A conta tem nota fiscal.')
    expect(wrapper.text()).toContain(frase)
  })
})
