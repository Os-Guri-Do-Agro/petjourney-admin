/**
 * A conta do cliente (PJ-R0S6GP): a lista diz venda de balcão e "Cliente removido"; a conta mostra
 * os itens e os valores, muda a quantidade na linha (depois da pausa), tira item com confirmação e
 * fica só leitura quando fechada; "Lançar itens" manda o item da tabela com a quantidade e o animal.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import type {
  ContaDoCliente as Conta,
  ContaNaLista,
  ItemDaConta,
  ItemDePreco,
} from '@/service/parceiro/financeiro-service'

import ContaDoCliente from '../ContaDoCliente.vue'
import ContasDoCaixa from '../ContasDoCaixa.vue'
import LancarItensGaveta from '../LancarItensGaveta.vue'

type Servico = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({
  listarContas: vi.fn<Servico['listarContas']>(),
  obterConta: vi.fn<Servico['obterConta']>(),
  editarItemDaConta: vi.fn<Servico['editarItemDaConta']>(),
  tirarItemDaConta: vi.fn<Servico['tirarItemDaConta']>(),
  lancarItens: vi.fn<Servico['lancarItens']>(),
  listarPrecos: vi.fn<Servico['listarPrecos']>(),
  baixarReciboDaConta: vi.fn<Servico['baixarReciboDaConta']>(),
  baixarReciboDoPagamento: vi.fn<Servico['baixarReciboDoPagamento']>(),
}))

vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
const permissoes = vi.hoisted(() => ({ lista: new Set<string>() }))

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
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRouter: () => ({ push: vi.fn<(caminho: string) => void>() }),
  RouterLink: { props: ['to'], template: '<a><slot /></a>' },
}))

i18n.global.locale.value = 'pt'

function naLista(extra: Partial<ContaNaLista>): ContaNaLista {
  return {
    id: 'c1',
    numero: 1,
    status: 'ABERTA',
    origem: 'PDV',
    origemId: null,
    clienteId: 'cli1',
    subtotalCentavos: 16000,
    descontoCentavos: 0,
    totalCentavos: 16000,
    recebidoCentavos: 0,
    saldoCentavos: 16000,
    versao: 1,
    clienteNome: 'Marina',
    abertaEm: '2026-12-02T13:00:00.000Z',
    fechadaEm: null,
    ...extra,
  }
}

function item(extra: Partial<ItemDaConta>): ItemDaConta {
  return {
    id: 'i1',
    itemCobravelId: 'p1',
    tipo: 'SERVICO',
    descricao: 'Consulta clínica',
    quantidade: 1,
    precoUnitarioCentavos: 16000,
    descontoCentavos: 0,
    totalCentavos: 16000,
    pacienteId: 'pac1',
    pacienteNome: 'Bolota',
    profissionalId: null,
    profissionalNome: null,
    adicionadoEm: '2026-12-02T13:00:00.000Z',
    ...extra,
  }
}

function conta(extra: Partial<Conta> = {}): Conta {
  return {
    ...naLista({}),
    pacientes: [{ id: 'pac1', nome: 'Bolota' }],
    profissionalId: null,
    observacao: null,
    descontoMotivo: null,
    competencia: null,
    canceladaEm: null,
    motivoCancelamento: null,
    itens: [
      item({}),
      item({
        id: 'i2',
        tipo: 'VACINA',
        descricao: 'Vacina V10',
        quantidade: 2,
        precoUnitarioCentavos: 9000,
        totalCentavos: 18000,
      }),
    ],
    recebimentos: [],
    parcelas: [],
    subtotalCentavos: 34000,
    totalCentavos: 34000,
    saldoCentavos: 34000,
    ...extra,
  } as Conta
}

const montados: VueWrapper[] = []
const global = {
  plugins: [i18n, PrimeVue, ToastService],
  stubs: {
    UiPagina: {
      props: ['titulo', 'resumo'],
      template:
        '<div><h1>{{ titulo }}</h1><p class="resumo">{{ resumo }}</p><slot name="acoes" /><slot /></div>',
    },
    UiVazioIlustrado: {
      props: ['titulo'],
      template: '<p class="vazio">{{ titulo }}<slot name="acao" /></p>',
    },
    NovaContaGaveta: true,
    PixAguardando: true,
    LancarItensGaveta: true,
    ReceberGaveta: true,
    FecharContaGaveta: true,
    DescontoGaveta: true,
    EstornoGaveta: true,
    CancelarContaGaveta: true,
    MandarReciboGaveta: true,
    CobrarPixGaveta: true,
    ItemDaContaGaveta: true,
    ConfirmActionDialog: {
      props: ['visible'],
      emits: ['confirm'],
      template: '<button v-if="visible" class="confirmar" @click="$emit(\'confirm\')">ok</button>',
    },
    CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' },
  },
}

beforeEach(() => {
  permissoes.lista = new Set()
  for (const funcao of Object.values(servico)) funcao.mockReset()
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('rede desligada no teste'))),
  )
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('lista de contas', () => {
  it('diz venda de balcão, cliente removido e o que falta', async () => {
    servico.listarContas.mockResolvedValue({
      de: '2026-11-02',
      ate: '2026-12-02',
      proximoCursor: null,
      itens: [
        naLista({ id: 'a', numero: 3, clienteId: null, clienteNome: null }),
        naLista({ id: 'b', numero: 6, clienteNome: null }),
        naLista({ id: 'c', numero: 7, saldoCentavos: 0, recebidoCentavos: 16000 }),
      ],
    })

    const tela = mount(ContasDoCaixa, { global })
    montados.push(tela)
    await flushPromises()

    const texto = tela.text()
    expect(servico.listarContas).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'ABERTA' }),
      { parceiroId: 'p1' },
    )
    expect(texto).toContain('Conta nº 3 · Venda de balcão')
    expect(texto).toContain('Conta nº 6 · Cliente removido')
    expect(texto).toMatch(/Falta R\$\s160,00/)
    expect(texto).toContain('Paga')
  })
})

describe('a conta', () => {
  it('mostra os itens, o total e o que falta, e muda a quantidade depois da pausa', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    servico.obterConta.mockResolvedValue(conta())
    servico.editarItemDaConta.mockResolvedValue({
      ...naLista({}),
      totalCentavos: 25000,
      saldoCentavos: 25000,
    })

    const tela = mount(ContaDoCliente, { props: { id: 'c1' }, global })
    montados.push(tela)
    await flushPromises()

    expect(tela.find('h1').text()).toBe('Conta nº 1')
    expect(tela.text()).toContain('Vacina V10')
    expect(tela.text()).toMatch(/R\$\s340,00/)

    const mais = tela.findAll('.ct__item')[1]!.find('.p-inputnumber-decrement-button')
    await mais.trigger('mousedown')
    await mais.trigger('mouseup')
    await vi.advanceTimersByTimeAsync(700)
    await flushPromises()

    expect(servico.editarItemDaConta).toHaveBeenCalledWith(
      'c1',
      'i2',
      { quantidade: 1 },
      { parceiroId: 'p1' },
    )
  })

  it('tirar pede confirmação e manda o DELETE', async () => {
    servico.obterConta.mockResolvedValue(conta())
    servico.tirarItemDaConta.mockResolvedValue(naLista({}))

    const tela = mount(ContaDoCliente, { props: { id: 'c1' }, global })
    montados.push(tela)
    await flushPromises()

    const tirar = tela
      .findAll('button')
      .find((b) => b.attributes('aria-label')?.startsWith('Tirar Vacina V10'))
    await tirar!.trigger('click')
    await tela.find('.confirmar').trigger('click')
    await flushPromises()

    expect(servico.tirarItemDaConta).toHaveBeenCalledWith('c1', 'i2', { parceiroId: 'p1' })
  })

  it('fechada, a conta é só leitura: sem quantidade, sem editar nem tirar', async () => {
    servico.obterConta.mockResolvedValue(conta({ status: 'FECHADA' }))

    const tela = mount(ContaDoCliente, { props: { id: 'c1' }, global })
    montados.push(tela)
    await flushPromises()

    expect(tela.find('.p-inputnumber').exists()).toBe(false)
    expect(tela.text()).toContain('× 2')
    expect(tela.findAll('button').map((b) => b.text())).not.toContain('Lançar itens')
  })
})

describe('lançar itens', () => {
  it('manda o item da tabela com a quantidade e o animal da conta', async () => {
    const v10: ItemDePreco = {
      id: 'v10',
      tipo: 'VACINA',
      nome: 'Vacina V10',
      codigo: 'VAC-V10',
      unidade: 'UN',
      precoCentavos: 9000,
      precoLivre: false,
      categoriaId: null,
      codigoServicoFiscal: null,
      itemListaServico: null,
      ncm: null,
      ativo: true,
    }
    servico.listarPrecos.mockResolvedValue({ itens: [v10], temMais: false, doHotel: [] })
    servico.lancarItens.mockResolvedValue(naLista({}))

    const g = mount(LancarItensGaveta, { props: { visible: false, conta: conta() }, global })
    montados.push(g)
    await g.setProps({ visible: true })
    await flushPromises()

    await g.find('.li__resultado').trigger('click')
    await g.find('.li__resultado').trigger('click')
    await g.find('form').trigger('submit')
    await flushPromises()

    expect(servico.lancarItens).toHaveBeenCalledWith(
      'c1',
      [{ itemCobravelId: 'v10', quantidade: 2, pacienteId: 'pac1' }],
      { parceiroId: 'p1' },
    )
  })
})

describe('editar item', () => {
  it('montada já aberta, a gaveta vem com o item e manda só o desconto', async () => {
    servico.editarItemDaConta.mockResolvedValue(naLista({}))
    const { default: ItemDaContaGaveta } = await import('../ItemDaContaGaveta.vue')
    const g = mount(ItemDaContaGaveta, {
      props: { visible: true, conta: conta(), item: item({ quantidade: 4, totalCentavos: 64000 }) },
      global,
    })
    montados.push(g)
    await flushPromises()

    expect((g.find('#ic-quantidade').element as HTMLInputElement).value).toBe('4')

    const desconto = g.find('#ic-desconto')
    await desconto.setValue('10')
    await desconto.trigger('blur')
    await g.find('form').trigger('submit')
    await flushPromises()

    expect(servico.editarItemDaConta).toHaveBeenCalledWith(
      'c1',
      'i1',
      { descontoCentavos: 1000 },
      { parceiroId: 'p1' },
    )
  })
})

describe('estornar pagamento (PJ-MGEYFI)', () => {
  const pagamentos = [
    {
      id: 'r1',
      forma: 'PIX',
      valorCentavos: 3000,
      trocoCentavos: 0,
      parcelas: 1,
      bandeira: null,
      comandaId: 'c1',
      parcelaAReceberId: null,
      estornoDeId: null,
      estornado: true,
      competencia: '2026-12-02',
      registradoEm: '2026-12-02T12:00:00Z',
    },
    {
      id: 'r2',
      forma: 'PIX',
      valorCentavos: -3000,
      trocoCentavos: 0,
      parcelas: 1,
      bandeira: null,
      comandaId: 'c1',
      parcelaAReceberId: null,
      estornoDeId: 'r1',
      estornado: false,
      competencia: '2026-12-02',
      registradoEm: '2026-12-02T12:05:00Z',
    },
    {
      id: 'r3',
      forma: 'PIX',
      valorCentavos: 2000,
      trocoCentavos: 0,
      parcelas: 1,
      bandeira: null,
      comandaId: 'c1',
      parcelaAReceberId: null,
      estornoDeId: null,
      estornado: false,
      competencia: '2026-12-02',
      registradoEm: '2026-12-02T12:10:00Z',
    },
  ] as Conta['recebimentos']

  it('quem gere o financeiro vê "Estornar" só no pagamento que ainda vale', async () => {
    permissoes.lista = new Set(['financeiro.gerir'])
    servico.obterConta.mockResolvedValue(conta({ recebimentos: pagamentos }))

    const tela = mount(ContaDoCliente, { props: { id: 'c1' }, global })
    montados.push(tela)
    await flushPromises()

    expect(tela.findAll('[data-estornar]')).toHaveLength(1)
    const linhas = tela.findAll('.ct__pagamento')
    expect(linhas[0]!.classes()).toContain('ct__pagamento--estornado')
    expect(linhas[0]!.text()).toContain('Estornado')
    expect(linhas[1]!.text()).toContain('Estorno (Pix)')
    expect(linhas[1]!.classes()).not.toContain('ct__pagamento--estornado')
  })

  it('a recepção (sem financeiro.gerir) não vê "Estornar"', async () => {
    servico.obterConta.mockResolvedValue(conta({ recebimentos: pagamentos }))

    const tela = mount(ContaDoCliente, { props: { id: 'c1' }, global })
    montados.push(tela)
    await flushPromises()

    expect(tela.findAll('[data-estornar]')).toHaveLength(0)
    expect(tela.text()).toContain('Pagamentos')
  })
})

describe('cancelar a conta (PJ-U19V0Y)', () => {
  async function montarCom(extra: Partial<Conta>) {
    servico.obterConta.mockResolvedValue(conta(extra))
    const tela = mount(ContaDoCliente, { props: { id: 'c1' }, global })
    montados.push(tela)
    await flushPromises()
    return tela
  }

  it('a aberta tem "Cancelar a conta" para quem opera o caixa', async () => {
    const tela = await montarCom({})

    expect(tela.find('[data-cancelar-conta]').exists()).toBe(true)
  })

  it('a fechada só mostra o botão para quem gere o financeiro', async () => {
    expect((await montarCom({ status: 'FECHADA' })).find('[data-cancelar-conta]').exists()).toBe(
      false,
    )

    permissoes.lista = new Set(['financeiro.gerir'])
    expect((await montarCom({ status: 'FECHADA' })).find('[data-cancelar-conta]').exists()).toBe(
      true,
    )
  })

  it('a cancelada não tem o botão nem "falta receber", e diz quando cancelou', async () => {
    permissoes.lista = new Set(['financeiro.gerir'])
    const tela = await montarCom({
      status: 'CANCELADA',
      canceladaEm: '2026-12-02T23:00:00Z',
      motivoCancelamento: 'Conta aberta por engano',
    })

    expect(tela.find('[data-cancelar-conta]').exists()).toBe(false)
    expect(tela.text()).not.toContain('Falta receber')
    expect(tela.text()).toContain('cancelada em')
    expect(tela.text()).toContain('Conta aberta por engano')
  })
})

describe('recibo (PJ-SZUKG4)', () => {
  it('a conta tem "Recibo"; cada pagamento também, menos a linha do estorno', async () => {
    servico.obterConta.mockResolvedValue(
      conta({
        recebimentos: [
          {
            id: 'r1',
            forma: 'PIX',
            valorCentavos: 3000,
            trocoCentavos: 0,
            parcelas: 1,
            bandeira: null,
            comandaId: 'c1',
            parcelaAReceberId: null,
            estornoDeId: null,
            estornado: true,
            competencia: '2026-12-02',
            registradoEm: '2026-12-02T12:00:00Z',
          },
          {
            id: 'r2',
            forma: 'PIX',
            valorCentavos: -3000,
            trocoCentavos: 0,
            parcelas: 1,
            bandeira: null,
            comandaId: 'c1',
            parcelaAReceberId: null,
            estornoDeId: 'r1',
            estornado: false,
            competencia: '2026-12-02',
            registradoEm: '2026-12-02T12:05:00Z',
          },
        ] as Conta['recebimentos'],
      }),
    )

    const tela = mount(ContaDoCliente, { props: { id: 'c1' }, global })
    montados.push(tela)
    await flushPromises()

    expect(tela.find('[data-recibo-conta]').exists()).toBe(true)
    expect(tela.findAll('[data-recibo-pagamento]')).toHaveLength(1)
  })

  it('o recibo abre o PDF baixado com o token numa aba nova', async () => {
    servico.obterConta.mockResolvedValue(conta())
    servico.baixarReciboDaConta.mockResolvedValue(new Blob(['%PDF'], { type: 'application/pdf' }))
    const aba = { location: { href: '' }, close: vi.fn<() => void>() }
    vi.spyOn(window, 'open').mockReturnValue(aba as unknown as Window)
    const criar = vi.fn<(b: Blob) => string>(() => 'blob:recibo')
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: criar, revokeObjectURL: vi.fn<() => void>() }),
    )

    const tela = mount(ContaDoCliente, { props: { id: 'c1' }, global })
    montados.push(tela)
    await flushPromises()

    await tela.find('[data-recibo-conta]').trigger('click')
    await flushPromises()

    expect(servico.baixarReciboDaConta).toHaveBeenCalledWith('c1', { parceiroId: 'p1' })
    expect(criar).toHaveBeenCalled()
    expect(aba.location.href).toBe('blob:recibo')
  })
})
