/**
 * Recebíveis › Agenda (PJ-6SCBRN). A tela: de hoje a 60 dias por padrão (`?dias=` muda); a origem
 * (`?origem=maq:` / `conv:`) vira `tipo` + `maquininhaId`/`convenioId`; o destaque das vencidas só
 * quando há; os totais, o dia a dia (com as origens do dia) e o quadro por maquininha e convênio;
 * vazio que leva à configuração. A gaveta: as parcelas do dia (`?dia=`) ou as vencidas
 * (`?vencidas=1`, da mais antiga até ontem), com conta, bandeira, NSU, autorização e o líquido.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import SelectButton from 'primevue/selectbutton'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import type {
  AgendaDeRecebiveis as Agenda,
  ParcelaDoRecebivel,
} from '@/service/parceiro/financeiro-recebiveis-service'

import AgendaDeRecebiveis from '../AgendaDeRecebiveis.vue'
import ParcelasDoRecebivelGaveta from '../ParcelasDoRecebivelGaveta.vue'

type Recebiveis = typeof import('@/service/parceiro/financeiro-recebiveis-service')
type Financeiro = typeof import('@/service/parceiro/financeiro-service')

const recebiveis = vi.hoisted(() => ({
  agendaDeRecebiveis: vi.fn<Recebiveis['agendaDeRecebiveis']>(),
  parcelasDosRecebiveis: vi.fn<Recebiveis['parcelasDosRecebiveis']>(),
}))
const financeiro = vi.hoisted(() => ({
  listarMaquininhas: vi.fn<Financeiro['listarMaquininhas']>(),
  listarConvenios: vi.fn<Financeiro['listarConvenios']>(),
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

function agenda(extra: Partial<Agenda> = {}): Agenda {
  return {
    de: '2026-12-03',
    ate: '2027-02-01',
    hoje: '2026-12-03',
    totais: { quantidade: 3, brutoCentavos: 31334, taxaCentavos: 1385, liquidoCentavos: 29949 },
    atrasadas: { quantidade: 0, liquidoCentavos: 0, maisAntiga: null },
    dias: [
      {
        dia: '2027-01-01',
        quantidade: 1,
        brutoCentavos: 10000,
        taxaCentavos: 319,
        liquidoCentavos: 9681,
        grupos: [
          {
            tipo: 'CARTAO',
            maquininha: STONE,
            convenio: null,
            quantidade: 1,
            brutoCentavos: 10000,
            taxaCentavos: 319,
            liquidoCentavos: 9681,
          },
        ],
      },
      {
        dia: '2027-01-02',
        quantidade: 2,
        brutoCentavos: 21334,
        taxaCentavos: 1066,
        liquidoCentavos: 20268,
        grupos: [
          {
            tipo: 'CARTAO',
            maquininha: STONE,
            convenio: null,
            quantidade: 1,
            brutoCentavos: 5334,
            taxaCentavos: 266,
            liquidoCentavos: 5068,
          },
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
    ],
    porOrigem: [
      {
        tipo: 'CARTAO',
        maquininha: STONE,
        convenio: null,
        quantidade: 2,
        brutoCentavos: 15334,
        taxaCentavos: 585,
        liquidoCentavos: 14749,
      },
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
    vencimento: '2027-01-02',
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

/** O texto como se lê na tela: cada pedaço separado por espaço (o `text()` cola elementos vizinhos). */
function texto(w: { element: Node }) {
  const partes: string[] = []
  const andar = document.createTreeWalker(w.element, NodeFilter.SHOW_TEXT)
  while (andar.nextNode()) partes.push(andar.currentNode.textContent ?? '')
  return partes.join(' ').replace(/\s+/g, ' ').trim()
}

const global = {
  plugins: [i18n, PrimeVue, ToastService],
  stubs: {
    CadastroGaveta: {
      props: ['titulo', 'visible'],
      template: '<div v-if="visible"><h2>{{ titulo }}</h2><slot /><slot name="pe" /></div>',
    },
  },
}

const montados: VueWrapper[] = []

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 3, 10, 0))
  rota.query = {}
  papel.gerir = true
  recebiveis.agendaDeRecebiveis.mockResolvedValue(agenda())
  recebiveis.parcelasDosRecebiveis.mockResolvedValue({ itens: [parcela()], proximoCursor: null })
  financeiro.listarMaquininhas.mockResolvedValue([{ ...STONE, ativa: true } as never])
  financeiro.listarConvenios.mockResolvedValue([{ ...PETPLANO, ativo: true } as never])
})

afterEach(() => {
  montados.splice(0).forEach((w) => w.unmount())
  vi.clearAllMocks()
  vi.useRealTimers()
})

async function tela() {
  const wrapper = mount(AgendaDeRecebiveis, {
    global: {
      ...global,
      stubs: {
        ...global.stubs,
        UiPagina: {
          props: ['carregando', 'erro', 'resumo'],
          template: '<div><slot name="acoes" /><slot /></div>',
        },
        UiVazioIlustrado: {
          props: ['titulo', 'texto'],
          template: '<div class="vazio">{{ titulo }} {{ texto }}<slot name="acao" /></div>',
        },
        ParcelasDoRecebivelGaveta: true,
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

describe('AgendaDeRecebiveis (a tela)', () => {
  it('pede de hoje a 60 dias, de todas as origens, e mostra os totais', async () => {
    const w = await tela()

    expect(recebiveis.agendaDeRecebiveis).toHaveBeenCalledWith(
      { de: '2026-12-03', ate: '2027-02-01', origem: { tipo: null } },
      { parceiroId: 'p1' },
    )
    expect(texto(w.find('[data-totais]'))).toBe(
      'Líquido a receber R$ 299,49 Bruto R$ 313,34 Taxas e glosas R$ 13,85 Parcelas 3',
    )
    expect(w.find('[data-vencidas]').exists()).toBe(false)
  })

  it('cada dia mostra o líquido, o bruto menos a taxa e as origens; leva às parcelas', async () => {
    const w = await tela()

    const dia = w.find('[data-dia="2027-01-02"]')
    expect(texto(dia)).toContain('sáb., 02/01/2027')
    expect(texto(dia)).toContain('Stone balcão R$ 50,68 · PetPlano R$ 152,00')
    expect(texto(dia.find('[data-liquido]'))).toBe('R$ 202,68')
    expect(texto(dia)).toContain('R$ 213,34 menos R$ 10,66')
    expect(dia.find('a').attributes('data-to')).toContain('"dia":"2027-01-02"')
  })

  it('o quadro por maquininha e convênio traz a adquirente e a quantidade', async () => {
    const w = await tela()

    expect(texto(w.find('[data-origem="maq:m1"]'))).toContain('Stone balcão Stone · 2 parcelas')
    expect(texto(w.find('[data-origem="conv:c1"]'))).toContain('PetPlano Convênio · 1 parcela')
    expect(texto(w.find('[data-origem="conv:c1"]'))).toContain('R$ 160,00 menos R$ 8,00')
  })

  it('a origem e o período vêm do link e mudam o pedido', async () => {
    rota.query = { origem: 'conv:c1', dias: '365' }
    const w = await tela()
    expect(recebiveis.agendaDeRecebiveis).toHaveBeenLastCalledWith(
      { de: '2026-12-03', ate: '2027-12-03', origem: { tipo: 'CONVENIO', convenioId: 'c1' } },
      { parceiroId: 'p1' },
    )

    w.findComponent(SelectButton).vm.$emit('update:modelValue', 30)
    await flushPromises()
    expect(recebiveis.agendaDeRecebiveis).toHaveBeenLastCalledWith(
      { de: '2026-12-03', ate: '2027-01-02', origem: { tipo: 'CONVENIO', convenioId: 'c1' } },
      { parceiroId: 'p1' },
    )
    expect(rota.replace).toHaveBeenLastCalledWith({ query: { origem: 'conv:c1', dias: '30' } })
  })

  it('a maquininha vira tipo CARTAO com o id', async () => {
    rota.query = { origem: 'maq:m1' }
    await tela()

    expect(recebiveis.agendaDeRecebiveis).toHaveBeenLastCalledWith(
      { de: '2026-12-03', ate: '2027-02-01', origem: { tipo: 'CARTAO', maquininhaId: 'm1' } },
      { parceiroId: 'p1' },
    )
  })

  it('as vencidas ficam em destaque e abrem na gaveta', async () => {
    recebiveis.agendaDeRecebiveis.mockResolvedValue(
      agenda({ atrasadas: { quantidade: 2, liquidoCentavos: 19000, maisAntiga: '2026-11-20' } }),
    )
    const w = await tela()

    expect(texto(w.find('[data-vencidas]'))).toContain('Recebíveis vencidos sem conciliação')
    expect(texto(w.find('[data-vencidas]'))).toContain(
      '2 parcelas vencidas, R$ 190,00 de líquido, a mais antiga de 20/11/2026.',
    )
    await w.find('[data-ver-vencidas]').trigger('click')
    expect(rota.replace).toHaveBeenCalledWith({ query: { vencidas: '1' } })
  })

  it('sem nada no período, o vazio ensina e leva à configuração (só quem gere)', async () => {
    recebiveis.agendaDeRecebiveis.mockResolvedValue(
      agenda({
        totais: { quantidade: 0, brutoCentavos: 0, taxaCentavos: 0, liquidoCentavos: 0 },
        dias: [],
        porOrigem: [],
      }),
    )
    const w = await tela()

    expect(texto(w.find('[data-vazio]'))).toContain(
      'Nada a receber de cartão ou convênio neste período',
    )
    expect(w.find('[data-vazio] a').attributes('data-to')).toBe(
      '"/clinica/financeiro/configuracao"',
    )
    expect(w.find('[data-totais]').exists()).toBe(false)
  })

  it('período longo demais: avisa para encurtar', async () => {
    recebiveis.agendaDeRecebiveis.mockResolvedValue(agenda({ truncado: true }))
    const w = await tela()

    expect(texto(w.find('[data-truncado]'))).toContain('escolha um período menor')
  })
})

/* ---------------------------------------------------------------------------- a gaveta */

async function gaveta(extra: { vencidas?: Agenda['atrasadas'] | null } = {}) {
  const wrapper = mount(ParcelasDoRecebivelGaveta, {
    props: {
      origem: { tipo: null },
      hoje: '2026-12-03',
      dias: agenda().dias,
      vencidas: extra.vencidas ?? null,
    },
    global,
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

describe('ParcelasDoRecebivelGaveta', () => {
  it('as parcelas do dia: conta, bandeira, NSU, autorização e o líquido', async () => {
    rota.query = { dia: '2027-01-02' }
    recebiveis.parcelasDosRecebiveis.mockResolvedValue({
      itens: [
        parcela(),
        parcela({
          id: 'p2',
          tipo: 'CONVENIO',
          deTotal: 1,
          valorCentavos: 16000,
          taxaCentavos: 800,
          liquidoCentavos: 15200,
          maquininha: null,
          convenio: PETPLANO,
          bandeira: null,
          nsu: null,
          autorizacao: null,
          comanda: { id: 'cmd93', numero: 93 },
        }),
      ],
      proximoCursor: null,
    })
    const w = await gaveta()

    expect(recebiveis.parcelasDosRecebiveis).toHaveBeenCalledWith(
      { de: '2027-01-02', ate: '2027-01-02', origem: { tipo: null } },
      { parceiroId: 'p1' },
    )
    expect(texto(w.find('h2'))).toBe('Parcelas de sábado, 02/01/2027')
    expect(texto(w.find('[data-total-do-dia]'))).toContain('Líquido a receber R$ 202,68')
    const cartao = w.find('[data-parcela="p1"]')
    expect(texto(cartao.find('[data-conta]'))).toBe('Conta nº 92 · parcela 1 de 3')
    expect(cartao.find('[data-conta]').attributes('data-to')).toBe('"/clinica/caixa/conta/cmd92"')
    expect(texto(cartao.find('[data-origem]'))).toBe('Stone balcão · Mastercard')
    expect(texto(cartao.find('[data-rastro]'))).toBe('NSU 004512 · Autorização A7K2P9')
    expect(texto(cartao)).toContain('R$ 50,68 R$ 53,34 menos R$ 2,66 de taxa')
    const conv = w.find('[data-parcela="p2"]')
    expect(texto(conv.find('[data-conta]'))).toBe('Conta nº 93')
    expect(texto(conv.find('[data-origem]'))).toBe('PetPlano (convênio)')
    expect(conv.find('[data-rastro]').exists()).toBe(false)
    expect(texto(conv)).toContain('R$ 160,00 menos R$ 8,00 de glosa prevista')
  })

  it('cartão sem NSU nem autorização diz que não foram informados', async () => {
    rota.query = { dia: '2027-01-01' }
    recebiveis.parcelasDosRecebiveis.mockResolvedValue({
      itens: [parcela({ nsu: null, autorizacao: null, bandeira: 'VISA', deTotal: 1 })],
      proximoCursor: null,
    })
    const w = await gaveta()

    expect(texto(w.find('[data-rastro]'))).toBe('NSU e autorização não informados no balcão')
  })

  it('as vencidas: da mais antiga até ontem, com o dia em que venceu', async () => {
    rota.query = { vencidas: '1' }
    recebiveis.parcelasDosRecebiveis.mockResolvedValue({
      itens: [parcela({ vencimento: '2026-11-20' })],
      proximoCursor: null,
    })
    const w = await gaveta({
      vencidas: { quantidade: 1, liquidoCentavos: 5068, maisAntiga: '2026-11-20' },
    })

    expect(recebiveis.parcelasDosRecebiveis).toHaveBeenCalledWith(
      { de: '2026-11-20', ate: '2026-12-02', origem: { tipo: null } },
      { parceiroId: 'p1' },
    )
    expect(texto(w.find('h2'))).toBe('Recebíveis vencidos sem conciliação')
    expect(texto(w.find('[data-venceu]'))).toBe('Venceu em 20/11/2026')
  })

  it('"carregar mais" segue o cursor com o mesmo período', async () => {
    rota.query = { dia: '2027-01-02' }
    recebiveis.parcelasDosRecebiveis
      .mockResolvedValueOnce({ itens: [parcela()], proximoCursor: 'c2' })
      .mockResolvedValueOnce({ itens: [parcela({ id: 'p9' })], proximoCursor: null })
    const w = await gaveta()

    await w.find('[data-carregar-mais]').trigger('click')
    await flushPromises()

    expect(recebiveis.parcelasDosRecebiveis).toHaveBeenLastCalledWith(
      { de: '2027-01-02', ate: '2027-01-02', origem: { tipo: null }, cursor: 'c2' },
      { parceiroId: 'p1' },
    )
    expect(w.findAll('[data-parcela]')).toHaveLength(2)
  })

  it('fechada sem dia nem vencidas no link, não pede nada', async () => {
    await gaveta()

    expect(recebiveis.parcelasDosRecebiveis).not.toHaveBeenCalled()
  })
})
