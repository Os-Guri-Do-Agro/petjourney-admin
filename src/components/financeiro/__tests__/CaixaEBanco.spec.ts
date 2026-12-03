/**
 * Financeiro › Caixa e banco (PJ-4ZN63A, PJ-Y3MAIU): as contas da clínica com o saldo até o dia
 * (`/saldos`) e o total; o banco sem lançamento ganha "Informar saldo inicial"; escolher outro dia
 * relê os saldos; "Nova conta" só para quem gere; a gaveta manda o código COMPE do banco; o extrato
 * mostra o saldo anterior e o saldo depois de cada linha, e "Estornar" só no ajuste feito aqui; o
 * saldo inicial vai sem categoria. PJ-3BCTOP: "Ajustar saldo" no banco e no cofre (nunca na gaveta),
 * o mesmo formulário lança a diferença do extrato (entrou ou saiu, categoria opcional) e mostra como
 * fica o saldo de hoje.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import InputNumber from 'primevue/inputnumber'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { ContaFinanceira } from '@/service/parceiro/financeiro-service'
import type { LinhaDoExtrato } from '@/service/parceiro/financeiro-tesouraria-service'

import CaixaEBanco from '../CaixaEBanco.vue'
import AjusteDeSaldoGaveta from '../AjusteDeSaldoGaveta.vue'
import ContaFinanceiraGaveta from '../ContaFinanceiraGaveta.vue'
import EstornarAjusteGaveta from '../EstornarAjusteGaveta.vue'
import ExtratoDoLivro from '../ExtratoDoLivro.vue'
import TransferenciaGaveta from '../TransferenciaGaveta.vue'

type Servico = typeof import('@/service/parceiro/financeiro-service')
type Tesouraria = typeof import('@/service/parceiro/financeiro-tesouraria-service')

const servico = vi.hoisted(() => ({
  listarContasFinanceiras: vi.fn<Servico['listarContasFinanceiras']>(),
  criarContaFinanceira: vi.fn<Servico['criarContaFinanceira']>(),
  listarCategorias: vi.fn<Servico['listarCategorias']>(),
}))
const tesouraria = vi.hoisted(() => ({
  obterSaldos: vi.fn<Tesouraria['obterSaldos']>(),
  listarExtrato: vi.fn<Tesouraria['listarExtrato']>(),
  lancarAjuste: vi.fn<Tesouraria['lancarAjuste']>(),
  estornarAjuste: vi.fn<Tesouraria['estornarAjuste']>(),
  transferir: vi.fn<Tesouraria['transferir']>(),
  estornarTransferencia: vi.fn<Tesouraria['estornarTransferencia']>(),
}))
const permissoes = vi.hoisted(() => ({ lista: new Set<string>() }))

vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/service/parceiro/financeiro-tesouraria-service', async (importOriginal) => ({
  ...(await importOriginal<Tesouraria>()),
  ...tesouraria,
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    parceiroQuery: () => ({ parceiroId: 'p1' }),
    store: { temPermissao: (p: string) => permissoes.lista.has(p) },
  }),
}))

i18n.global.locale.value = 'pt'

function conta(extra: Partial<ContaFinanceira>): ContaFinanceira {
  return {
    id: 'c1',
    nome: 'Caixa',
    tipo: 'CAIXA',
    banco: null,
    agencia: null,
    numero: null,
    padrao: true,
    ativa: true,
    ...extra,
  } as ContaFinanceira
}

const montados: VueWrapper[] = []

async function montar() {
  const wrapper = mount(CaixaEBanco, {
    global: {
      plugins: [i18n, PrimeVue, ToastService],
      stubs: {
        UiPagina: { template: '<div><slot name="acoes" /><slot /></div>' },
        ContaFinanceiraGaveta: true,
        BotaoDaConfiguracao: true,
        ExtratoDoLivro: true,
        AjusteDeSaldoGaveta: true,
        TransferenciaGaveta: true,
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  for (const funcao of [...Object.values(servico), ...Object.values(tesouraria)]) funcao.mockReset()
  tesouraria.listarExtrato.mockResolvedValue({
    de: '2026-11-03',
    ate: '2026-12-03',
    saldoAnteriorCentavos: 0,
    itens: [],
    proximoCursor: null,
  })
  permissoes.lista = new Set(['caixa.operar', 'financeiro.ler', 'financeiro.gerir'])
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('rede desligada no teste'))),
  )
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
  vi.unstubAllGlobals()
})

function saldos(ate: string, valores: Record<string, number>) {
  return {
    ate,
    contas: Object.entries(valores).map(([contaId, saldoCentavos]) => ({
      contaId,
      nome: contaId,
      tipo: 'BANCO' as const,
      ativa: true,
      saldoCentavos,
    })),
    totalCentavos: Object.values(valores).reduce((a, b) => a + b, 0),
  }
}

const CONTAS = [
  conta({ id: 'b', nome: 'Conta bancária', tipo: 'BANCO', saldoCentavos: 135000 }),
  conta({ id: 'a', nome: 'Caixa', tipo: 'CAIXA', saldoCentavos: 0 }),
  conta({ id: 'c', nome: 'Cofre', tipo: 'COFRE', saldoCentavos: 10000 }),
  conta({ id: 'd', nome: 'Itaú PJ', tipo: 'BANCO', banco: '341', padrao: false, saldoCentavos: 0 }),
]

describe('saldos das contas', () => {
  it('lista a gaveta, o cofre e os bancos com o saldo do dia e o total', async () => {
    servico.listarContasFinanceiras.mockResolvedValue(CONTAS)
    tesouraria.obterSaldos.mockResolvedValue(
      saldos('2026-12-03', { a: 0, b: 135000, c: 10000, d: -500 }),
    )

    const tela = await montar()
    const nomes = tela.findAll('.ui-linha__titulo').map((n) => n.text())

    expect(tesouraria.obterSaldos).toHaveBeenCalledWith(null, { parceiroId: 'p1' })
    expect(nomes[0]).toContain('Caixa')
    expect(nomes[1]).toContain('Cofre')
    expect(tela.find('[data-conta="Conta bancária"] [data-saldo]').text()).toMatch(/R\$\s1\.350,00/)
    expect(tela.find('[data-total]').text()).toMatch(/R\$\s1\.445,00/)
    expect(tela.text()).toContain('341 · Itaú Unibanco')
    expect(tela.find('.cb__saldo--negativo').exists()).toBe(true)
    expect(tela.text()).toContain('ao fim de 03/12/2026')
    expect(tela.findAll('button').map((b) => b.text())).toContain('Nova conta')
  })

  it('o banco sem lançamento ganha "Informar saldo inicial"; a gaveta e o que tem saldo, não', async () => {
    servico.listarContasFinanceiras.mockResolvedValue(CONTAS)
    tesouraria.obterSaldos.mockResolvedValue(
      saldos('2026-12-03', { a: 0, b: 135000, c: 10000, d: 0 }),
    )

    const tela = await montar()

    expect(tesouraria.listarExtrato).toHaveBeenCalledTimes(1)
    expect(tesouraria.listarExtrato.mock.calls[0]![0]).toMatchObject({ contaId: 'd', limit: 1 })
    expect(tela.find('[data-conta="Itaú PJ"] [data-saldo-inicial]').exists()).toBe(true)
    expect(tela.find('[data-conta="Itaú PJ"] [data-ajustar-saldo]').exists()).toBe(false)
    expect(tela.find('[data-conta="Caixa"] [data-saldo-inicial]').exists()).toBe(false)
  })

  it('o banco e o cofre com lançamento ganham "Ajustar saldo"; a gaveta e a desativada, não', async () => {
    servico.listarContasFinanceiras.mockResolvedValue([
      ...CONTAS,
      conta({ id: 'e', nome: 'Banco antigo', tipo: 'BANCO', padrao: false, ativa: false }),
    ])
    tesouraria.obterSaldos.mockResolvedValue(
      saldos('2026-12-03', { a: 0, b: 135000, c: 10000, d: 0, e: 0 }),
    )
    const tela = await montar()

    expect(tela.find('[data-conta="Conta bancária"] [data-ajustar-saldo]').text()).toBe(
      'Ajustar saldo',
    )
    expect(tela.find('[data-conta="Cofre"] [data-ajustar-saldo]').exists()).toBe(true)
    expect(tela.find('[data-conta="Caixa"] [data-ajustar-saldo]').exists()).toBe(false)
    expect(tela.find('[data-conta="Banco antigo"] [data-ajustar-saldo]').exists()).toBe(false)

    await tela.find('[data-conta="Conta bancária"] [data-ajustar-saldo]').trigger('click')
    const gaveta = tela.findComponent(AjusteDeSaldoGaveta)
    expect(gaveta.props()).toMatchObject({
      visible: true,
      tipoInicial: 'DIFERENCA',
      saldoDeHoje: 135000,
      conta: expect.objectContaining({ id: 'b' }),
    })

    await tela.find('[data-conta="Itaú PJ"] [data-saldo-inicial]').trigger('click')
    expect(gaveta.props()).toMatchObject({ tipoInicial: 'INICIAL', saldoDeHoje: 0 })
  })

  it('outro dia em "até" relê os saldos daquele dia', async () => {
    servico.listarContasFinanceiras.mockResolvedValue(CONTAS)
    tesouraria.obterSaldos
      .mockResolvedValueOnce(saldos('2026-12-03', { b: 135000 }))
      .mockResolvedValueOnce(saldos('2026-12-01', { b: 0 }))
    const tela = await montar()

    ;(tela.vm as unknown as { ate: Date }).ate = new Date(2026, 11, 1)
    await flushPromises()

    expect(tesouraria.obterSaldos).toHaveBeenLastCalledWith('2026-12-01', { parceiroId: 'p1' })
    expect(tela.find('[data-total]').text()).toMatch(/R\$\s0,00/)
    expect(tela.find('[data-voltar-hoje]').exists()).toBe(true)
  })

  it('sem financeiro.gerir, sem "Nova conta" e sem o atalho do saldo inicial', async () => {
    permissoes.lista = new Set(['caixa.operar', 'financeiro.ler'])
    servico.listarContasFinanceiras.mockResolvedValue(CONTAS)
    tesouraria.obterSaldos.mockResolvedValue(saldos('2026-12-03', { d: 0 }))

    const tela = await montar()

    expect(tela.findAll('button').map((b) => b.text())).not.toContain('Nova conta')
    expect(tela.find('[data-saldo-inicial]').exists()).toBe(false)
    expect(tela.find('[data-ajustar-saldo]').exists()).toBe(false)
  })
})

function linha(extra: Partial<LinhaDoExtrato>): LinhaDoExtrato {
  return {
    id: 'l1',
    tipo: 'RECEBIMENTO',
    valorCentavos: 5000,
    forma: 'PIX',
    contaFinanceiraId: 'b',
    dia: '2026-12-02',
    categoriaId: null,
    categoriaNome: null,
    descricao: null,
    comandaNumero: 11,
    parcelaAPagarId: null,
    parTransferenciaId: null,
    estornoDeId: null,
    estornado: false,
    estornavelNaTesouraria: false,
    registradoPorId: 'u1',
    registradoEm: '2026-12-02T12:00:00.000Z',
    saldoAposCentavos: 5000,
    ...extra,
  }
}

describe('extrato', () => {
  async function extrato(podeGerir = true) {
    const wrapper = mount(ExtratoDoLivro, {
      props: { contas: CONTAS, hoje: '2026-12-03', podeGerir, conta: 'b' },
      global: { plugins: [i18n, PrimeVue, ToastService], stubs: { EstornarAjusteGaveta: true } },
    })
    montados.push(wrapper)
    await flushPromises()
    return wrapper
  }

  it('mostra o saldo anterior e o saldo depois de cada linha', async () => {
    tesouraria.listarExtrato.mockResolvedValue({
      de: '2026-11-03',
      ate: '2026-12-03',
      saldoAnteriorCentavos: 10000,
      itens: [
        linha({ id: 'l1', saldoAposCentavos: 15000 }),
        linha({
          id: 'l2',
          tipo: 'PAGAMENTO_DE_CONTA',
          valorCentavos: -3000,
          saldoAposCentavos: 12000,
          comandaNumero: null,
        }),
      ],
      proximoCursor: null,
    })
    const wrapper = await extrato()

    expect(tesouraria.listarExtrato).toHaveBeenCalledWith(
      { contaId: 'b', de: '2026-11-03', ate: '2026-12-03', cursor: null },
      { parceiroId: 'p1' },
    )
    expect(wrapper.find('[data-saldo-anterior]').text()).toMatch(
      /Saldo antes de 03\/11\/2026\s*R\$\s100,00/,
    )
    const linhas = wrapper.findAll('[data-lancamento]')
    expect(linhas[0]!.text()).toContain('Recebimento · conta nº 11')
    expect(linhas[0]!.text()).toMatch(/\+R\$\s50,00/)
    expect(linhas[1]!.text()).toMatch(/saldo R\$\s120,00/)
  })

  it('"Estornar" só no ajuste feito aqui, e não no estornado', async () => {
    tesouraria.listarExtrato.mockResolvedValue({
      de: '2026-11-03',
      ate: '2026-12-03',
      saldoAnteriorCentavos: 0,
      itens: [
        linha({ id: 'l1' }),
        linha({
          id: 'l2',
          tipo: 'AJUSTE',
          descricao: 'Saldo inicial',
          estornavelNaTesouraria: true,
        }),
        linha({
          id: 'l3',
          tipo: 'AJUSTE',
          descricao: 'Tarifa',
          estornavelNaTesouraria: true,
          estornado: true,
        }),
        linha({ id: 'l4', tipo: 'AJUSTE', descricao: 'Falta no fechamento do caixa' }),
      ],
      proximoCursor: null,
    })
    const wrapper = await extrato()

    const com = wrapper
      .findAll('[data-lancamento]')
      .filter((l) => l.find('[data-estornar-ajuste]').exists())
    expect(com).toHaveLength(1)
    expect(com[0]!.text()).toContain('Saldo inicial')
    expect(wrapper.find('.ext__linha--estornada').text()).toContain('Estornado')
  })

  it('sem financeiro.gerir, nenhum "Estornar"', async () => {
    tesouraria.listarExtrato.mockResolvedValue({
      de: '2026-11-03',
      ate: '2026-12-03',
      saldoAnteriorCentavos: 0,
      itens: [linha({ tipo: 'AJUSTE', estornavelNaTesouraria: true })],
      proximoCursor: null,
    })
    const wrapper = await extrato(false)

    expect(wrapper.find('[data-estornar-ajuste]').exists()).toBe(false)
  })

  it('"Carregar mais" pede pelo cursor com a mesma conta e o mesmo período', async () => {
    tesouraria.listarExtrato
      .mockResolvedValueOnce({
        de: '2026-11-03',
        ate: '2026-12-03',
        saldoAnteriorCentavos: 0,
        itens: [linha({})],
        proximoCursor: 'c2',
      })
      .mockResolvedValueOnce({
        de: '2026-11-03',
        ate: '2026-12-03',
        saldoAnteriorCentavos: 0,
        itens: [linha({ id: 'l9' })],
        proximoCursor: null,
      })
    const wrapper = await extrato()

    await wrapper.find('[data-carregar-mais]').trigger('click')
    await flushPromises()

    expect(tesouraria.listarExtrato).toHaveBeenLastCalledWith(
      { contaId: 'b', de: '2026-11-03', ate: '2026-12-03', cursor: 'c2' },
      { parceiroId: 'p1' },
    )
    expect(wrapper.findAll('[data-lancamento]')).toHaveLength(2)
  })
})

describe('o ajuste do saldo', () => {
  const CATEGORIAS = [
    { id: 'tar', nome: 'Tarifas bancárias', grupo: 'DESPESA_FIXA', ativa: true },
    { id: 'jur', nome: 'Rendimentos', grupo: 'RECEITA', ativa: true },
    { id: 'old', nome: 'Antiga', grupo: 'DESPESA_FIXA', ativa: false },
  ] as never[]

  async function gaveta(tipoInicial: 'INICIAL' | 'DIFERENCA', saldoDeHoje: number | null = 135000) {
    const g = mount(AjusteDeSaldoGaveta, {
      props: { visible: false, conta: CONTAS[0]!, hoje: '2026-12-03', tipoInicial, saldoDeHoje },
      global: {
        plugins: [i18n, PrimeVue, ToastService],
        stubs: {
          CadastroGaveta: {
            props: ['titulo'],
            template: '<div><h2>{{ titulo }}</h2><slot /><slot name="pe" /></div>',
          },
        },
      },
    })
    montados.push(g)
    await g.setProps({ visible: true })
    await flushPromises()
    return g
  }

  async function digitar(g: VueWrapper, reais: number) {
    g.findComponent(InputNumber).vm.$emit('update:modelValue', reais)
    await flushPromises()
  }

  async function lancar(g: VueWrapper) {
    await g.find('form').trigger('submit')
    await flushPromises()
  }

  beforeEach(() => {
    tesouraria.lancarAjuste.mockResolvedValue({} as never)
    servico.listarCategorias.mockResolvedValue(CATEGORIAS)
  })

  it('o saldo inicial vai sem categoria, com a descrição "Saldo inicial"', async () => {
    const g = await gaveta('INICIAL', 0)
    expect(g.find('h2').text()).toBe('Saldo inicial de Conta bancária')
    expect(g.find('[data-campo-descricao]').exists()).toBe(false)
    expect(servico.listarCategorias).not.toHaveBeenCalled()

    await digitar(g, 5000)
    expect(g.find('[data-saldo-depois]').text()).toMatch(/Saldo hoje\s*R\$\s0,00\s*R\$\s5\.000,00/)
    await lancar(g)

    expect(tesouraria.lancarAjuste).toHaveBeenCalledWith(
      'b',
      { valorCentavos: 500000, dia: '2026-12-03', descricao: 'Saldo inicial' },
      { parceiroId: 'p1' },
    )
    expect(g.emitted('lancado')).toHaveLength(1)
  })

  it('a diferença que saiu vai negativa, com a descrição e a categoria escolhida', async () => {
    const g = await gaveta('DIFERENCA')
    expect(g.find('h2').text()).toBe('Ajustar o saldo de Conta bancária')
    expect(servico.listarCategorias).toHaveBeenCalledTimes(1)
    const opcoes = g.findAllComponents(Select)[0]!.props('options') as {
      rotulo: string
      itens: { rotulo: string }[]
    }[]
    expect(opcoes.map((grupo) => grupo.itens.map((i) => i.rotulo))).toEqual([
      ['Rendimentos'],
      ['Tarifas bancárias'],
    ])

    await digitar(g, 12.5)
    expect(g.find('[data-saldo-depois]').text()).toMatch(/R\$\s1\.350,00\s*R\$\s1\.337,50/)
    await g.find('[data-campo-descricao]').setValue('  tarifa do extrato ')
    g.findComponent(Select).vm.$emit('update:modelValue', 'tar')
    await flushPromises()
    expect(g.find('[data-dica-da-categoria]').text()).toBe(
      'Com a categoria, o ajuste entra no resultado (DRE) do mês do dia.',
    )
    await lancar(g)

    expect(tesouraria.lancarAjuste).toHaveBeenCalledWith(
      'b',
      {
        valorCentavos: -1250,
        dia: '2026-12-03',
        descricao: 'tarifa do extrato',
        categoriaId: 'tar',
      },
      { parceiroId: 'p1' },
    )
  })

  it('a diferença que entrou vai positiva; sem categoria, fica fora do DRE', async () => {
    const g = await gaveta('DIFERENCA')
    g.findAllComponents(SelectButton)[1]!.vm.$emit('update:modelValue', 'ENTROU')
    await digitar(g, 3.2)
    await g.find('[data-campo-descricao]').setValue('Rendimento da conta')
    expect(g.find('[data-dica-da-categoria]').text()).toBe(
      'Sem categoria, a diferença fica fora do resultado (DRE).',
    )
    await lancar(g)

    expect(tesouraria.lancarAjuste).toHaveBeenCalledWith(
      'b',
      { valorCentavos: 320, dia: '2026-12-03', descricao: 'Rendimento da conta' },
      { parceiroId: 'p1' },
    )
  })

  it('sem valor ou sem descrição, não manda', async () => {
    const g = await gaveta('DIFERENCA')
    await lancar(g)
    expect(g.text()).toContain('Escreva o valor.')
    await digitar(g, 10)
    await g.find('[data-campo-descricao]').setValue('ab')
    await lancar(g)

    expect(g.text()).toContain('Escreva o que é (3 letras ou mais).')
    expect(tesouraria.lancarAjuste).not.toHaveBeenCalled()
  })

  it('trocar para saldo inicial esquece a categoria e a descrição', async () => {
    const g = await gaveta('DIFERENCA')
    await digitar(g, 100)
    await g.find('[data-campo-descricao]').setValue('tarifa')
    g.findComponent(Select).vm.$emit('update:modelValue', 'tar')
    g.findAllComponents(SelectButton)[0]!.vm.$emit('update:modelValue', 'INICIAL')
    await flushPromises()
    await lancar(g)

    expect(tesouraria.lancarAjuste).toHaveBeenCalledWith(
      'b',
      { valorCentavos: 10000, dia: '2026-12-03', descricao: 'Saldo inicial' },
      { parceiroId: 'p1' },
    )
  })

  it('o cofre sem saldo marca o valor; o período fechado marca o dia', async () => {
    tesouraria.lancarAjuste
      .mockRejectedValueOnce(
        new ApiError(
          'A conta escolhida não tem saldo para esta saída.',
          409,
          undefined,
          undefined,
          { codigo: 'CONTA_FINANCEIRA_SEM_SALDO', detalhes: { saldoCentavos: 10000 } },
        ),
      )
      .mockRejectedValueOnce(
        new ApiError('Fechado até 30/11/2026.', 409, undefined, undefined, {
          codigo: 'FINANCEIRO_PERIODO_FECHADO',
          detalhes: { fechadoAte: '2026-11-30' },
        }),
      )
    const g = await gaveta('DIFERENCA')
    await digitar(g, 500)
    await g.find('[data-campo-descricao]').setValue('Diferença do cofre')
    await lancar(g)
    expect(g.find('[data-campo-valor] + small').text()).toBe(
      'A conta escolhida não tem saldo para esta saída.',
    )
    expect(g.find('[data-saldo-da-conta]').text()).toMatch(
      /^Saldo de Conta bancária: R\$\s100,00\.$/,
    )

    await lancar(g)
    expect(g.find('[data-saldo-da-conta]').exists()).toBe(false)
    expect(g.find('[data-erro-dia]').text()).toBe('Fechado até 30/11/2026.')
    expect(g.find('[data-erro-ajuste]').exists()).toBe(false)
    expect(g.emitted('lancado')).toBeUndefined()
  })
})

describe('transferir entre contas', () => {
  const HOJE = saldos('2026-12-03', { a: 74000, b: 135000, c: 10000, d: 0 })
  const COM_INATIVA = [
    ...CONTAS,
    conta({ id: 'e', nome: 'Banco antigo', tipo: 'BANCO', padrao: false, ativa: false }),
  ]

  async function gaveta() {
    const g = mount(TransferenciaGaveta, {
      props: { visible: false, contas: COM_INATIVA, hoje: '2026-12-03', saldosDeHoje: HOJE },
      global: {
        plugins: [i18n, PrimeVue, ToastService],
        stubs: {
          CadastroGaveta: {
            props: ['titulo'],
            template: '<div><h2>{{ titulo }}</h2><slot /><slot name="pe" /></div>',
          },
        },
      },
    })
    montados.push(g)
    await g.setProps({ visible: true })
    await flushPromises()
    return g
  }

  const selects = (g: VueWrapper) => g.findAllComponents(Select)
  const nomes = (g: VueWrapper, i: number) =>
    (selects(g)[i]!.props('options') as { rotulo: string }[]).map((o) => o.rotulo)

  async function digitar(g: VueWrapper, reais: number) {
    g.findComponent(InputNumber).vm.$emit('update:modelValue', reais)
    await flushPromises()
  }

  async function transferirAgora(g: VueWrapper) {
    await g.find('form').trigger('submit')
    await flushPromises()
  }

  beforeEach(() => {
    tesouraria.transferir.mockResolvedValue({} as never)
  })

  it('"Transferir" no alto da tela só para quem gere, e abre com os saldos de hoje', async () => {
    servico.listarContasFinanceiras.mockResolvedValue(CONTAS)
    tesouraria.obterSaldos.mockResolvedValue(HOJE)
    const tela = await montar()

    await tela.find('[data-transferir-entre-contas]').trigger('click')
    expect(tela.findComponent(TransferenciaGaveta).props()).toMatchObject({
      visible: true,
      hoje: '2026-12-03',
      saldosDeHoje: HOJE,
    })

    permissoes.lista = new Set(['caixa.operar', 'financeiro.ler'])
    const leitor = await montar()
    expect(leitor.find('[data-transferir-entre-contas]').exists()).toBe(false)
  })

  it('abre do cofre para o banco padrão; a gaveta e a desativada não entram; o Para não repete o De', async () => {
    const g = await gaveta()

    expect(g.find('h2').text()).toBe('Transferir entre contas')
    expect(nomes(g, 0)).toEqual(['Conta bancária', 'Cofre', 'Itaú PJ'])
    expect(selects(g)[0]!.props('modelValue')).toBe('c')
    expect(selects(g)[1]!.props('modelValue')).toBe('b')
    expect(nomes(g, 1)).toEqual(['Conta bancária', 'Itaú PJ'])
    expect((g.find('[data-campo-descricao]').element as HTMLInputElement).value).toBe(
      'De Cofre para Conta bancária',
    )

    selects(g)[0]!.vm.$emit('update:modelValue', 'b')
    await flushPromises()
    expect(selects(g)[1]!.props('modelValue')).toBeNull()
    expect(nomes(g, 1)).toEqual(['Cofre', 'Itaú PJ'])
  })

  it('mostra as duas pernas e manda o corpo da transferência', async () => {
    const g = await gaveta()
    await digitar(g, 50)

    const pernas = g.findAll('[data-perna]').map((p) => p.text().replace(/\s+/g, ' '))
    expect(pernas[0]).toMatch(/^Cofre\s*R\$\s100,00\s*R\$\s50,00$/)
    expect(pernas[1]).toMatch(/^Conta bancária\s*R\$\s1\.350,00\s*R\$\s1\.400,00$/)
    await transferirAgora(g)

    expect(tesouraria.transferir).toHaveBeenCalledWith(
      {
        origemId: 'c',
        destinoId: 'b',
        valorCentavos: 5000,
        dia: '2026-12-03',
        descricao: 'De Cofre para Conta bancária',
      },
      { parceiroId: 'p1' },
    )
    expect(g.emitted('transferida')).toHaveLength(1)
  })

  it('a descrição escrita pela pessoa não muda ao trocar de conta', async () => {
    const g = await gaveta()
    await g.find('[data-campo-descricao]').setValue('Depósito da semana')
    selects(g)[1]!.vm.$emit('update:modelValue', 'd')
    await digitar(g, 20)
    await transferirAgora(g)

    expect(tesouraria.transferir.mock.calls[0]![0]).toMatchObject({
      destinoId: 'd',
      descricao: 'Depósito da semana',
    })
  })

  it('sem valor ou sem Para, não manda', async () => {
    const g = await gaveta()
    selects(g)[1]!.vm.$emit('update:modelValue', null)
    await transferirAgora(g)

    expect(g.text()).toContain('Escolha para onde vai.')
    expect(g.text()).toContain('Escreva o valor.')
    expect(tesouraria.transferir).not.toHaveBeenCalled()
  })

  it('o cofre sem saldo diz quanto tem; a mesma conta marca o Para', async () => {
    tesouraria.transferir
      .mockRejectedValueOnce(
        new ApiError(
          'A conta escolhida não tem saldo para esta saída.',
          409,
          undefined,
          undefined,
          {
            codigo: 'CONTA_FINANCEIRA_SEM_SALDO',
            detalhes: { saldoCentavos: 10000 },
          },
        ),
      )
      .mockRejectedValueOnce(
        new ApiError('Escolha contas diferentes.', 409, undefined, 'MESMA_CONTA', {
          codigo: 'FINANCEIRO_CONTA_INVALIDA',
        }),
      )
    const g = await gaveta()
    await digitar(g, 500)
    expect(g.find('[data-perna="Cofre"] strong').classes()).toContain('trf__previa--negativo')
    await transferirAgora(g)
    expect(g.find('[data-campo-valor] + small').text()).toBe(
      'A conta escolhida não tem saldo para esta saída.',
    )
    expect(g.find('[data-saldo-da-conta]').text()).toMatch(/^Saldo de Cofre: R\$\s100,00\.$/)

    await transferirAgora(g)
    expect(g.find('[data-campo-destino] + small').text()).toBe('Escolha contas diferentes.')
    expect(g.emitted('transferida')).toBeUndefined()
  })

  it('no extrato, "Estornar" só na transferência feita aqui (não na perna da sangria)', async () => {
    tesouraria.listarExtrato.mockResolvedValue({
      de: '2026-11-03',
      ate: '2026-12-03',
      saldoAnteriorCentavos: 0,
      itens: [
        linha({
          id: 't1',
          tipo: 'TRANSFERENCIA_SAIDA',
          forma: 'TRANSFERENCIA',
          valorCentavos: -5000,
          descricao: 'De Cofre para Conta bancária',
          comandaNumero: null,
          parTransferenciaId: 't2',
          contaFinanceiraId: 'c',
        }),
        linha({
          id: 's1',
          tipo: 'TRANSFERENCIA_ENTRADA',
          forma: 'DINHEIRO',
          descricao: 'Sangria',
          comandaNumero: null,
          parTransferenciaId: 's0',
          contaFinanceiraId: 'c',
        }),
        linha({
          id: 't3',
          tipo: 'TRANSFERENCIA_ENTRADA',
          forma: 'TRANSFERENCIA',
          descricao: 'Já desfeita',
          comandaNumero: null,
          parTransferenciaId: 't4',
          estornado: true,
        }),
      ],
      proximoCursor: null,
    })
    const wrapper = mount(ExtratoDoLivro, {
      props: { contas: CONTAS, hoje: '2026-12-03', podeGerir: true, conta: null },
      global: { plugins: [i18n, PrimeVue, ToastService], stubs: { EstornarAjusteGaveta: true } },
    })
    montados.push(wrapper)
    await flushPromises()

    const com = wrapper
      .findAll('[data-lancamento]')
      .filter((l) => l.find('[data-estornar-transferencia]').exists())
    expect(com).toHaveLength(1)
    expect(com[0]!.text()).toContain('Transferência que saiu: De Cofre para Conta bancária')

    await com[0]!.find('[data-estornar-transferencia]').trigger('click')
    expect(wrapper.findComponent(EstornarAjusteGaveta).props()).toMatchObject({
      visible: true,
      lancamento: expect.objectContaining({ id: 't1' }),
      nomeDaConta: 'Cofre',
    })
  })

  it('estornar a transferência desfaz as duas pernas pelo id da linha', async () => {
    tesouraria.estornarTransferencia.mockResolvedValue({} as never)
    const g = mount(EstornarAjusteGaveta, {
      props: {
        visible: false,
        nomeDaConta: 'Cofre',
        lancamento: linha({
          id: 't1',
          tipo: 'TRANSFERENCIA_SAIDA',
          forma: 'TRANSFERENCIA',
          valorCentavos: -5000,
          parTransferenciaId: 't2',
          dia: '2026-12-03',
        }),
      },
      global: {
        plugins: [i18n, PrimeVue, ToastService],
        stubs: {
          CadastroGaveta: {
            props: ['titulo'],
            template: '<div><h2>{{ titulo }}</h2><slot /><slot name="pe" /></div>',
          },
        },
      },
    })
    montados.push(g)
    await g.setProps({ visible: true })

    expect(g.find('h2').text()).toBe('Estornar a transferência')
    expect(g.text()).toMatch(/A transferência de R\$\s50,00 \(03\/12\/2026\) é desfeita inteira/)
    await g.find('textarea').setValue('Depositado no banco errado')
    await g.find('form').trigger('submit')
    await flushPromises()

    expect(tesouraria.estornarTransferencia).toHaveBeenCalledWith(
      't1',
      'Depositado no banco errado',
      { parceiroId: 'p1' },
    )
    expect(tesouraria.estornarAjuste).not.toHaveBeenCalled()
    expect(g.emitted('estornado')).toHaveLength(1)
  })
})

describe('gaveta da conta nova', () => {
  it('cadastra o banco com o código COMPE e o nome escolhido', async () => {
    servico.criarContaFinanceira.mockResolvedValue(
      conta({ id: 'n', nome: 'Itaú PJ', tipo: 'BANCO' }),
    )

    const g = mount(ContaFinanceiraGaveta, {
      props: { visible: false },
      global: {
        plugins: [i18n, PrimeVue, ToastService],
        stubs: { CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' } },
      },
    })
    montados.push(g)
    await g.setProps({ visible: true })
    await g.find('#cf-nome').setValue('Itaú PJ')
    await g.find('#cf-agencia').setValue('1234')
    await g.find('form').trigger('submit')
    await flushPromises()

    expect(servico.criarContaFinanceira).toHaveBeenCalledWith(
      { nome: 'Itaú PJ', tipo: 'BANCO', agencia: '1234' },
      { parceiroId: 'p1' },
    )
    expect(g.emitted('criada')).toHaveLength(1)
  })

  it('sem nome, não manda e marca o campo', async () => {
    const g = mount(ContaFinanceiraGaveta, {
      props: { visible: false },
      global: {
        plugins: [i18n, PrimeVue, ToastService],
        stubs: { CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' } },
      },
    })
    montados.push(g)
    await g.setProps({ visible: true })
    await g.find('form').trigger('submit')
    await flushPromises()

    expect(servico.criarContaFinanceira).not.toHaveBeenCalled()
    expect(g.text()).toContain('Dê um nome à conta.')
  })
})
