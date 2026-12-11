/**
 * O check-out com a forma (PJ-OJJOMM): o que entra agora vai como `pagamento`, somado ao que já
 * tinha entrado no `pagoCentavos`, com a `versao` da reserva que a tela leu (a do pago que ela
 * mostra); sem caixa.operar, a forma não aparece; dinheiro sem caixa diz para abrir o caixa.
 *
 * Desde o teste do Luís (10/12/2026): o esqueleto até a estadia chegar; o peso registrado vira a
 * linha "Pesou X kg" com a variação; o pertence muda na hora e volta se a API recusar.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { Hospedagem } from '@/service/parceiro/hotel-estadia-service'
import type { ReservaDetalhe } from '@/service/parceiro/hotel-reservas-service'

import CheckOutGaveta from '../CheckOutGaveta.vue'

type Estadia = typeof import('@/service/parceiro/hotel-estadia-service')
type Financeiro = typeof import('@/service/parceiro/financeiro-service')

const estadia = vi.hoisted(() => ({
  lerEstadia: vi.fn<Estadia['lerEstadia']>(),
  fazerCheckOut: vi.fn<Estadia['fazerCheckOut']>(),
  pesarNaSaida: vi.fn<Estadia['pesarNaSaida']>(),
  conferirPertence: vi.fn<Estadia['conferirPertence']>(),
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

const THOR = {
  id: 'h1',
  status: 'HOSPEDADO',
  pacienteNome: 'Thor',
  acomodacaoNome: 'Suíte 2',
  pesoEntradaKg: 19.2,
  pesoSaidaKg: null,
  semPesoMotivo: null,
  variacaoDePesoDecimos: null,
  perdaRelevante: false,
  pertences: [
    {
      id: 'pe1',
      descricao: 'Coleira',
      quantidade: 1,
      devolvido: false,
      conferidoEm: null,
      observacao: null,
      pendente: true,
    },
  ],
} as unknown as Hospedagem

const montados: VueWrapper[] = []

async function gaveta() {
  const g = mount(CheckOutGaveta, {
    props: { visible: false, reserva: RESERVA },
    global: {
      plugins: [i18n, PrimeVue, ToastService],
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

async function atalho(g: VueWrapper, rotulo: string) {
  const botao = g.findAll('.qp__atalhos button').find((b) => b.text().includes(rotulo))
  await botao!.trigger('click')
  await flushPromises()
}

async function sair(g: VueWrapper) {
  await digitar(g, '#co-final', '1234')
  await g.find('form').trigger('submit')
  await flushPromises()
}

function adiado<T>() {
  let resolver!: (valor: T) => void
  let recusar!: (motivo: unknown) => void
  const promessa = new Promise<T>((sim, nao) => {
    resolver = sim
    recusar = nao
  })
  return { promessa, resolver, recusar }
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
  } as never)
  estadia.fazerCheckOut.mockResolvedValue({
    id: 'r1',
    status: 'ENCERRADA',
    versao: 8,
    hospedagens: [],
  } as never)
  financeiro.obterCaixaAtual.mockResolvedValue({ sessao: { id: 's1' } } as never)
  financeiro.listarMaquininhas.mockResolvedValue([])
  financeiro.listarContasFinanceiras.mockResolvedValue([])
  financeiro.listarConvenios.mockResolvedValue([])
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
})

describe('CheckOutGaveta com a forma', () => {
  it('o saldo pago agora vai junto, somado ao que já tinha entrado, com a versão lida', async () => {
    const g = await gaveta()
    await atalho(g, 'Pagar o saldo')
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

  it('outro valor: R$ 50,00 agora sobre R$ 150,00 vai como R$ 200,00', async () => {
    permissoes.lista = new Set(['hotel.valores'])
    const g = await gaveta()
    await atalho(g, 'Outro valor')
    await digitar(g, '#co-pg-agora', '50')
    await sair(g)

    expect(estadia.fazerCheckOut.mock.calls[0]![1]).toMatchObject({ pagoCentavos: 20000 })
  })

  it('sem pagar agora, a saída vai sem pago e sem pagamento (o saldo não trava)', async () => {
    const g = await gaveta()
    expect(g.find('[data-efeito-do-pagamento]').text()).toContain('150,00')
    await sair(g)

    const corpo = estadia.fazerCheckOut.mock.calls[0]![1]
    expect(corpo.pagoCentavos).toBeUndefined()
    expect(corpo.pagamento).toBeUndefined()
  })

  it('sem caixa.operar, a forma não aparece e a saída vai sem pagamento', async () => {
    permissoes.lista = new Set(['hotel.valores'])
    const g = await gaveta()
    await atalho(g, 'Pagar o saldo')
    expect(g.find('[data-forma-do-pagamento]').exists()).toBe(false)
    await sair(g)

    expect(estadia.fazerCheckOut.mock.calls[0]![1].pagamento).toBeUndefined()
  })

  it('dinheiro sem caixa aberto: "Abra o seu caixa para receber em dinheiro"', async () => {
    estadia.fazerCheckOut.mockRejectedValueOnce(
      new ApiError('Caixa fechado.', 409, undefined, undefined, { codigo: 'CAIXA_NAO_ABERTO' }),
    )
    const g = await gaveta()
    await atalho(g, 'Pagar o saldo')
    await sair(g)

    expect(g.text()).toContain('Abra o seu caixa para receber em dinheiro.')
    expect(g.find('[data-caixa-fechado]').exists()).toBe(true)
  })

  it('RESERVA_ALTERADA pede para reler a reserva', async () => {
    estadia.fazerCheckOut.mockRejectedValueOnce(
      new ApiError('A reserva mudou.', 409, undefined, undefined, { codigo: 'RESERVA_ALTERADA' }),
    )
    const g = await gaveta()
    await atalho(g, 'Pagar o saldo')
    await sair(g)

    expect(g.emitted('alterada')).toHaveLength(1)
    await g.setProps({ reserva: { ...RESERVA, versao: 8, pagoCentavos: 0 } as ReservaDetalhe })
    await flushPromises()
    expect(g.find('[data-pago-mudou]').text()).toContain('0,00')
  })

  it('sem os 4 últimos caracteres, avisa no campo e não sai', async () => {
    const g = await gaveta()
    await g.find('form').trigger('submit')
    await flushPromises()

    expect(estadia.fazerCheckOut).not.toHaveBeenCalled()
    expect(g.find('[data-campo-com-erro]').text()).toContain('Últimos 4 caracteres')
    expect(g.text()).toContain('Digite os 4 últimos caracteres do documento.')
  })
})

describe('CheckOutGaveta: leitura, peso e pertences', () => {
  it('mostra o esqueleto até a estadia chegar', async () => {
    const leitura = adiado<Awaited<ReturnType<Estadia['lerEstadia']>>>()
    estadia.lerEstadia.mockReturnValueOnce(leitura.promessa)
    const g = await gaveta()

    expect(g.find('[data-check-out-carregando]').exists()).toBe(true)
    expect(g.text()).not.toContain('Quem retira')

    leitura.resolver({ id: 'r1', status: 'HOSPEDADO', versao: 9, hospedagens: [THOR] } as never)
    await flushPromises()
    expect(g.find('[data-check-out-carregando]').exists()).toBe(false)
    expect(g.text()).toContain('Thor')
    expect(g.text()).toContain('Quem retira')
  })

  it('peso vazio avisa no campo; o registrado vira "Pesou 18,2 kg" com a variação', async () => {
    estadia.lerEstadia.mockResolvedValue({
      id: 'r1',
      status: 'HOSPEDADO',
      versao: 9,
      hospedagens: [THOR],
    } as never)
    estadia.pesarNaSaida.mockResolvedValue({
      ...THOR,
      pesoSaidaKg: 18.2,
      variacaoDePesoDecimos: -52,
      perdaRelevante: true,
    } as Hospedagem)
    const g = await gaveta()

    await g.find('[data-registrar-peso]').trigger('click')
    await flushPromises()
    expect(estadia.pesarNaSaida).not.toHaveBeenCalled()
    expect(g.text()).toContain('Digite o peso para registrar.')

    await digitar(g, '#co-peso-h1', '18,2')
    await g.find('[data-registrar-peso]').trigger('click')
    await flushPromises()

    expect(estadia.pesarNaSaida).toHaveBeenCalledWith('h1', { pesoKg: 18.2 }, { parceiroId: 'p1' })
    const linha = g.find('[data-peso-registrado]').text()
    expect(linha).toContain('Pesou 18,2 kg')
    expect(linha).toContain('5,2% a menos')
    expect(g.find('[data-registrar-peso]').exists()).toBe(false)
  })

  it('o pertence muda na hora e volta, com o erro, se a API recusar', async () => {
    estadia.lerEstadia.mockResolvedValue({
      id: 'r1',
      status: 'HOSPEDADO',
      versao: 9,
      hospedagens: [THOR],
    } as never)
    const conferencia = adiado<Hospedagem>()
    estadia.conferirPertence.mockReturnValueOnce(conferencia.promessa)
    const g = await gaveta()

    const devolvido = g
      .findAll('[data-pertence] button')
      .find((b) => b.text().trim() === 'Devolvido')
    await devolvido!.trigger('click')
    expect(g.find('[data-pertence="DEVOLVIDO"]').exists()).toBe(true)

    conferencia.recusar(new ApiError('Não deu.', 500))
    await flushPromises()
    expect(g.find('[data-pertence="A_CONFERIR"]').exists()).toBe(true)
    expect(g.text()).toContain('Não deu.')
  })

  it('a resposta de um pertence não desfaz o toque em outro que ainda está indo', async () => {
    const BOLINHA = { ...THOR.pertences[0]!, id: 'pe2', descricao: 'Bolinha' }
    const comDois = { ...THOR, pertences: [...THOR.pertences, BOLINHA] } as Hospedagem
    estadia.lerEstadia.mockResolvedValue({
      id: 'r1',
      status: 'HOSPEDADO',
      versao: 9,
      hospedagens: [comDois],
    } as never)
    const primeiro = adiado<Hospedagem>()
    const segundo = adiado<Hospedagem>()
    estadia.conferirPertence
      .mockReturnValueOnce(primeiro.promessa)
      .mockReturnValueOnce(segundo.promessa)
    const g = await gaveta()

    const devolvido = (n: number) =>
      g.findAll(`[data-pertence] button`).filter((b) => b.text().trim() === 'Devolvido')[n]!
    await devolvido(0).trigger('click')
    await devolvido(1).trigger('click')
    await flushPromises()
    expect(estadia.conferirPertence).toHaveBeenCalledTimes(2)
    expect(g.findAll('[data-pertence="DEVOLVIDO"]')).toHaveLength(2)

    /* A API respondeu o primeiro antes de gravar o segundo: a Bolinha segue devolvida na tela. */
    primeiro.resolver({
      ...comDois,
      pertences: [
        { ...THOR.pertences[0]!, devolvido: true, conferidoEm: '2026-12-10T12:00:00Z' },
        BOLINHA,
      ],
    } as Hospedagem)
    await flushPromises()
    expect(g.findAll('[data-pertence="DEVOLVIDO"]')).toHaveLength(2)
  })

  it('a saída espera o peso que ainda está indo e segue quando ele grava', async () => {
    estadia.lerEstadia.mockResolvedValue({
      id: 'r1',
      status: 'HOSPEDADO',
      versao: 9,
      hospedagens: [THOR],
    } as never)
    const pesagem = adiado<Hospedagem>()
    estadia.pesarNaSaida.mockReturnValueOnce(pesagem.promessa)
    const g = await gaveta()

    await digitar(g, '#co-peso-h1', '18,2')
    await g.find('[data-registrar-peso]').trigger('click')
    await sair(g)
    expect(estadia.fazerCheckOut).not.toHaveBeenCalled()

    pesagem.resolver({ ...THOR, pesoSaidaKg: 18.2, variacaoDePesoDecimos: -52 } as Hospedagem)
    await flushPromises()
    expect(estadia.fazerCheckOut).toHaveBeenCalledTimes(1)
  })

  it('se o peso que estava indo falhar, a saída não segue e o erro fica no animal', async () => {
    estadia.lerEstadia.mockResolvedValue({
      id: 'r1',
      status: 'HOSPEDADO',
      versao: 9,
      hospedagens: [THOR],
    } as never)
    const pesagem = adiado<Hospedagem>()
    estadia.pesarNaSaida.mockReturnValueOnce(pesagem.promessa)
    const g = await gaveta()

    await digitar(g, '#co-peso-h1', '18,2')
    await g.find('[data-registrar-peso]').trigger('click')
    await sair(g)

    pesagem.recusar(new ApiError('A balança não respondeu.', 500))
    await flushPromises()
    expect(estadia.fazerCheckOut).not.toHaveBeenCalled()
    expect(g.text()).toContain('A balança não respondeu.')
  })
})
