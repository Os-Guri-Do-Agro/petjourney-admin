/**
 * Caixa › Pix (PJ-CNIY09): a lista começa em "Aguardando" e 30 dias; a situação e o período vão à
 * API (e ao link); "Carregar mais" usa o cursor com os mesmos filtros; a pendente que venceu não
 * aparece como pendente; cada linha abre a cobrança pelo link (`?pix=<id>`); o vazio diz
 * "Nenhuma cobrança Pix neste período".
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import type { CobrancaPix } from '@/service/parceiro/financeiro-pix-service'

import CobrancasPix from '../CobrancasPix.vue'

type Pix = typeof import('@/service/parceiro/financeiro-pix-service')

const pix = vi.hoisted(() => ({
  listarCobrancasPix: vi.fn<Pix['listarCobrancasPix']>(),
}))
const rota = vi.hoisted(() => ({
  query: {} as Record<string, string>,
  replace: vi.fn<(destino: unknown) => void>(),
  push: vi.fn<(destino: unknown) => void>(),
}))

vi.mock('@/service/parceiro/financeiro-pix-service', async (importOriginal) => ({
  ...(await importOriginal<Pix>()),
  ...pix,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }), store: {} }),
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})
vi.mock('vue-router', () => ({
  RouterLink: {
    props: ['to', 'replace'],
    template: '<a :data-para="JSON.stringify(to)"><slot /></a>',
  },
  useRoute: () => rota,
  useRouter: () => ({ replace: rota.replace, push: rota.push }),
}))

i18n.global.locale.value = 'pt'

const DAQUI_A_POUCO = new Date(Date.now() + 20 * 60_000).toISOString()
const HA_POUCO = new Date(Date.now() - 5 * 60_000).toISOString()

function cobranca(extra: Partial<CobrancaPix> = {}): CobrancaPix {
  return {
    id: 'cp1',
    status: 'PENDENTE',
    comandaId: 'c1',
    comandaNumero: 70,
    parcelaAReceberId: null,
    parcela: null,
    valorCentavos: 5000,
    jurosCentavos: 0,
    multaCentavos: 0,
    txid: 'TXID',
    copiaECola: '000201',
    qrSvg: null,
    chave: {
      id: 'ck1',
      tipo: 'EMAIL',
      chaveMascarada: 'pix@clinica.com',
      nomeRecebedor: 'CLINICA',
      padrao: true,
    },
    expiraEm: DAQUI_A_POUCO,
    criadoEm: '2026-12-03T03:58:00.000Z',
    confirmadaEm: null,
    canceladaEm: null,
    recebimentoId: null,
    comprovantes: 0,
    ...extra,
  }
}

const UiPaginaFalsa = {
  props: ['carregando', 'erro', 'resumo'],
  template: '<div><slot name="acoes" /><slot /></div>',
}

const montados: VueWrapper[] = []

async function montar() {
  const wrapper = mount(CobrancasPix, {
    global: {
      plugins: [i18n, PrimeVue],
      stubs: {
        UiPagina: UiPaginaFalsa,
        UiVazioIlustrado: { props: ['titulo'], template: '<p class="vazio">{{ titulo }}</p>' },
        DetalheDoPix: true,
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

function opcao(wrapper: VueWrapper, filtro: string, texto: string) {
  return wrapper
    .find(`[data-filtro-${filtro}]`)
    .findAll('.p-togglebutton')
    .find((b) => b.text() === texto)!
}

beforeEach(() => {
  vi.clearAllMocks()
  rota.query = {}
  pix.listarCobrancasPix.mockResolvedValue({
    itens: [
      cobranca(),
      cobranca({
        id: 'cp2',
        comandaId: null,
        comandaNumero: null,
        parcela: '2/3',
        comprovantes: 2,
      }),
    ],
    proximoCursor: null,
  })
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
})

describe('Caixa › Pix', () => {
  it('começa nas que aguardam, de 30 dias, com a conta, a parcela, o valor e até quando vale', async () => {
    const wrapper = await montar()

    expect(pix.listarCobrancasPix).toHaveBeenCalledWith(
      { status: 'PENDENTE', dias: 30, cursor: null },
      { parceiroId: 'p1' },
    )
    const conta = wrapper.find('[data-cobranca-pix="cp1"]').text().replace(/\s+/g, ' ')
    expect(conta).toContain('Conta nº 70')
    expect(conta).toMatch(/R\$\s50,00/)
    expect(conta).toContain('vale até')
    expect(conta).toContain('Aguardando')

    const parcela = wrapper.find('[data-cobranca-pix="cp2"]').text().replace(/\s+/g, ' ')
    expect(parcela).toContain('Parcela 2 de 3 do crediário')
    expect(parcela).toContain('2 comprovantes')
  })

  it('cada linha abre a cobrança pelo link', async () => {
    const wrapper = await montar()

    const para = JSON.parse(wrapper.find('[data-cobranca-pix="cp1"] a').attributes('data-para')!)
    expect(para).toEqual({ query: { pix: 'cp1' } })
  })

  it('a situação e o período vão à API e ao link', async () => {
    const wrapper = await montar()

    await opcao(wrapper, 'situacao', 'Vencidos').trigger('click')
    await flushPromises()
    await opcao(wrapper, 'periodo', '7 dias').trigger('click')
    await flushPromises()

    expect(pix.listarCobrancasPix).toHaveBeenLastCalledWith(
      { status: 'EXPIRADA', dias: 7, cursor: null },
      { parceiroId: 'p1' },
    )
    expect(rota.replace).toHaveBeenLastCalledWith({ query: { situacao: 'EXPIRADA', dias: '7' } })
  })

  it('"Todos" não manda a situação', async () => {
    const wrapper = await montar()

    await opcao(wrapper, 'situacao', 'Todos').trigger('click')
    await flushPromises()

    expect(pix.listarCobrancasPix).toHaveBeenLastCalledWith(
      { status: null, dias: 30, cursor: null },
      { parceiroId: 'p1' },
    )
  })

  it('o filtro do link vale na abertura', async () => {
    rota.query = { situacao: 'CANCELADA', dias: '90' }
    await montar()

    expect(pix.listarCobrancasPix).toHaveBeenCalledWith(
      { status: 'CANCELADA', dias: 90, cursor: null },
      { parceiroId: 'p1' },
    )
  })

  it('"Carregar mais" pede a página seguinte pelo cursor, com os mesmos filtros', async () => {
    pix.listarCobrancasPix
      .mockResolvedValueOnce({ itens: [cobranca()], proximoCursor: 'c2' })
      .mockResolvedValueOnce({ itens: [cobranca({ id: 'cp9' })], proximoCursor: null })
    const wrapper = await montar()

    await wrapper.find('[data-carregar-mais]').trigger('click')
    await flushPromises()

    expect(pix.listarCobrancasPix).toHaveBeenLastCalledWith(
      { status: 'PENDENTE', dias: 30, cursor: 'c2' },
      { parceiroId: 'p1' },
    )
    expect(wrapper.find('[data-cobranca-pix="cp9"]').exists()).toBe(true)
    expect(wrapper.find('[data-carregar-mais]').exists()).toBe(false)
  })

  it('a pendente que já venceu não aparece como pendente', async () => {
    pix.listarCobrancasPix.mockResolvedValue({
      itens: [cobranca(), cobranca({ id: 'cp3', expiraEm: HA_POUCO })],
      proximoCursor: null,
    })
    const wrapper = await montar()
    expect(wrapper.find('[data-cobranca-pix="cp3"]').exists()).toBe(false)

    await opcao(wrapper, 'situacao', 'Todos').trigger('click')
    await flushPromises()
    const vencida = wrapper.find('[data-cobranca-pix="cp3"]')
    expect(vencida.attributes('data-status')).toBe('EXPIRADA')
    expect(vencida.text()).toContain('Vencido')
  })

  it('sem cobrança: "Nenhuma cobrança Pix neste período"', async () => {
    pix.listarCobrancasPix.mockResolvedValue({ itens: [], proximoCursor: null })
    const wrapper = await montar()

    expect(wrapper.find('.vazio').text()).toBe('Nenhuma cobrança Pix neste período')
  })
})
