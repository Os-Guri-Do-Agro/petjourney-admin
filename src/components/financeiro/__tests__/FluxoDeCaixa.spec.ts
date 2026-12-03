/**
 * Financeiro › Relatórios › Fluxo de caixa (PJ-WYK9CU). As regras: os atalhos olhando para frente,
 * os tetos por forma de ver, a primeira faixa sem dinheiro e a previsão que acaba antes. A tela:
 * abre nos próximos 30 dias por dia, o saldo projetado em destaque, o atrasado à parte, "Previsão
 * até", "Nada vencendo no período.", só o realizado por conta, a tabela faixa a faixa, o gráfico
 * lido pelo teclado e o "Outro período" com a recusa da API.
 */
import { flushPromises, mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { FaixaDoFluxo, Fluxo } from '@/service/parceiro/financeiro-relatorios-service'

import {
  diasNoPeriodo,
  mesesNoPeriodoDoFluxo,
  passaDoTeto,
  periodoDoAtalho,
  previsaoAcabaAntes,
  primeiraFaixaNegativa,
  semPrevisto,
  tempoDaFaixa,
  type PeriodoDoFluxo,
} from '../fluxo'
import FluxoDeCaixa from '../FluxoDeCaixa.vue'
import GraficoDoFluxo from '../GraficoDoFluxo.vue'
import PeriodoDoFluxoGaveta from '../PeriodoDoFluxoGaveta.vue'

type Relatorios = typeof import('@/service/parceiro/financeiro-relatorios-service')
type Financeiro = typeof import('@/service/parceiro/financeiro-service')

const relatorios = vi.hoisted(() => ({ obterFluxo: vi.fn<Relatorios['obterFluxo']>() }))
const financeiro = vi.hoisted(() => ({
  listarContasFinanceiras: vi.fn<Financeiro['listarContasFinanceiras']>(),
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

const mov = (entradas = 0, saidas = 0) => ({
  entradasCentavos: entradas,
  saidasCentavos: saidas,
  liquidoCentavos: entradas - saidas,
})

function faixa(dia: string, extra: Partial<FaixaDoFluxo> = {}): FaixaDoFluxo {
  return {
    inicio: dia,
    fim: dia,
    realizado: mov(),
    previsto: mov(),
    saldoProjetadoCentavos: 0,
    ...extra,
  }
}

/** Três dias: hoje com realizado, amanhã uma conta a pagar que deixa o saldo negativo. */
function fluxo(extra: Partial<Fluxo> = {}): Fluxo {
  return {
    de: '2026-12-03',
    ate: '2026-12-05',
    granularidade: 'DIA',
    hoje: '2026-12-03',
    contaId: null,
    saldoInicialCentavos: 10000,
    faixas: [
      faixa('2026-12-03', {
        realizado: mov(5000, 2000),
        previsto: mov(1000, 0),
        saldoProjetadoCentavos: 14000,
      }),
      faixa('2026-12-04', { previsto: mov(0, 20000), saldoProjetadoCentavos: -6000 }),
      faixa('2026-12-05', { previsto: mov(3000, 0), saldoProjetadoCentavos: -3000 }),
    ],
    saldoFinalProjetadoCentavos: -3000,
    aReceberVencidoCentavos: 4500,
    aPagarVencidoCentavos: 1200,
    incluiRecorrencias: true,
    previstoAte: '2026-12-05',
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
const global = {
  plugins: [i18n, PrimeVue, ToastService],
  stubs: { CadastroGaveta: gaveta, RouterLink: RouterLinkStub },
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 3, 10, 0))
  financeiro.listarContasFinanceiras.mockResolvedValue([
    { id: 'banco', nome: 'Conta bancária', tipo: 'BANCO', ativa: true },
    { id: 'cofre', nome: 'Cofre', tipo: 'COFRE', ativa: true },
    { id: 'velha', nome: 'Conta antiga', tipo: 'BANCO', ativa: false },
  ] as never)
})

afterEach(() => {
  vi.useRealTimers()
  while (montados.length) montados.pop()?.unmount()
})

describe('as regras do fluxo', () => {
  it('os atalhos olham para frente a partir de hoje', () => {
    expect(periodoDoAtalho('30D', '2026-12-03')).toEqual({
      de: '2026-12-03',
      ate: '2027-01-01',
      granularidade: 'DIA',
    })
    expect(periodoDoAtalho('3M', '2026-12-03')).toEqual({
      de: '2026-12-03',
      ate: '2027-03-03',
      granularidade: 'SEMANA',
    })
    expect(periodoDoAtalho('12M', '2026-12-03')).toEqual({
      de: '2026-12-01',
      ate: '2027-11-30',
      granularidade: 'MES',
    })
  })

  it('conta dias e meses e sabe o teto de cada forma de ver', () => {
    expect(diasNoPeriodo('2026-12-03', '2027-01-01')).toBe(30)
    expect(mesesNoPeriodoDoFluxo('2027-07-01', '2029-06-30')).toBe(24)
    expect(passaDoTeto({ de: '2026-12-01', ate: '2027-03-02', granularidade: 'DIA' })).toBe(false)
    expect(passaDoTeto({ de: '2026-12-01', ate: '2027-03-03', granularidade: 'DIA' })).toBe(true)
    expect(passaDoTeto({ de: '2026-12-01', ate: '2027-12-06', granularidade: 'SEMANA' })).toBe(
      false,
    )
    expect(passaDoTeto({ de: '2026-12-01', ate: '2027-12-07', granularidade: 'SEMANA' })).toBe(true)
    expect(passaDoTeto({ de: '2027-07-01', ate: '2029-06-30', granularidade: 'MES' })).toBe(false)
    expect(passaDoTeto({ de: '2026-12-01', ate: '2029-06-30', granularidade: 'MES' })).toBe(true)
  })

  it('acha a primeira faixa sem dinheiro, o previsto e a previsão que acaba antes', () => {
    const f = fluxo()
    expect(primeiraFaixaNegativa(f)?.inicio).toBe('2026-12-04')
    expect(semPrevisto(f)).toBe(false)
    expect(semPrevisto({ faixas: [faixa('2026-12-03')] })).toBe(true)
    expect(previsaoAcabaAntes(f)).toBe(false)
    expect(previsaoAcabaAntes({ previstoAte: '2028-12-31', ate: '2029-06-30' })).toBe(true)
    expect(previsaoAcabaAntes({ previstoAte: null, ate: '2029-06-30' })).toBe(false)
    expect(tempoDaFaixa({ inicio: '2026-11-30', fim: '2026-12-06' }, '2026-12-03')).toBe('hoje')
    expect(tempoDaFaixa({ inicio: '2026-11-23', fim: '2026-11-29' }, '2026-12-03')).toBe('passado')
  })
})

describe('a tela do fluxo', () => {
  async function montar() {
    const w = mount(FluxoDeCaixa, { global, attachTo: document.body })
    montados.push(w)
    await flushPromises()
    return w
  }

  it('abre nos próximos 30 dias por dia, com o saldo projetado e o selo de falta', async () => {
    relatorios.obterFluxo.mockResolvedValue(fluxo())
    const w = await montar()
    expect(relatorios.obterFluxo).toHaveBeenCalledWith(
      { de: '2026-12-03', ate: '2027-01-01', granularidade: 'DIA', contaId: null },
      { parceiroId: 'p1' },
    )
    expect(texto(w.find('#fdc-titulo'))).toBe('Fluxo de caixa de 03/12/2026 a 05/12/2026')
    const destaque = texto(w.find('[data-saldo-projetado]'))
    expect(destaque).toContain('Saldo projetado em 05/12/2026')
    expect(destaque).toContain('-R$')
    expect(texto(w.find('[data-selo-do-fluxo]'))).toBe('Falta dinheiro: 04/12/2026')
    expect(texto(w.find('[data-saldo-inicial]'))).toContain('Começa com R$')
    expect(texto(w.find('[data-saldo-inicial]'))).toContain('antes de 03/12/2026')
  })

  it('mostra o atrasado à parte, com os dois vencidos que levam às listas', async () => {
    relatorios.obterFluxo.mockResolvedValue(fluxo())
    const w = await montar()
    const atrasado = w.find('[data-atrasado]')
    expect(texto(atrasado)).toContain('Atrasado')
    expect(texto(w.find('[data-a-receber-vencido]'))).toContain('45,00')
    expect(texto(w.find('[data-a-pagar-vencido]'))).toContain('12,00')
    const links = w.findAllComponents(RouterLinkStub).map((l) => l.props('to'))
    expect(links).toEqual(['/clinica/caixa/a-receber', '/clinica/financeiro/a-pagar'])
  })

  it('sem vencidos diz que nada está atrasado; sem previsto, "Nada vencendo no período."', async () => {
    relatorios.obterFluxo.mockResolvedValue(
      fluxo({
        aReceberVencidoCentavos: 0,
        aPagarVencidoCentavos: 0,
        faixas: [faixa('2026-12-03', { realizado: mov(100, 0), saldoProjetadoCentavos: 10100 })],
        saldoFinalProjetadoCentavos: 10100,
        previstoAte: '2026-12-05',
      }),
    )
    const w = await montar()
    expect(texto(w.find('[data-nada-atrasado]'))).toBe(
      'Nada atrasado: nenhum a receber nem a pagar vencido.',
    )
    expect(texto(w.find('[data-sem-previsto]'))).toBe('Nada vencendo no período.')
    expect(texto(w.find('[data-selo-do-fluxo]'))).toBe('Não falta no período')
  })

  it('avisa "Previsão até" quando a previsão acaba antes do fim do período', async () => {
    relatorios.obterFluxo.mockResolvedValue(
      fluxo({
        de: '2027-07-01',
        ate: '2029-06-30',
        granularidade: 'MES',
        previstoAte: '2028-12-31',
      }),
    )
    const w = await montar()
    expect(texto(w.find('[data-previsao-ate]'))).toBe(
      'Previsão até 31/12/2028: depois disso, o gráfico mostra só o que já aconteceu.',
    )
  })

  it('por conta: só o realizado, sem o atrasado nem as colunas do previsto', async () => {
    relatorios.obterFluxo.mockResolvedValue(fluxo())
    const w = await montar()
    relatorios.obterFluxo.mockResolvedValue(
      fluxo({
        contaId: 'banco',
        previstoAte: null,
        aReceberVencidoCentavos: 0,
        aPagarVencidoCentavos: 0,
      }),
    )
    w.findComponent({ name: 'Select' }).vm.$emit('update:modelValue', 'banco')
    await flushPromises()
    expect(relatorios.obterFluxo).toHaveBeenLastCalledWith(
      expect.objectContaining({ contaId: 'banco' }),
      { parceiroId: 'p1' },
    )
    expect(texto(w.find('[data-so-realizado]'))).toContain('Só a conta Conta bancária')
    expect(w.find('[data-atrasado]').exists()).toBe(false)
    expect(w.find('[data-sem-previsto]').exists()).toBe(false)
    await w.find('[data-abrir-tabela]').trigger('click')
    expect(w.findAll('[data-tabela-do-fluxo] thead th')).toHaveLength(4)
  })

  it('a conta inativa não entra na escolha', async () => {
    relatorios.obterFluxo.mockResolvedValue(fluxo())
    const w = await montar()
    const opcoes = w.findComponent({ name: 'Select' }).props('options') as { rotulo: string }[]
    expect(opcoes.map((o) => o.rotulo)).toEqual(['Todas as contas', 'Conta bancária', 'Cofre'])
  })

  it('a tabela faixa a faixa abre com realizado, previsto e saldo, hoje marcado', async () => {
    relatorios.obterFluxo.mockResolvedValue(fluxo())
    const w = await montar()
    expect(w.find('[data-tabela-do-fluxo]').exists()).toBe(false)
    await w.find('[data-abrir-tabela]').trigger('click')
    const cabecalho = w.findAll('[data-tabela-do-fluxo] thead th').map((c) => texto(c))
    expect(cabecalho).toEqual(['Faixa', 'Entrou', 'Saiu', 'A entrar', 'A sair', 'Saldo projetado'])
    const linhas = w.findAll('[data-faixa]')
    expect(linhas).toHaveLength(3)
    expect(texto(linhas[0]!)).toContain('03/12/2026 Hoje')
    expect(linhas[1]!.find('td:last-child').classes()).toContain('fdc__valor--negativo')
  })

  it('os atalhos trocam o período e a forma de ver', async () => {
    relatorios.obterFluxo.mockResolvedValue(fluxo())
    const w = await montar()
    const botoes = w.findAll('[data-atalho-do-fluxo] button')
    await botoes[2]!.trigger('click')
    await flushPromises()
    expect(relatorios.obterFluxo).toHaveBeenLastCalledWith(
      { de: '2026-12-01', ate: '2027-11-30', granularidade: 'MES', contaId: null },
      { parceiroId: 'p1' },
    )
  })

  it('a ajuda diz que a transferência entre contas não conta no consolidado', async () => {
    relatorios.obterFluxo.mockResolvedValue(fluxo())
    const w = await montar()
    ;(w.vm as unknown as { abrirAjuda: () => void }).abrirAjuda()
    await flushPromises()
    expect(texto(w.find('[data-ajuda-transferencia]'))).toContain(
      'a transferência entre contas não conta como entrada nem como saída',
    )
  })
})

describe('o gráfico', () => {
  it('desenha entradas e saídas, realizado e previsto, e lê a faixa pelas setas', async () => {
    const f = fluxo()
    const w = mount(GraficoDoFluxo, {
      props: {
        faixas: f.faixas,
        rotulos: ['03/12', '04/12', '05/12'],
        rotulosLongos: ['03/12/2026', '04/12/2026', '05/12/2026'],
        hoje: '2026-12-03',
        previstoAte: null,
        rotuloDoPrevistoAte: '',
      },
      global,
      attachTo: document.body,
    })
    montados.push(w)
    await flushPromises()
    expect(w.findAll('.gdf__barra--entrada')).toHaveLength(1)
    expect(w.findAll('.gdf__barra--saida')).toHaveLength(1)
    expect(w.findAll('.gdf__barra--entrada-prevista')).toHaveLength(2)
    expect(w.findAll('.gdf__barra--saida-prevista')).toHaveLength(1)
    expect(w.find('.gdf__linha--projetada').exists()).toBe(true)
    expect(w.find('.gdf__area--negativa').exists()).toBe(true)
    expect(w.find('[data-dica-do-fluxo]').exists()).toBe(false)
    await w.find('[data-grafico-do-fluxo]').trigger('keydown', { key: 'ArrowRight' })
    await w.find('[data-grafico-do-fluxo]').trigger('keydown', { key: 'ArrowRight' })
    const dica = texto(w.find('[data-dica-do-fluxo]'))
    expect(dica).toContain('04/12/2026')
    expect(dica).toContain('A sair')
    expect(dica).toContain('200,00')
  })

  it('marca onde a previsão acaba', async () => {
    const w = mount(GraficoDoFluxo, {
      props: {
        faixas: [faixa('2028-11-01'), faixa('2028-12-01'), faixa('2029-01-01')].map((x, i) => ({
          ...x,
          fim: ['2028-11-30', '2028-12-31', '2029-01-31'][i]!,
        })),
        rotulos: ['nov/28', 'dez/28', 'jan/29'],
        rotulosLongos: ['novembro de 2028', 'dezembro de 2028', 'janeiro de 2029'],
        hoje: '2026-12-03',
        previstoAte: '2028-12-31',
        rotuloDoPrevistoAte: 'Previsão até 31/12',
      },
      global,
      attachTo: document.body,
    })
    montados.push(w)
    await flushPromises()
    expect(texto(w.find('[data-marca-da-previsao]'))).toBe('Previsão até 31/12')
  })
})

describe('outro período', () => {
  async function montar(
    periodo: PeriodoDoFluxo = { de: '2026-12-03', ate: '2027-01-01', granularidade: 'DIA' },
  ) {
    const w = mount(PeriodoDoFluxoGaveta, {
      props: { periodo, contaId: null, visible: true },
      global,
      attachTo: document.body,
    })
    montados.push(w)
    await flushPromises()
    return w
  }

  it('por mês: conta os meses, mostra o teto e só fecha com o fluxo lido', async () => {
    relatorios.obterFluxo.mockResolvedValue(fluxo())
    const w = await montar({ de: '2027-07-01', ate: '2029-06-30', granularidade: 'MES' })
    expect(texto(w.find('[data-teto]'))).toBe('Por mês, até 24 meses.')
    expect(texto(w.find('[data-periodo-escolhido]'))).toContain('24 meses')
    expect(w.find('.pfg__escolhido--demais').exists()).toBe(false)
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(relatorios.obterFluxo).toHaveBeenCalledWith(
      { de: '2027-07-01', ate: '2029-06-30', granularidade: 'MES', contaId: null },
      { parceiroId: 'p1' },
    )
    expect(w.emitted('escolhido')?.[0]?.[0]).toEqual({
      de: '2027-07-01',
      ate: '2029-06-30',
      granularidade: 'MES',
    })
  })

  it('por dia acima de 92 dias: a contagem fica vermelha e a recusa da API fica na gaveta', async () => {
    relatorios.obterFluxo.mockRejectedValue(
      new ApiError('O período não vale.', 400, undefined, 'LONGO_DEMAIS', {
        codigo: 'FINANCEIRO_PERIODO_INVALIDO',
        detalhes: { maxDias: 92, granularidade: 'DIA' },
      }),
    )
    const w = await montar({ de: '2026-12-03', ate: '2027-03-31', granularidade: 'DIA' })
    expect(texto(w.find('[data-periodo-escolhido]'))).toContain('119 dias')
    expect(w.find('.pfg__escolhido--demais').exists()).toBe(true)
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(texto(w.find('[data-erro-periodo]'))).toBe(
      'O período é longo demais para essa forma de ver.',
    )
    expect(texto(w.find('[data-explicacao]'))).toBe('Por dia, até 92 dias.')
    expect(w.emitted('escolhido')).toBeUndefined()
  })

  it('trocar de dia para mês leva o período para os meses inteiros', async () => {
    const w = await montar({ de: '2026-12-03', ate: '2027-01-01', granularidade: 'DIA' })
    w.findComponent({ name: 'SelectButton' }).vm.$emit('update:modelValue', 'MES')
    await flushPromises()
    expect(texto(w.find('[data-teto]'))).toBe('Por mês, até 24 meses.')
    expect(texto(w.find('[data-periodo-escolhido]'))).toContain(
      'dezembro de 2026 a janeiro de 2027',
    )
    expect(texto(w.find('[data-periodo-escolhido]'))).toContain('2 meses')
  })
})
