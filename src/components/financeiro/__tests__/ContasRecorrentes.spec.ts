/**
 * Financeiro › Recorrentes (PJ-2PH1SL). As contas de mês: o vencimento no mês curto e o que nasce ao
 * criar (o mês corrente e o seguinte, dentro do início e do fim). A tela: o vazio que ensina, a
 * linha e o filtro. A gaveta: criar manda o corpo com a `Idempotency-Key`, o início no passado volta
 * ao campo, editar manda só o que mudou e avisa que vale para os meses não gerados. O detalhe: as
 * contas geradas levam a A pagar; encerrar oferece cancelar as que seguem em aberto, uma a uma.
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
import type { Recorrencia } from '@/service/parceiro/financeiro-a-pagar-service'

import { mesesDaRecorrencia, somarMeses, vencimentoNoMes } from '../a-pagar'
import ContasRecorrentes from '../ContasRecorrentes.vue'
import DetalheDaRecorrenciaGaveta from '../DetalheDaRecorrenciaGaveta.vue'
import RecorrenciaGaveta from '../RecorrenciaGaveta.vue'

type APagar = typeof import('@/service/parceiro/financeiro-a-pagar-service')
type Financeiro = typeof import('@/service/parceiro/financeiro-service')

const aPagar = vi.hoisted(() => ({
  listarRecorrencias: vi.fn<APagar['listarRecorrencias']>(),
  obterRecorrencia: vi.fn<APagar['obterRecorrencia']>(),
  criarRecorrencia: vi.fn<APagar['criarRecorrencia']>(),
  editarRecorrencia: vi.fn<APagar['editarRecorrencia']>(),
  encerrarRecorrencia: vi.fn<APagar['encerrarRecorrencia']>(),
  cancelarContaAPagar: vi.fn<APagar['cancelarContaAPagar']>(),
}))
const financeiro = vi.hoisted(() => ({
  listarCategorias: vi.fn<Financeiro['listarCategorias']>(),
  listarFornecedores: vi.fn<Financeiro['listarFornecedores']>(),
}))
const rota = vi.hoisted(() => ({
  query: {} as Record<string, string>,
  replace: vi.fn<(destino: unknown) => void>(),
}))
const papel = vi.hoisted(() => ({ gerir: true }))

vi.mock('@/service/parceiro/financeiro-a-pagar-service', async (importOriginal) => ({
  ...(await importOriginal<APagar>()),
  ...aPagar,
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
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    parceiroQuery: () => ({ parceiroId: 'p1' }),
    store: { temPermissao: (chave: string) => chave !== 'financeiro.gerir' || papel.gerir },
  }),
}))

i18n.global.locale.value = 'pt'

function recorrencia(extra: Partial<Recorrencia> = {}): Recorrencia {
  return {
    id: 'r1',
    descricao: 'Aluguel',
    valorCentavos: 300000,
    diaDoVencimento: 31,
    inicio: '2026-12',
    fim: null,
    ativa: true,
    ultimoMesGerado: '2027-01',
    fornecedor: { id: 'f1', nome: 'Imobiliária Centro' },
    categoria: { id: 'alug', nome: 'Aluguel' } as Recorrencia['categoria'],
    criadoEm: '2026-12-03T13:00:00Z',
    contas: [
      { contaId: 'c12', competencia: '2026-12-01', valorTotalCentavos: 300000, situacao: 'ABERTA' },
      { contaId: 'c01', competencia: '2027-01-01', valorTotalCentavos: 300000, situacao: 'ABERTA' },
    ],
    ...extra,
  }
}

const CATEGORIAS = [
  { id: 'alug', nome: 'Aluguel', grupo: 'DESPESA_FIXA', ativa: true },
  { id: 'net', nome: 'Água, luz, internet e telefone', grupo: 'DESPESA_FIXA', ativa: true },
  { id: 'rec', nome: 'Consultas', grupo: 'RECEITA', ativa: true },
] as never[]

/** O texto como se lê na tela: cada pedaço separado por espaço. */
function texto(w: { element: Node }) {
  const partes: string[] = []
  const andar = document.createTreeWalker(w.element, NodeFilter.SHOW_TEXT)
  while (andar.nextNode()) partes.push(andar.currentNode.textContent ?? '')
  return partes.join(' ').replace(/\s+/g, ' ').trim()
}

const gaveta = {
  props: ['titulo', 'visible'],
  emits: ['fechou', 'update:visible'],
  template: '<div v-if="visible"><h2>{{ titulo }}</h2><slot /><slot name="pe" /></div>',
}
const global = { plugins: [i18n, PrimeVue, ToastService], stubs: { CadastroGaveta: gaveta } }
const montados: VueWrapper[] = []

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 3, 10, 0))
  rota.query = {}
  papel.gerir = true
  aPagar.listarRecorrencias.mockResolvedValue({ itens: [], proximoCursor: null })
  aPagar.obterRecorrencia.mockResolvedValue(recorrencia())
  aPagar.criarRecorrencia.mockImplementation(async (corpo) =>
    recorrencia({ ...corpo, fornecedor: null, id: 'r9' } as never),
  )
  aPagar.editarRecorrencia.mockResolvedValue(recorrencia({ valorCentavos: 320000 }))
  aPagar.encerrarRecorrencia.mockResolvedValue({
    recorrencia: recorrencia({ ativa: false, fim: '2027-01' }),
    contasEmAberto: [
      { contaId: 'c01', competencia: '2027-01-01', valorTotalCentavos: 300000, situacao: 'ABERTA' },
      { contaId: 'c12', competencia: '2026-12-01', valorTotalCentavos: 300000, situacao: 'ABERTA' },
    ],
  })
  aPagar.cancelarContaAPagar.mockResolvedValue({} as never)
  financeiro.listarCategorias.mockResolvedValue(CATEGORIAS)
  financeiro.listarFornecedores.mockResolvedValue({ itens: [], proximoCursor: null })
})

afterEach(() => {
  montados.splice(0).forEach((w) => w.unmount())
  vi.clearAllMocks()
  vi.useRealTimers()
})

/* ---------------------------------------------------------------------------- as contas */

describe('as contas de mês da recorrente', () => {
  it('o mês curto vence no último dia e o seguinte volta ao dia', () => {
    expect(vencimentoNoMes('2027-02', 31)).toBe('2027-02-28')
    expect(vencimentoNoMes('2028-02', 31)).toBe('2028-02-29')
    expect(vencimentoNoMes('2027-03', 31)).toBe('2027-03-31')
    expect(somarMeses('2026-12', 1)).toBe('2027-01')
    expect(somarMeses('2027-01', -1)).toBe('2026-12')
  })

  it('ao criar nascem o mês corrente e o seguinte, dentro do início e do fim', () => {
    expect(mesesDaRecorrencia('2026-12', null, '2026-12')).toEqual({
      agora: ['2026-12', '2027-01'],
      depois: '2027-02',
    })
    expect(mesesDaRecorrencia('2027-01', null, '2026-12')).toEqual({
      agora: ['2027-01'],
      depois: '2027-02',
    })
    expect(mesesDaRecorrencia('2027-03', null, '2026-12')).toEqual({
      agora: [],
      depois: '2027-03',
    })
    expect(mesesDaRecorrencia('2026-12', '2026-12', '2026-12')).toEqual({
      agora: ['2026-12'],
      depois: null,
    })
  })
})

/* ------------------------------------------------------------------------------- a tela */

async function tela() {
  const wrapper = mount(ContasRecorrentes, {
    global: {
      ...global,
      stubs: {
        ...global.stubs,
        UiPagina: {
          props: ['carregando', 'erro', 'resumo'],
          template: '<div><slot name="acoes" /><slot /></div>',
        },
        UiVazioIlustrado: {
          props: ['titulo', 'texto', 'passos'],
          template:
            '<div class="vazio">{{ titulo }} {{ texto }}<span v-for="p in passos" :key="p.id">{{ p.titulo }} {{ p.acao?.rotulo }}</span></div>',
        },
        RecorrenciaGaveta: true,
        DetalheDaRecorrenciaGaveta: true,
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

describe('Recorrentes (a tela)', () => {
  it('sem nenhuma: o vazio ensina e chama "Nova recorrente"', async () => {
    const w = await tela()

    expect(aPagar.listarRecorrencias).toHaveBeenCalledWith(
      { situacao: 'ATIVAS' },
      { parceiroId: 'p1' },
    )
    const vazio = texto(w.find('[data-vazio]'))
    expect(vazio).toContain(
      'Nenhuma conta recorrente Contas que se repetem todo mês aparecem sozinhas um mês antes de vencer.',
    )
    expect(vazio).toContain('Cadastre a conta fixa Nova recorrente')
    expect(w.find('[data-nova-recorrencia]').exists()).toBe(true)
  })

  it('a linha diz o dia, a categoria, o período e o valor por mês, e abre o detalhe', async () => {
    aPagar.listarRecorrencias.mockResolvedValue({
      itens: [
        recorrencia(),
        recorrencia({
          id: 'r2',
          descricao: 'Internet',
          ativa: false,
          fim: '2027-01',
          fornecedor: null,
        }),
      ],
      proximoCursor: null,
    })
    const w = await tela()

    const aluguel = w.find('[data-recorrencia="Aluguel"]')
    expect(texto(aluguel)).toBe(
      'Aluguel Todo dia 31 · Aluguel · Imobiliária Centro De dezembro de 2026 em diante, sem fim R$ 3.000,00 por mês',
    )
    expect(aluguel.find('a').attributes('data-to')).toContain('"recorrencia":"r1"')
    expect(texto(w.find('[data-recorrencia="Internet"]'))).toContain(
      'Internet Encerrada Todo dia 31 · Aluguel De dezembro de 2026 a janeiro de 2027',
    )

    w.findComponent(SelectButton).vm.$emit('update:modelValue', 'ENCERRADAS')
    await flushPromises()
    expect(aPagar.listarRecorrencias).toHaveBeenLastCalledWith(
      { situacao: 'ENCERRADAS' },
      { parceiroId: 'p1' },
    )
  })

  it('quem só lê não vê "Nova recorrente" nem a gaveta de criar', async () => {
    papel.gerir = false
    const w = await tela()

    expect(w.find('[data-nova-recorrencia]').exists()).toBe(false)
    expect(w.findComponent(RecorrenciaGaveta).exists()).toBe(false)
  })
})

/* ------------------------------------------------------------------------------ a gaveta */

async function formulario(r: Recorrencia | null = null) {
  const wrapper = mount(RecorrenciaGaveta, {
    props: { visible: true, recorrencia: r, categorias: CATEGORIAS, hoje: '2026-12-03' },
    global,
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

async function avancar(w: VueWrapper) {
  await w.find('form').trigger('submit')
  await flushPromises()
}

async function preencherMes(w: VueWrapper, valor: number, dia: number) {
  const [campoValor, campoDia] = w.findAllComponents(InputNumber)
  campoValor?.vm.$emit('update:modelValue', valor)
  campoDia?.vm.$emit('update:modelValue', dia)
  await flushPromises()
}

describe('a gaveta da recorrente', () => {
  it('cria o Aluguel do dia 31 com a chave de idempotência e mostra o que nasce', async () => {
    const w = await formulario()

    await avancar(w)
    expect(texto(w)).toContain('Escreva o que é esta conta.')
    await w.find('[data-campo-descricao]').setValue('Aluguel')
    w.findComponent(Select).vm.$emit('update:modelValue', 'alug')
    await avancar(w)

    await preencherMes(w, 3000, 31)
    const previa = texto(w.find('[data-previa]'))
    expect(previa).toContain('dezembro de 2026 vence 31/12/2026 R$ 3.000,00')
    expect(previa).toContain('janeiro de 2027 vence 31/01/2027')
    expect(previa).toContain('Vence no domingo')
    expect(previa).toContain('a de fevereiro de 2027 (vence 28/02/2027) aparece em janeiro de 2027')

    await avancar(w)
    expect(aPagar.criarRecorrencia).toHaveBeenCalledWith(
      {
        descricao: 'Aluguel',
        categoriaId: 'alug',
        valorCentavos: 300000,
        diaDoVencimento: 31,
        inicio: '2026-12',
      },
      expect.any(String),
      { parceiroId: 'p1' },
    )
    expect(w.emitted('salva')?.[0]?.[1]).toBe(true)
    expect(w.emitted('update:visible')?.[0]).toEqual([false])
  })

  it('o início no passado volta ao campo com o mês de agora', async () => {
    aPagar.criarRecorrencia.mockRejectedValueOnce(
      new ApiError('A recorrência não vale.', 400, undefined, 'INICIO_NO_PASSADO', {
        codigo: 'RECORRENCIA_INVALIDA',
        detalhes: { reason: 'INICIO_NO_PASSADO', mesAtual: '2026-12' },
      }),
    )
    const w = await formulario()
    await w.find('[data-campo-descricao]').setValue('Internet')
    w.findComponent(Select).vm.$emit('update:modelValue', 'net')
    await avancar(w)
    await preencherMes(w, 150, 10)
    await avancar(w)

    expect(texto(w.find('[data-erro-inicio]'))).toBe('O primeiro mês é dezembro de 2026 ou depois.')
    expect(w.emitted('salva')).toBeUndefined()
  })

  it('editar avisa que vale para os meses não gerados e manda só o que mudou', async () => {
    const w = await formulario(recorrencia())

    expect(texto(w.find('[data-aviso-editar]'))).toBe(
      'Vale para os meses ainda não gerados. As contas até janeiro de 2027 já estão em A pagar e não mudam: mude cada uma lá.',
    )
    await avancar(w)
    expect(texto(w.find('[data-inicio-fixo]'))).toContain('dezembro de 2026')
    await preencherMes(w, 3200, 31)
    expect(texto(w.find('[data-previa]'))).toContain(
      'A próxima, de fevereiro de 2027 (vence 28/02/2027), já sai com o que mudou',
    )
    await avancar(w)

    expect(aPagar.editarRecorrencia).toHaveBeenCalledWith(
      'r1',
      { valorCentavos: 320000 },
      { parceiroId: 'p1' },
    )
    expect(w.emitted('salva')?.[0]?.[1]).toBe(false)
  })

  it('tirar o fornecedor manda null; pôr um fim manda o mês', async () => {
    const w = await formulario(recorrencia())
    w.findComponent({ name: 'AutoComplete' }).vm.$emit('update:modelValue', null)
    await avancar(w)
    w.findAllComponents(SelectButton)[0]?.vm.$emit('update:modelValue', 'comFim')
    await flushPromises()
    await avancar(w)

    expect(aPagar.editarRecorrencia).toHaveBeenCalledWith(
      'r1',
      { fornecedorId: null, fim: '2027-11' },
      { parceiroId: 'p1' },
    )
  })

  it('a recorrente encerrada no meio da edição avisa e pede para recarregar', async () => {
    aPagar.editarRecorrencia.mockRejectedValueOnce(
      new ApiError('Encerrada.', 409, undefined, undefined, { codigo: 'RECORRENCIA_ENCERRADA' }),
    )
    const w = await formulario(recorrencia())
    await avancar(w)
    await preencherMes(w, 3100, 31)
    await avancar(w)

    expect(texto(w.find('[data-erro-recorrencia]'))).toBe(
      'Esta recorrente já foi encerrada. A lista foi atualizada.',
    )
    expect(w.emitted('mudou')).toHaveLength(1)
  })
})

/* ------------------------------------------------------------------------------ o detalhe */

async function detalhe(podeGerir = true) {
  const wrapper = mount(DetalheDaRecorrenciaGaveta, {
    props: { visible: true, recorrenciaId: 'r1', podeGerir },
    global,
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

describe('o detalhe da recorrente', () => {
  it('mostra o resumo e as contas geradas, da mais recente, levando a A pagar', async () => {
    const w = await detalhe()

    expect(aPagar.obterRecorrencia).toHaveBeenCalledWith('r1', { parceiroId: 'p1' })
    expect(texto(w.find('[data-resumo]'))).toContain('Por mês R$ 3.000,00 Vencimento Todo dia 31')
    const contas = w.findAll('[data-conta-gerada]')
    expect(contas.map((c) => c.attributes('data-conta-gerada'))).toEqual(['2027-01', '2026-12'])
    expect(contas[0]!.find('a').attributes('data-to')).toBe(
      JSON.stringify({ path: '/clinica/financeiro/a-pagar', query: { conta: 'c01' } }),
    )
    expect(texto(contas[0]!)).toContain('janeiro de 2027 R$ 3.000,00 Em aberto')
  })

  it('encerrar pergunta, encerra e oferece cancelar as que seguem em aberto, uma a uma', async () => {
    const w = await detalhe()

    await w.find('[data-encerrar]').trigger('click')
    expect(texto(w.find('[data-confirmar-encerrar]'))).toContain('Encerrar Aluguel?')
    expect(aPagar.encerrarRecorrencia).not.toHaveBeenCalled()
    await w.find('[data-sim-encerrar]').trigger('click')
    await flushPromises()

    expect(aPagar.encerrarRecorrencia).toHaveBeenCalledWith('r1', { parceiroId: 'p1' })
    expect(w.emitted('mudou')).toHaveLength(1)
    const abertas = w.findAll('[data-em-aberto]')
    expect(abertas.map((c) => c.attributes('data-em-aberto'))).toEqual(['2026-12', '2027-01'])
    expect((w.find('[data-motivo]').element as HTMLTextAreaElement).value).toBe(
      'Recorrência encerrada',
    )

    await w.find('[data-em-aberto="2027-01"] [data-cancelar-conta]').trigger('click')
    await flushPromises()
    expect(aPagar.cancelarContaAPagar).toHaveBeenCalledWith('c01', 'Recorrência encerrada', {
      parceiroId: 'p1',
    })
    expect(w.find('[data-em-aberto="2027-01"] [data-cancelada]').exists()).toBe(true)
    expect(texto(w.find('[data-terminar]'))).toBe('Manter as abertas')

    await w.find('[data-em-aberto="2026-12"] [data-cancelar-conta]').trigger('click')
    await flushPromises()
    expect(texto(w.find('[data-terminar]'))).toBe('Pronto')
  })

  it('o motivo curto não cancela', async () => {
    const w = await detalhe()
    await w.find('[data-encerrar]').trigger('click')
    await w.find('[data-sim-encerrar]').trigger('click')
    await flushPromises()

    await w.find('[data-motivo]').setValue('x')
    await w.find('[data-em-aberto="2026-12"] [data-cancelar-conta]').trigger('click')
    await flushPromises()
    expect(aPagar.cancelarContaAPagar).not.toHaveBeenCalled()
    expect(texto(w)).toContain('Escreva o motivo')
  })

  it('encerrada ou sem gerir: sem Editar nem Encerrar', async () => {
    aPagar.obterRecorrencia.mockResolvedValue(recorrencia({ ativa: false, fim: '2027-01' }))
    const w = await detalhe()
    expect(texto(w.find('[data-encerrada]'))).toBe(
      'Encerrada: não gera mais contas. A última foi a de janeiro de 2027.',
    )
    expect(w.find('[data-encerrar]').exists()).toBe(false)

    aPagar.obterRecorrencia.mockResolvedValue(recorrencia())
    const leitor = await detalhe(false)
    expect(leitor.find('[data-editar]').exists()).toBe(false)
    expect(leitor.find('[data-encerrar]').exists()).toBe(false)
  })
})
