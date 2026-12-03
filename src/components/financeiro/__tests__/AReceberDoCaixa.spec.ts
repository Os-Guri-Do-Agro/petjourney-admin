/**
 * Caixa › A receber (PJ-QSSABI): quem lê o financeiro vê a carteira toda (com taxa e líquido do
 * cartão) e prorroga com financeiro.gerir; a recepção começa pelo cliente (sem ele, nem chama a
 * API) e não vê taxa nem "Prorrogar"; a parcela atrasada mostra os dias e os encargos de hoje.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import type { ParcelaAReceber } from '@/service/parceiro/financeiro-service'

import AReceberDoCaixa from '../AReceberDoCaixa.vue'

type Servico = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({ listarAReceber: vi.fn<Servico['listarAReceber']>() }))
const permissoes = vi.hoisted(() => ({ lista: new Set<string>() }))
const rota = vi.hoisted(() => ({ query: {} as Record<string, string> }))

vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    parceiroQuery: () => ({ parceiroId: 'p1' }),
    store: { temPermissao: (p: string) => permissoes.lista.has(p) },
  }),
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})
vi.mock('@/service/parceiro/pacientes-service', () => ({
  listarClientes: vi.fn<() => Promise<{ itens: never[] }>>(async () => ({ itens: [] })),
  obterCliente: vi.fn<() => Promise<{ id: string; nome: string }>>(async () => ({
    id: 'cli1',
    nome: 'Bruno Alves',
  })),
}))
vi.mock('vue-router', () => ({
  RouterLink: { props: ['to'], template: '<a><slot /></a>' },
  useRoute: () => rota,
}))

i18n.global.locale.value = 'pt'

function parcela(extra: Partial<ParcelaAReceber> = {}): ParcelaAReceber {
  return {
    id: 'pa1',
    tipo: 'CREDIARIO',
    comandaId: 'c14',
    comandaNumero: 14,
    clienteId: 'cli1',
    clienteNome: 'Bruno Alves',
    numero: 1,
    deTotal: 3,
    valorCentavos: 10000,
    vencimento: '2027-01-01',
    status: 'ABERTA',
    recebidoCentavos: 0,
    restanteCentavos: 10000,
    diasDeAtraso: 0,
    multaSugeridaCentavos: 0,
    jurosSugeridosCentavos: 0,
    ...extra,
  } as ParcelaAReceber
}

const ITENS = [
  parcela({
    id: 'atrasada',
    vencimento: '2026-11-28',
    diasDeAtraso: 4,
    multaSugeridaCentavos: 200,
    jurosSugeridosCentavos: 40,
  }),
  parcela({
    id: 'cartao',
    tipo: 'CARTAO',
    clienteNome: null,
    taxaCentavos: 319,
    liquidoCentavos: 9681,
  }),
]

const UiPaginaFalsa = {
  props: ['carregando', 'erro', 'resumo'],
  template: '<div><p class="resumo">{{ resumo }}</p><slot /></div>',
}

const montados: VueWrapper[] = []

async function montar() {
  const wrapper = mount(AReceberDoCaixa, {
    global: {
      plugins: [i18n, PrimeVue, ToastService],
      stubs: {
        UiPagina: UiPaginaFalsa,
        UiVazioIlustrado: {
          props: ['titulo'],
          template: '<p class="vazio">{{ titulo }}</p>',
        },
        ReceberGaveta: true,
        CobrarPixGaveta: true,
        ProrrogarParcelaGaveta: true,
        HaverDoCliente: {
          props: ['clienteId', 'clienteNome'],
          template: '<p class="haver">{{ clienteId }} {{ clienteNome }}</p>',
        },
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()

  return wrapper
}

beforeEach(() => {
  vi.clearAllMocks()
  rota.query = {}
  servico.listarAReceber.mockResolvedValue({
    itens: ITENS,
    proximoCursor: null,
    hoje: '2026-12-02',
  })
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
})

describe('A receber', () => {
  it('quem lê o financeiro vê a carteira toda, com taxa e líquido do cartão', async () => {
    permissoes.lista = new Set(['caixa.operar', 'financeiro.ler', 'financeiro.gerir'])
    const wrapper = await montar()

    expect(servico.listarAReceber).toHaveBeenCalledWith(
      { situacao: 'ABERTA', tipo: null, clienteId: null, de: null, ate: null, cursor: null },
      { parceiroId: 'p1' },
    )
    const atrasada = wrapper.find('li[data-parcela="atrasada"]').text()
    expect(atrasada).toContain('4 dias de atraso')
    expect(atrasada).toMatch(/\+ R\$\s2,40 de encargos hoje/)
    expect(atrasada).toContain('venceu em 28/11/2026')
    expect(wrapper.find('li[data-parcela="atrasada"] [data-baixar]').exists()).toBe(true)
    expect(wrapper.find('li[data-parcela="atrasada"] [data-prorrogar]').exists()).toBe(true)

    const cartao = wrapper.find('li[data-parcela="cartao"]').text()
    expect(cartao).toMatch(/Líquido R\$\s96,81 \(taxa R\$\s3,19\)/)
    expect(wrapper.find('li[data-parcela="cartao"] [data-baixar]').exists()).toBe(false)
  })

  it('a recepção começa pelo cliente: sem ele, a tela pede e não chama a API', async () => {
    permissoes.lista = new Set(['caixa.operar'])
    const wrapper = await montar()

    expect(servico.listarAReceber).not.toHaveBeenCalled()
    expect(wrapper.find('.vazio').text()).toBe('Escolha o cliente')
    expect(wrapper.find('.haver').exists()).toBe(false)
  })

  it('a recepção com o cliente no endereço vê as parcelas dele, sem "Prorrogar"', async () => {
    permissoes.lista = new Set(['caixa.operar'])
    rota.query = { cliente: 'cli1' }
    const wrapper = await montar()

    expect(servico.listarAReceber).toHaveBeenCalledWith(
      expect.objectContaining({ clienteId: 'cli1' }),
      { parceiroId: 'p1' },
    )
    expect(wrapper.findAll('[data-baixar]').length).toBeGreaterThan(0)
    expect(wrapper.findAll('[data-prorrogar]')).toHaveLength(0)
    expect(wrapper.find('.haver').text()).toBe('cli1 Bruno Alves')
  })
})
