/**
 * Meu caixa (PJ-2ZCBI8): sem caixa aberto, o vazio com "Abrir caixa"; aberto, o que entrou por
 * forma (dinheiro só pela quantidade) e o livro, sem o total que deveria estar na gaveta; ao fechar,
 * o esperado e a diferença só aparecem depois do fechamento (contagem cega).
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { SessaoDeCaixa } from '@/service/parceiro/financeiro-service'

import FecharCaixaGaveta from '../FecharCaixaGaveta.vue'
import MeuCaixa from '../MeuCaixa.vue'

type Servico = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({
  obterCaixaAtual: vi.fn<Servico['obterCaixaAtual']>(),
  obterSessaoDeCaixa: vi.fn<Servico['obterSessaoDeCaixa']>(),
  fecharCaixa: vi.fn<Servico['fecharCaixa']>(),
}))

vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))
vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ replace: vi.fn<(rota: unknown) => void>() }),
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})

i18n.global.locale.value = 'pt'

function sessao(extra: Partial<SessaoDeCaixa> = {}): SessaoDeCaixa {
  return {
    id: 's1',
    contaFinanceiraId: 'gaveta',
    usuarioId: 'u1',
    operadorNome: 'Rita',
    status: 'ABERTA',
    fundoDeTrocoCentavos: 10000,
    dinheiroNaGavetaCentavos: 15000,
    esperadoCentavos: null,
    contadoCentavos: null,
    diferencaCentavos: null,
    abertaEm: '2026-12-02T11:12:00.000Z',
    fechadaEm: null,
    fechadaPorId: null,
    conferidaEm: null,
    conferidaPorId: null,
    conferidaPelaMesmaPessoa: false,
    observacaoFechamento: null,
    observacaoConferencia: null,
    porForma: [
      { forma: 'DINHEIRO', valorCentavos: 5000, quantidade: 1 },
      { forma: 'PIX', valorCentavos: 8000, quantidade: 2 },
    ],
    lancamentos: [
      {
        id: 'l1',
        tipo: 'RECEBIMENTO',
        valorCentavos: 5000,
        descricao: 'Conta 12',
        recebimentoId: 'r1',
        comandaId: 'c1',
        registradoEm: '2026-12-02T12:00:00.000Z',
      },
    ],
    ...extra,
  } as SessaoDeCaixa
}

const montados: VueWrapper[] = []
const global = {
  plugins: [i18n, PrimeVue, ToastService],
  stubs: {
    UiPagina: {
      props: ['resumo'],
      template: '<div><p class="resumo">{{ resumo }}</p><slot name="acoes" /><slot /></div>',
    },
    UiVazioIlustrado: { props: ['titulo'], template: '<p class="vazio">{{ titulo }}</p>' },
    AbrirCaixaGaveta: true,
    FecharCaixaGaveta: true,
    MovimentoDoCaixaGaveta: true,
    SessaoDeCaixaGaveta: true,
    CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' },
  },
}

beforeEach(() => {
  for (const funcao of Object.values(servico)) funcao.mockReset()
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('rede desligada no teste'))),
  )
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
  vi.unstubAllGlobals()
})

describe('meu caixa', () => {
  it('sem caixa aberto, diz que está fechado e oferece abrir', async () => {
    servico.obterCaixaAtual.mockResolvedValue({ sessao: null })

    const tela = mount(MeuCaixa, { global })
    montados.push(tela)
    await flushPromises()

    expect(tela.find('.vazio').text()).toContain('Seu caixa está fechado')
    expect(tela.findAll('button').map((b) => b.text())).toContain('Abrir caixa')
    expect(servico.obterSessaoDeCaixa).not.toHaveBeenCalled()
  })

  it('aberto, mostra o Pix com valor, o dinheiro só pela quantidade e nunca o total da gaveta', async () => {
    servico.obterCaixaAtual.mockResolvedValue({ sessao: sessao({ lancamentos: undefined }) })
    servico.obterSessaoDeCaixa.mockResolvedValue(sessao())

    const tela = mount(MeuCaixa, { global })
    montados.push(tela)
    await flushPromises()

    const texto = tela.text()
    expect(texto).toMatch(/R\$\s80,00/)
    expect(texto).toContain('O valor aparece ao fechar')
    expect(texto).not.toMatch(/R\$\s150,00/)
    expect(texto).toContain('Conta 12')
    expect(tela.findAll('button').map((b) => b.text())).toContain('Fechar caixa')
  })
})

describe('fechar com contagem cega', () => {
  async function gaveta() {
    const g = mount(FecharCaixaGaveta, {
      props: { visible: false, sessao: sessao() },
      global: { ...global, stubs: { CadastroGaveta: global.stubs.CadastroGaveta } },
    })
    montados.push(g)
    await g.setProps({ visible: true })
    return g
  }

  it('o esperado só aparece depois de fechar com o contado', async () => {
    servico.fecharCaixa.mockResolvedValue(
      sessao({
        status: 'FECHADA',
        contadoCentavos: 14000,
        esperadoCentavos: 15000,
        diferencaCentavos: -1000,
      }),
    )
    const g = await gaveta()

    expect(g.text()).not.toContain('Esperado')
    expect(g.text()).not.toMatch(/R\$\s150,00/)

    const campo = g.find('#fc-contado')
    await campo.setValue('140')
    await campo.trigger('blur')
    await g.find('form').trigger('submit')
    await flushPromises()

    expect(servico.fecharCaixa).toHaveBeenCalledWith(
      's1',
      { contadoCentavos: 14000 },
      { parceiroId: 'p1' },
    )
    expect(g.text()).toContain('Esperado')
    expect(g.text()).toMatch(/R\$\s150,00/)
    expect(g.text()).toMatch(/Faltaram R\$\s10,00 no caixa/)
  })

  it('caixa já fechado em outra aba mostra a frase da API e pede para recarregar', async () => {
    servico.fecharCaixa.mockRejectedValue(
      new ApiError('Este caixa já foi fechado.', 409, undefined, undefined, {
        codigo: 'CAIXA_JA_FECHADO',
      }),
    )
    const g = await gaveta()

    const campo = g.find('#fc-contado')
    await campo.setValue('100')
    await campo.trigger('blur')
    await g.find('form').trigger('submit')
    await flushPromises()

    expect(g.text()).toContain('Este caixa já foi fechado.')
    expect(g.emitted('mudou')).toHaveLength(1)
  })
})
