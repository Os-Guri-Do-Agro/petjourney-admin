/**
 * Financeiro › Sessões de caixa (PJ-6KH4AI): os caixas de todas as pessoas, com quem operou, o
 * fundo, o esperado, o contado e a diferença; o filtro por situação e período vai à API; "Carregar
 * mais" usa o cursor com os mesmos filtros; o cursor vencido recomeça a lista.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { SessaoDeCaixa } from '@/service/parceiro/financeiro-service'

import SessoesDeCaixa from '../SessoesDeCaixa.vue'

type Servico = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({
  listarSessoesDeCaixa: vi.fn<Servico['listarSessoesDeCaixa']>(),
}))

vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }), store: {} }),
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})
vi.mock('vue-router', () => ({
  RouterLink: { props: ['to', 'replace'], template: '<a><slot /></a>' },
  useRoute: () => ({ query: {} }),
  useRouter: () => ({
    push: vi.fn<(rota: string) => void>(),
    replace: vi.fn<(rota: unknown) => void>(),
  }),
}))

i18n.global.locale.value = 'pt'

function sessao(extra: Partial<SessaoDeCaixa> = {}): SessaoDeCaixa {
  return {
    id: 's1',
    contaFinanceiraId: 'gaveta',
    usuarioId: 'u1',
    operadorNome: 'Ana Recepção',
    status: 'FECHADA',
    fundoDeTrocoCentavos: 10000,
    dinheiroNaGavetaCentavos: 15000,
    esperadoCentavos: 15000,
    contadoCentavos: 14000,
    diferencaCentavos: -1000,
    abertaEm: '2026-12-02T11:00:00Z',
    fechadaEm: '2026-12-02T21:00:00Z',
    fechadaPorId: 'u1',
    conferidaEm: null,
    conferidaPorId: null,
    conferidaPelaMesmaPessoa: false,
    observacaoFechamento: null,
    observacaoConferencia: null,
    porForma: [],
    ...extra,
  }
}

const UiPaginaFalsa = {
  props: ['carregando', 'erro', 'resumo'],
  template: '<div><slot name="acoes" /><slot /></div>',
}

const montados: VueWrapper[] = []

async function montar() {
  const wrapper = mount(SessoesDeCaixa, {
    global: {
      plugins: [i18n, PrimeVue],
      stubs: {
        UiPagina: UiPaginaFalsa,
        UiVazioIlustrado: { props: ['titulo'], template: '<p class="vazio">{{ titulo }}</p>' },
        SessaoDeCaixaGaveta: true,
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()

  return wrapper
}

function linha(wrapper: VueWrapper, id: string) {
  return wrapper.find(`li[data-sessao="${id}"]`)
}

beforeEach(() => {
  vi.clearAllMocks()
  servico.listarSessoesDeCaixa.mockResolvedValue({
    itens: [
      sessao(),
      sessao({
        id: 's2',
        operadorNome: null,
        status: 'ABERTA',
        dinheiroNaGavetaCentavos: 23000,
        esperadoCentavos: null,
        contadoCentavos: null,
        diferencaCentavos: null,
        fechadaEm: null,
      }),
      sessao({ id: 's3', contadoCentavos: 15000, diferencaCentavos: 0, status: 'CONFERIDA' }),
    ],
    proximoCursor: null,
  })
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
})

describe('Sessões de caixa', () => {
  it('mostra quem operou, o fundo, o esperado, o contado e a diferença', async () => {
    const wrapper = await montar()

    expect(servico.listarSessoesDeCaixa).toHaveBeenCalledWith(
      { status: null, de: null, ate: null, cursor: null },
      { parceiroId: 'p1' },
    )

    const fechada = linha(wrapper, 's1').text()
    expect(fechada).toContain('Ana Recepção')
    expect(fechada).toContain('Fechado')
    expect(fechada).toMatch(/R\$\s100,00/)
    expect(fechada).toMatch(/R\$\s150,00/)
    expect(fechada).toMatch(/R\$\s140,00/)
    expect(fechada).toMatch(/R\$\s10,00 a menos/)

    const aberta = linha(wrapper, 's2').text()
    expect(aberta).toContain('Saiu da equipe')
    expect(aberta).toContain('na gaveta agora')
    expect(aberta).toContain('Em aberto')

    expect(linha(wrapper, 's3').text()).toContain('Bateu')
    expect(linha(wrapper, 's3').text()).toContain('Conferido')
  })

  it('o filtro por situação vai à API', async () => {
    const wrapper = await montar()

    const fechados = wrapper.findAll('.p-togglebutton').find((b) => b.text() === 'Fechados')!
    await fechados.trigger('click')
    await flushPromises()

    expect(servico.listarSessoesDeCaixa).toHaveBeenLastCalledWith(
      { status: 'FECHADA', de: null, ate: null, cursor: null },
      { parceiroId: 'p1' },
    )
  })

  it('"Carregar mais" pede a página seguinte pelo cursor, com os mesmos filtros', async () => {
    servico.listarSessoesDeCaixa
      .mockResolvedValueOnce({ itens: [sessao()], proximoCursor: 'c2' })
      .mockResolvedValueOnce({ itens: [sessao({ id: 's9' })], proximoCursor: null })
    const wrapper = await montar()

    const mais = wrapper.findAll('button').find((b) => b.text().includes('Carregar mais'))!
    await mais.trigger('click')
    await flushPromises()

    expect(servico.listarSessoesDeCaixa).toHaveBeenLastCalledWith(
      { status: null, de: null, ate: null, cursor: 'c2' },
      { parceiroId: 'p1' },
    )
    expect(linha(wrapper, 's9').exists()).toBe(true)
    expect(wrapper.findAll('button').some((b) => b.text().includes('Carregar mais'))).toBe(false)
  })

  it('o cursor vencido recomeça a lista do começo', async () => {
    servico.listarSessoesDeCaixa
      .mockResolvedValueOnce({ itens: [sessao()], proximoCursor: 'velho' })
      .mockRejectedValueOnce(
        new ApiError('Cursor inválido.', 400, undefined, undefined, { codigo: 'CURSOR_INVALIDO' }),
      )
      .mockResolvedValueOnce({ itens: [sessao()], proximoCursor: null })
    const wrapper = await montar()

    await wrapper
      .findAll('button')
      .find((b) => b.text().includes('Carregar mais'))!
      .trigger('click')
    await flushPromises()

    expect(servico.listarSessoesDeCaixa).toHaveBeenCalledTimes(3)
    expect(servico.listarSessoesDeCaixa).toHaveBeenLastCalledWith(
      { status: null, de: null, ate: null, cursor: null },
      { parceiroId: 'p1' },
    )
  })

  it('sem nenhuma sessão ensina o caminho; com filtro, diz que o filtro não achou', async () => {
    servico.listarSessoesDeCaixa.mockResolvedValue({ itens: [], proximoCursor: null })
    const wrapper = await montar()

    expect(wrapper.find('.vazio').text()).toBe('Nenhum caixa aberto ainda')

    await wrapper
      .findAll('.p-togglebutton')
      .find((b) => b.text() === 'Conferidos')!
      .trigger('click')
    await flushPromises()

    expect(wrapper.find('.vazio').text()).toBe('Nenhuma sessão de caixa neste filtro.')
  })
})
