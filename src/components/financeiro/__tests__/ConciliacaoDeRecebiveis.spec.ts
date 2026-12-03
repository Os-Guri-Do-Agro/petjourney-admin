/**
 * Recebíveis › Conciliação (PJ-B5LI85). As contas: os blocos de 50 (o previsto exato nos primeiros,
 * a diferença no último), os pedaços de 25 do desfazer, a chave do lote no link e as conciliadas
 * juntas pelo lote. A tela: os lotes a conciliar (vencidos, de hoje e os próximos), o vazio que
 * ensina e as conciliadas com o desfazer. A gaveta: o previsto vai sempre junto; todas marcadas
 * vai pelo lote, algumas pelas parcelas; a diferença acima de R$ 1,00 pede confirmação; o lote que
 * mudou relê; mais de 50 vai em blocos. O desfazer: motivo de 10 letras e pedaços de 25.
 * O extrato (PJ-0Y53MY): lê o arquivo, mostra a sugestão de cada linha, liquida só no clique (com
 * os `parcelaIds`, o previsto, o valor e o dia da linha) e manda o lote grande para a gaveta.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import Checkbox from 'primevue/checkbox'
import PrimeVue from 'primevue/config'
import DatePicker from 'primevue/datepicker'
import FileUpload from 'primevue/fileupload'
import InputNumber from 'primevue/inputnumber'
import SelectButton from 'primevue/selectbutton'
import Textarea from 'primevue/textarea'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import {
  blocosDaLiquidacao,
  emPedacos,
  formatoDoExtrato,
  type AgendaDeRecebiveis as Agenda,
  type CasamentoDoExtrato,
  type ParcelaDoRecebivel,
  type ResultadoDoExtrato,
} from '@/service/parceiro/financeiro-recebiveis-service'

import { lerChaveDoLote, lotesConciliados, type LoteConciliado } from '../conciliacao'
import ConciliacaoDeRecebiveis from '../ConciliacaoDeRecebiveis.vue'
import ConciliarLoteGaveta from '../ConciliarLoteGaveta.vue'
import DesfazerConciliacaoGaveta from '../DesfazerConciliacaoGaveta.vue'
import ExtratoDaConciliacao from '../ExtratoDaConciliacao.vue'

type Recebiveis = typeof import('@/service/parceiro/financeiro-recebiveis-service')
type Financeiro = typeof import('@/service/parceiro/financeiro-service')

const recebiveis = vi.hoisted(() => ({
  agendaDeRecebiveis: vi.fn<Recebiveis['agendaDeRecebiveis']>(),
  parcelasDosRecebiveis: vi.fn<Recebiveis['parcelasDosRecebiveis']>(),
  todasAsParcelasDosRecebiveis: vi.fn<Recebiveis['todasAsParcelasDosRecebiveis']>(),
  liquidarRecebiveis: vi.fn<Recebiveis['liquidarRecebiveis']>(),
  desfazerConciliacao: vi.fn<Recebiveis['desfazerConciliacao']>(),
  lerExtrato: vi.fn<Recebiveis['lerExtrato']>(),
}))
const financeiro = vi.hoisted(() => ({
  listarMaquininhas: vi.fn<Financeiro['listarMaquininhas']>(),
  listarConvenios: vi.fn<Financeiro['listarConvenios']>(),
  listarContasFinanceiras: vi.fn<Financeiro['listarContasFinanceiras']>(),
}))
const rota = vi.hoisted(() => ({
  query: {} as Record<string, string>,
  replace: vi.fn<(destino: unknown) => void>(),
}))
const papel = vi.hoisted(() => ({ gerir: true }))

vi.mock('@/service/parceiro/financeiro-recebiveis-service', async (importOriginal) => ({
  ...(await importOriginal<Recebiveis>()),
  ...recebiveis,
}))
vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Financeiro>()),
  ...financeiro,
}))
vi.mock('vue-router', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    useRoute: () => rota,
    useRouter: () => ({ replace: rota.replace }),
    RouterLink: defineComponent({
      props: { to: { type: [String, Object], required: true }, replace: Boolean },
      setup:
        (props, { slots }) =>
        () =>
          h('a', { 'data-to': JSON.stringify(props.to) }, slots.default?.()),
    }),
  }
})
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    parceiroQuery: () => ({ parceiroId: 'p1' }),
    store: { temPermissao: (chave: string) => chave !== 'financeiro.gerir' || papel.gerir },
  }),
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})

i18n.global.locale.value = 'pt'

const STONE = { id: 'm1', nome: 'Stone balcão', adquirente: 'STONE' as const }
const PETPLANO = { id: 'c1', nome: 'PetPlano' }

function grupoStone(liquido: number, quantidade = 1) {
  return {
    tipo: 'CARTAO' as const,
    maquininha: STONE,
    convenio: null,
    quantidade,
    brutoCentavos: liquido + 300,
    taxaCentavos: 300,
    liquidoCentavos: liquido,
  }
}

function agenda(extra: Partial<Agenda> = {}): Agenda {
  return {
    de: '2025-12-03',
    ate: '2026-12-03',
    hoje: '2026-12-03',
    totais: { quantidade: 4, brutoCentavos: 0, taxaCentavos: 0, liquidoCentavos: 47249 },
    atrasadas: { quantidade: 1, liquidoCentavos: 9681, maisAntiga: '2026-11-20' },
    dias: [
      {
        dia: '2026-11-20',
        quantidade: 1,
        brutoCentavos: 0,
        taxaCentavos: 0,
        liquidoCentavos: 9681,
        grupos: [grupoStone(9681)],
      },
      {
        dia: '2026-12-03',
        quantidade: 2,
        brutoCentavos: 0,
        taxaCentavos: 0,
        liquidoCentavos: 20268,
        grupos: [
          grupoStone(5068),
          {
            tipo: 'CONVENIO',
            maquininha: null,
            convenio: PETPLANO,
            quantidade: 1,
            brutoCentavos: 16000,
            taxaCentavos: 800,
            liquidoCentavos: 15200,
          },
        ],
      },
      {
        dia: '2027-01-02',
        quantidade: 1,
        brutoCentavos: 0,
        taxaCentavos: 0,
        liquidoCentavos: 17300,
        grupos: [grupoStone(17300)],
      },
    ],
    porOrigem: [],
    truncado: false,
    ...extra,
  }
}

function parcela(extra: Partial<ParcelaDoRecebivel> = {}): ParcelaDoRecebivel {
  return {
    id: 'p1',
    tipo: 'CARTAO',
    numero: 1,
    deTotal: 3,
    vencimento: '2026-12-03',
    status: 'ABERTA',
    valorCentavos: 5334,
    taxaCentavos: 266,
    liquidoCentavos: 5068,
    recebidoCentavos: 0,
    maquininha: { id: 'm1', nome: 'Stone balcão' },
    convenio: null,
    bandeira: 'MASTERCARD',
    nsu: '004512',
    autorizacao: 'A7K2P9',
    comanda: { id: 'cmd92', numero: 92 },
    ...extra,
  }
}

function liquidacao(extra: Record<string, unknown> = {}) {
  return {
    parcelas: 2,
    previstoCentavos: 14749,
    recebidoCentavos: 14749,
    diferencaCentavos: 0,
    dataDoCredito: '2026-12-03',
    contaFinanceiraId: 'banco',
    lancamentoIds: ['l1'],
    parcelaIds: ['p1', 'p2'],
    ...extra,
  }
}

/** O texto como se lê na tela: cada pedaço separado por espaço (o `text()` cola elementos vizinhos). */
function texto(w: { element: Node }) {
  const partes: string[] = []
  const andar = document.createTreeWalker(w.element, NodeFilter.SHOW_TEXT)
  while (andar.nextNode()) partes.push(andar.currentNode.textContent ?? '')
  return partes.join(' ').replace(/\s+/g, ' ').trim()
}

const gaveta = {
  props: ['titulo', 'visible'],
  template: '<div v-if="visible"><h2>{{ titulo }}</h2><slot /><slot name="pe" /></div>',
}
const global = { plugins: [i18n, PrimeVue, ToastService], stubs: { CadastroGaveta: gaveta } }

const montados: VueWrapper[] = []

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 3, 10, 0))
  rota.query = {}
  papel.gerir = true
  recebiveis.agendaDeRecebiveis.mockResolvedValue(agenda())
  recebiveis.parcelasDosRecebiveis.mockResolvedValue({ itens: [], proximoCursor: null })
  recebiveis.todasAsParcelasDosRecebiveis.mockResolvedValue([
    parcela(),
    parcela({
      id: 'p2',
      comanda: { id: 'cmd10', numero: 10 },
      deTotal: 1,
      liquidoCentavos: 9681,
      valorCentavos: 10000,
      taxaCentavos: 319,
      nsu: null,
      autorizacao: null,
      bandeira: 'VISA',
    }),
  ])
  recebiveis.liquidarRecebiveis.mockResolvedValue(liquidacao())
  recebiveis.desfazerConciliacao.mockResolvedValue({ parcelas: 1, estornoIds: ['e1'] })
  financeiro.listarMaquininhas.mockResolvedValue([
    { ...STONE, ativa: true, contaFinanceiraId: 'itau' } as never,
  ])
  financeiro.listarConvenios.mockResolvedValue([{ ...PETPLANO, ativo: true } as never])
  financeiro.listarContasFinanceiras.mockResolvedValue([
    { id: 'caixa', nome: 'Caixa', tipo: 'CAIXA', padrao: true, ativa: true } as never,
    { id: 'banco', nome: 'Conta bancária', tipo: 'BANCO', padrao: true, ativa: true } as never,
    { id: 'itau', nome: 'Itaú PJ', tipo: 'BANCO', padrao: false, ativa: true } as never,
  ])
})

afterEach(() => {
  montados.splice(0).forEach((w) => w.unmount())
  vi.clearAllMocks()
  vi.useRealTimers()
})

/* ---------------------------------------------------------------------------- as contas */

describe('as contas da conciliação', () => {
  it('divide em blocos de 50: o previsto exato nos primeiros e a diferença no último', () => {
    const parcelas = Array.from({ length: 120 }, (_, i) => ({ id: `p${i}`, liquidoCentavos: 100 }))
    const blocos = blocosDaLiquidacao(parcelas, 11700)

    expect(blocos.map((b) => b.parcelaIds.length)).toEqual([50, 50, 20])
    expect(blocos.map((b) => b.previstoCentavos)).toEqual([5000, 5000, 2000])
    expect(blocos.map((b) => b.valorRecebidoCentavos)).toEqual([5000, 5000, 1700])
  })

  it('o desfazer vai de 25 em 25', () => {
    expect(
      emPedacos(
        Array.from({ length: 60 }, (_, i) => i),
        25,
      ).map((p) => p.length),
    ).toEqual([25, 25, 10])
  })

  it('a chave do lote no link vira a origem; o resto é ignorado', () => {
    expect(lerChaveDoLote('2027-01-02~maq:m1')).toEqual({
      dia: '2027-01-02',
      origem: { tipo: 'CARTAO', maquininhaId: 'm1' },
    })
    expect(lerChaveDoLote('2027-01-02~conv:c1')?.origem).toEqual({
      tipo: 'CONVENIO',
      convenioId: 'c1',
    })
    expect(lerChaveDoLote('2027-01-02')).toBeNull()
    expect(lerChaveDoLote('ontem~maq:m1')).toBeNull()
  })

  it('as conciliadas se juntam pelo lote, da baixa mais recente para a mais antiga', () => {
    const lotes = lotesConciliados([
      parcela({
        id: 'a',
        status: 'LIQUIDADA',
        recebidoCentavos: 5068,
        liquidadaEm: '2026-12-01T10:00:00Z',
      }),
      parcela({
        id: 'b',
        vencimento: '2027-01-02',
        status: 'LIQUIDADA',
        recebidoCentavos: 100,
        liquidadaEm: '2026-12-03T10:00:00Z',
      }),
      parcela({
        id: 'c',
        status: 'LIQUIDADA',
        recebidoCentavos: 9000,
        liquidadaEm: '2026-12-02T10:00:00Z',
      }),
    ])

    expect(lotes.map((l) => l.chave)).toEqual(['2027-01-02~maq:m1', '2026-12-03~maq:m1'])
    expect(lotes[1]?.parcelas.map((p) => p.id)).toEqual(['a', 'c'])
    expect(lotes[1]?.recebidoCentavos).toBe(14068)
    expect(lotes[1]?.ultimaBaixa).toBe('2026-12-02T10:00:00Z')
  })
})

/* ------------------------------------------------------------------------------- a tela */

async function tela() {
  const wrapper = mount(ConciliacaoDeRecebiveis, {
    global: {
      ...global,
      stubs: {
        ...global.stubs,
        UiPagina: {
          props: ['carregando', 'erro', 'resumo'],
          template: '<div><slot /></div>',
        },
        UiVazioIlustrado: {
          props: ['titulo', 'texto'],
          template: '<div class="vazio">{{ titulo }} {{ texto }}<slot name="acao" /></div>',
        },
        ConciliarLoteGaveta: true,
        DesfazerConciliacaoGaveta: true,
        ExtratoDaConciliacao: true,
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

describe('Conciliação (a tela)', () => {
  it('pede de um ano antes até hoje e separa vencidos, de hoje e os próximos', async () => {
    rota.query = { ate: '30' }
    const w = await tela()

    expect(recebiveis.agendaDeRecebiveis).toHaveBeenCalledWith(
      { de: '2026-01-02', ate: '2027-01-02', origem: { tipo: null } },
      { parceiroId: 'p1' },
    )
    expect(w.findAll('[data-grupo]').map((g) => g.attributes('data-grupo'))).toEqual([
      'vencidos',
      'hoje',
      'proximos',
    ])
    expect(texto(w.find('[data-grupo="vencidos"]'))).toContain('Venceram e não foram conciliados')
    expect(texto(w.find('[data-total-a-conciliar]'))).toContain(
      '4 lotes, R$ 472,49 de líquido previsto',
    )
    const lote = w.find('[data-lote="2026-12-03~conv:c1"]')
    expect(texto(lote)).toContain('PetPlano · qui., 03/12/2026')
    expect(texto(lote)).toContain('Convênio · 1 parcela · R$ 160,00 menos R$ 8,00')
    expect(texto(lote.find('[data-previsto]'))).toBe('R$ 152,00')
    expect(lote.find('[data-dar-baixa]').attributes('data-to')).toContain(
      '"lote":"2026-12-03~conv:c1"',
    )
  })

  it('até hoje é o padrão; o vazio ensina e chama os próximos 30 dias', async () => {
    recebiveis.agendaDeRecebiveis.mockResolvedValue(
      agenda({ dias: [], atrasadas: { quantidade: 0, liquidoCentavos: 0, maisAntiga: null } }),
    )
    const w = await tela()

    expect(recebiveis.agendaDeRecebiveis).toHaveBeenCalledWith(
      { de: '2025-12-03', ate: '2026-12-03', origem: { tipo: null } },
      { parceiroId: 'p1' },
    )
    expect(texto(w.find('[data-vazio]'))).toContain('Nada a conciliar até hoje')
    await w.find('[data-ver-proximos]').trigger('click')
    await flushPromises()
    expect(recebiveis.agendaDeRecebiveis).toHaveBeenLastCalledWith(
      { de: '2026-01-02', ate: '2027-01-02', origem: { tipo: null } },
      { parceiroId: 'p1' },
    )
    expect(rota.replace).toHaveBeenLastCalledWith({ query: { ate: '30' } })
  })

  it('quem só lê vê os lotes sem os botões e sabe por quê', async () => {
    papel.gerir = false
    const w = await tela()

    expect(w.find('[data-so-ver]').exists()).toBe(true)
    expect(w.find('[data-dar-baixa]').exists()).toBe(false)
    expect(w.findComponent(ConciliarLoteGaveta).exists()).toBe(false)
  })

  it('as conciliadas pedem as liquidadas e abrem o desfazer', async () => {
    recebiveis.parcelasDosRecebiveis.mockResolvedValue({
      itens: [
        parcela({
          status: 'LIQUIDADA',
          recebidoCentavos: 5068,
          liquidadaEm: '2026-12-03T13:25:00Z',
        }),
      ],
      proximoCursor: null,
    })
    const w = await tela()

    w.findAllComponents(SelectButton)[0]?.vm.$emit('update:modelValue', 'conciliadas')
    await flushPromises()

    expect(recebiveis.parcelasDosRecebiveis).toHaveBeenLastCalledWith(
      { de: '2026-06-06', ate: '2027-06-06', origem: { tipo: null }, status: 'LIQUIDADA' },
      { parceiroId: 'p1' },
    )
    const lote = w.find('[data-conciliado="2026-12-03~maq:m1"]')
    expect(texto(lote)).toContain('Stone balcão · qui., 03/12/2026')
    expect(texto(lote)).toContain('1 parcela · baixa em')
    expect(texto(lote.find('[data-recebido]'))).toBe('R$ 50,68')

    await lote.find('[data-desfazer]').trigger('click')
    const desfazer = w.findComponent(DesfazerConciliacaoGaveta)
    expect(desfazer.props('visible')).toBe(true)
    expect((desfazer.props('lote') as LoteConciliado).parcelas.map((p) => p.id)).toEqual(['p1'])
  })
})

/* ------------------------------------------------------------------------------ a gaveta */

async function gavetaDoLote(chave = '2026-12-03~maq:m1', extra: Record<string, string> = {}) {
  rota.query = { lote: chave, ...extra }
  const wrapper = mount(ConciliarLoteGaveta, {
    props: {
      hoje: '2026-12-03',
      lotes: [{ chave, dia: '2026-12-03', grupo: grupoStone(14749, 2) }],
      maquininhas: [{ ...STONE, ativa: true, contaFinanceiraId: 'itau' } as never],
    },
    global,
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

async function darBaixa(w: VueWrapper) {
  await w.find('form[data-form-baixa]').trigger('submit')
  await flushPromises()
}

describe('a gaveta da baixa', () => {
  it('lê as abertas do lote, mostra o previsto e já escolhe a conta da maquininha', async () => {
    const w = await gavetaDoLote()

    expect(recebiveis.todasAsParcelasDosRecebiveis).toHaveBeenCalledWith(
      {
        de: '2026-12-03',
        ate: '2026-12-03',
        origem: { tipo: 'CARTAO', maquininhaId: 'm1' },
        status: 'ABERTA',
      },
      { parceiroId: 'p1' },
    )
    expect(texto(w.find('h2'))).toBe('Stone balcão · qui., 03/12/2026')
    expect(texto(w.find('[data-previsto]'))).toBe('R$ 147,49')
    expect(texto(w.find('[data-diferenca]'))).toBe('Bate com o previsto.')
    expect(texto(w.find('[data-parcela="p1"]'))).toContain(
      'Conta nº 92 · parcela 1 de 3 Stone balcão · Mastercard NSU 004512 · Autorização A7K2P9',
    )
  })

  it('todas marcadas: dá baixa pelo lote, sempre com o previsto da tela', async () => {
    const w = await gavetaDoLote()
    await darBaixa(w)

    expect(recebiveis.liquidarRecebiveis).toHaveBeenCalledWith(
      {
        maquininhaId: 'm1',
        vencimento: '2026-12-03',
        previstoCentavos: 14749,
        valorRecebidoCentavos: 14749,
        confirmarDiferenca: false,
        dataDoCredito: '2026-12-03',
        contaFinanceiraId: 'itau',
      },
      { parceiroId: 'p1' },
    )
    expect(w.emitted('mudou')).toHaveLength(1)
    expect(rota.replace).toHaveBeenCalledWith({ query: {} })
  })

  it('desmarcar uma manda só as parcelas escolhidas, com o previsto delas', async () => {
    const w = await gavetaDoLote()

    w.findAllComponents(Checkbox)[1]?.vm.$emit('update:modelValue', ['p1'])
    await flushPromises()
    expect(texto(w.find('[data-previsto]'))).toBe('R$ 50,68')
    expect(texto(w.find('[data-quantas]'))).toBe('1 de 2')

    w.findComponent(InputNumber).vm.$emit('update:modelValue', 50.68)
    await darBaixa(w)

    expect(recebiveis.liquidarRecebiveis).toHaveBeenCalledWith(
      expect.objectContaining({
        parcelaIds: ['p1'],
        previstoCentavos: 5068,
        valorRecebidoCentavos: 5068,
      }),
      { parceiroId: 'p1' },
    )
  })

  it('caiu R$ 3,00 a menos: pergunta e reenvia com a confirmação', async () => {
    recebiveis.liquidarRecebiveis.mockRejectedValueOnce(
      new ApiError('Diferença acima do limite.', 409, undefined, undefined, {
        codigo: 'CONCILIACAO_DIVERGENTE',
        detalhes: { previstoCentavos: 14749, informadoCentavos: 14449, diferencaCentavos: -300 },
      }),
    )
    const w = await gavetaDoLote()

    w.findComponent(InputNumber).vm.$emit('update:modelValue', 144.49)
    await flushPromises()
    expect(texto(w.find('[data-diferenca]'))).toContain('Caiu R$ 3,00 a menos que o previsto.')
    w.find('[data-observacao]').setValue('Aluguel da maquininha')
    await darBaixa(w)

    expect(texto(w.find('[data-confirmar-diferenca]'))).toContain(
      'Caiu R$ 3,00 a menos que o previsto. Confirmar?',
    )
    await w.find('[data-confirmar]').trigger('click')
    await flushPromises()

    expect(recebiveis.liquidarRecebiveis).toHaveBeenLastCalledWith(
      expect.objectContaining({
        previstoCentavos: 14749,
        valorRecebidoCentavos: 14449,
        confirmarDiferenca: true,
        observacao: 'Aluguel da maquininha',
      }),
      { parceiroId: 'p1' },
    )
  })

  it('o lote mudou: relê e mostra o previsto de agora', async () => {
    recebiveis.liquidarRecebiveis.mockRejectedValueOnce(
      new ApiError('Outra pessoa alterou.', 409, undefined, undefined, {
        codigo: 'FINANCEIRO_ALTERADO',
        detalhes: { previstoCentavos: 19749, parcelas: 3 },
      }),
    )
    const w = await gavetaDoLote()
    const antes = recebiveis.todasAsParcelasDosRecebiveis.mock.results[0]?.value as Promise<
      ParcelaDoRecebivel[]
    >
    recebiveis.todasAsParcelasDosRecebiveis.mockResolvedValueOnce([
      ...(await antes),
      parcela({
        id: 'p3',
        deTotal: 1,
        liquidoCentavos: 5000,
        comanda: { id: 'cmd94', numero: 94 },
      }),
    ])
    await darBaixa(w)

    expect(recebiveis.todasAsParcelasDosRecebiveis).toHaveBeenCalledTimes(2)
    expect(texto(w.find('[data-erro-acao]'))).toContain('o previsto agora é R$ 197,49')
    expect(texto(w.find('[data-previsto]'))).toBe('R$ 197,49')
    expect(w.emitted('mudou')).toHaveLength(1)

    /* Sem nada digitado, o valor acompanhou o previsto novo: a segunda tentativa bate. */
    await darBaixa(w)
    expect(recebiveis.liquidarRecebiveis).toHaveBeenLastCalledWith(
      expect.objectContaining({ previstoCentavos: 19749, valorRecebidoCentavos: 19749 }),
      { parceiroId: 'p1' },
    )
  })

  it('demorou demais: pede menos parcelas', async () => {
    recebiveis.liquidarRecebiveis.mockRejectedValueOnce(
      new ApiError('Demorou.', 503, undefined, undefined, {
        codigo: 'OPERACAO_DEMOROU_DEMAIS',
      }),
    )
    const w = await gavetaDoLote()
    await darBaixa(w)

    expect(texto(w.find('[data-erro-acao]'))).toContain('Tente de novo com menos parcelas')
  })

  it('mais de 50 parcelas: blocos de 50 pelas parcelas, a diferença no último', async () => {
    recebiveis.todasAsParcelasDosRecebiveis.mockResolvedValue(
      Array.from({ length: 120 }, (_, i) => parcela({ id: `p${i}`, liquidoCentavos: 100 })),
    )
    const w = await gavetaDoLote()

    expect(texto(w.find('[data-blocos]'))).toContain('São 120 parcelas: a baixa vai em 3 blocos')
    w.findComponent(InputNumber).vm.$emit('update:modelValue', 117)
    await darBaixa(w)

    /* A diferença de R$ 3,00 pergunta antes de gravar o primeiro bloco. */
    expect(recebiveis.liquidarRecebiveis).not.toHaveBeenCalled()
    expect(texto(w.find('[data-confirmar-diferenca]'))).toContain('Caiu R$ 3,00 a menos')
    await w.find('[data-confirmar]').trigger('click')
    await flushPromises()

    const pedidos = recebiveis.liquidarRecebiveis.mock.calls.map(([corpo]) => corpo)
    expect(pedidos.map((c) => c.parcelaIds?.length)).toEqual([50, 50, 20])
    expect(pedidos.map((c) => c.previstoCentavos)).toEqual([5000, 5000, 2000])
    expect(pedidos.map((c) => c.valorRecebidoCentavos)).toEqual([5000, 5000, 1700])
    expect(pedidos.map((c) => c.confirmarDiferenca)).toEqual([false, false, true])
    expect(pedidos.every((c) => !c.maquininhaId)).toBe(true)
  })
})

/* ----------------------------------------------------------------------------- o desfazer */

function loteConciliado(n: number): LoteConciliado {
  const parcelas = Array.from({ length: n }, (_, i) =>
    parcela({
      id: `l${i}`,
      status: 'LIQUIDADA',
      recebidoCentavos: 100,
      liquidadaEm: '2026-12-03T13:00:00Z',
    }),
  )
  return {
    chave: '2026-12-03~maq:m1',
    vencimento: '2026-12-03',
    tipo: 'CARTAO',
    nome: 'Stone balcão',
    parcelas,
    recebidoCentavos: n * 100,
    ultimaBaixa: '2026-12-03T13:00:00Z',
  }
}

async function gavetaDoDesfazer(n: number) {
  const wrapper = mount(DesfazerConciliacaoGaveta, {
    props: { lote: loteConciliado(n), visible: true },
    global,
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

describe('o desfazer', () => {
  it('pede o motivo de pelo menos 10 letras', async () => {
    const w = await gavetaDoDesfazer(1)

    w.findComponent(Textarea).vm.$emit('update:modelValue', 'engano')
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(recebiveis.desfazerConciliacao).not.toHaveBeenCalled()
    expect(texto(w)).toContain('Escreva o motivo, de 10 a 300 letras.')
  })

  it('30 parcelas vão em dois pedidos (25 e 5) com o motivo', async () => {
    recebiveis.desfazerConciliacao
      .mockResolvedValueOnce({ parcelas: 25, estornoIds: [] })
      .mockResolvedValueOnce({ parcelas: 5, estornoIds: [] })
    const w = await gavetaDoDesfazer(30)

    expect(texto(w.find('[data-blocos]'))).toContain('São 30 parcelas: vai em blocos de até 25.')
    w.findComponent(Textarea).vm.$emit('update:modelValue', 'Dei baixa no lote errado')
    await w.find('form').trigger('submit')
    await flushPromises()

    const pedidos = recebiveis.desfazerConciliacao.mock.calls.map(([corpo]) => corpo)
    expect(pedidos.map((c) => c.parcelaIds.length)).toEqual([25, 5])
    expect(pedidos.every((c) => c.motivo === 'Dei baixa no lote errado')).toBe(true)
    expect(w.emitted('mudou')).toHaveLength(1)
    expect(w.emitted('update:visible')?.[0]).toEqual([false])
  })
})

/* ------------------------------------------------------------------------------ o extrato */

function casamento(extra: Partial<CasamentoDoExtrato> = {}): CasamentoDoExtrato {
  return {
    tipo: 'LOTE',
    exato: true,
    origem: { tipo: 'CARTAO', id: 'm1' },
    vencimento: '2026-12-04',
    quantidade: 1,
    parcelaIds: ['p1'],
    previstoCentavos: 4901,
    diferencaCentavos: 0,
    ...extra,
  }
}

function lido(c: CasamentoDoExtrato = casamento()): ResultadoDoExtrato {
  return {
    lancamentos: 3,
    creditos: 2,
    casados: 1,
    exatos: c.exato ? 1 : 0,
    linhas: [
      {
        linha: 2,
        data: '2026-12-03',
        valorCentavos: c.previstoCentavos + c.diferencaCentavos,
        descricao: 'STONE PAGAMENTOS',
        idExterno: null,
        casamento: c,
      },
      { linha: 3, data: '2026-12-03', valorCentavos: -350, descricao: 'Tarifa', casamento: null },
      { linha: 4, data: '2026-12-02', valorCentavos: 12000, descricao: '', casamento: null },
    ],
  }
}

async function extrato() {
  const wrapper = mount(ExtratoDaConciliacao, {
    props: { maquininhas: [{ ...STONE, ativa: true } as never], convenios: [] },
    global,
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

async function escolher(w: VueWrapper, arquivo: File) {
  w.findComponent(FileUpload).vm.$emit('uploader', { files: [arquivo] })
  await flushPromises()
  /* O FileReader responde fora do ciclo do Vue. */
  await vi.waitFor(() => expect(w.find('[data-lendo]').exists()).toBe(false))
  await flushPromises()
}

const CSV = 'data;descricao;valor\n03/12/2026;STONE PAGAMENTOS;49,01\n'

describe('a conciliação pelo extrato', () => {
  it('o formato vem do cabeçalho ou da extensão; o resto é CSV', () => {
    expect(formatoDoExtrato('extrato.txt', 'OFXHEADER:100\nDATA:OFXSGML')).toBe('OFX')
    expect(formatoDoExtrato('extrato.ofx', '')).toBe('OFX')
    expect(formatoDoExtrato('extrato.csv', CSV)).toBe('CSV')
  })

  it('lê o arquivo e mostra a sugestão, as saídas e os créditos sem sugestão', async () => {
    recebiveis.lerExtrato.mockResolvedValue(lido())
    const w = await extrato()
    await escolher(w, new File([CSV], 'extrato.csv', { type: 'text/csv' }))

    expect(recebiveis.lerExtrato).toHaveBeenCalledWith(
      { formato: 'CSV', conteudo: CSV },
      { parceiroId: 'p1' },
    )
    expect(texto(w.find('[data-resumo-do-extrato]'))).toBe(
      'Arquivo extrato.csv Lançamentos 3 Créditos 2 Com sugestão 1 Exatos 1',
    )
    const linha = w.find('[data-linha="2"]')
    expect(texto(linha)).toContain('STONE PAGAMENTOS')
    expect(texto(linha.find('[data-valor]'))).toBe('+R$ 49,01')
    expect(texto(linha.find('[data-sugestao]'))).toContain(
      'Lote do dia · Stone balcão · vence sex., 04/12/2026 · 1 parcela',
    )
    expect(linha.find('[data-exata]').exists()).toBe(true)
    expect(texto(w.find('[data-linha="3"] [data-valor]'))).toBe('−R$ 3,50')
    expect(w.find('[data-linha="3"] [data-debito]').exists()).toBe(true)
    expect(w.find('[data-linha="3"] [data-liquidar]').exists()).toBe(false)
    expect(texto(w.find('[data-linha="4"]'))).toContain('Lançamento sem descrição')
    expect(w.find('[data-linha="4"] [data-sem-sugestao]').exists()).toBe(true)
    expect(recebiveis.liquidarRecebiveis).not.toHaveBeenCalled()

    w.findComponent(SelectButton).vm.$emit('update:modelValue', 'comSugestao')
    await flushPromises()
    expect(w.findAll('[data-linha]').map((l) => l.attributes('data-linha'))).toEqual(['2'])
  })

  it('Liquidar manda as parcelas da sugestão, o previsto e o valor e o dia da linha', async () => {
    recebiveis.lerExtrato.mockResolvedValue(lido())
    recebiveis.liquidarRecebiveis.mockResolvedValue(
      liquidacao({ parcelas: 1, previstoCentavos: 4901, recebidoCentavos: 4901 }),
    )
    const w = await extrato()
    await escolher(w, new File([CSV], 'extrato.csv'))

    await w.find('[data-linha="2"] [data-liquidar]').trigger('click')
    await flushPromises()

    expect(recebiveis.liquidarRecebiveis).toHaveBeenCalledWith(
      {
        parcelaIds: ['p1'],
        previstoCentavos: 4901,
        valorRecebidoCentavos: 4901,
        dataDoCredito: '2026-12-03',
        confirmarDiferenca: false,
      },
      { parceiroId: 'p1' },
    )
    expect(w.find('[data-linha="2"] [data-liquidada]').exists()).toBe(true)
    expect(w.find('[data-linha="2"] [data-liquidar]').exists()).toBe(false)
    expect(w.emitted('mudou')).toHaveLength(1)
  })

  it('a diferença acima de R$ 1,00 pergunta na própria linha e reenvia com a confirmação', async () => {
    recebiveis.lerExtrato.mockResolvedValue(
      lido(casamento({ exato: false, diferencaCentavos: -300 })),
    )
    recebiveis.liquidarRecebiveis.mockRejectedValueOnce(
      new ApiError('Diferença acima do limite.', 409, undefined, undefined, {
        codigo: 'CONCILIACAO_DIVERGENTE',
        detalhes: { previstoCentavos: 4901, informadoCentavos: 4601, diferencaCentavos: -300 },
      }),
    )
    const w = await extrato()
    await escolher(w, new File([CSV], 'extrato.csv'))

    expect(texto(w.find('[data-linha="2"] [data-com-diferenca]'))).toBe('Diferença de R$ 3,00')
    await w.find('[data-linha="2"] [data-liquidar]').trigger('click')
    await flushPromises()
    expect(texto(w.find('[data-confirmar-linha]'))).toContain(
      'Caiu R$ 3,00 a menos que o previsto. Confirmar?',
    )

    await w.find('[data-confirmar-linha] [data-confirmar]').trigger('click')
    await flushPromises()
    expect(recebiveis.liquidarRecebiveis).toHaveBeenLastCalledWith(
      expect.objectContaining({
        previstoCentavos: 4901,
        valorRecebidoCentavos: 4601,
        confirmarDiferenca: true,
      }),
      { parceiroId: 'p1' },
    )
    expect(w.find('[data-linha="2"] [data-liquidada]').exists()).toBe(true)
  })

  it('o lote que já teve baixa avisa na linha', async () => {
    recebiveis.lerExtrato.mockResolvedValue(lido())
    recebiveis.liquidarRecebiveis.mockRejectedValueOnce(
      new ApiError('Parcela não aberta.', 409, undefined, undefined, {
        codigo: 'PARCELA_NAO_ABERTA',
      }),
    )
    const w = await extrato()
    await escolher(w, new File([CSV], 'extrato.csv'))
    await w.find('[data-linha="2"] [data-liquidar]').trigger('click')
    await flushPromises()

    expect(texto(w.find('[data-linha="2"] [data-erro-linha]'))).toBe(
      'Estas parcelas já tiveram baixa. Veja em Conciliadas.',
    )
  })

  it('o lote com mais de 50 parcelas abre a gaveta do lote com o valor e o dia da linha', async () => {
    rota.query = { ver: 'extrato' }
    const ids = Array.from({ length: 120 }, (_, i) => `p${i}`)
    recebiveis.lerExtrato.mockResolvedValue(
      lido(casamento({ quantidade: 120, parcelaIds: ids, previstoCentavos: 600000 })),
    )
    const w = await extrato()
    await escolher(w, new File([CSV], 'extrato.csv'))
    await w.find('[data-linha="2"] [data-liquidar]').trigger('click')
    await flushPromises()

    expect(recebiveis.liquidarRecebiveis).not.toHaveBeenCalled()
    expect(rota.replace).toHaveBeenCalledWith({
      query: { ver: 'extrato', lote: '2026-12-04~maq:m1', valor: '600000', credito: '2026-12-03' },
    })
  })

  it('o vazio e o grande demais param na tela; o que a API recusa vira texto', async () => {
    const w = await extrato()

    await escolher(w, new File(['  \n'], 'vazio.csv'))
    expect(texto(w.find('[data-extrato-invalido]'))).toContain(
      'O arquivo está vazio ou não tem nenhum lançamento.',
    )

    const grande = new File(['x'], 'grande.csv')
    Object.defineProperty(grande, 'size', { value: 1_300_000 })
    await escolher(w, grande)
    expect(texto(w.find('[data-extrato-invalido]'))).toContain(
      'O arquivo passa de 300.000 caracteres. Baixe um período menor.',
    )
    expect(recebiveis.lerExtrato).not.toHaveBeenCalled()

    recebiveis.lerExtrato.mockRejectedValueOnce(
      new ApiError('Formato inválido.', 400, undefined, 'FORMATO', {
        codigo: 'EXTRATO_INVALIDO',
        detalhes: { reason: 'FORMATO' },
      }),
    )
    await escolher(w, new File(['\u0089PNG...'], 'foto.png'))
    expect(texto(w.find('[data-extrato-invalido]'))).toContain(
      'O arquivo não parece um extrato OFX ou CSV.',
    )
  })

  it('a gaveta do lote aberta pelo extrato já vem com o valor e o dia da linha', async () => {
    const w = await gavetaDoLote('2026-12-03~maq:m1', { valor: '14449', credito: '2026-12-01' })

    expect(w.findComponent(InputNumber).props('modelValue')).toBe(144.49)
    expect(w.findComponent(DatePicker).props('modelValue')).toEqual(new Date(2026, 11, 1))
    expect(texto(w.find('[data-diferenca]'))).toContain('Caiu R$ 3,00 a menos que o previsto.')

    await darBaixa(w)
    expect(recebiveis.liquidarRecebiveis).toHaveBeenCalledWith(
      expect.objectContaining({
        previstoCentavos: 14749,
        valorRecebidoCentavos: 14449,
        dataDoCredito: '2026-12-01',
      }),
      { parceiroId: 'p1' },
    )
    expect(rota.replace).toHaveBeenCalledWith({ query: {} })
  })

  it('a vista do extrato é só de quem gere: sem gerir, o link cai em A conciliar', async () => {
    rota.query = { ver: 'extrato' }
    const w = await tela()

    expect(w.findComponent(ExtratoDaConciliacao).exists()).toBe(true)
    expect(recebiveis.agendaDeRecebiveis).not.toHaveBeenCalled()
    expect(w.findAllComponents(SelectButton)[0]?.props('options')).toHaveLength(3)
    w.unmount()

    papel.gerir = false
    const sem = await tela()
    expect(sem.findComponent(ExtratoDaConciliacao).exists()).toBe(false)
    expect(recebiveis.agendaDeRecebiveis).toHaveBeenCalled()
    expect(sem.findAllComponents(SelectButton)[0]?.props('options')).toHaveLength(2)
  })
})
