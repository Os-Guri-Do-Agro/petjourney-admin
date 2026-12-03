/**
 * Receber na conta (PJ-EI7W7R): o troco aparece na hora; a queda de rede reenvia a MESMA chave
 * ("Tentar de novo") e a recusa da API faz a próxima tentativa nascer com outra; caixa fechado
 * oferece abrir ali mesmo; o resultado diz o troco e o que ainda falta.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import InputNumber from 'primevue/inputnumber'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type {
  ContaDoCliente,
  ParcelaAReceber,
  RecebimentoRegistrado,
} from '@/service/parceiro/financeiro-service'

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
  baixarParcela: vi.fn<Servico['baixarParcela']>(),
  registrarAdiantamento: vi.fn<Servico['registrarAdiantamento']>(),
}))
const permissoes = vi.hoisted(() => ({ lista: new Set<string>() }))

vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    parceiroQuery: () => ({ parceiroId: 'p1' }),
    store: { temPermissao: (p: string) => permissoes.lista.has(p) },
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
  permissoes.lista = new Set()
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

describe('baixa de parcela do crediário (PJ-QSSABI)', () => {
  const PARCELA = {
    id: 'pa1',
    tipo: 'CREDIARIO',
    comandaId: 'c14',
    comandaNumero: 14,
    clienteId: 'cli1',
    clienteNome: 'Bruno Alves',
    numero: 1,
    deTotal: 3,
    valorCentavos: 10000,
    vencimento: '2026-11-30',
    status: 'ABERTA',
    recebidoCentavos: 0,
    restanteCentavos: 10000,
    diasDeAtraso: 2,
    multaSugeridaCentavos: 200,
    jurosSugeridosCentavos: 150,
  } as ParcelaAReceber

  /* Na lista, a gaveta monta já aberta, com a parcela escolhida. */
  async function aberta() {
    const g = mount(ReceberGaveta, {
      props: { visible: true, parcela: PARCELA },
      global: {
        plugins: [i18n, PrimeVue, ToastService],
        stubs: {
          CadastroGaveta: {
            props: ['titulo'],
            template: '<div><h2>{{ titulo }}</h2><slot /><slot name="pe" /></div>',
          },
          RouterLink: { template: '<a><slot /></a>' },
        },
      },
    })
    montados.push(g)
    await flushPromises()
    return g
  }

  function campo(g: VueWrapper, id: string) {
    return g.findAllComponents(InputNumber).find((c) => c.props('inputId') === id)!
  }

  it('abre com o restante mais os encargos sugeridos e o sugerido como teto', async () => {
    const g = await aberta()

    expect(g.find('h2').text()).toBe('Baixar a parcela 1 de 3')
    expect(g.text()).toContain('2 dias de atraso')
    expect(campo(g, 'rc-valor').props('modelValue')).toBe(103.5)
    expect(campo(g, 'rc-juros').props('modelValue')).toBe(1.5)
    expect(campo(g, 'rc-multa').props('modelValue')).toBe(2)
    expect(campo(g, 'rc-juros').props('max')).toBe(1.5)
    expect(campo(g, 'rc-multa').props('max')).toBe(2)
  })

  it('quem gere o financeiro não tem teto nos encargos', async () => {
    permissoes.lista = new Set(['financeiro.gerir'])
    const g = await aberta()

    expect(campo(g, 'rc-juros').props('max') ?? null).toBeNull()
  })

  it('baixa pela rota da parcela, com juros e multa no corpo', async () => {
    servico.baixarParcela.mockResolvedValue({
      ...registro({ valorCentavos: 10350, trocoCentavos: 0 }),
      comanda: null,
    })
    const g = await aberta()

    await g.find('form').trigger('submit')
    await flushPromises()

    expect(servico.receberNaConta).not.toHaveBeenCalled()
    const [id, corpo] = servico.baixarParcela.mock.calls[0]!
    expect(id).toBe('pa1')
    expect(corpo).toMatchObject({ valorCentavos: 10350, jurosCentavos: 150, multaCentavos: 200 })
    expect(g.text()).toContain('Parcela paga')
  })

  it('encargos acima do sugerido: a recusa diz até quanto vai cada um', async () => {
    servico.baixarParcela.mockRejectedValue(
      new ApiError('Seu papel não permite.', 403, undefined, 'ENCARGOS_ACIMA_DO_CALCULADO', {
        codigo: 'SEM_PERMISSAO',
        detalhes: { jurosMaxCentavos: 150, multaMaxCentavos: 200 },
      }),
    )
    const g = await aberta()

    await g.find('form').trigger('submit')
    await flushPromises()

    expect(g.text()).toContain('Seu papel não permite.')
    expect(g.text()).toMatch(/Juros até R\$\s1,50 e multa até R\$\s2,00\./)
  })
})

describe('adiantamento do cliente (PJ-316WWE)', () => {
  async function aberta() {
    const g = mount(ReceberGaveta, {
      props: { visible: true, adiantamento: { clienteId: 'cli1', clienteNome: 'Gustavo' } },
      global: {
        plugins: [i18n, PrimeVue, ToastService],
        stubs: {
          CadastroGaveta: {
            props: ['titulo'],
            template: '<div><h2>{{ titulo }}</h2><slot /><slot name="pe" /></div>',
          },
          RouterLink: { template: '<a><slot /></a>' },
        },
      },
    })
    montados.push(g)
    await flushPromises()
    return g
  }

  it('abre sem valor, sem crédito do cliente nem convênio, com o nome no título', async () => {
    const g = await aberta()

    expect(g.find('h2').text()).toBe('Adiantamento de Gustavo')
    const formas = g.findAll('.rc__formas [role="radio"], .rc__formas button').map((b) => b.text())
    expect(formas.join(' ')).not.toContain('Crédito do cliente')
    expect(formas.join(' ')).not.toContain('Convênio')
    expect(g.find('.rc__falta').exists()).toBe(false)
  })

  it('registra pela rota do adiantamento e diz que virou crédito', async () => {
    servico.registrarAdiantamento.mockResolvedValue({
      ...registro({ forma: 'DINHEIRO', valorCentavos: 10000, trocoCentavos: 0 }),
      comanda: null,
    })
    const g = await aberta()

    await digitar(g, '#rc-valor', '100')
    await g.find('form').trigger('submit')
    await flushPromises()

    expect(servico.receberNaConta).not.toHaveBeenCalled()
    const [clienteId, corpo] = servico.registrarAdiantamento.mock.calls[0]!
    expect(clienteId).toBe('cli1')
    expect(corpo).toMatchObject({ forma: 'DINHEIRO', valorCentavos: 10000 })
    expect(g.text()).toContain('Adiantamento registrado')
  })
})
