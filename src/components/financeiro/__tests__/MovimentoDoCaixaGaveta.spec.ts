/**
 * Sangria e suprimento (PJ-0FJ03J): o motivo é obrigatório; a sangria vai para o cofre por padrão;
 * acima do que entrou na sessão, a frase da API e o "Retirar R$ X" com o saldo.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { SessaoDeCaixa } from '@/service/parceiro/financeiro-service'

import MovimentoDoCaixaGaveta from '../MovimentoDoCaixaGaveta.vue'

type Servico = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({
  movimentarCaixa: vi.fn<Servico['movimentarCaixa']>(),
  listarContasFinanceiras: vi.fn<Servico['listarContasFinanceiras']>(),
}))

vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))

i18n.global.locale.value = 'pt'

const SESSAO = { id: 's1', fundoDeTrocoCentavos: 10000 } as SessaoDeCaixa
const montados: VueWrapper[] = []

async function gaveta(tipo: 'sangria' | 'suprimento') {
  const g = mount(MovimentoDoCaixaGaveta, {
    props: { visible: false, sessao: SESSAO, tipo },
    global: {
      plugins: [i18n, PrimeVue, ToastService],
      stubs: { CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' } },
    },
  })
  montados.push(g)
  await g.setProps({ visible: true })
  await flushPromises()
  return g
}

async function valor(g: VueWrapper, v: string) {
  const campo = g.find('#mv-valor')
  await campo.setValue(v)
  await campo.trigger('blur')
}

beforeEach(() => {
  for (const f of Object.values(servico)) f.mockReset()
  servico.listarContasFinanceiras.mockResolvedValue([
    { id: 'cofre', nome: 'Cofre', tipo: 'COFRE', padrao: true, ativa: true } as never,
    { id: 'gaveta', nome: 'Caixa', tipo: 'CAIXA', padrao: true, ativa: true } as never,
  ])
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('rede desligada no teste'))),
  )
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
  vi.unstubAllGlobals()
})

describe('sangria e suprimento', () => {
  it('sem motivo, não manda', async () => {
    const g = await gaveta('sangria')
    await valor(g, '150')
    await g.find('form').trigger('submit')
    await flushPromises()

    expect(servico.movimentarCaixa).not.toHaveBeenCalled()
    expect(g.text()).toContain('Diga o motivo')
  })

  it('a sangria vai para o cofre com o motivo', async () => {
    servico.movimentarCaixa.mockResolvedValue(SESSAO)
    const g = await gaveta('sangria')
    await valor(g, '150')
    await g.find('#mv-motivo').setValue('depósito')
    await g.find('form').trigger('submit')
    await flushPromises()

    expect(servico.movimentarCaixa).toHaveBeenCalledWith(
      's1',
      'sangria',
      { valorCentavos: 15000, motivo: 'depósito', contaFinanceiraId: 'cofre' },
      { parceiroId: 'p1' },
    )
  })

  it('acima do que entrou na sessão, oferece retirar o saldo', async () => {
    servico.movimentarCaixa.mockRejectedValue(
      new ApiError('Não há dinheiro suficiente na gaveta.', 409, undefined, undefined, {
        codigo: 'SANGRIA_ACIMA_DO_SALDO',
        detalhes: { saldoCentavos: 5000 },
      }),
    )
    const g = await gaveta('sangria')
    await valor(g, '300')
    await g.find('#mv-motivo').setValue('depósito')
    await g.find('form').trigger('submit')
    await flushPromises()

    expect(g.text()).toContain('Não há dinheiro suficiente na gaveta.')
    expect(g.findAll('button').some((b) => /Retirar R\$\s50,00/.test(b.text()))).toBe(true)
  })
})
