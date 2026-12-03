/**
 * A conta do atendimento (PJ-BGISGY): abrir a gaveta só lê (GET); a conta mostra os itens, o total,
 * o saldo e o aviso de itens sem preço; "Ir para o caixa" acerta (um POST) e abre a conta no caixa;
 * na fila, "Atualizando a conta…"; sem conta, "Abrir conta"; a conta cancelada pede "Abrir nova
 * conta" (POST ?refazer=true), conferindo antes com o acerto quando a pendência ainda não veio; a
 * falha do acerto tem a frase e "Tentar de novo".
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import type { ContaDaOrigem, ContaResumo } from '@/service/parceiro/financeiro-integracoes-service'
import type { ContaDoCliente } from '@/service/parceiro/financeiro-service'

import ContaDoAtendimentoGaveta from '../ContaDoAtendimentoGaveta.vue'

type Integracoes = typeof import('@/service/parceiro/financeiro-integracoes-service')
type Nucleo = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({
  obterContaDoAtendimento: vi.fn<Integracoes['obterContaDoAtendimento']>(),
  acertarContaDoAtendimento: vi.fn<Integracoes['acertarContaDoAtendimento']>(),
}))
const nucleo = vi.hoisted(() => ({ obterConta: vi.fn<Nucleo['obterConta']>() }))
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
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }), store: {} }),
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
  template: '<div v-if="visible" class="gaveta"><slot /><footer><slot name="pe" /></footer></div>',
}

const montados: VueWrapper[] = []

async function abrir() {
  const wrapper = mount(ContaDoAtendimentoGaveta, {
    props: { atendimentoId: 'a1', visible: true },
    global: { plugins: [i18n, PrimeVue], stubs: { CadastroGaveta: GavetaFalsa } },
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
