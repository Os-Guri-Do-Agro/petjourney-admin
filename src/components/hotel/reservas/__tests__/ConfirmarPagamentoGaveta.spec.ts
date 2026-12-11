/**
 * Registrar o pagamento da reserva com a forma (PJ-OJJOMM): o que entra agora vai como `pagamento`
 * com a `versao` lida, só para quem opera o caixa; a chave é a mesma no reenvio da queda de rede e
 * outra depois da recusa; RESERVA_ALTERADA relê a reserva e mostra o pago novo; baixar o total de
 * reserva com conta leva à conta; dinheiro sem caixa pede para abrir.
 *
 * Desde o teste do Luís (10/12/2026): a pessoa diz quanto está pagando agora (com os atalhos do
 * sinal e do que falta), a gaveta diz o efeito antes de registrar e manda o acumulado para a API.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { ReservaDetalhe } from '@/service/parceiro/hotel-reservas-service'

import ConfirmarPagamentoGaveta from '../ConfirmarPagamentoGaveta.vue'

type Reservas = typeof import('@/service/parceiro/hotel-reservas-service')
type Financeiro = typeof import('@/service/parceiro/financeiro-service')

const reservas = vi.hoisted(() => ({ confirmarReserva: vi.fn<Reservas['confirmarReserva']>() }))
const financeiro = vi.hoisted(() => ({
  obterCaixaAtual: vi.fn<Financeiro['obterCaixaAtual']>(),
  listarMaquininhas: vi.fn<Financeiro['listarMaquininhas']>(),
  listarContasFinanceiras: vi.fn<Financeiro['listarContasFinanceiras']>(),
  listarConvenios: vi.fn<Financeiro['listarConvenios']>(),
  abrirCaixa: vi.fn<Financeiro['abrirCaixa']>(),
}))
const permissoes = vi.hoisted(() => ({ lista: new Set<string>() }))

vi.mock('@/service/parceiro/hotel-reservas-service', async (importOriginal) => ({
  ...(await importOriginal<Reservas>()),
  ...reservas,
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

const GavetaFalsa = defineComponent({
  props: { visible: Boolean },
  emits: ['update:visible', 'fechou'],
  setup(_, { slots }) {
    return () => h('div', [slots.default?.(), slots.pe?.()])
  },
})

function reserva(extra: Partial<ReservaDetalhe> = {}): ReservaDetalhe {
  return {
    id: 'r1',
    versao: 3,
    status: 'PENDENTE',
    pagoCentavos: 0,
    orcamento: { totalCentavos: 50000, sinalCentavos: 15000, linhas: [] },
    politica: { sinalPercentual: 30 },
    ...extra,
  } as unknown as ReservaDetalhe
}

const montados: VueWrapper[] = []

async function gaveta(props: { reserva?: ReservaDetalhe; podeAbrirConta?: boolean } = {}) {
  const g = mount(ConfirmarPagamentoGaveta, {
    props: { visible: false, reserva: reserva(), ...props },
    global: {
      plugins: [i18n, PrimeVue],
      stubs: { CadastroGaveta: GavetaFalsa, RouterLink: { template: '<a><slot /></a>' } },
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

async function atalho(g: VueWrapper, rotulo: string) {
  const botao = g.findAll('.qp__atalhos button').find((b) => b.text().includes(rotulo))
  await botao!.trigger('click')
  await flushPromises()
}

async function escolherForma(g: VueWrapper, rotulo: string) {
  const botao = g.findAll('.fp__formas button').find((b) => b.text().includes(rotulo))
  await botao!.trigger('click')
  await flushPromises()
}

async function registrar(g: VueWrapper) {
  await g.find('form').trigger('submit')
  await flushPromises()
}

const corpoEnviado = (i = 0) => reservas.confirmarReserva.mock.calls[i]![1]
const valorDe = (g: VueWrapper, seletor: string) =>
  (g.find(seletor).element as HTMLInputElement).value

beforeEach(() => {
  permissoes.lista = new Set(['caixa.operar', 'hotel.valores'])
  reservas.confirmarReserva.mockReset()
  for (const funcao of Object.values(financeiro)) funcao.mockReset()
  financeiro.obterCaixaAtual.mockResolvedValue({ sessao: { id: 's1' } } as never)
  financeiro.listarMaquininhas.mockResolvedValue([])
  financeiro.listarContasFinanceiras.mockResolvedValue([
    { id: 'b1', nome: 'Banco', tipo: 'BANCO', ativa: true, padrao: true },
  ] as never)
  financeiro.listarConvenios.mockResolvedValue([])
  reservas.confirmarReserva.mockResolvedValue(
    reserva({ status: 'CONFIRMADA', pagoCentavos: 15000, saldoCentavos: 35000 }) as never,
  )
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
})

describe('ConfirmarPagamentoGaveta: quanto está pagando agora', () => {
  it('a pendente abre com o sinal escolhido e diz que a reserva fica confirmada', async () => {
    const g = await gaveta()
    expect(valorDe(g, '#pg-agora')).toContain('150,00')
    const atalhos = g.find('.qp__atalhos').text()
    expect(atalhos).toContain('O sinal')
    expect(atalhos).toContain('Tudo o que falta')
    expect(atalhos).toContain('500,00')
    expect(g.find('[data-efeito-do-pagamento]').text()).toContain('a reserva fica Confirmada')
  })

  it('abaixo do sinal, avisa que a reserva continua pendente', async () => {
    const g = await gaveta()
    await atalho(g, 'Outro valor')
    await digitar(g, '#pg-agora', '100')
    expect(g.find('[data-efeito-do-pagamento]').text()).toContain('continua Pendente')
    expect(g.find('[data-efeito-do-pagamento]').text()).toContain('50,00')
  })

  it('soma o que já tinha entrado: R$ 50,00 agora sobre R$ 150,00 vai como R$ 200,00', async () => {
    permissoes.lista = new Set(['hotel.valores'])
    const g = await gaveta({ reserva: reserva({ status: 'CONFIRMADA', pagoCentavos: 15000 }) })
    await atalho(g, 'Outro valor')
    await digitar(g, '#pg-agora', '50')
    await registrar(g)

    expect(corpoEnviado()).toEqual({ pagoCentavos: 20000, versao: 3 })
    const [recado] = g.emitted('registrado')![0] as [string]
    expect(recado).toContain('50,00')
  })

  it('sem valor, avisa no campo e não registra', async () => {
    const g = await gaveta({ reserva: reserva({ status: 'CONFIRMADA', pagoCentavos: 15000 }) })
    await atalho(g, 'Outro valor')
    await digitar(g, '#pg-agora', '0')
    await registrar(g)

    expect(reservas.confirmarReserva).not.toHaveBeenCalled()
    expect(g.find('[data-campo-com-erro]').text()).toContain('Digite quanto está entrando agora.')
  })
})

describe('ConfirmarPagamentoGaveta com a forma', () => {
  it('o que entra agora vai em Pix, com a conta, a versão lida e uma chave que não é do hotel', async () => {
    const g = await gaveta()
    expect(g.find('[data-forma-do-pagamento]').text()).toContain('150,00')
    await escolherForma(g, 'Pix')
    await registrar(g)

    expect(reservas.confirmarReserva).toHaveBeenCalledTimes(1)
    const corpo = corpoEnviado()
    expect(corpo).toMatchObject({
      pagoCentavos: 15000,
      versao: 3,
      pagamento: { forma: 'PIX', contaFinanceiraId: 'b1' },
    })
    const chave = corpo.pagamento!.chaveIdempotencia!
    expect(chave).toMatch(/^[A-Za-z0-9_-]{8,80}$/)
    expect(chave.startsWith('hotel-') || chave.startsWith('pix-')).toBe(false)
    const [recado, nova] = g.emitted('registrado')![0] as [string, ReservaDetalhe]
    expect(recado).toContain('Confirmada')
    expect(nova.status).toBe('CONFIRMADA')
  })

  it('sem caixa.operar, a forma não aparece e nada de pagamento vai junto', async () => {
    permissoes.lista = new Set(['hotel.valores'])
    const g = await gaveta()

    expect(g.find('[data-forma-do-pagamento]').exists()).toBe(false)
    await registrar(g)
    expect(corpoEnviado()).toEqual({ pagoCentavos: 15000, versao: 3 })
  })

  it('reserva quitada abre sem valor, e a forma não aparece', async () => {
    const g = await gaveta({ reserva: reserva({ status: 'CONFIRMADA', pagoCentavos: 50000 }) })
    expect(g.find('[data-forma-do-pagamento]').exists()).toBe(false)
  })

  it('a queda de rede reenvia a mesma chave; a recusa faz a próxima nascer outra', async () => {
    reservas.confirmarReserva
      .mockRejectedValueOnce(new ApiError('Sem conexão.', 0, 'NETWORK_ERROR', 'SEM_CONEXAO'))
      .mockRejectedValueOnce(
        new ApiError('O mês foi fechado.', 409, undefined, undefined, {
          codigo: 'FINANCEIRO_PERIODO_FECHADO',
        }),
      )
    const g = await gaveta()
    await escolherForma(g, 'Pix')
    await registrar(g)
    await registrar(g)
    await registrar(g)

    const chaves = [0, 1, 2].map((i) => corpoEnviado(i).pagamento!.chaveIdempotencia)
    expect(chaves[1]).toBe(chaves[0])
    expect(chaves[2]).not.toBe(chaves[1])
  })

  it('RESERVA_ALTERADA relê a reserva e volta o valor ao pago novo', async () => {
    reservas.confirmarReserva.mockRejectedValueOnce(
      new ApiError('A reserva mudou.', 409, undefined, undefined, {
        codigo: 'RESERVA_ALTERADA',
        detalhes: { versaoAtual: 4 },
      }),
    )
    const g = await gaveta({ reserva: reserva({ status: 'CONFIRMADA', pagoCentavos: 15000 }) })
    expect(valorDe(g, '#pg-agora')).toContain('350,00')
    await registrar(g)
    expect(g.emitted('alterada')).toHaveLength(1)

    await g.setProps({ reserva: reserva({ status: 'CONFIRMADA', pagoCentavos: 0, versao: 4 }) })
    await flushPromises()
    const aviso = g.find('[data-pago-mudou]').text()
    expect(aviso).toContain('O pago agora é')
    expect(aviso).toContain('0,00')
    expect(valorDe(g, '#pg-agora')).toContain('500,00')
  })

  it('baixar o total de reserva com conta leva à conta da reserva', async () => {
    reservas.confirmarReserva.mockRejectedValueOnce(
      new ApiError('Tem conta.', 409, undefined, undefined, {
        codigo: 'RESERVA_PAGAMENTO_NA_CONTA',
      }),
    )
    const g = await gaveta({
      reserva: reserva({ status: 'CONFIRMADA', pagoCentavos: 15000 }),
      podeAbrirConta: true,
    })
    await g.find('[data-corrigir-total]').trigger('click')
    await flushPromises()
    expect(valorDe(g, '#pg-total')).toContain('150,00')
    await digitar(g, '#pg-total', '100')
    await g.find('#pg-motivo').setValue('Devolução combinada com o tutor')
    await registrar(g)

    expect(corpoEnviado()).toMatchObject({
      pagoCentavos: 10000,
      motivo: 'Devolução combinada com o tutor',
    })
    expect(corpoEnviado().pagamento).toBeUndefined()
    expect(g.text()).toContain('Esta reserva já tem conta no financeiro')
    await g.find('[data-ir-para-a-conta]').trigger('click')
    const fechou = g.emitted('update:visible') ?? []
    expect(fechou[fechou.length - 1]).toEqual([false])
    g.findComponent(GavetaFalsa).vm.$emit('fechou')
    expect(g.emitted('abrirConta')).toHaveLength(1)
  })

  it('dinheiro sem caixa aberto diz para abrir o caixa e mostra o "Abrir caixa"', async () => {
    reservas.confirmarReserva.mockRejectedValueOnce(
      new ApiError('Caixa fechado.', 409, undefined, undefined, { codigo: 'CAIXA_NAO_ABERTO' }),
    )
    const g = await gaveta()
    await registrar(g)

    expect(corpoEnviado().pagamento).toMatchObject({ forma: 'DINHEIRO' })
    expect(g.text()).toContain('Abra o seu caixa para receber em dinheiro.')
    expect(g.find('[data-caixa-fechado]').exists()).toBe(true)
  })
})
