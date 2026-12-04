/**
 * A conta do atendimento (PJ-BGISGY): abrir a gaveta só lê (GET); a conta mostra os itens, o total,
 * o saldo e o aviso de itens sem preço; "Ir para o caixa" acerta (um POST) e abre a conta no caixa;
 * na fila, "Atualizando a conta…"; sem conta, "Abrir conta"; a conta cancelada pede "Abrir nova
 * conta" (POST ?refazer=true), conferindo antes com o acerto quando a pendência ainda não veio; a
 * falha do acerto tem a frase e "Tentar de novo".
 *
 * A conta da reserva (PJ-X74AAK): lê a conta da reserva, mostra o pago na reserva e explica o pago
 * sem a forma ("Outro"); o sinal da reserva cancelada tem devolver (estorno com motivo), reter
 * (fecha a conta) e virar crédito (estorna e, fechada a gaveta, abre o adiantamento com o
 * valor e a forma do sinal); sem `financeiro.gerir`, só reter.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import type { ContaDaOrigem, ContaResumo } from '@/service/parceiro/financeiro-integracoes-service'
import type { ContaDoCliente } from '@/service/parceiro/financeiro-service'

import ContaDaOrigemGaveta from '../ContaDaOrigemGaveta.vue'

type Integracoes = typeof import('@/service/parceiro/financeiro-integracoes-service')
type Nucleo = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({
  obterContaDoAtendimento: vi.fn<Integracoes['obterContaDoAtendimento']>(),
  acertarContaDoAtendimento: vi.fn<Integracoes['acertarContaDoAtendimento']>(),
  obterContaDaReserva: vi.fn<Integracoes['obterContaDaReserva']>(),
  acertarContaDaReserva: vi.fn<Integracoes['acertarContaDaReserva']>(),
}))
const nucleo = vi.hoisted(() => ({
  obterConta: vi.fn<Nucleo['obterConta']>(),
  estornarRecebimento: vi.fn<Nucleo['estornarRecebimento']>(),
  fecharConta: vi.fn<Nucleo['fecharConta']>(),
}))
const permissoes = vi.hoisted(() => new Set<string>())
const rotas = vi.hoisted(() => ({ push: vi.fn<(rota: string) => void>() }))

vi.mock('@/service/parceiro/financeiro-integracoes-service', async (importOriginal) => ({
  ...(await importOriginal<Integracoes>()),
  ...servico,
}))
vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Nucleo>()),
  ...nucleo,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    parceiroQuery: () => ({ parceiroId: 'p1' }),
    store: { temPermissao: (permissao: string) => permissoes.has(permissao) },
  }),
}))
vi.mock('vue-router', () => ({ useRouter: () => rotas }))

i18n.global.locale.value = 'pt'

function conta(extra: Partial<ContaResumo> = {}): ContaResumo {
  return {
    id: 'c1',
    numero: 1234,
    status: 'ABERTA',
    origem: 'ATENDIMENTO',
    totalCentavos: 23000,
    recebidoCentavos: 0,
    saldoCentavos: 23000,
    itensSemPreco: 1,
    ...extra,
  }
}

function situacao(extra: Partial<ContaDaOrigem> = {}): ContaDaOrigem {
  return {
    origem: 'ATENDIMENTO',
    origemId: 'a1',
    contas: [conta()],
    pendencias: [],
    falha: null,
    naFila: false,
    ...extra,
  }
}

function item(id: string, descricao: string, totalCentavos: number) {
  return {
    id,
    itemCobravelId: null,
    tipo: 'SERVICO',
    descricao,
    quantidade: 1,
    precoUnitarioCentavos: totalCentavos,
    descontoCentavos: 0,
    totalCentavos,
    pacienteId: 'pet1',
    pacienteNome: 'Bidu',
    profissionalId: null,
    profissionalNome: null,
    adicionadoEm: '2026-12-02T10:00:00Z',
  }
}

const DETALHE = {
  id: 'c1',
  itens: [
    item('i1', 'Consulta clínica', 16000),
    item('i2', 'Limpeza de ouvido', 0),
    item('i3', 'Vacina antirrábica', 7000),
  ],
} as unknown as ContaDoCliente

/* A gaveta de verdade é o Drawer do PrimeVue (teleporte): aqui, o miolo e o pé à vista. */
const GavetaFalsa = {
  props: ['visible', 'titulo', 'icone', 'largura'],
  emits: ['fechou'],
  template:
    '<div v-if="visible" class="gaveta"><h2>{{ titulo }}</h2><slot /><footer><slot name="pe" /></footer></div>',
}
/* A gaveta do adiantamento (o crédito do sinal): só os dados que ela recebe. */
const ReceberFalsa = {
  props: ['visible', 'adiantamento', 'aReceber', 'formaInicial'],
  template:
    '<div v-if="visible" class="receber-falso">{{ adiantamento?.clienteNome }}|{{ aReceber }}|{{ formaInicial }}</div>',
}

const montados: VueWrapper[] = []

async function abrir(props: Record<string, unknown> = { atendimentoId: 'a1' }) {
  const wrapper = mount(ContaDaOrigemGaveta, {
    props: { ...props, visible: true },
    global: {
      plugins: [i18n, PrimeVue],
      stubs: { CadastroGaveta: GavetaFalsa, ReceberGaveta: ReceberFalsa },
    },
  })
  montados.push(wrapper)
  await flushPromises()

  return wrapper
}

function botao(wrapper: VueWrapper, rotulo: string) {
  return wrapper.findAll('button').find((b) => b.text().includes(rotulo))
}

beforeEach(() => {
  vi.clearAllMocks()
  permissoes.clear()
  servico.obterContaDoAtendimento.mockResolvedValue(situacao())
  servico.acertarContaDoAtendimento.mockResolvedValue(situacao())
  nucleo.obterConta.mockResolvedValue(DETALHE)
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
})

describe('Conta do atendimento', () => {
  it('abrir só lê (GET) e mostra os itens, o total, o saldo e o aviso de sem preço', async () => {
    const wrapper = await abrir()

    expect(servico.obterContaDoAtendimento).toHaveBeenCalledWith('a1', { parceiroId: 'p1' })
    expect(servico.acertarContaDoAtendimento).not.toHaveBeenCalled()

    const texto = wrapper.text()
    expect(texto).toContain('Conta nº 1234')
    expect(texto).toContain('1 item sem preço: confira o valor antes de cobrar')
    expect(texto).toContain('Consulta clínica')
    expect(texto).toContain('Limpeza de ouvido')
    expect(texto).toContain('Vacina antirrábica')
    expect(texto).toMatch(/Total\s*R\$\s230,00/)
    expect(texto).toMatch(/Falta receber\s*R\$\s230,00/)
  })

  it('"Ir para o caixa" acerta com um POST e abre a conta no caixa', async () => {
    const wrapper = await abrir()

    await botao(wrapper, 'Ir para o caixa')!.trigger('click')
    await flushPromises()

    expect(servico.acertarContaDoAtendimento).toHaveBeenCalledTimes(1)
    expect(servico.acertarContaDoAtendimento).toHaveBeenCalledWith(
      'a1',
      { refazer: false },
      { parceiroId: 'p1' },
    )
    expect(rotas.push).toHaveBeenCalledWith('/clinica/caixa/conta/c1')
  })

  it('na fila mostra "Atualizando a conta…" sem oferecer abrir conta', async () => {
    servico.obterContaDoAtendimento.mockResolvedValue(situacao({ contas: [], naFila: true }))
    const wrapper = await abrir()

    expect(wrapper.text()).toContain('Atualizando a conta…')
    expect(botao(wrapper, 'Abrir conta')).toBeUndefined()
  })

  it('sem conta oferece "Abrir conta" (o POST)', async () => {
    servico.obterContaDoAtendimento.mockResolvedValue(situacao({ contas: [] }))
    const wrapper = await abrir()

    expect(wrapper.text()).toContain('Sem conta')
    await botao(wrapper, 'Abrir conta')!.trigger('click')
    await flushPromises()

    expect(servico.acertarContaDoAtendimento).toHaveBeenCalledWith(
      'a1',
      { refazer: false },
      { parceiroId: 'p1' },
    )
  })

  it('a pendência de conta cancelada abre outra com o POST ?refazer=true', async () => {
    servico.obterContaDoAtendimento.mockResolvedValue(
      situacao({
        contas: [conta({ status: 'CANCELADA' })],
        pendencias: [{ codigo: 'CONTA_CANCELADA' }],
      }),
    )
    const wrapper = await abrir()

    expect(wrapper.text()).toContain('A conta deste atendimento foi cancelada.')
    await botao(wrapper, 'Abrir nova conta')!.trigger('click')
    await flushPromises()

    expect(servico.acertarContaDoAtendimento).toHaveBeenCalledTimes(1)
    expect(servico.acertarContaDoAtendimento).toHaveBeenCalledWith(
      'a1',
      { refazer: true },
      { parceiroId: 'p1' },
    )
  })

  it('cancelada sem a pendência ainda: confere com o acerto e só então refaz', async () => {
    const cancelada = conta({ status: 'CANCELADA' })
    servico.obterContaDoAtendimento.mockResolvedValue(situacao({ contas: [cancelada] }))
    servico.acertarContaDoAtendimento
      .mockResolvedValueOnce(
        situacao({ contas: [cancelada], pendencias: [{ codigo: 'CONTA_CANCELADA' }] }),
      )
      .mockResolvedValueOnce(situacao({ contas: [conta({ id: 'c2', numero: 1235 }), cancelada] }))
    const wrapper = await abrir()

    expect(wrapper.text()).toContain('A conta deste atendimento foi cancelada.')
    await botao(wrapper, 'Abrir nova conta')!.trigger('click')
    await flushPromises()

    expect(servico.acertarContaDoAtendimento.mock.calls.map((chamada) => chamada[1])).toEqual([
      { refazer: false },
      { refazer: true },
    ])
    expect(wrapper.text()).toContain('Conta nº 1235')
  })

  it('a falha do acerto tem a frase do código e "Tentar de novo"', async () => {
    servico.obterContaDoAtendimento.mockResolvedValue(
      situacao({
        falha: {
          codigo: 'FINANCEIRO_CLIENTE_INDISPONIVEL',
          tentativas: 3,
          proximaTentativaEm: '2026-12-02T10:00:00Z',
        },
      }),
    )
    const wrapper = await abrir()

    expect(wrapper.text()).toContain('A conta ainda não foi atualizada')
    expect(wrapper.text()).toContain('O cadastro do cliente está inativo, anonimizado ou mesclado')
    await botao(wrapper, 'Tentar de novo')!.trigger('click')
    await flushPromises()

    expect(servico.acertarContaDoAtendimento).toHaveBeenCalledTimes(1)
  })
})

/* ------------------------------------------------------------------------------- a reserva */

const CONTA_DA_RESERVA = conta({
  id: 'c9',
  numero: 105,
  origem: 'HOTEL',
  totalCentavos: 7200,
  recebidoCentavos: 7200,
  saldoCentavos: 0,
  itensSemPreco: 0,
})

const DETALHE_DO_SINAL = {
  id: 'c9',
  clienteId: 'cl1',
  clienteNome: 'Bruna Castro',
  recebidoCentavos: 7200,
  itens: [{ ...item('i9', 'Valor pago da reserva cancelada', 7200), tipo: 'DIARIA_HOTEL' }],
  recebimentos: [
    { id: 'rb1', forma: 'PIX', valorCentavos: 7200, estornado: false, estornoDeId: null },
  ],
} as unknown as ContaDoCliente

function daReserva(extra: Partial<ContaDaOrigem> = {}): ContaDaOrigem {
  return situacao({
    origem: 'RESERVA_DE_HOTEL',
    origemId: 'r1',
    contas: [CONTA_DA_RESERVA],
    hotel: { pagoNaReservaCentavos: 7200, pagoSemFormaCentavos: 0 },
    ...extra,
  })
}

const COM_SINAL = daReserva({
  pendencias: [{ codigo: 'SINAL_A_DECIDIR', comandaId: 'c9', valorCentavos: 7200 }],
})

describe('Conta da reserva', () => {
  beforeEach(() => {
    servico.obterContaDaReserva.mockResolvedValue(COM_SINAL)
    servico.acertarContaDaReserva.mockResolvedValue(daReserva())
    nucleo.obterConta.mockResolvedValue(DETALHE_DO_SINAL)
    nucleo.fecharConta.mockResolvedValue({} as Awaited<ReturnType<Nucleo['fecharConta']>>)
    nucleo.estornarRecebimento.mockResolvedValue(
      {} as Awaited<ReturnType<Nucleo['estornarRecebimento']>>,
    )
  })

  it('lê a conta da reserva e mostra o pago na reserva e o pago sem a forma', async () => {
    servico.obterContaDaReserva.mockResolvedValue(
      daReserva({
        contas: [conta({ origem: 'HOTEL', totalCentavos: 36000, recebidoCentavos: 10800 })],
        hotel: { pagoNaReservaCentavos: 10800, pagoSemFormaCentavos: 10800 },
      }),
    )
    const wrapper = await abrir({ reservaId: 'r1' })

    expect(servico.obterContaDaReserva).toHaveBeenCalledWith('r1', { parceiroId: 'p1' })
    expect(servico.obterContaDoAtendimento).not.toHaveBeenCalled()
    expect(servico.acertarContaDaReserva).not.toHaveBeenCalled()
    const texto = wrapper.text()
    expect(texto).toContain('Conta da reserva')
    expect(texto).toContain('Pago na reserva: R$\u00a0108,00')
    expect(texto).toContain('entrou na conta como "Outro"')
  })

  it('a reserva encerrada há mais de 7 dias sem conta abre com o POST ?refazer=true', async () => {
    servico.obterContaDaReserva.mockResolvedValue(daReserva({ contas: [] }))
    const wrapper = await abrir({ reservaId: 'r1', refazerSemConta: true })

    expect(wrapper.text()).toContain('Esta reserva ainda não tem conta.')
    await botao(wrapper, 'Abrir conta')!.trigger('click')
    await flushPromises()

    expect(servico.acertarContaDaReserva).toHaveBeenCalledWith(
      'r1',
      { refazer: true },
      { parceiroId: 'p1' },
    )
  })

  it('na reserva cancelada, a conta cancelada (depois do estorno) não oferece conta nova', async () => {
    servico.obterContaDaReserva.mockResolvedValue(
      daReserva({ contas: [{ ...CONTA_DA_RESERVA, status: 'CANCELADA', totalCentavos: 0 }] }),
    )
    const wrapper = await abrir({ reservaId: 'r1', semNovaConta: true })

    expect(wrapper.text()).toContain('A conta desta reserva foi cancelada.')
    expect(botao(wrapper, 'Abrir nova conta')).toBeUndefined()
  })

  it('na reserva cancelada sem conta, o vazio não oferece abrir conta', async () => {
    servico.obterContaDaReserva.mockResolvedValue(daReserva({ contas: [] }))
    const wrapper = await abrir({ reservaId: 'r1', semNovaConta: true })

    expect(wrapper.text()).toContain('Esta reserva foi cancelada e não tem conta.')
    expect(botao(wrapper, 'Abrir conta')).toBeUndefined()
  })

  it('sem financeiro.gerir, o sinal só se retém; reter fecha a conta e acerta', async () => {
    const wrapper = await abrir({ reservaId: 'r1' })

    expect(wrapper.text()).toContain('Reserva cancelada com R$\u00a072,00 pago.')
    expect(botao(wrapper, 'Devolver')).toBeUndefined()
    expect(botao(wrapper, 'Virar crédito')).toBeUndefined()
    expect(wrapper.text()).toContain('quem faz é o financeiro ou o dono')

    await botao(wrapper, 'Reter')!.trigger('click')
    expect(wrapper.text()).toContain('A conta fecha com os R$\u00a072,00 do sinal')
    await botao(wrapper, 'Reter e fechar a conta')!.trigger('click')
    await flushPromises()

    expect(nucleo.fecharConta).toHaveBeenCalledWith('c9', null, { parceiroId: 'p1' })
    expect(servico.acertarContaDaReserva).toHaveBeenCalledWith(
      'r1',
      { refazer: false },
      { parceiroId: 'p1' },
    )
    expect(wrapper.emitted('mudou')).toHaveLength(1)
    expect(wrapper.text()).toContain('Conta fechada com o sinal de R$\u00a072,00.')
  })

  it('devolver estorna o pagamento com o motivo e acerta a conta', async () => {
    permissoes.add('financeiro.gerir')
    const wrapper = await abrir({ reservaId: 'r1' })

    await botao(wrapper, 'Devolver')!.trigger('click')
    expect(wrapper.text()).toContain('O pagamento de R$\u00a072,00 (Pix) é estornado')
    await botao(wrapper, 'Estornar e devolver')!.trigger('click')
    await flushPromises()

    expect(nucleo.estornarRecebimento).toHaveBeenCalledWith(
      'rb1',
      'Reserva cancelada: sinal devolvido ao cliente.',
      { parceiroId: 'p1' },
    )
    expect(servico.acertarContaDaReserva).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('Pagamento estornado. Devolva R$\u00a072,00 ao cliente.')
  })

  it('o motivo curto não estorna', async () => {
    permissoes.add('financeiro.gerir')
    const wrapper = await abrir({ reservaId: 'r1' })

    await botao(wrapper, 'Devolver')!.trigger('click')
    await wrapper.find('#cda-motivo').setValue('curto')
    await botao(wrapper, 'Estornar e devolver')!.trigger('click')
    await flushPromises()

    expect(nucleo.estornarRecebimento).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Escreva o motivo, de 10 a 300 letras.')
  })

  it('deixar como crédito estorna e, fechada a gaveta, abre o adiantamento do sinal', async () => {
    permissoes.add('financeiro.gerir')
    const wrapper = await abrir({ reservaId: 'r1' })

    await botao(wrapper, 'Virar crédito')!.trigger('click')
    expect(wrapper.text()).toContain('abre o crédito de R$\u00a072,00 para Bruna Castro')
    await botao(wrapper, 'Estornar e lançar o crédito')!.trigger('click')
    await flushPromises()

    expect(nucleo.estornarRecebimento).toHaveBeenCalledWith(
      'rb1',
      'Reserva cancelada: sinal deixado como crédito do cliente.',
      { parceiroId: 'p1' },
    )
    expect(wrapper.emitted('update:visible')).toContainEqual([false])
    expect(wrapper.find('.receber-falso').exists()).toBe(false)

    wrapper.findComponent(GavetaFalsa).vm.$emit('fechou')
    await flushPromises()

    expect(wrapper.find('.receber-falso').text()).toBe('Bruna Castro|7200|PIX')
  })
})
