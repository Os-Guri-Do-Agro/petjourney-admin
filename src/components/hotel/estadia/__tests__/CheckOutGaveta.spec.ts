/**
 * O check-out com a forma (PJ-OJJOMM): o resto em dinheiro vai como `pagamento` junto com o
 * `pagoCentavos`, com a `versao` da reserva que a tela leu (a do pago que ela mostra); sem
 * caixa.operar, a forma não aparece; dinheiro sem caixa diz para abrir o caixa.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { ReservaDetalhe } from '@/service/parceiro/hotel-reservas-service'

import CheckOutGaveta from '../CheckOutGaveta.vue'

type Estadia = typeof import('@/service/parceiro/hotel-estadia-service')
type Financeiro = typeof import('@/service/parceiro/financeiro-service')

const estadia = vi.hoisted(() => ({
  lerEstadia: vi.fn<Estadia['lerEstadia']>(),
  fazerCheckOut: vi.fn<Estadia['fazerCheckOut']>(),
}))
const financeiro = vi.hoisted(() => ({
  obterCaixaAtual: vi.fn<Financeiro['obterCaixaAtual']>(),
  listarMaquininhas: vi.fn<Financeiro['listarMaquininhas']>(),
  listarContasFinanceiras: vi.fn<Financeiro['listarContasFinanceiras']>(),
  listarConvenios: vi.fn<Financeiro['listarConvenios']>(),
  abrirCaixa: vi.fn<Financeiro['abrirCaixa']>(),
}))
const permissoes = vi.hoisted(() => ({ lista: new Set<string>() }))

vi.mock('@/service/parceiro/hotel-estadia-service', async (importOriginal) => ({
  ...(await importOriginal<Estadia>()),
  ...estadia,
}))
vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Financeiro>()),
  ...financeiro,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    parceiroQuery: () => ({ parceiroId: 'p1' }),
    store: { temPermissao: (p: string) => permissoes.lista.has(p) },
  }),
}))

i18n.global.locale.value = 'pt'

const RESERVA = {
  id: 'r1',
  versao: 7,
  status: 'HOSPEDADO',
  pagoCentavos: 15000,
  orcamento: { totalCentavos: 30000, sinalCentavos: 9000, linhas: [] },
  autorizados: [],
} as unknown as ReservaDetalhe

const montados: VueWrapper[] = []

async function gaveta() {
  const g = mount(CheckOutGaveta, {
    props: { visible: false, reserva: RESERVA },
    global: {
      plugins: [i18n, PrimeVue],
      stubs: {
        CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' },
        RouterLink: { template: '<a><slot /></a>' },
      },
    },
  })
  montados.push(g)
  await g.setProps({ visible: true })
  await flushPromises()
  return g
}

async function digitar(g: VueWrapper, seletor: string, valor: string) {
  const campo = g.find(seletor)
  await campo.setValue(valor)
  await campo.trigger('blur')
  await flushPromises()
}

async function sair(g: VueWrapper) {
  await digitar(g, '#co-final', '1234')
  await g.find('form').trigger('submit')
  await flushPromises()
}

beforeEach(() => {
  permissoes.lista = new Set(['caixa.operar', 'hotel.valores'])
  for (const funcao of [...Object.values(estadia), ...Object.values(financeiro)]) funcao.mockReset()
  /* A estadia lida na hora tem a versão mais nova; quem vale é a da reserva na tela. */
  estadia.lerEstadia.mockResolvedValue({
    id: 'r1',
    status: 'HOSPEDADO',
    versao: 9,
    hospedagens: [],
  })
  estadia.fazerCheckOut.mockResolvedValue({
    id: 'r1',
    status: 'ENCERRADA',
    versao: 8,
    hospedagens: [],
  })
  financeiro.obterCaixaAtual.mockResolvedValue({ sessao: { id: 's1' } } as never)
  financeiro.listarMaquininhas.mockResolvedValue([])
  financeiro.listarContasFinanceiras.mockResolvedValue([])
  financeiro.listarConvenios.mockResolvedValue([])
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
})

describe('CheckOutGaveta com a forma', () => {
  it('o resto em dinheiro vai junto, com a versão da reserva que a tela leu', async () => {
    const g = await gaveta()
    await digitar(g, '#co-pago', '300')
    expect(g.find('[data-forma-do-pagamento]').text()).toContain('150,00')
    await digitar(g, '#co-pg-entregue', '200')
    await sair(g)

    const corpo = estadia.fazerCheckOut.mock.calls[0]![1]
    expect(corpo).toMatchObject({
      versao: 7,
      pagoCentavos: 30000,
      pagamento: { forma: 'DINHEIRO', valorEntregueCentavos: 20000 },
    })
    expect(corpo.pagamento!.chaveIdempotencia!.startsWith('hotel-')).toBe(false)
  })

  it('sem caixa.operar, a forma não aparece e a saída vai sem pagamento', async () => {
    permissoes.lista = new Set(['hotel.valores'])
    const g = await gaveta()
    await digitar(g, '#co-pago', '300')
    expect(g.find('[data-forma-do-pagamento]').exists()).toBe(false)
    await sair(g)

    expect(estadia.fazerCheckOut.mock.calls[0]![1].pagamento).toBeUndefined()
  })

  it('dinheiro sem caixa aberto: "Abra o seu caixa para receber em dinheiro"', async () => {
    estadia.fazerCheckOut.mockRejectedValueOnce(
      new ApiError('Caixa fechado.', 409, undefined, undefined, { codigo: 'CAIXA_NAO_ABERTO' }),
    )
    const g = await gaveta()
    await digitar(g, '#co-pago', '300')
    await sair(g)

    expect(g.text()).toContain('Abra o seu caixa para receber em dinheiro.')
    expect(g.find('[data-caixa-fechado]').exists()).toBe(true)
  })

  it('RESERVA_ALTERADA pede para reler a reserva', async () => {
    estadia.fazerCheckOut.mockRejectedValueOnce(
      new ApiError('A reserva mudou.', 409, undefined, undefined, { codigo: 'RESERVA_ALTERADA' }),
    )
    const g = await gaveta()
    await digitar(g, '#co-pago', '300')
    await sair(g)

    expect(g.emitted('alterada')).toHaveLength(1)
    await g.setProps({ reserva: { ...RESERVA, versao: 8, pagoCentavos: 0 } as ReservaDetalhe })
    await flushPromises()
    expect(g.find('[data-pago-mudou]').text()).toContain('0,00')
  })
})
