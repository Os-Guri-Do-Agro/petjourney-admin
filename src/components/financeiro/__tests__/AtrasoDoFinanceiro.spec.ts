/**
 * Financeiro › Relatórios › Atraso (PJ-SKSSL9). As regras: as cinco faixas em ordem (com zero nas
 * que faltam), o total em aberto e as parcelas vencidas. A tela: a posição de hoje, o vencido em
 * destaque com o selo, o a vencer ao lado, as faixas com parcelas e valor, o "Total em aberto", as
 * colunas por tipo no a receber, os caminhos para o a receber e o a pagar, o vazio, a falha e a
 * ajuda.
 */
import { flushPromises, mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { Atraso, FaixaDeAtraso } from '@/service/parceiro/financeiro-relatorios-service'

import { ehVencida, faixasEmOrdem, parcelasVencidas, totalDasFaixas } from '../atraso'
import AtrasoDoFinanceiro from '../AtrasoDoFinanceiro.vue'

type Relatorios = typeof import('@/service/parceiro/financeiro-relatorios-service')

const relatorios = vi.hoisted(() => ({ obterAtraso: vi.fn<Relatorios['obterAtraso']>() }))

vi.mock('@/service/parceiro/financeiro-relatorios-service', async (importOriginal) => ({
  ...(await importOriginal<Relatorios>()),
  ...relatorios,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})

i18n.global.locale.value = 'pt'

const f = (faixa: FaixaDeAtraso['faixa'], quantidade: number, valorCentavos: number) => ({
  faixa,
  quantidade,
  valorCentavos,
})

/** A receber com crediário e cartão; a pagar com uma parcela de 61 a 90 dias e outra a vencer. */
function atraso(extra: Partial<Atraso> = {}): Atraso {
  return {
    hoje: '2026-12-03',
    aReceber: {
      faixas: [
        f('A_VENCER', 3, 30000),
        f('ATE_30', 2, 15000),
        f('DE_31_A_60', 0, 0),
        f('DE_61_A_90', 0, 0),
        f('MAIS_DE_90', 1, 5000),
      ],
      vencidoCentavos: 20000,
      aVencerCentavos: 30000,
      porTipo: [
        {
          tipo: 'CREDIARIO',
          faixas: [f('A_VENCER', 2, 20000), f('ATE_30', 2, 15000), f('MAIS_DE_90', 1, 5000)],
        },
        { tipo: 'CARTAO', faixas: [f('A_VENCER', 1, 10000)] },
        { tipo: 'CONVENIO', faixas: [] },
      ],
    },
    aPagar: {
      faixas: [f('A_VENCER', 1, 8000), f('DE_61_A_90', 1, 12000)],
      vencidoCentavos: 12000,
      aVencerCentavos: 8000,
    },
    ...extra,
  }
}

const vazio = { faixas: [], vencidoCentavos: 0, aVencerCentavos: 0 }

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
  plugins: [i18n, PrimeVue],
  stubs: { CadastroGaveta: gaveta, RouterLink: RouterLinkStub },
}

async function montar() {
  const w = mount(AtrasoDoFinanceiro, { global, attachTo: document.body })
  montados.push(w)
  await flushPromises()
  return w
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
})

describe('as regras do atraso', () => {
  it('põe as cinco faixas em ordem, com zero nas que a API não mandou', () => {
    const faixas = faixasEmOrdem([f('MAIS_DE_90', 1, 5000), f('A_VENCER', 2, 100)])
    expect(faixas.map((x) => x.faixa)).toEqual([
      'A_VENCER',
      'ATE_30',
      'DE_31_A_60',
      'DE_61_A_90',
      'MAIS_DE_90',
    ])
    expect(faixas[1]).toEqual({ faixa: 'ATE_30', quantidade: 0, valorCentavos: 0 })
    expect(faixas[4]).toEqual({ faixa: 'MAIS_DE_90', quantidade: 1, valorCentavos: 5000 })
  })

  it('soma o total em aberto e conta só as parcelas vencidas', () => {
    const faixas = faixasEmOrdem(atraso().aReceber.faixas)
    expect(totalDasFaixas(faixas)).toEqual({ quantidade: 6, valorCentavos: 50000 })
    expect(parcelasVencidas(faixas)).toBe(3)
    expect(ehVencida('A_VENCER')).toBe(false)
    expect(ehVencida('ATE_30')).toBe(true)
    expect(totalDasFaixas([])).toEqual({ quantidade: 0, valorCentavos: 0 })
  })
})

describe('a tela do atraso', () => {
  it('lê a posição de hoje e mostra o a receber e o a pagar, cada um na sua caixa', async () => {
    relatorios.obterAtraso.mockResolvedValue(atraso())
    const w = await montar()
    expect(relatorios.obterAtraso).toHaveBeenCalledWith({ parceiroId: 'p1' })
    expect(texto(w.find('[data-posicao]'))).toBe(
      'Posição de hoje, 03/12/2026: as parcelas em aberto pelos dias depois do vencimento.',
    )
    expect(w.findAll('section[data-lado]').map((s) => s.attributes('data-lado'))).toEqual([
      'receber',
      'pagar',
    ])
    expect(texto(w.find('#adf-receber'))).toBe('A receber')
    expect(texto(w.find('#adf-pagar'))).toBe('A pagar')
  })

  it('põe o vencido em destaque, com o selo das parcelas vencidas e o a vencer ao lado', async () => {
    relatorios.obterAtraso.mockResolvedValue(atraso())
    const w = await montar()
    const receber = w.find('[data-lado="receber"]')
    expect(texto(receber.find('[data-vencido]'))).toContain('Vencido')
    expect(texto(receber.find('[data-vencido] strong'))).toBe('R$ 200,00')
    expect(texto(receber.find('[data-selo-do-atraso]'))).toBe('3 parcelas vencidas')
    expect(texto(receber.find('[data-a-vencer]'))).toBe('A vencer: R$ 300,00')
    const pagar = w.find('[data-lado="pagar"]')
    expect(texto(pagar.find('[data-selo-do-atraso]'))).toBe('1 parcela vencida')
    expect(texto(pagar.find('[data-vencido] strong'))).toBe('R$ 120,00')
  })

  it('lista as cinco faixas com parcelas e valor e fecha com o total em aberto', async () => {
    relatorios.obterAtraso.mockResolvedValue(atraso())
    const w = await montar()
    const tabela = w.find('[data-tabela-do-atraso="pagar"]')
    const linhas = tabela.findAll('tbody [data-faixa]')
    expect(linhas.map((l) => texto(l.find('th')))).toEqual([
      'A vencer',
      'Até 30 dias',
      '31 a 60 dias',
      '61 a 90 dias',
      'Mais de 90 dias',
    ])
    const de61 = tabela.find('[data-faixa="DE_61_A_90"]')
    expect(texto(de61.find('[data-quantidade]'))).toBe('1')
    expect(texto(de61.find('[data-valor]'))).toBe('R$ 120,00')
    expect(de61.classes()).toContain('adf__linha--vencida')
    expect(tabela.find('[data-faixa="A_VENCER"]').classes()).not.toContain('adf__linha--vencida')
    expect(tabela.find('[data-faixa="ATE_30"]').classes()).not.toContain('adf__linha--vencida')
    const total = tabela.find('[data-total]')
    expect(texto(total.find('th'))).toBe('Total em aberto')
    expect(texto(total.find('[data-quantidade]'))).toBe('2')
    expect(texto(total.find('[data-valor]'))).toBe('R$ 200,00')
  })

  it('"Ver por tipo" abre as colunas de crediário, cartão e convênio no a receber', async () => {
    relatorios.obterAtraso.mockResolvedValue(atraso())
    const w = await montar()
    expect(w.find('[data-lado="pagar"] [data-por-tipo]').exists()).toBe(false)
    const botao = w.find('[data-lado="receber"] [data-por-tipo]')
    expect(texto(botao)).toBe('Ver por tipo')
    expect(w.find('[data-tabela-do-atraso="receber"] [data-tipo]').exists()).toBe(false)
    await botao.trigger('click')
    expect(texto(botao)).toBe('Esconder os tipos')
    expect(botao.attributes('aria-expanded')).toBe('true')
    const tabela = w.find('[data-tabela-do-atraso="receber"]')
    expect(tabela.findAll('thead [data-tipo]').map((c) => texto(c))).toEqual([
      'Crediário',
      'Cartão',
      'Convênio',
    ])
    const ate30 = tabela.find('[data-faixa="ATE_30"]')
    expect(texto(ate30.find('[data-tipo="CREDIARIO"]'))).toBe('R$ 150,00 2 parcelas')
    expect(texto(ate30.find('[data-tipo="CONVENIO"]'))).toBe('R$ 0,00 0 parcelas')
    const total = tabela.find('[data-total]')
    expect(texto(total.find('[data-tipo="CREDIARIO"]'))).toBe('R$ 400,00 5 parcelas')
    expect(texto(total.find('[data-tipo="CARTAO"]'))).toBe('R$ 100,00 1 parcela')
    expect(w.find('[data-tabela-do-atraso="pagar"] [data-tipo]').exists()).toBe(false)
  })

  it('cada caixa leva à lista dela, onde a parcela se prorroga ou se paga', async () => {
    relatorios.obterAtraso.mockResolvedValue(atraso())
    const w = await montar()
    const links = w.findAllComponents(RouterLinkStub)
    expect(links.map((l) => l.props('to'))).toEqual([
      '/clinica/caixa/a-receber',
      '/clinica/financeiro/a-pagar',
    ])
    expect(texto(w.find('[data-ir-para="receber"]'))).toBe('Abrir o a receber')
    expect(texto(w.find('[data-ir-para="pagar"]'))).toBe('Abrir o a pagar')
  })

  it('sem nada em aberto, diz "Nada vencido" e "Nada a pagar em aberto."', async () => {
    relatorios.obterAtraso.mockResolvedValue(
      atraso({ aPagar: vazio, aReceber: { ...vazio, porTipo: [] } }),
    )
    const w = await montar()
    const pagar = w.find('[data-lado="pagar"]')
    expect(texto(pagar.find('[data-selo-do-atraso]'))).toBe('Nada vencido')
    expect(texto(pagar.find('[data-nada-em-aberto]'))).toBe('Nada a pagar em aberto.')
    expect(texto(w.find('[data-lado="receber"] [data-nada-em-aberto]'))).toBe(
      'Nada a receber em aberto.',
    )
    expect(pagar.findAll('tbody [data-faixa]')).toHaveLength(5)
    expect(texto(pagar.find('[data-total] [data-valor]'))).toBe('R$ 0,00')
  })

  it('a falha da API aparece com "Tentar de novo", que pede de novo', async () => {
    relatorios.obterAtraso.mockRejectedValueOnce(
      new ApiError('Sem acesso ao financeiro.', 403, undefined, undefined, {
        codigo: 'SEM_PERMISSAO',
      }),
    )
    const w = await montar()
    expect(texto(w.find('[data-erro]'))).toContain('Sem acesso ao financeiro.')
    relatorios.obterAtraso.mockResolvedValue(atraso())
    const tentar = w.findAll('button').find((b) => texto(b) === 'Tentar de novo')
    await tentar!.trigger('click')
    await flushPromises()
    expect(relatorios.obterAtraso).toHaveBeenCalledTimes(2)
    expect(w.find('[data-erro]').exists()).toBe(false)
    expect(w.findAll('section[data-lado]')).toHaveLength(2)
  })

  it('a ajuda explica as faixas, os dois lados e como sair do atraso', async () => {
    relatorios.obterAtraso.mockResolvedValue(atraso())
    const w = await montar()
    expect(w.find('[data-ajuda-do-atraso]').exists()).toBe(false)
    ;(w.vm as unknown as { abrirAjuda: () => void }).abrirAjuda()
    await flushPromises()
    const ajuda = texto(w.find('[data-ajuda-do-atraso]'))
    expect(ajuda).toContain('As faixas')
    expect(ajuda).toContain('O total em aberto é a soma das cinco.')
    expect(ajuda).toContain('valor líquido (já sem a taxa)')
    expect(ajuda).toContain('Para sair do atraso')
  })
})
