/**
 * Financeiro › Caixa e banco (PJ-4ZN63A): as contas da clínica com o saldo para quem lê o
 * financeiro; "Nova conta" só para quem gere; a gaveta manda o código COMPE do banco escolhido.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import type { ContaFinanceira } from '@/service/parceiro/financeiro-service'

import CaixaEBanco from '../CaixaEBanco.vue'
import ContaFinanceiraGaveta from '../ContaFinanceiraGaveta.vue'

type Servico = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({
  listarContasFinanceiras: vi.fn<Servico['listarContasFinanceiras']>(),
  criarContaFinanceira: vi.fn<Servico['criarContaFinanceira']>(),
}))
const permissoes = vi.hoisted(() => ({ lista: new Set<string>() }))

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

i18n.global.locale.value = 'pt'

function conta(extra: Partial<ContaFinanceira>): ContaFinanceira {
  return {
    id: 'c1',
    nome: 'Caixa',
    tipo: 'CAIXA',
    banco: null,
    agencia: null,
    numero: null,
    padrao: true,
    ativa: true,
    ...extra,
  } as ContaFinanceira
}

const montados: VueWrapper[] = []

async function montar() {
  const wrapper = mount(CaixaEBanco, {
    global: {
      plugins: [i18n, PrimeVue, ToastService],
      stubs: {
        UiPagina: { template: '<div><slot name="acoes" /><slot /></div>' },
        ContaFinanceiraGaveta: true,
        BotaoDaConfiguracao: true,
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  for (const funcao of Object.values(servico)) funcao.mockReset()
  permissoes.lista = new Set(['caixa.operar', 'financeiro.ler', 'financeiro.gerir'])
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('rede desligada no teste'))),
  )
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
  vi.unstubAllGlobals()
})

describe('contas da clínica', () => {
  it('lista a gaveta, o cofre e o banco, com o saldo e a padrão', async () => {
    servico.listarContasFinanceiras.mockResolvedValue([
      conta({ id: 'b', nome: 'Conta bancária', tipo: 'BANCO', saldoCentavos: 0 }),
      conta({ id: 'a', nome: 'Caixa', tipo: 'CAIXA', saldoCentavos: 10000 }),
      conta({ id: 'c', nome: 'Cofre', tipo: 'COFRE', saldoCentavos: 0 }),
      conta({
        id: 'd',
        nome: 'Itaú PJ',
        tipo: 'BANCO',
        banco: '341',
        padrao: false,
        saldoCentavos: -500,
      }),
    ])

    const tela = await montar()
    const nomes = tela.findAll('.ui-linha__titulo').map((n) => n.text())

    expect(nomes[0]).toContain('Caixa')
    expect(nomes[1]).toContain('Cofre')
    expect(tela.text()).toMatch(/R\$\s100,00/)
    expect(tela.text()).toContain('341 · Itaú Unibanco')
    expect(tela.find('.cb__saldo--negativo').exists()).toBe(true)
    expect(tela.findAll('button').map((b) => b.text())).toContain('Nova conta')
  })

  it('sem o saldo na resposta (quem não lê o financeiro), a linha não mostra saldo', async () => {
    permissoes.lista = new Set(['caixa.operar'])
    servico.listarContasFinanceiras.mockResolvedValue([conta({})])

    const tela = await montar()

    expect(tela.text()).not.toContain('Saldo')
    expect(tela.findAll('button').map((b) => b.text())).not.toContain('Nova conta')
  })
})

describe('gaveta da conta nova', () => {
  it('cadastra o banco com o código COMPE e o nome escolhido', async () => {
    servico.criarContaFinanceira.mockResolvedValue(
      conta({ id: 'n', nome: 'Itaú PJ', tipo: 'BANCO' }),
    )

    const g = mount(ContaFinanceiraGaveta, {
      props: { visible: false },
      global: {
        plugins: [i18n, PrimeVue, ToastService],
        stubs: { CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' } },
      },
    })
    montados.push(g)
    await g.setProps({ visible: true })
    await g.find('#cf-nome').setValue('Itaú PJ')
    await g.find('#cf-agencia').setValue('1234')
    await g.find('form').trigger('submit')
    await flushPromises()

    expect(servico.criarContaFinanceira).toHaveBeenCalledWith(
      { nome: 'Itaú PJ', tipo: 'BANCO', agencia: '1234' },
      { parceiroId: 'p1' },
    )
    expect(g.emitted('criada')).toHaveLength(1)
  })

  it('sem nome, não manda e marca o campo', async () => {
    const g = mount(ContaFinanceiraGaveta, {
      props: { visible: false },
      global: {
        plugins: [i18n, PrimeVue, ToastService],
        stubs: { CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' } },
      },
    })
    montados.push(g)
    await g.setProps({ visible: true })
    await g.find('form').trigger('submit')
    await flushPromises()

    expect(servico.criarContaFinanceira).not.toHaveBeenCalled()
    expect(g.text()).toContain('Dê um nome à conta.')
  })
})
