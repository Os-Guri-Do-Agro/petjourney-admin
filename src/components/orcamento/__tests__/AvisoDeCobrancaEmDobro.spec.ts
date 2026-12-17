/**
 * A possível cobrança em dobro (PJ-6S5B1U): sem `caixa.operar`, nada é lido; com ele, a conta da
 * origem (o orçamento ou o atendimento) é lida e só a pendência de duplicidade vira aviso, com o
 * número de cada outra conta e o link para ela. Na gaveta e na caixa do orçamento, uma faixa só.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import type { ContaDaOrigem } from '@/service/parceiro/financeiro-integracoes-service'
import type { ContaDoCliente } from '@/service/parceiro/financeiro-service'

import AvisoDeCobrancaEmDobro from '../AvisoDeCobrancaEmDobro.vue'

type Integracoes = typeof import('@/service/parceiro/financeiro-integracoes-service')
type Nucleo = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({
  obterContaDoAtendimento: vi.fn<Integracoes['obterContaDoAtendimento']>(),
  obterContaDoOrcamento: vi.fn<Integracoes['obterContaDoOrcamento']>(),
}))
const nucleo = vi.hoisted(() => ({ obterConta: vi.fn<Nucleo['obterConta']>() }))
const permissoes = vi.hoisted(() => new Set<string>())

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
vi.mock('vue-router', () => ({
  RouterLink: { props: ['to'], template: '<a :data-para="to"><slot /></a>' },
}))

i18n.global.locale.value = 'pt'

function situacao(pendencias: ContaDaOrigem['pendencias']): ContaDaOrigem {
  return {
    origem: 'ORCAMENTO',
    origemId: 'o1',
    contas: [],
    pendencias,
    falha: null,
    naFila: false,
  }
}

const dobro = (comandaId: string) =>
  ({ codigo: 'POSSIVEL_DUPLICIDADE', comandaId }) as ContaDaOrigem['pendencias'][number]

function contaLida(id: string, numero: number) {
  return {
    id,
    numero,
    origem: 'ATENDIMENTO',
    status: 'ABERTA',
    totalCentavos: 16000,
  } as unknown as ContaDoCliente
}

const montados: VueWrapper[] = []

async function montar(props: Record<string, unknown>) {
  const wrapper = mount(AvisoDeCobrancaEmDobro, {
    props,
    global: { plugins: [i18n, PrimeVue] },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  vi.clearAllMocks()
  permissoes.clear()
  servico.obterContaDoOrcamento.mockResolvedValue(situacao([]))
  servico.obterContaDoAtendimento.mockResolvedValue(situacao([]))
  nucleo.obterConta.mockImplementation(async (id: string) => contaLida(id, id === 'c9' ? 213 : 216))
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
})

describe('Possível cobrança em dobro', () => {
  it('sem caixa.operar, não lê a conta da origem nem mostra nada', async () => {
    const wrapper = await montar({ origem: 'ORCAMENTO', origemId: 'o1' })

    expect(servico.obterContaDoOrcamento).not.toHaveBeenCalled()
    expect(wrapper.find('[data-cobranca-em-dobro]').exists()).toBe(false)
  })

  it('lê a conta do orçamento e mostra só a duplicidade, com o número e o link', async () => {
    permissoes.add('caixa.operar')
    servico.obterContaDoOrcamento.mockResolvedValue(
      situacao([
        dobro('c9'),
        dobro('c9'),
        { codigo: 'CONTA_CANCELADA' } as ContaDaOrigem['pendencias'][number],
      ]),
    )
    const wrapper = await montar({ origem: 'ORCAMENTO', origemId: 'o1' })

    expect(servico.obterContaDoOrcamento).toHaveBeenCalledWith('o1', { parceiroId: 'p1' })
    expect(nucleo.obterConta).toHaveBeenCalledTimes(1)
    const aviso = wrapper.get('[data-cobranca-em-dobro]')
    expect(aviso.text()).toContain('Possível cobrança em dobro')
    expect(aviso.text()).toContain('também na conta Nº 213')
    const links = wrapper.findAll('[data-outra-conta]')
    expect(links).toHaveLength(1)
    expect(links[0]!.attributes('data-para')).toBe('/clinica/caixa/conta/c9')
    expect(links[0]!.text()).toContain('Conta Nº 213')
    expect(links[0]!.text()).toContain('Atendimento · Aberta')
  })

  it('a conta do atendimento lê pela rota do atendimento; sem duplicidade, nada', async () => {
    permissoes.add('caixa.operar')
    const wrapper = await montar({ origem: 'ATENDIMENTO', origemId: 'a1' })

    expect(servico.obterContaDoAtendimento).toHaveBeenCalledWith('a1', { parceiroId: 'p1' })
    expect(wrapper.find('[data-cobranca-em-dobro]').exists()).toBe(false)
  })

  it('a leitura que falha não mostra o aviso', async () => {
    permissoes.add('caixa.operar')
    servico.obterContaDoOrcamento.mockRejectedValue(new Error('fora do ar'))
    const wrapper = await montar({ origem: 'ORCAMENTO', origemId: 'o1' })

    expect(wrapper.find('[data-cobranca-em-dobro]').exists()).toBe(false)
  })

  it('compacto, com as contas já lidas: uma faixa só e um botão por conta', async () => {
    const wrapper = await montar({ outras: ['c9', 'c8', 'c9'], compacto: true })

    expect(servico.obterContaDoOrcamento).not.toHaveBeenCalled()
    expect(wrapper.findAll('[data-cobranca-em-dobro]')).toHaveLength(1)
    expect(wrapper.get('[data-cobranca-em-dobro]').text()).toContain(
      'em outra conta deste paciente',
    )
    expect(wrapper.findAll('[data-outra-conta]').map((b) => b.text())).toEqual([
      'Conta Nº 213',
      'Conta Nº 216',
    ])
  })

  it('a conta que mudou (releitura) lê de novo', async () => {
    permissoes.add('caixa.operar')
    servico.obterContaDoOrcamento.mockResolvedValue(situacao([dobro('c9')]))
    const wrapper = await montar({ origem: 'ORCAMENTO', origemId: 'o1', releitura: 51000 })
    expect(wrapper.find('[data-cobranca-em-dobro]').exists()).toBe(true)

    servico.obterContaDoOrcamento.mockResolvedValue(situacao([]))
    await wrapper.setProps({ releitura: 16000 })
    await flushPromises()

    expect(servico.obterContaDoOrcamento).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[data-cobranca-em-dobro]').exists()).toBe(false)
  })
})
