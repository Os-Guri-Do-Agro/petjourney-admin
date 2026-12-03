/**
 * Estornar um pagamento (PJ-MGEYFI): o motivo vai de 10 a 300 letras (curto, nem chama a API); o
 * estorno manda o motivo sem espaços nas pontas e avisa a conta; RECEBIMENTO_JA_ESTORNADO aparece
 * na gaveta; FINANCEIRO_CONGELADO ganha a dica de desfazer a conciliação.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type {
  RecebimentoDaConta,
  RecebimentoRegistrado,
} from '@/service/parceiro/financeiro-service'

import EstornoGaveta from '../EstornoGaveta.vue'

type Servico = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({
  estornarRecebimento: vi.fn<Servico['estornarRecebimento']>(),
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

const PIX = {
  id: 'r1',
  forma: 'PIX',
  valorCentavos: 3000,
  trocoCentavos: 0,
  parcelas: 1,
  bandeira: null,
  comandaId: 'c1',
  parcelaAReceberId: null,
  estornoDeId: null,
  estornado: false,
  competencia: '2026-12-02',
  registradoEm: '2026-12-02T12:00:00Z',
} as RecebimentoDaConta

const GavetaFalsa = {
  props: ['visible', 'titulo', 'icone', 'largura'],
  template: '<div v-if="visible"><slot /><footer><slot name="pe" /></footer></div>',
}

const montados: VueWrapper[] = []

async function abrir(recebimento: RecebimentoDaConta = PIX) {
  const wrapper = mount(EstornoGaveta, {
    props: { recebimento, visible: true },
    global: { plugins: [i18n, PrimeVue], stubs: { CadastroGaveta: GavetaFalsa } },
  })
  montados.push(wrapper)
  await flushPromises()

  return wrapper
}

function confirmar(wrapper: VueWrapper) {
  return wrapper.findAll('button').find((b) => b.text().startsWith('Estornar'))!
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
})

describe('Estornar pagamento', () => {
  it('mostra o pagamento e o valor no botão', async () => {
    const wrapper = await abrir()

    expect(wrapper.find('[data-pagamento]').text()).toContain('Pix')
    expect(confirmar(wrapper).text()).toMatch(/Estornar R\$\s30,00/)
  })

  it('motivo com menos de 10 letras não chama a API e pede de 10 a 300', async () => {
    const wrapper = await abrir()

    await wrapper.find('#es-motivo').setValue('erro!')
    await confirmar(wrapper).trigger('click')
    await flushPromises()

    expect(servico.estornarRecebimento).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Escreva o motivo com 10 a 300 letras.')
  })

  it('estorna com o motivo e avisa a conta', async () => {
    servico.estornarRecebimento.mockResolvedValue({
      recebimento: { ...PIX, id: 'r2', valorCentavos: -3000, estornoDeId: 'r1' },
      repetido: false,
      comanda: null,
    } as RecebimentoRegistrado)
    const wrapper = await abrir()

    await wrapper.find('#es-motivo').setValue('  Cobrado em duplicidade  ')
    await confirmar(wrapper).trigger('click')
    await flushPromises()

    expect(servico.estornarRecebimento).toHaveBeenCalledWith('r1', 'Cobrado em duplicidade', {
      parceiroId: 'p1',
    })
    expect(wrapper.emitted('estornado')).toHaveLength(1)
    const visivel = wrapper.emitted('update:visible') ?? []
    expect(visivel[visivel.length - 1]).toEqual([false])
  })

  it('o pagamento já estornado traz a frase da API', async () => {
    servico.estornarRecebimento.mockRejectedValue(
      new ApiError('Este pagamento já foi estornado.', 409, undefined, undefined, {
        codigo: 'RECEBIMENTO_JA_ESTORNADO',
      }),
    )
    const wrapper = await abrir()

    await wrapper.find('#es-motivo').setValue('Repetindo o pedido')
    await confirmar(wrapper).trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('Este pagamento já foi estornado.')
    expect(wrapper.emitted('estornado')).toBeUndefined()
  })

  it('cartão já conciliado (FINANCEIRO_CONGELADO) ensina a desfazer a conciliação', async () => {
    servico.estornarRecebimento.mockRejectedValue(
      new ApiError('O período está congelado.', 409, undefined, 'PARCELA_LIQUIDADA', {
        codigo: 'FINANCEIRO_CONGELADO',
      }),
    )
    const wrapper = await abrir({ ...PIX, forma: 'CARTAO_CREDITO' })

    await wrapper.find('#es-motivo').setValue('Cobrado em duplicidade')
    await confirmar(wrapper).trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('O período está congelado.')
    expect(wrapper.text()).toContain('Desfaça a conciliação antes de estornar.')
  })

  it('no dinheiro avisa que o valor sai do caixa aberto', async () => {
    const wrapper = await abrir({ ...PIX, forma: 'DINHEIRO' })

    expect(wrapper.text()).toContain('O dinheiro sai do seu caixa aberto.')
  })
})
