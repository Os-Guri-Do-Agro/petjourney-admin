/**
 * Financeiro › Relatórios › DRE (PJ-FYDX01). As regras: o período em meses, os atalhos, e as linhas
 * da API arrumadas nas seções do guia (descontos à parte da receita, subcategoria embaixo da pai,
 * pai sem valor próprio nascendo com o nome do plano de contas). A tela: abre nos últimos 3 meses,
 * o resultado em destaque, as linhas sintéticas traduzidas pela chave, o mês parcial marcado, os
 * zeros sem movimento, "fora do resultado" à parte e o "Outro período" com a recusa da API.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { Dre, LinhaDoDre, TotaisDoDre } from '@/service/parceiro/financeiro-relatorios-service'

import {
  arrumarLinhas,
  emSequencia,
  esteAno,
  mesesNoPeriodo,
  montarSecoes,
  ultimosMeses,
} from '../dre'
import DreDoFinanceiro from '../DreDoFinanceiro.vue'
import PeriodoDoDreGaveta from '../PeriodoDoDreGaveta.vue'

type Relatorios = typeof import('@/service/parceiro/financeiro-relatorios-service')
type Financeiro = typeof import('@/service/parceiro/financeiro-service')

const relatorios = vi.hoisted(() => ({ obterDre: vi.fn<Relatorios['obterDre']>() }))
const financeiro = vi.hoisted(() => ({
  listarCategorias: vi.fn<Financeiro['listarCategorias']>(),
}))

vi.mock('@/service/parceiro/financeiro-relatorios-service', async (importOriginal) => ({
  ...(await importOriginal<Relatorios>()),
  ...relatorios,
}))
vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Financeiro>()),
  ...financeiro,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})

i18n.global.locale.value = 'pt'

const MESES = ['2026-10', '2026-11', '2026-12']

function linha(extra: Partial<LinhaDoDre> & Pick<LinhaDoDre, 'grupo'>): LinhaDoDre {
  const porMes = { '2026-10': 0, '2026-11': 0, '2026-12': 0, ...extra.porMes }
  return {
    categoriaId: null,
    paiId: null,
    nome: null,
    chave: null,
    totalCentavos: Object.values(porMes).reduce((a, b) => a + b, 0),
    ...extra,
    porMes,
  }
}

const zeros = (): TotaisDoDre => ({
  receitaBrutaCentavos: 0,
  descontosCentavos: 0,
  impostosCentavos: 0,
  receitaLiquidaCentavos: 0,
  custosCentavos: 0,
  margemBrutaCentavos: 0,
  despesasVariaveisCentavos: 0,
  despesasFixasCentavos: 0,
  resultadoCentavos: 0,
  foraDoResultadoCentavos: 0,
})

const LINHAS: LinhaDoDre[] = [
  linha({
    grupo: 'RECEITA',
    categoriaId: 'rs',
    nome: 'Consultas e serviços',
    porMes: { '2026-12': 98000 },
  }),
  linha({ grupo: 'RECEITA', chave: 'JUROS_RECEBIDOS', porMes: { '2026-11': 500 } }),
  linha({ grupo: 'RECEITA', chave: 'DESCONTOS_CONCEDIDOS', porMes: { '2026-12': 1000 } }),
  linha({ grupo: 'CUSTO', chave: 'CUSTO_DOS_ITENS_VENDIDOS', porMes: { '2026-12': 14500 } }),
  linha({
    grupo: 'DESPESA_VARIAVEL',
    categoriaId: 'ml',
    nome: 'Material de limpeza',
    porMes: { '2026-12': 142000 },
  }),
  linha({
    grupo: 'DESPESA_VARIAVEL',
    categoriaId: 'pe',
    paiId: 'ml',
    nome: 'Panos e esponjas',
    porMes: { '2026-12': 4500 },
  }),
  linha({ grupo: 'DESPESA_VARIAVEL', chave: 'JUROS_E_MULTAS_PAGOS', porMes: { '2026-12': 320 } }),
  linha({
    grupo: 'DESPESA_FIXA',
    categoriaId: 'luz',
    paiId: 'consumo',
    nome: 'Energia',
    porMes: { '2026-11': 20000 },
  }),
  linha({
    grupo: 'FORA_DO_RESULTADO',
    categoriaId: 'ret',
    nome: 'Retirada de sócio',
    porMes: { '2026-12': 1000 },
  }),
]

function dre(extra: Partial<Dre> = {}): Dre {
  const dezembro = {
    ...zeros(),
    receitaBrutaCentavos: 98000,
    descontosCentavos: 1000,
    receitaLiquidaCentavos: 97000,
    custosCentavos: 14500,
    margemBrutaCentavos: 82500,
    despesasVariaveisCentavos: 146820,
    resultadoCentavos: -64320,
    foraDoResultadoCentavos: 1000,
  }
  return {
    meses: MESES,
    linhas: LINHAS,
    totaisPorMes: { '2026-10': zeros(), '2026-11': zeros(), '2026-12': dezembro },
    totais: dezembro,
    mesParcial: '2026-12',
    ...extra,
  }
}

function texto(w: { element: Node }) {
  const partes: string[] = []
  const andar = document.createTreeWalker(w.element, NodeFilter.SHOW_TEXT)
  while (andar.nextNode()) partes.push(andar.currentNode.textContent ?? '')
  return partes.join(' ').replace(/\s+/g, ' ').trim()
}

const gaveta = {
  props: ['titulo', 'visible'],
  emits: ['update:visible'],
  template: '<div v-if="visible"><h2>{{ titulo }}</h2><slot /><slot name="pe" /></div>',
}

const montados: VueWrapper[] = []
const global = { plugins: [i18n, PrimeVue, ToastService], stubs: { CadastroGaveta: gaveta } }

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 3, 10, 0))
  financeiro.listarCategorias.mockResolvedValue([
    { id: 'consumo', nome: 'Água, luz, internet e telefone' },
  ] as never)
})

afterEach(() => {
  vi.useRealTimers()
  while (montados.length) montados.pop()?.unmount()
})

describe('as regras do DRE', () => {
  it('conta os meses do período e monta os atalhos', () => {
    expect(mesesNoPeriodo({ de: '2026-10', ate: '2026-12' })).toBe(3)
    expect(mesesNoPeriodo({ de: '2024-12', ate: '2026-12' })).toBe(25)
    expect(ultimosMeses('2026-12-03', 3)).toEqual({ de: '2026-10', ate: '2026-12' })
    expect(ultimosMeses('2026-02-10', 6)).toEqual({ de: '2025-09', ate: '2026-02' })
    expect(esteAno('2026-12-03')).toEqual({ de: '2026-01', ate: '2026-12' })
  })

  it('arruma as seções do guia: descontos fora da receita, juros recebidos dentro', () => {
    const secoes = montarSecoes(dre())
    expect(secoes.map((s) => s.id)).toEqual([
      'RECEITA',
      'DESCONTOS',
      'IMPOSTO',
      'RECEITA_LIQUIDA',
      'CUSTO',
      'MARGEM',
      'DESPESA_VARIAVEL',
      'DESPESA_FIXA',
      'RESULTADO',
      'FORA',
    ])
    const receita = secoes.find((s) => s.id === 'RECEITA')!
    expect(receita.itens.map((i) => i.nome ?? i.chave)).toEqual([
      'Consultas e serviços',
      'JUROS_RECEBIDOS',
    ])
    expect(secoes.find((s) => s.id === 'DESCONTOS')!.itens).toEqual([])
    expect(secoes.find((s) => s.id === 'FORA')!.itens[0]!.nome).toBe('Retirada de sócio')
  })

  it('põe a subcategoria embaixo da pai, e a pai soma as filhas', () => {
    const variaveis = arrumarLinhas(
      LINHAS.filter((l) => l.grupo === 'DESPESA_VARIAVEL'),
      MESES,
    )
    expect(variaveis.map((i) => i.nome ?? i.chave)).toEqual([
      'Material de limpeza',
      'JUROS_E_MULTAS_PAGOS',
    ])
    expect(variaveis[0]!.totalCentavos).toBe(146500)
    expect(variaveis[0]!.porMes['2026-12']).toBe(146500)
    expect(
      emSequencia(variaveis).map(({ item, nivel }) => `${nivel}:${item.nome ?? item.chave}`),
    ).toEqual(['0:Material de limpeza', '1:Panos e esponjas', '0:JUROS_E_MULTAS_PAGOS'])
  })

  it('a pai sem valor no período nasce com o nome do plano de contas', () => {
    const fixas = arrumarLinhas(
      LINHAS.filter((l) => l.grupo === 'DESPESA_FIXA'),
      MESES,
      new Map([['consumo', 'Água, luz, internet e telefone']]),
    )
    expect(fixas).toHaveLength(1)
    expect(fixas[0]!.nome).toBe('Água, luz, internet e telefone')
    expect(fixas[0]!.totalCentavos).toBe(20000)
    expect(fixas[0]!.filhas[0]!.nome).toBe('Energia')
  })
})

describe('a tela do DRE', () => {
  async function montar() {
    const w = mount(DreDoFinanceiro, { global, attachTo: document.body })
    montados.push(w)
    await flushPromises()
    return w
  }

  it('abre nos últimos 3 meses, com o resultado em destaque e o mês parcial marcado', async () => {
    relatorios.obterDre.mockResolvedValue(dre())
    const w = await montar()
    expect(relatorios.obterDre).toHaveBeenCalledWith('2026-10', '2026-12', { parceiroId: 'p1' })
    expect(texto(w.find('#dre-titulo'))).toBe('Resultado de outubro de 2026 a dezembro de 2026')
    const destaque = texto(w.find('[data-resultado]'))
    expect(destaque).toContain('Resultado')
    expect(destaque).toContain('-R$')
    expect(w.find('[data-selo-do-resultado]').text()).toBe('Prejuízo')
    expect(w.find('[data-aviso-parcial]').text()).toContain(
      'dezembro de 2026 ainda está em andamento',
    )
    expect(w.find('th[data-mes="2026-12"] [data-parcial]').text()).toBe('parcial')
    expect(w.find('th[data-mes="2026-11"] [data-parcial]').exists()).toBe(false)
  })

  it('os grupos abrem nas categorias, com as linhas sem nome traduzidas pela chave', async () => {
    relatorios.obterDre.mockResolvedValue(dre())
    const w = await montar()
    expect(w.findAll('.dre__linha-da-categoria')).toHaveLength(0)
    await w.find('[data-abrir-todas]').trigger('click')
    const tabela = texto(w.find('[data-tabela]'))
    expect(tabela).toContain('Juros e multas recebidos')
    expect(tabela).toContain('Custo dos itens vendidos')
    expect(tabela).toContain('Juros e multas pagos (menos descontos)')
    expect(texto(w.find('tbody[data-secao="DESCONTOS"]'))).toContain('Descontos concedidos')
    /* A subcategoria vem recuada, embaixo da pai; a pai sem valor ganha o nome do plano. */
    expect(w.find('[data-linha="Panos e esponjas"]').classes()).toContain(
      'dre__linha-da-categoria--filha',
    )
    expect(texto(w.find('tbody[data-secao="DESPESA_FIXA"]'))).toContain(
      'Água, luz, internet e telefone',
    )
    await w.find('[data-abrir-todas]').trigger('click')
    expect(w.findAll('.dre__linha-da-categoria')).toHaveLength(0)
  })

  it('fora do resultado fica à parte e não entra no resultado', async () => {
    relatorios.obterDre.mockResolvedValue(dre())
    const w = await montar()
    const fora = w.find('tbody[data-secao="FORA"]')
    expect(fora.classes()).toContain('dre__secao--fora')
    expect(texto(fora)).toContain('Fora do resultado')
    expect(texto(fora)).toContain('não mudam o resultado')
    /* O "= Resultado" é o da API, sem a retirada. */
    expect(texto(w.find('tbody[data-secao="RESULTADO"]'))).toContain('643,20')
  })

  it('sem movimento: zeros, com os totais na tela', async () => {
    relatorios.obterDre.mockResolvedValue(
      dre({
        linhas: [],
        totaisPorMes: { '2026-10': zeros(), '2026-11': zeros(), '2026-12': zeros() },
        totais: zeros(),
      }),
    )
    const w = await montar()
    expect(w.find('[data-selo-do-resultado]').text()).toBe('Sem movimento')
    expect(w.find('[data-sem-movimento]').exists()).toBe(true)
    expect(w.findAll('tbody[data-secao]')).toHaveLength(10)
    expect(texto(w.find('tbody[data-secao="RECEITA_LIQUIDA"]'))).toContain('R$ 0,00')
    expect(w.find('[data-abrir-todas]').exists()).toBe(false)
  })

  it('os atalhos pedem o período de novo', async () => {
    relatorios.obterDre.mockResolvedValue(dre())
    const w = await montar()
    const botoes = w.findAll('[data-atalho-do-periodo] button')
    await botoes.find((b) => b.text() === 'Este ano')!.trigger('click')
    await flushPromises()
    expect(relatorios.obterDre).toHaveBeenLastCalledWith('2026-01', '2026-12', { parceiroId: 'p1' })
  })

  it('a ajuda explica o custo em dobro e o ISS por regime', async () => {
    relatorios.obterDre.mockResolvedValue(dre())
    const w = await montar()
    ;(w.vm as unknown as { abrirAjuda: () => void }).abrirAjuda()
    await flushPromises()
    expect(texto(w.find('[data-ajuda-custo]'))).toContain('o custo apareceria duas vezes')
    const iss = texto(w.find('[data-ajuda-iss]'))
    expect(iss).toContain('Lucro Presumido e no Lucro Real')
    expect(iss).toContain('vem das notas autorizadas')
    expect(iss).toContain(
      'No MEI e no Simples, o imposto do resultado é o das contas a pagar (o DAS).',
    )
  })
})

describe('outro período', () => {
  async function montar() {
    const w = mount(PeriodoDoDreGaveta, {
      props: { periodo: { de: '2024-12', ate: '2026-12' }, visible: true },
      global,
      attachTo: document.body,
    })
    montados.push(w)
    await flushPromises()
    return w
  }

  it('conta os meses e só fecha com o DRE lido', async () => {
    relatorios.obterDre.mockResolvedValue(dre())
    const w = await montar()
    expect(texto(w.find('[data-periodo-escolhido]'))).toContain('25 meses')
    expect(w.find('.pdg__escolhido--demais').exists()).toBe(true)
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(relatorios.obterDre).toHaveBeenCalledWith('2024-12', '2026-12', { parceiroId: 'p1' })
    expect(w.emitted('escolhido')?.[0]?.[0]).toEqual({ de: '2024-12', ate: '2026-12' })
  })

  it('LONGO_DEMAIS fica na gaveta, com o teto da API', async () => {
    relatorios.obterDre.mockRejectedValue(
      new ApiError('O período não vale.', 400, undefined, 'LONGO_DEMAIS', {
        codigo: 'FINANCEIRO_PERIODO_INVALIDO',
        detalhes: { maxMeses: 24 },
      }),
    )
    const w = await montar()
    await w.find('form').trigger('submit')
    await flushPromises()
    /* A frase geral da API (em dias) dá lugar a uma do resultado, em meses. */
    expect(w.find('[data-erro-periodo]').text()).toBe('O período é longo demais para o resultado.')
    expect(w.find('[data-explicacao]').text()).toBe('Escolha até 24 meses.')
    expect(w.emitted('escolhido')).toBeUndefined()
  })

  it('INVERTIDO explica a ordem dos meses', async () => {
    relatorios.obterDre.mockRejectedValue(
      new ApiError('O período não vale.', 400, undefined, 'INVERTIDO', {
        codigo: 'FINANCEIRO_PERIODO_INVALIDO',
      }),
    )
    const w = await montar()
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(w.find('[data-erro-periodo]').text()).toBe('O período está ao contrário.')
    expect(w.find('[data-explicacao]').text()).toBe('O primeiro mês precisa vir antes do último.')
  })
})
