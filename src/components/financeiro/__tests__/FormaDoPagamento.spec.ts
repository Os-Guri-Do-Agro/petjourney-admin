/**
 * A forma do pagamento (PJ-OJJOMM): Pix pede a conta onde cai (a do banco padrão já vem
 * escolhida); cartão pede a maquininha (a única já vem escolhida); dinheiro com o caixa fechado
 * oferece abrir ali.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'

import i18n from '@/i18n'

import FormaDoPagamento from '../FormaDoPagamento.vue'
import { escolhaVazia, type EscolhaDaForma } from '../forma-do-pagamento'

type Financeiro = typeof import('@/service/parceiro/financeiro-service')

const financeiro = vi.hoisted(() => ({
  obterCaixaAtual: vi.fn<Financeiro['obterCaixaAtual']>(),
  listarMaquininhas: vi.fn<Financeiro['listarMaquininhas']>(),
  listarContasFinanceiras: vi.fn<Financeiro['listarContasFinanceiras']>(),
  listarConvenios: vi.fn<Financeiro['listarConvenios']>(),
  abrirCaixa: vi.fn<Financeiro['abrirCaixa']>(),
}))

vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Financeiro>()),
  ...financeiro,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    parceiroQuery: () => ({ parceiroId: 'p1' }),
    store: { temPermissao: () => true },
  }),
}))

i18n.global.locale.value = 'pt'

const escolha = ref<EscolhaDaForma>(escolhaVazia())
const montados: VueWrapper[] = []

async function montar() {
  const w = mount(
    defineComponent({
      setup() {
        return () =>
          h(FormaDoPagamento, {
            modelValue: escolha.value,
            'onUpdate:modelValue': (v: EscolhaDaForma) => (escolha.value = v),
            valorCentavos: 15000,
          })
      },
    }),
    {
      global: { plugins: [i18n, PrimeVue], stubs: { RouterLink: { template: '<a><slot /></a>' } } },
    },
  )
  montados.push(w)
  await flushPromises()
  return w
}

async function escolher(w: VueWrapper, rotulo: string) {
  await w
    .findAll('.fp__formas button')
    .find((b) => b.text().includes(rotulo))!
    .trigger('click')
  await flushPromises()
}

beforeEach(() => {
  escolha.value = escolhaVazia()
  for (const funcao of Object.values(financeiro)) funcao.mockReset()
  financeiro.obterCaixaAtual.mockResolvedValue({ sessao: null } as never)
  financeiro.listarMaquininhas.mockResolvedValue([
    { id: 'm1', nome: 'Stone balcão', adquirente: 'STONE', ativa: true },
  ] as never)
  financeiro.listarContasFinanceiras.mockResolvedValue([
    { id: 'cx', nome: 'Caixa', tipo: 'CAIXA', ativa: true, padrao: true },
    { id: 'b1', nome: 'Itaú', tipo: 'BANCO', ativa: true, padrao: false },
    { id: 'b2', nome: 'Conta bancária', tipo: 'BANCO', ativa: true, padrao: true },
  ] as never)
  financeiro.listarConvenios.mockResolvedValue([])
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
})

describe('FormaDoPagamento', () => {
  it('Pix pede a conta onde cai, com a do banco padrão já escolhida', async () => {
    const w = await montar()
    await escolher(w, 'Pix')

    expect(escolha.value.forma).toBe('PIX')
    expect(w.text()).toContain('Conta onde o dinheiro cai')
    expect(escolha.value.contaFinanceiraId).toBe('b2')
  })

  it('cartão pede a maquininha, e a única já vem escolhida', async () => {
    const w = await montar()
    await escolher(w, 'Cartão de crédito')

    expect(w.text()).toContain('Maquininha')
    expect(w.text()).toContain('Parcelas')
    expect(escolha.value.maquininhaId).toBe('m1')
  })

  it('dinheiro com o caixa fechado oferece abrir o caixa ali', async () => {
    const w = await montar()

    expect(w.find('[data-caixa-fechado]').exists()).toBe(true)
    expect(w.text()).toContain('Entra agora')
  })
})
