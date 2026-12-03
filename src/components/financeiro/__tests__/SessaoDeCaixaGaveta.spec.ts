/**
 * A sessão de caixa por dentro (PJ-9NOGHV): os valores do fechamento e o livro; quem gere o
 * financeiro confere a sessão FECHADA com observação e ela passa a mostrar quem conferiu e quando;
 * sem `financeiro.gerir` (a recepção) ou com a sessão aberta, sem o botão; o erro da API aparece.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { SessaoDeCaixa } from '@/service/parceiro/financeiro-service'

import SessaoDeCaixaGaveta from '../SessaoDeCaixaGaveta.vue'

type Servico = typeof import('@/service/parceiro/financeiro-service')
type Equipe = typeof import('@/service/parceiro/equipe-service')

const servico = vi.hoisted(() => ({
  obterSessaoDeCaixa: vi.fn<Servico['obterSessaoDeCaixa']>(),
  conferirCaixa: vi.fn<Servico['conferirCaixa']>(),
}))
const equipe = vi.hoisted(() => ({ listarEquipe: vi.fn<Equipe['listarEquipe']>() }))
const permissoes = vi.hoisted(() => ({ lista: new Set<string>() }))

vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/service/parceiro/equipe-service', async (importOriginal) => ({
  ...(await importOriginal<Equipe>()),
  ...equipe,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    parceiroQuery: () => ({ parceiroId: 'p1' }),
    store: { temPermissao: (p: string) => permissoes.lista.has(p) },
  }),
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
    usuarioId: 'u-rec',
    operadorNome: 'Ana Recepção',
    status: 'FECHADA',
    fundoDeTrocoCentavos: 10000,
    dinheiroNaGavetaCentavos: 15000,
    esperadoCentavos: 15000,
    contadoCentavos: 14000,
    diferencaCentavos: -1000,
    abertaEm: '2026-12-02T11:00:00Z',
    fechadaEm: '2026-12-02T21:00:00Z',
    fechadaPorId: 'u-rec',
    conferidaEm: null,
    conferidaPorId: null,
    conferidaPelaMesmaPessoa: false,
    observacaoFechamento: null,
    observacaoConferencia: null,
    porForma: [{ forma: 'DINHEIRO', quantidade: 1, valorCentavos: 5000 }],
    lancamentos: [
      {
        id: 'l1',
        tipo: 'RECEBIMENTO',
        forma: 'DINHEIRO',
        valorCentavos: 5000,
        descricao: null,
        registradoEm: '2026-12-02T12:00:00Z',
      },
    ],
    ...extra,
  } as SessaoDeCaixa
}

const GavetaFalsa = {
  props: ['visible', 'titulo', 'icone', 'largura'],
  template: '<div v-if="visible"><slot /><footer><slot name="pe" /></footer></div>',
}

const montados: VueWrapper[] = []

async function abrir() {
  const wrapper = mount(SessaoDeCaixaGaveta, {
    props: { sessaoId: 's1', visible: true },
    global: { plugins: [i18n, PrimeVue], stubs: { CadastroGaveta: GavetaFalsa } },
  })
  montados.push(wrapper)
  await flushPromises()

  return wrapper
}

function botao(wrapper: VueWrapper, rotulo: string) {
  return wrapper.findAll('button').find((b) => b.text().trim() === rotulo)
}

beforeEach(() => {
  vi.clearAllMocks()
  permissoes.lista = new Set(['financeiro.ler', 'financeiro.gerir'])
  servico.obterSessaoDeCaixa.mockResolvedValue(sessao())
  equipe.listarEquipe.mockResolvedValue({
    membros: [
      { usuarioId: 'u-rec', nome: 'Ana Recepção' },
      { usuarioId: 'u-dono', nome: 'Portal Demo' },
    ],
    convites: [],
  } as unknown as Awaited<ReturnType<Equipe['listarEquipe']>>)
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
})

describe('Sessão de caixa', () => {
  it('mostra os valores do fechamento e o livro', async () => {
    const wrapper = await abrir()
    const texto = wrapper.text()

    expect(servico.obterSessaoDeCaixa).toHaveBeenCalledWith('s1', { parceiroId: 'p1' })
    expect(texto).toContain('Ana Recepção')
    expect(texto).toMatch(/R\$\s150,00/)
    expect(texto).toMatch(/R\$\s140,00/)
    expect(texto).toMatch(/R\$\s10,00 a menos/)
    expect(texto).toContain('Movimentos do caixa')
    expect(texto).toContain('Recebimento')
  })

  it('quem gere o financeiro confere com observação e vê quem conferiu e quando', async () => {
    servico.conferirCaixa.mockResolvedValue(
      sessao({
        status: 'CONFERIDA',
        conferidaEm: '2026-12-02T22:00:00Z',
        conferidaPorId: 'u-dono',
        observacaoConferencia: 'quebra de troco',
        lancamentos: undefined,
      }),
    )
    const wrapper = await abrir()

    await wrapper.find('#sg-observacao').setValue('  quebra de troco ')
    await botao(wrapper, 'Conferir')!.trigger('click')
    await flushPromises()

    expect(servico.conferirCaixa).toHaveBeenCalledWith(
      's1',
      { observacao: 'quebra de troco' },
      { parceiroId: 'p1' },
    )
    const conferida = wrapper.find('[data-conferida]').text()
    expect(conferida).toMatch(/Conferido por Portal Demo em 02\/12/)
    expect(conferida).toContain('quebra de troco')
    expect(botao(wrapper, 'Conferir')).toBeUndefined()
    expect(wrapper.text()).toContain('Recebimento')
    expect(wrapper.emitted('conferida')?.[0]?.[0]).toMatchObject({ status: 'CONFERIDA' })
  })

  it('sem financeiro.gerir (a recepção) não aparece o botão "Conferir"', async () => {
    permissoes.lista = new Set(['caixa.operar'])
    const wrapper = await abrir()

    expect(botao(wrapper, 'Conferir')).toBeUndefined()
    expect(wrapper.find('#sg-observacao').exists()).toBe(false)
  })

  it('a sessão aberta não tem "Conferir"', async () => {
    servico.obterSessaoDeCaixa.mockResolvedValue(
      sessao({
        status: 'ABERTA',
        esperadoCentavos: null,
        contadoCentavos: null,
        diferencaCentavos: null,
        fechadaEm: null,
      }),
    )
    const wrapper = await abrir()

    expect(botao(wrapper, 'Conferir')).toBeUndefined()
    expect(wrapper.text()).toContain('Em aberto')
  })

  it('a recusa da API (CAIXA_NAO_FECHADO) aparece na gaveta', async () => {
    servico.conferirCaixa.mockRejectedValue(
      new ApiError('Este caixa ainda está aberto.', 409, undefined, undefined, {
        codigo: 'CAIXA_NAO_FECHADO',
      }),
    )
    const wrapper = await abrir()

    await botao(wrapper, 'Conferir')!.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('Este caixa ainda está aberto.')
  })

  it('a conferência pela mesma pessoa que operou ganha o aviso', async () => {
    servico.obterSessaoDeCaixa.mockResolvedValue(
      sessao({
        status: 'CONFERIDA',
        conferidaEm: '2026-12-02T22:00:00Z',
        conferidaPorId: 'u-rec',
        conferidaPelaMesmaPessoa: true,
      }),
    )
    const wrapper = await abrir()

    expect(wrapper.find('[data-conferida]').text()).toContain(
      'Conferido pela mesma pessoa que operou o caixa.',
    )
  })
})
