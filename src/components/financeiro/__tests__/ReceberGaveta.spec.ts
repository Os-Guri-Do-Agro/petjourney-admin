/**
 * Receber na conta (PJ-EI7W7R): o troco aparece na hora; a queda de rede reenvia a MESMA chave
 * ("Tentar de novo") e a recusa da API faz a próxima tentativa nascer com outra; caixa fechado
 * oferece abrir ali mesmo; o resultado diz o troco e o que ainda falta.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { ContaDoCliente, RecebimentoRegistrado } from '@/service/parceiro/financeiro-service'

import ReceberGaveta from '../ReceberGaveta.vue'

type Servico = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({
  receberNaConta: vi.fn<Servico['receberNaConta']>(),
  obterCaixaAtual: vi.fn<Servico['obterCaixaAtual']>(),
  listarMaquininhas: vi.fn<Servico['listarMaquininhas']>(),
  listarContasFinanceiras: vi.fn<Servico['listarContasFinanceiras']>(),
  listarConvenios: vi.fn<Servico['listarConvenios']>(),
  obterHaverDoCliente: vi.fn<Servico['obterHaverDoCliente']>(),
  abrirCaixa: vi.fn<Servico['abrirCaixa']>(),
}))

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
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})

i18n.global.locale.value = 'pt'

const CONTA = {
  id: 'c1',
  numero: 7,
  status: 'ABERTA',
  clienteId: 'cli1',
  saldoCentavos: 15000,
  totalCentavos: 15000,
} as unknown as ContaDoCliente

function registro(
  extra: Partial<RecebimentoRegistrado['recebimento']> = {},
  saldo = 10000,
): RecebimentoRegistrado {
  return {
    repetido: false,
    recebimento: {
      id: 'r1',
      forma: 'DINHEIRO',
      valorCentavos: 5000,
      trocoCentavos: 5000,
      parcelas: 1,
      bandeira: null,
      comandaId: 'c1',
      parcelaAReceberId: null,
      estornoDeId: null,
      estornado: false,
      competencia: '2026-12-02',
      registradoEm: '2026-12-02T13:00:00.000Z',
      ...extra,
    },
    comanda: { saldoCentavos: saldo } as RecebimentoRegistrado['comanda'],
  }
}

const montados: VueWrapper[] = []

async function gaveta() {
  const g = mount(ReceberGaveta, {
    props: { visible: false, conta: CONTA },
    global: {
      plugins: [i18n, PrimeVue, ToastService],
      stubs: {
        CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' },
        RouterLink: { template: '<a><slot /></a>' },
      },
    },
  })
  montados.push(g)
  await g.setProps({ visible: true })
  await flushPromises()
  return g
}

async function digitar(g: VueWrapper, seletor: string, valor: string) {
  const campo = g.find(seletor)
  await campo.setValue(valor)
  await campo.trigger('blur')
}

beforeEach(() => {
  for (const funcao of Object.values(servico)) funcao.mockReset()
  servico.obterCaixaAtual.mockResolvedValue({ sessao: { id: 's1' } as never })
  servico.listarMaquininhas.mockResolvedValue([])
  servico.listarContasFinanceiras.mockResolvedValue([])
  servico.listarConvenios.mockResolvedValue([])
  servico.obterHaverDoCliente.mockResolvedValue({
    clienteId: 'cli1',
    saldoCentavos: 0,
    movimentos: [],
  })
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('rede desligada no teste'))),
  )
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
  vi.unstubAllGlobals()
})

describe('receber em dinheiro', () => {
  it('mostra o troco na hora e, depois, o troco e o que ainda falta', async () => {
    servico.receberNaConta.mockResolvedValue(registro())
    const g = await gaveta()

    await digitar(g, '#rc-valor', '50')
    await digitar(g, '#rc-entregue', '100')
    expect(g.find('.rc__troco').text()).toMatch(/Troco\s*R\$\s50,00/)

    await g.find('form').trigger('submit')
    await flushPromises()

    const corpo = servico.receberNaConta.mock.calls[0]![1]
    expect(corpo).toMatchObject({
      forma: 'DINHEIRO',
      valorCentavos: 5000,
      valorEntregueCentavos: 10000,
    })
    expect(corpo.chaveIdempotencia).toMatch(/^[0-9a-f-]{36}$/)
    expect(g.text()).toContain('Pagamento registrado')
    expect(g.text()).toMatch(/Devolva de troco\s*R\$\s50,00/)
    expect(g.text()).toMatch(/Ainda falta\s*R\$\s100,00/)
  })

  it('sem rede, "Tentar de novo" reenvia a mesma chave e o "repetido" diz que já estava registrado', async () => {
    servico.receberNaConta
      .mockRejectedValueOnce(new ApiError('Sem conexão.', 0, 'NETWORK_ERROR', 'SEM_CONEXAO'))
      .mockResolvedValueOnce({ ...registro(), repetido: true })
    const g = await gaveta()

    await digitar(g, '#rc-valor', '50')
    await g.find('form').trigger('submit')
    await flushPromises()
    expect(g.text()).toContain('Sem conexão.')

    const tentar = g.findAll('button').find((b) => b.text().includes('Tentar de novo'))
    await tentar!.trigger('click')
    await g.find('form').trigger('submit')
    await flushPromises()

    const [primeira, segunda] = servico.receberNaConta.mock.calls
    expect(segunda![1].chaveIdempotencia).toBe(primeira![1].chaveIdempotencia)
    expect(g.text()).toContain('Este pagamento já estava registrado')
  })

  it('depois de uma recusa da API, a próxima tentativa vai com outra chave', async () => {
    servico.receberNaConta
      .mockRejectedValueOnce(
        new ApiError('O valor passa do que falta.', 409, undefined, undefined, {
          codigo: 'RECEBIMENTO_ACIMA_DO_SALDO',
          detalhes: { saldoCentavos: 15000 },
        }),
      )
      .mockResolvedValueOnce(registro({ valorCentavos: 15000, trocoCentavos: 0 }, 0))
    const g = await gaveta()

    await digitar(g, '#rc-valor', '200')
    await g.find('form').trigger('submit')
    await flushPromises()
    expect(g.text()).toContain('O valor passa do que falta.')

    const usar = g.findAll('button').find((b) => b.text().includes('Receber R$'))
    await usar!.trigger('click')
    await g.find('form').trigger('submit')
    await flushPromises()

    const [primeira, segunda] = servico.receberNaConta.mock.calls
    expect(segunda![1].valorCentavos).toBe(15000)
    expect(segunda![1].chaveIdempotencia).not.toBe(primeira![1].chaveIdempotencia)
    expect(g.text()).toContain('Conta paga')
  })

  it('caixa fechado oferece abrir ali mesmo', async () => {
    servico.obterCaixaAtual.mockResolvedValue({ sessao: null })
    const g = await gaveta()

    expect(g.text()).toContain('Seu caixa está fechado')
    expect(g.findAll('button').map((b) => b.text())).toContain('Abrir caixa')
  })
})
