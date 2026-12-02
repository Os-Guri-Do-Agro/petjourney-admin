/**
 * Maquininhas e taxas (PJ-MZFI6G): a grade sai em ordem (débito, crédito à vista, parcelado pela
 * faixa), a coluna da bandeira só aparece com exceção, a taxa vai em pontos-base e a faixa que
 * cruza outra oferece abrir a taxa que já existe.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { Maquininha, TaxaDaMaquininha } from '@/service/parceiro/financeiro-service'

import MaquininhasDoFinanceiro from '../MaquininhasDoFinanceiro.vue'
import TaxaGaveta from '../TaxaGaveta.vue'

type Servico = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({
  listarMaquininhas: vi.fn<Servico['listarMaquininhas']>(),
  listarContasFinanceiras: vi.fn<Servico['listarContasFinanceiras']>(),
  criarTaxa: vi.fn<Servico['criarTaxa']>(),
  editarTaxa: vi.fn<Servico['editarTaxa']>(),
  removerTaxa: vi.fn<Servico['removerTaxa']>(),
}))

vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})

i18n.global.locale.value = 'pt'

function taxa(extra: Partial<TaxaDaMaquininha>): TaxaDaMaquininha {
  return {
    id: 't',
    modalidade: 'DEBITO',
    bandeira: null,
    parcelasDe: 1,
    parcelasAte: 1,
    taxaBp: 199,
    prazoDias: 1,
    ...extra,
  }
}

function maquininha(taxas: TaxaDaMaquininha[]): Maquininha {
  return {
    id: 'm1',
    nome: 'Stone balcão',
    adquirente: 'STONE',
    ativa: true,
    recebeParceladoDeUmaVez: false,
    contaFinanceiraId: null,
    taxas,
  }
}

const montados: VueWrapper[] = []
const global = {
  plugins: [i18n, PrimeVue, ToastService],
  stubs: {
    CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' },
    MaquininhaGaveta: true,
    ConfirmActionDialog: true,
  },
}

beforeEach(() => {
  for (const funcao of Object.values(servico)) funcao.mockReset()
  servico.listarContasFinanceiras.mockResolvedValue([])
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('rede desligada no teste'))),
  )
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
  vi.unstubAllGlobals()
})

describe('grade de taxas', () => {
  it('mostra débito, crédito à vista e o parcelado em ordem, sem coluna de bandeira', async () => {
    servico.listarMaquininhas.mockResolvedValue([
      maquininha([
        taxa({
          id: 'p',
          modalidade: 'CREDITO_PARCELADO',
          parcelasDe: 2,
          parcelasAte: 6,
          taxaBp: 499,
          prazoDias: 30,
        }),
        taxa({ id: 'c', modalidade: 'CREDITO_A_VISTA', taxaBp: 319, prazoDias: 30 }),
        taxa({ id: 'd', modalidade: 'DEBITO', taxaBp: 199, prazoDias: 1 }),
      ]),
    ])

    const tela = mount(MaquininhasDoFinanceiro, { props: { podeGerir: true }, global })
    montados.push(tela)
    await flushPromises()

    const linhas = tela.findAll('tbody tr').map((tr) => tr.text().replace(/\s+/g, ' '))
    expect(linhas[0]).toContain('Débito')
    expect(linhas[0]).toMatch(/1,99\s?%/)
    expect(linhas[0]).toContain('D+1')
    expect(linhas[1]).toContain('Crédito à vista')
    expect(linhas[2]).toContain('Parcelado de 2 a 6 vezes')
    expect(linhas[2]).toMatch(/4,99\s?%/)
    expect(tela.find('thead').text()).not.toContain('Bandeira')
  })

  it('com uma bandeira de exceção, a coluna aparece com "Todas as bandeiras" e a exceção', async () => {
    servico.listarMaquininhas.mockResolvedValue([
      maquininha([
        taxa({ id: 'd', modalidade: 'DEBITO' }),
        taxa({ id: 'e', modalidade: 'DEBITO', bandeira: 'ELO', taxaBp: 250 }),
      ]),
    ])

    const tela = mount(MaquininhasDoFinanceiro, { props: { podeGerir: true }, global })
    montados.push(tela)
    await flushPromises()

    expect(tela.find('thead').text()).toContain('Bandeira')
    expect(tela.text()).toContain('Todas as bandeiras')
    expect(tela.text()).toContain('Elo')
  })

  it('sem taxas, a maquininha avisa que o balcão não recebe em cartão por ela', async () => {
    servico.listarMaquininhas.mockResolvedValue([maquininha([])])

    const tela = mount(MaquininhasDoFinanceiro, { props: { podeGerir: true }, global })
    montados.push(tela)
    await flushPromises()

    expect(tela.text()).toContain('Sem taxas ainda')
  })
})

describe('gaveta da taxa', () => {
  async function gaveta(m: Maquininha) {
    const g = mount(TaxaGaveta, { props: { visible: false, maquininha: m }, global })
    montados.push(g)
    await g.setProps({ visible: true })
    await flushPromises()
    return g
  }

  async function digitar(g: VueWrapper, seletor: string, valor: string) {
    const campo = g.find(seletor)
    await campo.setValue(valor)
    await campo.trigger('blur')
  }

  it('o parcelado manda a faixa, a taxa em pontos-base e o prazo', async () => {
    servico.criarTaxa.mockResolvedValue(taxa({ id: 'n', modalidade: 'CREDITO_PARCELADO' }))
    const g = await gaveta(maquininha([]))

    const opcoes = g.findAll('.p-selectbutton .p-togglebutton')
    await opcoes[2]!.trigger('click')
    await digitar(g, '#tg-taxa', '4,99')
    await g.find('form').trigger('submit')
    await flushPromises()

    expect(servico.criarTaxa).toHaveBeenCalledWith(
      'm1',
      {
        modalidade: 'CREDITO_PARCELADO',
        taxaBp: 499,
        prazoDias: 30,
        parcelasDe: 2,
        parcelasAte: 6,
      },
      { parceiroId: 'p1' },
    )
  })

  it('a faixa que cruza outra oferece abrir a taxa que já existe', async () => {
    const existente = taxa({
      id: 'p1t',
      modalidade: 'CREDITO_PARCELADO',
      parcelasDe: 2,
      parcelasAte: 6,
      taxaBp: 499,
      prazoDias: 30,
    })
    servico.criarTaxa.mockRejectedValue(
      new ApiError('Esta faixa cruza com outra.', 409, undefined, undefined, {
        codigo: 'MAQUININHA_TAXA_SOBREPOSTA',
        detalhes: { taxaId: 'p1t' },
      }),
    )
    const g = await gaveta(maquininha([existente]))

    await g.findAll('.p-selectbutton .p-togglebutton')[2]!.trigger('click')
    await digitar(g, '#tg-taxa', '5')
    await g.find('form').trigger('submit')
    await flushPromises()

    expect(g.text()).toContain('Esta faixa cruza com outra.')
    const abrir = g.findAll('button').find((b) => b.text().includes('Abrir a taxa que já existe'))
    expect(abrir).toBeTruthy()
    await abrir!.trigger('click')
    expect(g.emitted('abrir-existente')?.[0]?.[0]).toMatchObject({ id: 'p1t' })
  })
})

describe('editar taxa', () => {
  it('montada já aberta, a gaveta vem com a taxa (faixa, taxa e prazo)', async () => {
    const parcelado = taxa({
      id: 'p',
      modalidade: 'CREDITO_PARCELADO',
      parcelasDe: 2,
      parcelasAte: 6,
      taxaBp: 499,
      prazoDias: 30,
    })
    const g = mount(TaxaGaveta, {
      props: { visible: true, maquininha: maquininha([parcelado]), taxa: parcelado },
      global,
    })
    montados.push(g)
    await flushPromises()

    expect((g.find('#tg-de').element as HTMLInputElement).value).toContain('2')
    expect((g.find('#tg-ate').element as HTMLInputElement).value).toContain('6')
    expect((g.find('#tg-taxa').element as HTMLInputElement).value).toContain('4,99')
    expect((g.find('#tg-prazo').element as HTMLInputElement).value).toContain('30')
  })
})
