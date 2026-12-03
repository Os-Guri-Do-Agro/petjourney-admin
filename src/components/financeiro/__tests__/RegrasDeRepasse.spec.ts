/**
 * Repasses › Regras (PJ-ENQI1Z): por profissional, as caixas padrão, por categoria, por item, as que
 * começam depois e (se pedir) as encerradas; "Mudar" só na regra sem fim marcado; a futura se
 * apaga. Na gaveta: a regra nova começa na padrão (ou na categoria, se a padrão já existe); o
 * `JA_VIGENTE` pergunta "Substituir a partir de [dia]?" e reenvia com `substituir`; o
 * `VIGENCIA_EM_PERIODO_FECHADO` sugere o dia seguinte ao conferido. Encerrar: a futura é apagada
 * (sem dia), a vigente termina no dia escolhido.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import InputNumber from 'primevue/inputnumber'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import ToastService from 'primevue/toastservice'
import ToggleSwitch from 'primevue/toggleswitch'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type {
  RegraDeRepasse,
  RegrasDoProfissional,
} from '@/service/parceiro/financeiro-repasse-service'
import type { Categoria } from '@/service/parceiro/financeiro-service'
import type { Profissional } from '@/service/parceiro/profissionais-service'

import EncerrarRegraGaveta from '../EncerrarRegraGaveta.vue'
import RegraDeRepasseGaveta from '../RegraDeRepasseGaveta.vue'
import RegrasDeRepasse from '../RegrasDeRepasse.vue'

type Repasse = typeof import('@/service/parceiro/financeiro-repasse-service')
type Financeiro = typeof import('@/service/parceiro/financeiro-service')
type Profissionais = typeof import('@/service/parceiro/profissionais-service')

const repasse = vi.hoisted(() => ({
  listarRegrasDeRepasse: vi.fn<Repasse['listarRegrasDeRepasse']>(),
  criarRegraDeRepasse: vi.fn<Repasse['criarRegraDeRepasse']>(),
  encerrarRegraDeRepasse: vi.fn<Repasse['encerrarRegraDeRepasse']>(),
}))
const financeiro = vi.hoisted(() => ({
  listarCategorias: vi.fn<Financeiro['listarCategorias']>(),
  listarPrecos: vi.fn<Financeiro['listarPrecos']>(),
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
vi.mock('vue-router', () => ({
  useRoute: () => rota,
  useRouter: () => ({ replace: rota.replace }),
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    parceiroQuery: () => ({ parceiroId: 'p1' }),
    store: { temPermissao: () => papel.gerir },
  }),
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})

i18n.global.locale.value = 'pt'

const HOJE = '2026-12-03'

function regra(extra: Partial<RegraDeRepasse> = {}): RegraDeRepasse {
  return {
    id: 'r-padrao',
    profissionalId: 'prof1',
    alvo: 'PADRAO',
    item: null,
    categoria: null,
    modo: 'PERCENTUAL',
    percentualBp: 3000,
    valorFixoCentavos: null,
    descontarTaxaDeCartao: false,
    vigenteDesde: HOJE,
    vigenteAte: null,
    vigenteHoje: true,
    criadoEm: '2026-12-03T10:00:00.000Z',
    ...extra,
  }
}

const consulta = regra({
  id: 'r-item',
  alvo: 'ITEM',
  item: { id: 'item1', nome: 'Consulta clínica' },
  percentualBp: 4000,
  vigenteAte: HOJE,
})
const consultaDepois = regra({
  id: 'r-item-45',
  alvo: 'ITEM',
  item: { id: 'item1', nome: 'Consulta clínica' },
  percentualBp: 4500,
  vigenteDesde: '2026-12-04',
  vigenteHoje: false,
})
const vacinas = regra({
  id: 'r-cat',
  alvo: 'CATEGORIA',
  categoria: { id: 'cat-vac', nome: 'Vacinas' },
  modo: 'VALOR_FIXO',
  percentualBp: null,
  valorFixoCentavos: 1500,
})
const antiga = regra({
  id: 'r-antiga',
  alvo: 'CATEGORIA',
  categoria: { id: 'cat-prod', nome: 'Produtos e medicamentos' },
  percentualBp: 3500,
  vigenteDesde: '2026-11-01',
  vigenteAte: '2026-11-15',
  vigenteHoje: false,
})

function doProfissional(extra: Partial<RegrasDoProfissional> = {}): RegrasDoProfissional {
  return {
    profissional: { id: 'prof1', nome: 'Dra. Helena Duarte', crmv: null },
    padrao: regra({ descontarTaxaDeCartao: true }),
    porCategoria: [vacinas],
    porItem: [consulta],
    futuras: [consultaDepois],
    encerradas: [],
    ...extra,
  }
}

function profissional(id: string, nome: string): Profissional {
  return { id, nome } as Profissional
}

const categorias: Categoria[] = [
  {
    id: 'cat-vac',
    nome: 'Vacinas',
    grupo: 'RECEITA',
    paiId: null,
    chaveSistema: null,
    ativa: true,
  },
  {
    id: 'cat-aluguel',
    nome: 'Aluguel',
    grupo: 'DESPESA_FIXA',
    paiId: null,
    chaveSistema: null,
    ativa: true,
  },
] as Categoria[]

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

beforeEach(() => {
  rota.query = {}
  papel.gerir = true
  profissionais.listarProfissionais.mockResolvedValue([
    profissional('prof2', 'Dr. Bruno Lima'),
    profissional('prof1', 'Dra. Helena Duarte'),
  ])
  financeiro.listarCategorias.mockResolvedValue(categorias)
  financeiro.listarPrecos.mockResolvedValue({ itens: [], proximoCursor: null } as never)
  repasse.listarRegrasDeRepasse.mockResolvedValue({
    hoje: HOJE,
    profissionais: [doProfissional()],
    truncado: false,
  })
})

afterEach(() => {
  montados.splice(0).forEach((w) => w.unmount())
  vi.clearAllMocks()
})

async function tela() {
  const wrapper = mount(RegrasDeRepasse, {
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
          template: '<p class="vazio">{{ titulo }} {{ texto }}</p>',
        },
        RegraDeRepasseGaveta: true,
        EncerrarRegraGaveta: true,
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

const caixa = (w: VueWrapper, id: string) => w.find(`[data-grupo="${id}"]`)
const texto = (w: { text: () => string }) => w.text().replace(/\s+/g, ' ')

describe('RegrasDeRepasse (a tela)', () => {
  it('lê as regras do profissional do link e mostra cada uma na sua caixa', async () => {
    rota.query = { profissional: 'prof1' }
    const w = await tela()

    expect(repasse.listarRegrasDeRepasse).toHaveBeenCalledWith(
      { profissionalId: 'prof1', incluirEncerradas: false },
      { parceiroId: 'p1' },
    )
    expect(texto(caixa(w, 'padrao'))).toContain('30% do recebido')
    expect(texto(caixa(w, 'padrao'))).toContain('desde 03/12/2026')
    expect(texto(caixa(w, 'padrao'))).toContain('desconta a taxa do cartão')
    expect(texto(caixa(w, 'categoria'))).toContain('Vacinas')
    expect(texto(caixa(w, 'categoria'))).toMatch(/R\$\s?15,00 por unidade/)
    expect(texto(caixa(w, 'item'))).toContain('Consulta clínica')
    expect(texto(caixa(w, 'item'))).toContain('40% do recebido · de 03/12/2026 até 03/12/2026')
    expect(texto(caixa(w, 'futuras'))).toContain('45% do recebido · começa em 04/12/2026')
    expect(caixa(w, 'encerradas').exists()).toBe(false)
    expect(texto(w)).toContain('participação')
  })

  it('"Mudar" só na regra sem fim marcado; a futura tem "Apagar"', async () => {
    rota.query = { profissional: 'prof1' }
    const w = await tela()

    expect(caixa(w, 'padrao').find('[data-mudar]').exists()).toBe(true)
    expect(caixa(w, 'categoria').find('[data-mudar]').exists()).toBe(true)
    expect(caixa(w, 'item').find('[data-mudar]').exists()).toBe(false)
    expect(caixa(w, 'item').find('[data-encerrar]').exists()).toBe(true)
    const futura = caixa(w, 'futuras')
    expect(futura.find('[data-mudar]').exists()).toBe(false)
    expect(futura.find('[data-encerrar]').text()).toBe('Apagar')
  })

  it('sem o link, abre o primeiro profissional pelo nome', async () => {
    await tela()

    expect(repasse.listarRegrasDeRepasse).toHaveBeenCalledWith(
      { profissionalId: 'prof2', incluirEncerradas: false },
      { parceiroId: 'p1' },
    )
  })

  it('sem padrão, a caixa explica e chama para definir', async () => {
    repasse.listarRegrasDeRepasse.mockResolvedValue({
      hoje: HOJE,
      profissionais: [doProfissional({ padrao: null })],
      truncado: false,
    })
    rota.query = { profissional: 'prof1' }
    const w = await tela()

    expect(texto(caixa(w, 'padrao'))).toContain('Sem participação padrão')
    expect(w.find('[data-definir-padrao]').exists()).toBe(true)
  })

  it('"Mostrar as encerradas" pede o histórico e mostra a caixa', async () => {
    rota.query = { profissional: 'prof1' }
    const w = await tela()
    repasse.listarRegrasDeRepasse.mockResolvedValue({
      hoje: HOJE,
      profissionais: [doProfissional({ encerradas: [antiga] })],
      truncado: false,
    })

    w.findComponent(ToggleSwitch).vm.$emit('update:modelValue', true)
    await flushPromises()

    expect(repasse.listarRegrasDeRepasse).toHaveBeenLastCalledWith(
      { profissionalId: 'prof1', incluirEncerradas: true },
      { parceiroId: 'p1' },
    )
    const encerradas = caixa(w, 'encerradas')
    expect(texto(encerradas)).toContain('Produtos e medicamentos')
    expect(texto(encerradas)).toContain('35% do recebido · de 01/11/2026 até 15/11/2026')
    expect(encerradas.find('[data-mudar]').exists()).toBe(false)
    expect(encerradas.find('[data-encerrar]').exists()).toBe(false)
  })

  it('sem financeiro.gerir, só lê', async () => {
    papel.gerir = false
    const w = await tela()

    expect(w.find('[data-nova-regra]').exists()).toBe(false)
    expect(w.find('[data-mudar]').exists()).toBe(false)
    expect(w.find('[data-encerrar]').exists()).toBe(false)
  })

  it('sem profissional ativo, o vazio explica', async () => {
    profissionais.listarProfissionais.mockResolvedValue([])
    const w = await tela()

    expect(w.find('.vazio').text()).toContain('Nenhum profissional ativo')
    expect(repasse.listarRegrasDeRepasse).not.toHaveBeenCalled()
  })
})

async function gaveta(props: Record<string, unknown> = {}) {
  const wrapper = mount(RegraDeRepasseGaveta, {
    props: {
      visible: false,
      profissional: { id: 'prof1', nome: 'Dra. Helena Duarte' },
      categorias,
      hoje: HOJE,
      ...props,
    },
    global,
    attachTo: document.body,
  })
  montados.push(wrapper)
  await wrapper.setProps({ visible: true })
  await flushPromises()
  return wrapper
}

function percentual(w: VueWrapper, valor: number) {
  w.findComponent(InputNumber).vm.$emit('update:modelValue', valor)
}

async function salvar(w: VueWrapper) {
  await w.find('form').trigger('submit')
  await flushPromises()
}

function erroDaRegra(reason: string, detalhes: Record<string, unknown> = {}) {
  return new ApiError(
    'A regra de repasse não vale: escolha percentual ou valor fixo, e item ou categoria.',
    409,
    undefined,
    reason,
    { codigo: 'REPASSE_REGRA_INVALIDA', detalhes },
  )
}

describe('RegraDeRepasseGaveta', () => {
  it('sem padrão, a regra nova começa na padrão e sai como a padrão de hoje', async () => {
    repasse.criarRegraDeRepasse.mockResolvedValue(regra())
    const w = await gaveta()

    expect(w.findComponent(SelectButton).props('modelValue')).toBe('PADRAO')
    percentual(w, 30)
    await salvar(w)

    expect(repasse.criarRegraDeRepasse).toHaveBeenCalledWith(
      {
        profissionalId: 'prof1',
        modo: 'PERCENTUAL',
        percentualBp: 3000,
        descontarTaxaDeCartao: false,
        vigenteDesde: HOJE,
        substituir: false,
      },
      { parceiroId: 'p1' },
    )
    expect(w.emitted('criada')?.[0]).toEqual([regra()])
  })

  it('com a padrão de hoje, a regra nova começa em "Categoria" e só lista as de receita', async () => {
    const w = await gaveta({ regrasAtuais: [regra()] })

    expect(w.findComponent(SelectButton).props('modelValue')).toBe('CATEGORIA')
    const opcoes = w.findComponent(Select).props('options') as { rotulo: string }[]
    expect(opcoes.map((o) => o.rotulo)).toEqual(['Vacinas'])
  })

  it('categoria sem escolher não vai à API', async () => {
    const w = await gaveta({ regrasAtuais: [regra()] })
    percentual(w, 25)
    await salvar(w)

    expect(repasse.criarRegraDeRepasse).not.toHaveBeenCalled()
    expect(texto(w)).toContain('Escolha sobre o que a regra vale.')
  })

  it('JA_VIGENTE pergunta "Substituir a partir de [dia]?" e reenvia com substituir', async () => {
    const atual = regra({
      id: 'r-vac',
      alvo: 'CATEGORIA',
      categoria: { id: 'cat-vac', nome: 'Vacinas' },
    })
    repasse.criarRegraDeRepasse
      .mockRejectedValueOnce(erroDaRegra('JA_VIGENTE', { regraId: 'r-vac' }))
      .mockResolvedValueOnce(regra({ id: 'r-vac-2', vigenteDesde: '2026-12-04' }))
    const w = await gaveta({ regrasAtuais: [regra(), atual] })
    w.findComponent(Select).vm.$emit('update:modelValue', 'cat-vac')
    percentual(w, 25)
    await salvar(w)

    const pergunta = w.find('[data-ja-vigente]')
    expect(texto(pergunta)).toContain(
      'Já existe uma regra para Vacinas. Substituir a partir de 04/12/2026?',
    )
    expect(pergunta.text()).not.toContain('percentual ou valor fixo')

    await pergunta.find('[data-substituir]').trigger('click')
    await flushPromises()

    expect(repasse.criarRegraDeRepasse).toHaveBeenLastCalledWith(
      expect.objectContaining({
        categoriaId: 'cat-vac',
        percentualBp: 2500,
        vigenteDesde: '2026-12-04',
        substituir: true,
      }),
      { parceiroId: 'p1' },
    )
    expect(w.emitted('criada')).toHaveLength(1)
  })

  it('VIGENCIA_EM_PERIODO_FECHADO sugere o dia seguinte ao conferido', async () => {
    repasse.criarRegraDeRepasse
      .mockRejectedValueOnce(
        erroDaRegra('VIGENCIA_EM_PERIODO_FECHADO', { fechadoAte: '2026-12-02' }),
      )
      .mockResolvedValueOnce(regra())
    const w = await gaveta()
    percentual(w, 30)
    await salvar(w)

    const aviso = w.find('[data-periodo-fechado]')
    expect(texto(aviso)).toContain(
      'O repasse já foi conferido até 02/12/2026. A regra pode começar em 03/12/2026.',
    )
    expect(aviso.text()).not.toContain('percentual ou valor fixo')

    await aviso.find('[data-usar-dia]').trigger('click')
    await salvar(w)

    expect(repasse.criarRegraDeRepasse).toHaveBeenLastCalledWith(
      expect.objectContaining({ vigenteDesde: '2026-12-03', substituir: false }),
      { parceiroId: 'p1' },
    )
  })

  it('outro motivo mostra a frase da tela', async () => {
    repasse.criarRegraDeRepasse.mockRejectedValueOnce(erroDaRegra('VIGENCIA_SOBREPOSTA'))
    const w = await gaveta()
    percentual(w, 30)
    await salvar(w)

    expect(w.find('[data-motivo]').text()).toBe(
      'Já há uma regra marcada para esse período: escolha outro dia.',
    )
  })

  it('"Mudar" prende o alvo, substitui e começa no dia seguinte ao da regra de hoje', async () => {
    repasse.criarRegraDeRepasse.mockResolvedValue(consultaDepois)
    const base = regra({
      id: 'r-item-hoje',
      alvo: 'ITEM',
      item: { id: 'item1', nome: 'Consulta clínica' },
      percentualBp: 4000,
    })
    const w = await gaveta({ regraBase: base, regrasAtuais: [base] })

    expect(w.find('h2').text()).toBe('Mudar a participação: Consulta clínica')
    expect(w.find('[data-alvo-fixo]').text()).toBe('Consulta clínica')
    percentual(w, 45)
    await salvar(w)

    expect(repasse.criarRegraDeRepasse).toHaveBeenCalledWith(
      expect.objectContaining({
        itemCobravelId: 'item1',
        percentualBp: 4500,
        vigenteDesde: '2026-12-04',
        substituir: true,
      }),
      { parceiroId: 'p1' },
    )
  })
})

async function encerrar(alvo: RegraDeRepasse) {
  const wrapper = mount(EncerrarRegraGaveta, {
    props: { visible: false, regra: alvo, nomeDoAlvo: 'Consulta clínica', hoje: HOJE },
    global,
  })
  montados.push(wrapper)
  await wrapper.setProps({ visible: true })
  await flushPromises()
  return wrapper
}

describe('EncerrarRegraGaveta', () => {
  it('a futura é apagada, sem dia', async () => {
    repasse.encerrarRegraDeRepasse.mockResolvedValue({ regra: null, apagada: true })
    const w = await encerrar(consultaDepois)

    expect(w.find('h2').text()).toBe('Apagar a regra futura')
    expect(texto(w.find('[data-futura]'))).toContain(
      'A regra de Consulta clínica começaria em 04/12/2026',
    )
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(repasse.encerrarRegraDeRepasse).toHaveBeenCalledWith('r-item-45', null, {
      parceiroId: 'p1',
    })
    expect(w.emitted('encerrada')?.[0]).toEqual([true])
  })

  it('a vigente termina no dia escolhido (hoje, de saída)', async () => {
    repasse.encerrarRegraDeRepasse.mockResolvedValue({ regra: consulta, apagada: false })
    const w = await encerrar(regra({ id: 'r-item-hoje', alvo: 'ITEM' }))

    expect(w.find('h2').text()).toBe('Encerrar a regra')
    expect(texto(w)).toContain('Consulta clínica deixa de valer depois de 03/12/2026.')
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(repasse.encerrarRegraDeRepasse).toHaveBeenCalledWith('r-item-hoje', HOJE, {
      parceiroId: 'p1',
    })
    expect(w.emitted('encerrada')?.[0]).toEqual([false])
  })

  it('a recusa por período conferido diz até quando', async () => {
    repasse.encerrarRegraDeRepasse.mockRejectedValue(
      erroDaRegra('VIGENCIA_EM_PERIODO_FECHADO', { fechadoAte: '2026-12-02' }),
    )
    const w = await encerrar(regra({ id: 'r-item-hoje', alvo: 'ITEM' }))
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(texto(w)).toContain(
      'O repasse já foi conferido até 02/12/2026: a regra não pode terminar antes disso.',
    )
    expect(w.emitted('encerrada')).toBeUndefined()
  })
})
