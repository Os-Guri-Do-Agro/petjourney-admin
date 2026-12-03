/**
 * Pagar a parcela e estornar (PJ-DBB4R0): o total que sai (valor + juros + multa − desconto) antes
 * de confirmar e como conferência; a gaveta do caixa prende o dia em hoje e a forma em dinheiro; o
 * cofre sem saldo diz quanto tem; a data recusada diz por quê; na conta, "Pagar" na aberta e
 * "Estornar pagamento" na paga, com o motivo de pelo menos 10 letras.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { ContaAPagar, ParcelaAPagar } from '@/service/parceiro/financeiro-a-pagar-service'
import type { ContaFinanceira } from '@/service/parceiro/financeiro-service'

import ContaAPagarGaveta from '../ContaAPagarGaveta.vue'
import PagarParcela from '../PagarParcela.vue'

type APagar = typeof import('@/service/parceiro/financeiro-a-pagar-service')
type Nucleo = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({
  pagarParcelaAPagar: vi.fn<APagar['pagarParcelaAPagar']>(),
  estornarPagamentoAPagar: vi.fn<APagar['estornarPagamentoAPagar']>(),
  obterContaAPagar: vi.fn<APagar['obterContaAPagar']>(),
}))
const nucleo = vi.hoisted(() => ({
  listarContasFinanceiras: vi.fn<Nucleo['listarContasFinanceiras']>(),
}))

vi.mock('@/service/parceiro/financeiro-a-pagar-service', async (importOriginal) => ({
  ...(await importOriginal<APagar>()),
  ...servico,
}))
vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Nucleo>()),
  ...nucleo,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  RouterLink: { props: ['to'], template: '<a :data-para="to"><slot /></a>' },
}))

i18n.global.locale.value = 'pt'

const CONTAS: ContaFinanceira[] = [
  {
    id: 'gav',
    nome: 'Caixa',
    tipo: 'CAIXA',
    banco: null,
    agencia: null,
    numero: null,
    padrao: true,
    ativa: true,
    saldoCentavos: 74000,
  },
  {
    id: 'cof',
    nome: 'Cofre',
    tipo: 'COFRE',
    banco: null,
    agencia: null,
    numero: null,
    padrao: true,
    ativa: true,
    saldoCentavos: 10000,
  },
  {
    id: 'ban',
    nome: 'Conta bancária',
    tipo: 'BANCO',
    banco: '260',
    agencia: null,
    numero: null,
    padrao: true,
    ativa: true,
    saldoCentavos: 135000,
  },
]

function parcela(extra: Partial<ParcelaAPagar> = {}): ParcelaAPagar {
  return {
    id: 'pa1',
    contaId: 'c1',
    numero: 1,
    deTotal: 3,
    valorCentavos: 33333,
    vencimento: '2026-12-10',
    status: 'ABERTA',
    situacao: 'ABERTA',
    diasDeAtraso: 0,
    venceEmDiaUtil: true,
    proximoDiaUtil: '2026-12-10',
    linhaDigitavel: null,
    pixCopiaECola: null,
    pagamento: null,
    motivoCancelamento: null,
    versao: 0,
    ...extra,
  }
}

function conta(parcelas: ParcelaAPagar[] = [parcela()]): ContaAPagar {
  return {
    id: 'c1',
    descricao: 'Material cirúrgico',
    competencia: '2026-12-01',
    valorTotalCentavos: 100000,
    pagoCentavos: 0,
    emAbertoCentavos: 100000,
    situacao: 'ABERTA',
    numeroDocumento: null,
    observacao: null,
    fornecedor: null,
    categoria: { id: 'cat1', nome: 'Material de limpeza', grupo: 'DESPESA_VARIAVEL' },
    recorrenciaId: null,
    canceladaEm: null,
    canceladaPorId: null,
    motivoCancelamento: null,
    parcelas,
    anexos: [],
    criadoPorId: 'u1',
    criadoEm: '2026-12-03T05:00:00.000Z',
    versao: 1,
  }
}

const global = {
  plugins: [i18n, PrimeVue, ToastService],
  stubs: {
    CadastroGaveta: {
      props: ['titulo'],
      template: '<div><h2>{{ titulo }}</h2><slot /><slot name="pe" /></div>',
    },
  },
}
const montados: VueWrapper[] = []

type Interno = {
  contaId: string | null
  juros: number | null
  multa: number | null
  desconto: number | null
  dia: Date
  forma: string
  confirmar: () => Promise<void>
}

async function formulario() {
  const wrapper = mount(PagarParcela, {
    props: { conta: conta(), parcela: parcela(), hoje: '2026-12-03' },
    global,
  })
  montados.push(wrapper)
  await flushPromises()
  return { wrapper, vm: wrapper.vm as unknown as Interno }
}

beforeEach(() => {
  for (const f of [...Object.values(servico), ...Object.values(nucleo)]) f.mockReset()
  nucleo.listarContasFinanceiras.mockResolvedValue(CONTAS)
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
})

describe('Pagar a parcela', () => {
  it('começa no banco padrão e mostra o total que sai antes de confirmar', async () => {
    servico.pagarParcelaAPagar.mockResolvedValue(conta())
    const { wrapper, vm } = await formulario()

    expect(vm.contaId).toBe('ban')
    vm.juros = 1.2
    vm.multa = 2
    await flushPromises()
    const total = wrapper.find('[data-total-que-sai]').text().replace(/\s+/g, ' ')
    expect(total).toMatch(/R\$\s336,53/)
    expect(total).toContain('+ R$ 1,20 de juros')

    await vm.confirmar()
    expect(servico.pagarParcelaAPagar).toHaveBeenCalledWith(
      'c1',
      'pa1',
      {
        contaFinanceiraId: 'ban',
        dia: '2026-12-03',
        forma: 'TRANSFERENCIA',
        jurosCentavos: 120,
        multaCentavos: 200,
        descontoCentavos: 0,
        valorPagoCentavos: 33653,
      },
      { parceiroId: 'p1' },
    )
    expect(wrapper.emitted('paga')).toHaveLength(1)
  })

  it('a gaveta do caixa prende o dia em hoje e a forma em dinheiro', async () => {
    const { wrapper, vm } = await formulario()

    vm.dia = new Date(2026, 11, 1)
    vm.contaId = 'gav'
    await flushPromises()

    expect(vm.forma).toBe('DINHEIRO')
    expect(vm.dia.getDate()).toBe(3)
    expect(wrapper.text()).toContain('Pela gaveta, o pagamento é sempre de hoje.')
  })

  it('o cofre sem saldo: a frase da API e quanto ele tem', async () => {
    servico.pagarParcelaAPagar.mockRejectedValue(
      new ApiError('A conta escolhida não tem saldo para esta saída.', 409, undefined, undefined, {
        codigo: 'CONTA_FINANCEIRA_SEM_SALDO',
        detalhes: { saldoCentavos: 10000 },
      }),
    )
    const { wrapper, vm } = await formulario()

    vm.contaId = 'cof'
    await flushPromises()
    await vm.confirmar()
    await flushPromises()

    expect(wrapper.text()).toContain('A conta escolhida não tem saldo para esta saída.')
    expect(wrapper.find('[data-motivo]').text()).toMatch(/Saldo de Cofre: R\$\s100,00\./)
  })

  it('a gaveta com o caixa fechado oferece abrir o caixa', async () => {
    servico.pagarParcelaAPagar.mockRejectedValue(
      new ApiError('O seu caixa não está aberto.', 409, undefined, undefined, {
        codigo: 'CAIXA_NAO_ABERTO',
      }),
    )
    const { wrapper, vm } = await formulario()

    vm.contaId = 'gav'
    await flushPromises()
    await vm.confirmar()
    await flushPromises()

    expect(wrapper.text()).toContain('Abrir o caixa')
  })

  it('a data recusada diz por quê', async () => {
    servico.pagarParcelaAPagar.mockRejectedValue(
      new ApiError('A data não vale.', 400, undefined, 'CAIXA_SO_HOJE', {
        codigo: 'LANCAMENTO_DATA_INVALIDA',
      }),
    )
    const { wrapper, vm } = await formulario()

    await vm.confirmar()
    await flushPromises()

    expect(wrapper.find('[data-motivo]').text()).toBe(
      'Pela gaveta do caixa, só o pagamento de hoje.',
    )
  })

  it('o desconto maior que a parcela não manda', async () => {
    const { wrapper, vm } = await formulario()

    vm.desconto = 400
    await flushPromises()
    await vm.confirmar()

    expect(servico.pagarParcelaAPagar).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('O desconto não pode passar do valor da parcela.')
  })
})

describe('Pagar e estornar na conta', () => {
  async function gaveta(parcelas: ParcelaAPagar[]) {
    servico.obterContaAPagar.mockResolvedValue(conta(parcelas))
    const wrapper = mount(ContaAPagarGaveta, {
      props: { visible: false, contaId: 'c1', categorias: [], podeGerir: true, hoje: '2026-12-03' },
      global,
    })
    montados.push(wrapper)
    await wrapper.setProps({ visible: true })
    await flushPromises()
    return wrapper
  }

  const PAGA = parcela({
    situacao: 'PAGA',
    status: 'LIQUIDADA',
    pagamento: {
      lancamentoId: 'l1',
      dia: '2026-12-03',
      valorPagoCentavos: 33653,
      jurosCentavos: 120,
      multaCentavos: 200,
      descontoCentavos: 0,
      contaFinanceiraId: 'ban',
      forma: 'TRANSFERENCIA',
      pagaEm: '2026-12-03T05:00:00.000Z',
      pagaPorId: 'u1',
    },
  })

  it('"Pagar" na aberta abre o formulário com o total no botão', async () => {
    const wrapper = await gaveta([parcela()])

    expect(wrapper.find('[data-parcela="1"] [data-estornar-pagamento]').exists()).toBe(false)
    await wrapper.find('[data-parcela="1"] [data-pagar-parcela]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-pagar-parcela]').exists()).toBe(true)
    expect(wrapper.find('[data-confirmar-pagamento]').text()).toMatch(/Pagar R\$\s333,33/)
  })

  it('a paga não oferece pagar; o estorno pede o motivo de 10 letras', async () => {
    servico.estornarPagamentoAPagar.mockResolvedValue(conta([parcela()]))
    const wrapper = await gaveta([PAGA])

    expect(wrapper.find('[data-parcela="1"] [data-pagar-parcela]').exists()).toBe(false)
    expect(wrapper.find('[data-parcela="1"]').text()).toMatch(/Paga em 03\/12\/2026: R\$\s336,53/)
    await wrapper.find('[data-estornar-pagamento]').trigger('click')
    await wrapper.find('#cap-motivo-estorno').setValue('Errado')
    await wrapper.find('[data-confirmar-estorno]').trigger('click')
    await flushPromises()
    expect(servico.estornarPagamentoAPagar).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('pelo menos 10 letras')

    await wrapper.find('#cap-motivo-estorno').setValue('Pago na conta errada')
    await wrapper.find('[data-confirmar-estorno]').trigger('click')
    await flushPromises()

    expect(servico.estornarPagamentoAPagar).toHaveBeenCalledWith('l1', 'Pago na conta errada', {
      parceiroId: 'p1',
    })
    expect(wrapper.find('[data-parcela="1"] [data-pagar-parcela]').exists()).toBe(true)
  })
})
