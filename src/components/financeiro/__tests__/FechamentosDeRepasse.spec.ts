/**
 * Repasses › Fechamentos (PJ-YYRYTI). A tela: o resumo, "se fechar agora" (o primeiro desde o dia 1
 * do mês; os seguintes, do dia seguinte ao último), o aviso de quem não tem regra e a lista; "Abrir
 * fechamento" só para quem gere e sem outro em conferência. A gaveta: o período em andamento não
 * fecha ("a partir de amanhã"); fechar manda o total mostrado e, se mudou (`FINANCEIRO_ALTERADO`),
 * relê e mostra o novo; pagar sai da conta bancária padrão (em dinheiro, só a forma); cancelar pede
 * motivo e, fora de ordem, leva ao mais recente. Abrir: o primeiro pede o início; o seguinte começa
 * sozinho; `REPASSE_FECHAMENTO_EM_ABERTO` oferece abrir o que já existe.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import SelectButton from 'primevue/selectbutton'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type {
  CalculoDoFechamento,
  Fechamento,
  LinhaDoFechamento,
  PreviaDoRepasse,
  RegrasDoProfissional,
  ResumoDoProfissional,
} from '@/service/parceiro/financeiro-repasse-service'
import type { ContaFinanceira } from '@/service/parceiro/financeiro-service'
import type { Profissional } from '@/service/parceiro/profissionais-service'

import AbrirFechamentoGaveta from '../AbrirFechamentoGaveta.vue'
import FechamentoGaveta from '../FechamentoGaveta.vue'
import FechamentosDeRepasse from '../FechamentosDeRepasse.vue'

type Repasse = typeof import('@/service/parceiro/financeiro-repasse-service')
type Financeiro = typeof import('@/service/parceiro/financeiro-service')
type Profissionais = typeof import('@/service/parceiro/profissionais-service')

const repasse = vi.hoisted(() => ({
  listarRegrasDeRepasse: vi.fn<Repasse['listarRegrasDeRepasse']>(),
  previaDoRepasse: vi.fn<Repasse['previaDoRepasse']>(),
  resumoDoProfissional: vi.fn<Repasse['resumoDoProfissional']>(),
  listarFechamentos: vi.fn<Repasse['listarFechamentos']>(),
  abrirFechamento: vi.fn<Repasse['abrirFechamento']>(),
  obterFechamento: vi.fn<Repasse['obterFechamento']>(),
  linhasDoFechamento: vi.fn<Repasse['linhasDoFechamento']>(),
  recalcularFechamento: vi.fn<Repasse['recalcularFechamento']>(),
  fecharFechamento: vi.fn<Repasse['fecharFechamento']>(),
  pagarFechamento: vi.fn<Repasse['pagarFechamento']>(),
  cancelarFechamento: vi.fn<Repasse['cancelarFechamento']>(),
}))
const financeiro = vi.hoisted(() => ({
  listarContasFinanceiras: vi.fn<Financeiro['listarContasFinanceiras']>(),
}))
const profissionais = vi.hoisted(() => ({
  listarProfissionais: vi.fn<Profissionais['listarProfissionais']>(),
}))
const rota = vi.hoisted(() => ({
  query: {} as Record<string, string>,
  replace: vi.fn<(destino: unknown) => void>(),
}))
const papel = vi.hoisted(() => ({ gerir: true }))

vi.mock('@/service/parceiro/financeiro-repasse-service', async (importOriginal) => ({
  ...(await importOriginal<Repasse>()),
  ...repasse,
}))
vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Financeiro>()),
  ...financeiro,
}))
vi.mock('@/service/parceiro/profissionais-service', async (importOriginal) => ({
  ...(await importOriginal<Profissionais>()),
  ...profissionais,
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

const HELENA = { id: 'prof1', nome: 'Dra. Helena Duarte', crmv: null }

function fechamento(extra: Partial<Fechamento> = {}): Fechamento {
  return {
    id: 'f1',
    profissional: HELENA,
    inicio: '2026-11-01',
    fim: '2026-11-30',
    status: 'ABERTO',
    baseCentavos: 16000,
    totalCentavos: 4800,
    linhas: 2,
    observacao: null,
    criadoEm: '2026-12-01T10:00:00.000Z',
    versao: 1,
    ...extra,
  }
}

function linha(extra: Partial<LinhaDoFechamento> = {}): LinhaDoFechamento {
  return {
    id: 'l1',
    itemDaComandaId: 'i1',
    comanda: { id: 'c91', numero: 91, competencia: '2026-11-20' },
    descricao: 'Consulta clínica',
    quantidade: 1,
    totalDoItemCentavos: 16000,
    regra: {
      id: 'r1',
      modo: 'PERCENTUAL',
      percentualBp: 3000,
      valorFixoCentavos: null,
      alvo: 'PADRAO',
    },
    baseCentavos: 16000,
    valorCentavos: 4800,
    ativo: true,
    ...extra,
  }
}

const estorno = linha({
  id: 'l2',
  comanda: { id: 'c80', numero: 80, competencia: '2026-11-10' },
  descricao: 'Vacina V10',
  baseCentavos: -4000,
  valorCentavos: -1200,
})

function previa(extra: Partial<PreviaDoRepasse> = {}): PreviaDoRepasse {
  return {
    profissional: HELENA,
    inicio: '2026-12-01',
    fim: '2026-12-03',
    baseCentavos: 16000,
    totalCentavos: 4800,
    linhas: 1,
    semRegra: { itens: 0, baseCentavos: 0 },
    fechamentoAbertoId: null,
    ...extra,
  }
}

function resumo(extra: Partial<ResumoDoProfissional> = {}): ResumoDoProfissional {
  return {
    profissional: HELENA,
    aPagarCentavos: 0,
    aPagar: [],
    emAberto: null,
    ultimoPago: null,
    pagoNoAnoCentavos: 0,
    ...extra,
  }
}

function regras(comRegra = true): RegrasDoProfissional {
  return {
    profissional: HELENA,
    padrao: comRegra
      ? {
          id: 'r1',
          profissionalId: 'prof1',
          alvo: 'PADRAO',
          item: null,
          categoria: null,
          modo: 'PERCENTUAL',
          percentualBp: 3000,
          valorFixoCentavos: null,
          descontarTaxaDeCartao: false,
          vigenteDesde: '2026-12-01',
          vigenteAte: null,
          vigenteHoje: true,
          criadoEm: '2026-12-01T10:00:00.000Z',
        }
      : null,
    porCategoria: [],
    porItem: [],
    futuras: [],
    encerradas: [],
  }
}

function conta(extra: Partial<ContaFinanceira>): ContaFinanceira {
  return {
    id: 'x',
    nome: 'Conta',
    tipo: 'BANCO',
    banco: null,
    agencia: null,
    numero: null,
    padrao: false,
    ativa: true,
    ...extra,
  }
}

const CONTAS = [
  conta({ id: 'caixa', nome: 'Caixa', tipo: 'CAIXA', padrao: true }),
  conta({ id: 'itau', nome: 'Itaú PJ' }),
  conta({ id: 'banco', nome: 'Conta bancária', padrao: true }),
  conta({ id: 'velha', nome: 'Banco antigo', ativa: false }),
]

function erroDaApi(codigo: string, detalhes: Record<string, unknown> = {}, status = 409) {
  return new ApiError(`erro ${codigo}`, status, undefined, undefined, { codigo, detalhes })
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
const texto = (w: { text: () => string }) => w.text().replace(/\s+/g, ' ')

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 3, 10, 0))
  rota.query = {}
  papel.gerir = true
  profissionais.listarProfissionais.mockResolvedValue([
    { id: 'prof2', nome: 'Dr. Bruno Lima' } as Profissional,
    { id: 'prof1', nome: 'Dra. Helena Duarte' } as Profissional,
  ])
  repasse.listarRegrasDeRepasse.mockResolvedValue({
    hoje: '2026-12-03',
    profissionais: [regras()],
    truncado: false,
  })
  repasse.listarFechamentos.mockResolvedValue({ itens: [], proximoCursor: null })
  repasse.resumoDoProfissional.mockResolvedValue(resumo())
  repasse.previaDoRepasse.mockResolvedValue(previa())
  financeiro.listarContasFinanceiras.mockResolvedValue(CONTAS)
})

afterEach(() => {
  montados.splice(0).forEach((w) => w.unmount())
  vi.clearAllMocks()
  vi.useRealTimers()
})

/* ------------------------------------------------------------------------------- a tela */

async function tela() {
  const wrapper = mount(FechamentosDeRepasse, {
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
        FechamentoGaveta: true,
        AbrirFechamentoGaveta: true,
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

describe('FechamentosDeRepasse (a tela)', () => {
  it('o primeiro fechamento: a prévia vai do dia 1 do mês até hoje, e dá para abrir', async () => {
    rota.query = { profissional: 'prof1' }
    const w = await tela()

    expect(repasse.listarFechamentos).toHaveBeenCalledWith(
      { profissionalId: 'prof1' },
      { parceiroId: 'p1' },
    )
    expect(repasse.previaDoRepasse).toHaveBeenCalledWith(
      { profissionalId: 'prof1', fim: '2026-12-03', inicio: '2026-12-01' },
      { parceiroId: 'p1' },
    )
    const caixa = w.find('[data-previa]')
    expect(texto(caixa)).toContain('Se fechar agora, Dra. Helena Duarte recebe')
    expect(texto(caixa)).toContain('de 01/12/2026 a 03/12/2026')
    expect(texto(w.find('[data-previa-total]'))).toBe('R$ 48,00')
    expect(texto(caixa)).toContain('1 linha, sobre R$ 160,00 recebidos')
    expect(w.find('[data-sem-fechamento]').exists()).toBe(true)
    expect(w.find('[data-sem-regra-geral]').exists()).toBe(false)
    expect(w.find('[data-abrir-fechamento]').exists()).toBe(true)
  })

  it('com fechamento anterior, a prévia começa sozinha e a lista mostra cada situação', async () => {
    rota.query = { profissional: 'prof1' }
    repasse.listarFechamentos.mockResolvedValue({
      itens: [
        fechamento({ id: 'f3', status: 'CANCELADO', inicio: '2026-12-01', fim: '2026-12-02' }),
        fechamento({ id: 'f2', status: 'FECHADO' }),
        fechamento({ id: 'f1', status: 'PAGO', inicio: '2026-10-01', fim: '2026-10-31' }),
      ],
      proximoCursor: null,
    })
    const w = await tela()

    expect(repasse.previaDoRepasse).toHaveBeenCalledWith(
      { profissionalId: 'prof1', fim: '2026-12-03', inicio: null },
      { parceiroId: 'p1' },
    )
    const cancelado = w.find('[data-fechamento="f3"]')
    expect(texto(cancelado)).toContain('Cancelado')
    expect(cancelado.find('.fr__cancelado').exists()).toBe(true)
    expect(texto(w.find('[data-fechamento="f2"]'))).toContain('de 01/11/2026 a 30/11/2026')
    expect(texto(w.find('[data-fechamento="f2"]'))).toContain('Fechado')
    expect(texto(w.find('[data-fechamento="f1"]'))).toContain('Pago')
    expect(w.find('[data-fechamento="f2"] a').attributes('data-to')).toContain('"fechamento":"f2"')
  })

  it('com um em conferência, o resumo leva a ele e não há "Abrir fechamento"', async () => {
    rota.query = { profissional: 'prof1' }
    repasse.resumoDoProfissional.mockResolvedValue(
      resumo({ emAberto: fechamento({ id: 'f9', inicio: '2026-12-01', fim: '2026-12-03' }) }),
    )
    const w = await tela()

    expect(texto(w.find('[data-em-aberto]'))).toBe('de 01/12/2026 a 03/12/2026')
    expect(w.find('[data-em-aberto]').attributes('data-to')).toContain('"fechamento":"f9"')
    expect(w.find('[data-abrir-fechamento]').exists()).toBe(false)
  })

  it('quem só lê não vê "Abrir fechamento"', async () => {
    papel.gerir = false
    const w = await tela()

    expect(w.find('[data-previa]').exists()).toBe(true)
    expect(w.find('[data-abrir-fechamento]').exists()).toBe(false)
  })

  it('sem regra, avisa que nada entra no repasse e leva às regras', async () => {
    rota.query = { profissional: 'prof1' }
    repasse.listarRegrasDeRepasse.mockResolvedValue({
      hoje: '2026-12-03',
      profissionais: [regras(false)],
      truncado: false,
    })
    repasse.previaDoRepasse.mockResolvedValue(
      previa({
        baseCentavos: 0,
        totalCentavos: 0,
        linhas: 0,
        semRegra: { itens: 1, baseCentavos: 16000 },
      }),
    )
    const w = await tela()

    const vazio = w.find('[data-sem-regra-geral]')
    expect(texto(vazio)).toContain('Sem regra de repasse')
    expect(texto(vazio)).toContain('Cadastrar regra')
    expect(texto(w.find('[data-sem-regra]'))).toContain(
      '1 item sem regra ficou de fora (R$ 160,00)',
    )
    expect(w.find('[data-sem-regra] a').attributes('data-to')).toContain(
      '/clinica/repasses/regras?profissional=prof1',
    )
  })
})

/* ---------------------------------------------------------------------------- a gaveta */

async function gaveta(cabeca: Fechamento, linhas: LinhaDoFechamento[] = [linha(), estorno]) {
  rota.query = { fechamento: cabeca.id }
  repasse.obterFechamento.mockResolvedValue(cabeca)
  repasse.linhasDoFechamento.mockResolvedValue({ itens: linhas, proximoCursor: null })
  const wrapper = mount(FechamentoGaveta, { global })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

describe('FechamentoGaveta (conferir, fechar, pagar e cancelar)', () => {
  it('mostra o cabeçalho e as linhas; o estorno vem marcado', async () => {
    const w = await gaveta(fechamento())

    expect(texto(w.find('h2'))).toBe('Repasse de Dra. Helena Duarte')
    expect(texto(w.find('[data-selo]'))).toBe('Em conferência')
    expect(texto(w.find('[data-periodo]'))).toBe('de 01/11/2026 a 30/11/2026')
    expect(texto(w.find('[data-total]'))).toBe('R$ 48,00')
    expect(texto(w.find('[data-linha="l1"]'))).toContain('Conta nº 91 · 20/11/2026')
    expect(texto(w.find('[data-linha="l1"]'))).toContain('30% do recebido')
    const linhaDoEstorno = w.find('[data-linha="l2"]')
    expect(linhaDoEstorno.find('[data-estorno]').exists()).toBe(true)
    expect(linhaDoEstorno.classes()).toContain('fg__linha--estorno')
    expect(texto(linhaDoEstorno)).toContain('-R$ 12,00')
  })

  it('o período que acaba hoje não fecha: "a partir de amanhã"', async () => {
    const w = await gaveta(fechamento({ inicio: '2026-12-01', fim: '2026-12-03' }))

    expect(texto(w.find('[data-em-andamento]'))).toBe('Você poderá fechar a partir de amanhã.')
    expect(w.find('[data-fechar]').exists()).toBe(false)
    expect(w.find('[data-recalcular]').exists()).toBe(true)
    expect(w.find('[data-cancelar]').exists()).toBe(true)
  })

  it('o período que acaba depois diz o dia em que poderá fechar', async () => {
    const w = await gaveta(fechamento({ inicio: '2026-12-01', fim: '2026-12-10' }))

    expect(texto(w.find('[data-em-andamento]'))).toBe('Você poderá fechar a partir de 11/12/2026.')
  })

  it('fechar confirma o total e manda o total que a tela mostrou', async () => {
    repasse.fecharFechamento.mockResolvedValue(fechamento({ status: 'FECHADO' }))
    const w = await gaveta(fechamento())

    await w.find('[data-fechar]').trigger('click')
    expect(texto(w.find('[data-confirmar-fechar]'))).toContain('Fechar com o total de R$ 48,00?')
    await w.find('[data-sim-fechar]').trigger('click')
    await flushPromises()

    expect(repasse.fecharFechamento).toHaveBeenCalledWith('f1', 4800, { parceiroId: 'p1' })
    expect(texto(w.find('[data-selo]'))).toBe('Fechado')
    expect(w.emitted('mudou')).toHaveLength(1)
    expect(w.find('[data-pagar-abrir]').exists()).toBe(true)
  })

  it('se o total mudou no meio do caminho, relê e mostra o novo antes de fechar', async () => {
    repasse.fecharFechamento.mockRejectedValue(
      erroDaApi('FINANCEIRO_ALTERADO', { totalCentavos: 5400 }),
    )
    const w = await gaveta(fechamento())
    repasse.obterFechamento.mockResolvedValue(fechamento({ totalCentavos: 5400 }))

    await w.find('[data-fechar]').trigger('click')
    await w.find('[data-sim-fechar]').trigger('click')
    await flushPromises()

    expect(texto(w.find('[data-erro-acao]'))).toContain(
      'O total mudou para R$ 54,00: confira as linhas de novo antes de fechar.',
    )
    expect(texto(w.find('[data-total]'))).toBe('R$ 54,00')
    expect(w.find('[data-confirmar-fechar]').exists()).toBe(false)
  })

  it('total negativo não fecha e explica o que fazer', async () => {
    repasse.fecharFechamento.mockRejectedValue(erroDaApi('REPASSE_TOTAL_NEGATIVO', {}, 422))
    const w = await gaveta(fechamento({ totalCentavos: -1200 }), [estorno])

    await w.find('[data-fechar]').trigger('click')
    await w.find('[data-sim-fechar]').trigger('click')
    await flushPromises()

    expect(texto(w.find('[data-erro-acao]'))).toContain('O total ficou negativo')
  })

  it('pagar sai da conta bancária padrão, no dia de hoje', async () => {
    repasse.pagarFechamento.mockResolvedValue(fechamento({ status: 'PAGO' }))
    const w = await gaveta(fechamento({ status: 'FECHADO' }))

    await w.find('[data-pagar-abrir]').trigger('click')
    await flushPromises()
    expect(financeiro.listarContasFinanceiras).toHaveBeenCalledWith({ parceiroId: 'p1' })
    expect(texto(w.find('[data-sim-pagar]'))).toBe('Pagar R$ 48,00')

    await w.find('form[data-pagar]').trigger('submit')
    await flushPromises()

    expect(repasse.pagarFechamento).toHaveBeenCalledWith(
      'f1',
      { forma: 'PIX', contaFinanceiraId: 'banco', dataDoPagamento: '2026-12-03' },
      { parceiroId: 'p1' },
    )
    expect(texto(w.find('[data-selo]'))).toBe('Pago')
    expect(w.emitted('mudou')).toHaveLength(1)
  })

  it('em dinheiro só vai a forma; com o caixa fechado, pede para abrir', async () => {
    repasse.pagarFechamento.mockRejectedValue(erroDaApi('CAIXA_NAO_ABERTO'))
    const w = await gaveta(fechamento({ status: 'FECHADO' }))

    await w.find('[data-pagar-abrir]').trigger('click')
    await flushPromises()
    w.findComponent(SelectButton).vm.$emit('update:modelValue', 'DINHEIRO')
    await flushPromises()
    expect(w.find('[data-dinheiro]').exists()).toBe(true)
    expect(w.find('[data-conta]').exists()).toBe(false)

    await w.find('form[data-pagar]').trigger('submit')
    await flushPromises()

    expect(repasse.pagarFechamento).toHaveBeenCalledWith(
      'f1',
      { forma: 'DINHEIRO' },
      { parceiroId: 'p1' },
    )
    expect(texto(w.find('[data-erro-acao]'))).toContain('Abra o seu caixa para pagar em dinheiro.')
  })

  it('o fechamento com total zero não tem "Pagar"', async () => {
    const w = await gaveta(fechamento({ status: 'FECHADO', totalCentavos: 0 }), [])

    expect(w.find('[data-pagar-abrir]').exists()).toBe(false)
    expect(w.find('[data-cancelar]').exists()).toBe(true)
  })

  it('cancelar pede motivo; fora de ordem, leva ao mais recente', async () => {
    repasse.cancelarFechamento.mockRejectedValue(
      erroDaApi('REPASSE_FORA_DE_ORDEM', { fechamentoId: 'f2' }),
    )
    const w = await gaveta(fechamento({ status: 'FECHADO' }))

    await w.find('[data-cancelar]').trigger('click')
    expect(texto(w.find('form[data-cancelar-form]'))).toContain(
      'Cancelado, o período volta a ficar livre',
    )
    await w.find('#fg-motivo').setValue('curto')
    await w.find('form[data-cancelar-form]').trigger('submit')
    await flushPromises()
    expect(repasse.cancelarFechamento).not.toHaveBeenCalled()
    expect(texto(w.find('form[data-cancelar-form]'))).toContain('Escreva de 10 a 300 letras.')

    await w.find('#fg-motivo').setValue('  Lançado com a regra errada  ')
    await w.find('form[data-cancelar-form]').trigger('submit')
    await flushPromises()

    expect(repasse.cancelarFechamento).toHaveBeenCalledWith('f1', 'Lançado com a regra errada', {
      parceiroId: 'p1',
    })
    expect(texto(w.find('[data-erro-acao]'))).toContain(
      'Só dá para cancelar o fechamento mais recente',
    )
    await w.find('[data-mais-recente]').trigger('click')
    expect(rota.replace).toHaveBeenCalledWith({ query: { fechamento: 'f2' } })
  })

  it('o pago avisa que cancelar estorna o pagamento', async () => {
    const w = await gaveta(
      fechamento({ status: 'PAGO', pagoEm: '2026-12-02T13:00:00.000Z', lancamentoId: 'lan1' }),
    )

    await w.find('[data-cancelar]').trigger('click')
    expect(texto(w.find('form[data-cancelar-form]'))).toContain(
      'Este fechamento está pago: cancelar estorna o pagamento no livro.',
    )
  })

  it('o cancelado não tem ações; quem só lê também não', async () => {
    const cancelado = await gaveta(
      fechamento({ status: 'CANCELADO', motivoCancelamento: 'Regra errada no mês' }),
    )
    expect(texto(cancelado)).toContain('Regra errada no mês')
    expect(cancelado.find('[data-cancelar]').exists()).toBe(false)

    papel.gerir = false
    const soLe = await gaveta(fechamento({ id: 'f5' }))
    expect(soLe.find('[data-cancelar]').exists()).toBe(false)
    expect(soLe.find('[data-recalcular]').exists()).toBe(false)
  })

  it('de outra clínica (403), diz que não encontrou', async () => {
    rota.query = { fechamento: 'f-outra' }
    repasse.obterFechamento.mockRejectedValue(erroDaApi('PROIBIDO', {}, 403))
    repasse.linhasDoFechamento.mockResolvedValue({ itens: [], proximoCursor: null })
    const w = mount(FechamentoGaveta, { global })
    montados.push(w)
    await flushPromises()

    expect(texto(w)).toContain('Este fechamento não foi encontrado nesta clínica.')
  })
})

/* ------------------------------------------------------------------------------- abrir */

function calculo(extra: Partial<CalculoDoFechamento> = {}): CalculoDoFechamento {
  return { ...fechamento({ id: 'novo' }), semRegra: { itens: 0, baseCentavos: 0 }, ...extra }
}

async function abrir(ultimo: Fechamento | null) {
  const wrapper = mount(AbrirFechamentoGaveta, {
    props: { visible: true, profissional: HELENA, ultimo, hoje: '2026-12-03' },
    global,
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

describe('AbrirFechamentoGaveta', () => {
  it('o primeiro pede o início; por padrão vai do dia 1 até ontem', async () => {
    repasse.abrirFechamento.mockResolvedValue(calculo())
    const w = await abrir(null)

    expect(w.find('[data-inicio]').exists()).toBe(true)
    expect(w.find('[data-inicio-fixo]').exists()).toBe(false)
    expect(texto(w.find('[data-periodo-escolhido]'))).toContain('de 01/12/2026 a 02/12/2026')
    expect(repasse.previaDoRepasse).toHaveBeenLastCalledWith(
      { profissionalId: 'prof1', fim: '2026-12-02', inicio: '2026-12-01' },
      { parceiroId: 'p1' },
    )

    await w.find('form#abrir-fechamento').trigger('submit')
    await flushPromises()

    expect(repasse.abrirFechamento).toHaveBeenCalledWith(
      { profissionalId: 'prof1', fim: '2026-12-02', inicio: '2026-12-01' },
      { parceiroId: 'p1' },
    )
    expect(w.emitted('aberto')?.[0]).toEqual([calculo()])
    expect(w.emitted('update:visible')?.[0]).toEqual([false])
  })

  it('o seguinte começa no dia seguinte ao último e não manda o início', async () => {
    repasse.abrirFechamento.mockResolvedValue(calculo())
    const w = await abrir(fechamento({ status: 'PAGO', fim: '2026-11-30' }))

    expect(w.find('[data-inicio]').exists()).toBe(false)
    expect(texto(w.find('[data-inicio-fixo]'))).toContain('Começa em 01/12/2026')
    expect(repasse.previaDoRepasse).toHaveBeenLastCalledWith(
      { profissionalId: 'prof1', fim: '2026-12-02', inicio: null },
      { parceiroId: 'p1' },
    )
    await w.find('#af-obs').setValue('Primeira quinzena')
    await w.find('form#abrir-fechamento').trigger('submit')
    await flushPromises()

    expect(repasse.abrirFechamento).toHaveBeenCalledWith(
      { profissionalId: 'prof1', fim: '2026-12-02', observacao: 'Primeira quinzena' },
      { parceiroId: 'p1' },
    )
  })

  it('o último acabou ontem: o fim de saída é hoje', async () => {
    const w = await abrir(fechamento({ status: 'FECHADO', fim: '2026-12-02' }))

    expect(texto(w.find('[data-inicio-fixo]'))).toContain('Começa em 03/12/2026')
    expect(texto(w.find('[data-periodo-escolhido]'))).toContain('de 03/12/2026 a 03/12/2026')
  })

  it('mostra a prévia do período com o aviso dos itens sem regra', async () => {
    repasse.previaDoRepasse.mockResolvedValue(
      previa({ semRegra: { itens: 2, baseCentavos: 5000 } }),
    )
    const w = await abrir(null)

    const caixa = w.find('[data-previa-abrir]')
    expect(texto(caixa)).toContain('R$ 160,00')
    expect(texto(caixa)).toContain('R$ 48,00')
    expect(texto(w.find('[data-sem-regra]'))).toContain(
      '2 itens sem regra ficaram de fora (R$ 50,00)',
    )
  })

  it('já há um em conferência: oferece abrir esse', async () => {
    repasse.abrirFechamento.mockRejectedValue(
      erroDaApi('REPASSE_FECHAMENTO_EM_ABERTO', { fechamentoId: 'f9' }),
    )
    const w = await abrir(null)

    await w.find('form#abrir-fechamento').trigger('submit')
    await flushPromises()
    expect(texto(w.find('[data-erro-abrir]'))).toContain(
      'Já há um fechamento em conferência para este profissional.',
    )
    await w.find('[data-abrir-esse]').trigger('click')

    expect(w.emitted('abrir')?.[0]).toEqual(['f9'])
    expect(w.emitted('update:visible')?.[0]).toEqual([false])
  })

  it('início diferente do esperado: diz em que dia começa', async () => {
    repasse.abrirFechamento.mockRejectedValue(
      new ApiError('Período inválido', 400, undefined, 'INICIO_DIFERENTE', {
        codigo: 'FINANCEIRO_PERIODO_INVALIDO',
        detalhes: { inicioEsperado: '2026-12-01' },
      }),
    )
    const w = await abrir(null)

    await w.find('form#abrir-fechamento').trigger('submit')
    await flushPromises()

    expect(texto(w.find('[data-erro-abrir]'))).toContain(
      'O próximo fechamento começa em 01/12/2026.',
    )
  })
})
