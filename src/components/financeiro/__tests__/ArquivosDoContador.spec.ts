/**
 * Financeiro › Relatórios › Arquivos para o contador (PJ-7TTKDY). As regras: os atalhos em meses, o
 * que cada arquivo pede (dias no livro e nas contas a pagar, meses no DRE), o nome do arquivo e os
 * tetos. A gaveta: o mês passado por padrão, "Gerando o arquivo…" até o CSV chegar inteiro, o
 * arquivo salvo com o nome da API, a conta do livro, três pedidos ao mesmo tempo, a API ocupada
 * (espera o tempo dela e tenta de novo sozinha, no máximo duas vezes), a conexão que cai e as
 * recusas de período.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'

import {
  mesesDoAtalho,
  nomeDoArquivo,
  passaDoTeto,
  periodoDoArquivo,
  quantosMeses,
} from '../arquivos-do-contador'
import ArquivosDoContadorGaveta from '../ArquivosDoContadorGaveta.vue'

type Relatorios = typeof import('@/service/parceiro/financeiro-relatorios-service')
type Financeiro = typeof import('@/service/parceiro/financeiro-service')

const relatorios = vi.hoisted(() => ({
  baixarArquivoDoContador: vi.fn<Relatorios['baixarArquivoDoContador']>(),
}))
const financeiro = vi.hoisted(() => ({
  listarContasFinanceiras: vi.fn<Financeiro['listarContasFinanceiras']>(),
}))

vi.mock('@/service/parceiro/financeiro-relatorios-service', async (importOriginal) => ({
  ...(await importOriginal<Relatorios>()),
  ...relatorios,
}))
vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Financeiro>()),
  ...financeiro,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})

i18n.global.locale.value = 'pt'

function texto(w: { element: Node }) {
  const partes: string[] = []
  const andar = document.createTreeWalker(w.element, NodeFilter.SHOW_TEXT)
  while (andar.nextNode()) partes.push(andar.currentNode.textContent ?? '')
  return partes.join(' ').replace(/\s+/g, ' ').trim()
}

const gaveta = {
  props: ['titulo', 'visible'],
  emits: ['update:visible'],
  template: '<div v-if="visible"><h2>{{ titulo }}</h2><slot /><slot name="pe" /></div>',
}

const ocupada = () =>
  new ApiError(
    'Outros arquivos estão sendo gerados; tente em alguns segundos.',
    503,
    undefined,
    undefined,
    { codigo: 'FINANCEIRO_EXPORTACAO_OCUPADA', detalhes: { tenteDeNovoEmSegundos: 30 } },
  )

/** Uma promessa que a gente resolve quando quiser: o arquivo "em fluxo". */
function emFluxo() {
  let terminar: (b: Blob) => void = () => undefined
  let cair: (e: unknown) => void = () => undefined
  const promessa = new Promise<Blob>((ok, falha) => {
    terminar = ok
    cair = falha
  })
  return { promessa, terminar, cair }
}

const montados: VueWrapper[] = []
const salvos: string[] = []

function montar() {
  const w = mount(ArquivosDoContadorGaveta, {
    props: { visible: true },
    global: { plugins: [i18n, PrimeVue, ToastService], stubs: { CadastroGaveta: gaveta } },
    attachTo: document.body,
  })
  montados.push(w)
  return w
}

const linha = (w: VueWrapper, arquivo: string) => w.find(`[data-arquivo="${arquivo}"]`)
const estado = (w: VueWrapper, arquivo: string) => texto(w.find(`[data-estado="${arquivo}"]`))

beforeEach(() => {
  vi.clearAllMocks()
  salvos.length = 0
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout'] })
  vi.setSystemTime(new Date(2026, 11, 3, 10, 0))
  financeiro.listarContasFinanceiras.mockResolvedValue([
    { id: 'banco', nome: 'Conta bancária', tipo: 'BANCO', ativa: true },
    { id: 'cofre', nome: 'Cofre', tipo: 'COFRE', ativa: true },
  ] as never)
  URL.createObjectURL = vi.fn<(obj: Blob | MediaSource) => string>(() => 'blob:arquivo')
  URL.revokeObjectURL = vi.fn<(url: string) => void>()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    salvos.push(this.download)
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  while (montados.length) montados.pop()?.unmount()
})

describe('as regras dos arquivos', () => {
  it('os atalhos vão por mês inteiro', () => {
    expect(mesesDoAtalho('MES_PASSADO', '2026-12-03')).toEqual({ de: '2026-11', ate: '2026-11' })
    expect(mesesDoAtalho('ESTE_MES', '2026-12-03')).toEqual({ de: '2026-12', ate: '2026-12' })
    expect(mesesDoAtalho('ESTE_ANO', '2026-12-03')).toEqual({ de: '2026-01', ate: '2026-12' })
    expect(mesesDoAtalho('MES_PASSADO', '2027-01-10')).toEqual({ de: '2026-12', ate: '2026-12' })
  })

  it('o livro e as contas a pagar vão por dia; o DRE, por mês; o nome é o da API', () => {
    const novembro = { de: '2026-11', ate: '2026-11' }
    expect(periodoDoArquivo('livro', novembro)).toEqual({ de: '2026-11-01', ate: '2026-11-30' })
    expect(periodoDoArquivo('contas-a-pagar', { de: '2024-01', ate: '2024-12' })).toEqual({
      de: '2024-01-01',
      ate: '2024-12-31',
    })
    expect(periodoDoArquivo('dre', novembro)).toEqual(novembro)
    expect(nomeDoArquivo('livro', { de: '2026-11-01', ate: '2026-11-30' })).toBe(
      'livro-caixa_2026-11-01_2026-11-30.csv',
    )
    expect(nomeDoArquivo('dre', novembro)).toBe('dre_2026-11_2026-11.csv')
  })

  it('o livro e as contas a pagar vão até 12 meses; o DRE, até 24', () => {
    expect(quantosMeses({ de: '2024-12', ate: '2026-11' })).toBe(24)
    expect(passaDoTeto('livro', { de: '2026-01', ate: '2026-12' })).toBe(false)
    expect(passaDoTeto('livro', { de: '2025-12', ate: '2026-12' })).toBe(true)
    expect(passaDoTeto('contas-a-pagar', { de: '2025-12', ate: '2026-12' })).toBe(true)
    expect(passaDoTeto('dre', { de: '2024-12', ate: '2026-11' })).toBe(false)
    expect(passaDoTeto('dre', { de: '2024-11', ate: '2026-11' })).toBe(true)
  })
})

describe('a gaveta dos arquivos', () => {
  it('abre no mês passado, com os três arquivos e o botão de cada um', async () => {
    const w = montar()
    await flushPromises()
    expect(texto(w.find('[data-periodo-escolhido]'))).toBe('Arquivos de novembro de 2026.')
    expect(w.findAll('[data-arquivo]').map((l) => l.attributes('data-arquivo'))).toEqual([
      'livro',
      'contas-a-pagar',
      'dre',
    ])
    expect(texto(linha(w, 'livro').find('strong'))).toBe('Livro de caixa')
    expect(texto(w.find('[data-baixar="dre"]'))).toBe('Baixar')
    expect(financeiro.listarContasFinanceiras).toHaveBeenCalledTimes(1)
  })

  it('diz "Gerando o arquivo…" até o CSV chegar inteiro e salva com o nome da API', async () => {
    const fluxo = emFluxo()
    relatorios.baixarArquivoDoContador.mockReturnValue(fluxo.promessa)
    const w = montar()
    await flushPromises()
    await w.find('[data-baixar="livro"]').trigger('click')
    expect(relatorios.baixarArquivoDoContador).toHaveBeenCalledWith(
      { arquivo: 'livro', de: '2026-11-01', ate: '2026-11-30', contaId: null },
      { parceiroId: 'p1' },
    )
    expect(estado(w, 'livro')).toBe('Gerando o arquivo…')
    expect(salvos).toEqual([])
    fluxo.terminar(new Blob(['"Data";"Conta"\r\n']))
    await flushPromises()
    expect(salvos).toEqual(['livro-caixa_2026-11-01_2026-11-30.csv'])
    expect(estado(w, 'livro')).toBe('Baixado: livro-caixa_2026-11-01_2026-11-30.csv')
    expect(texto(w.find('[data-baixar="livro"]'))).toBe('Baixar de novo')
  })

  it('o DRE vai em meses e o livro leva a conta escolhida', async () => {
    relatorios.baixarArquivoDoContador.mockResolvedValue(new Blob(['x']))
    const w = montar()
    await flushPromises()
    w.findComponent(SelectButton).vm.$emit('update:modelValue', 'ESTE_ANO')
    await flushPromises()
    expect(texto(w.find('[data-periodo-escolhido]'))).toBe(
      'Arquivos de janeiro de 2026 a dezembro de 2026 (12 meses).',
    )
    await w.find('[data-baixar="dre"]').trigger('click')
    await flushPromises()
    expect(relatorios.baixarArquivoDoContador).toHaveBeenLastCalledWith(
      { arquivo: 'dre', de: '2026-01', ate: '2026-12', contaId: null },
      { parceiroId: 'p1' },
    )
    expect(salvos).toEqual(['dre_2026-01_2026-12.csv'])
    w.findComponent(Select).vm.$emit('update:modelValue', 'banco')
    await flushPromises()
    await w.find('[data-baixar="livro"]').trigger('click')
    await flushPromises()
    expect(relatorios.baixarArquivoDoContador).toHaveBeenLastCalledWith(
      { arquivo: 'livro', de: '2026-01-01', ate: '2026-12-31', contaId: 'banco' },
      { parceiroId: 'p1' },
    )
  })

  it('três pedidos ao mesmo tempo: a API ocupada, a linha espera e tenta de novo sozinha', async () => {
    const fluxo = emFluxo()
    relatorios.baixarArquivoDoContador
      .mockReturnValueOnce(fluxo.promessa)
      .mockRejectedValueOnce(ocupada())
      .mockRejectedValueOnce(ocupada())
    const w = montar()
    await flushPromises()
    await w.find('[data-baixar="livro"]').trigger('click')
    await w.find('[data-baixar="contas-a-pagar"]').trigger('click')
    await w.find('[data-baixar="dre"]').trigger('click')
    await flushPromises()
    expect(relatorios.baixarArquivoDoContador).toHaveBeenCalledTimes(3)
    expect(estado(w, 'livro')).toBe('Gerando o arquivo…')
    expect(estado(w, 'dre')).toBe(
      'Outros arquivos estão sendo gerados. Tento de novo em 30 s (1 de 2).',
    )
    expect(w.find('[data-baixar="dre"]').attributes('disabled')).toBeDefined()
    expect(texto(w.find('[data-baixar="dre"]'))).toBe('Esperando')

    fluxo.terminar(new Blob(['x']))
    relatorios.baixarArquivoDoContador.mockResolvedValue(new Blob(['y']))
    await vi.advanceTimersByTimeAsync(10_000)
    expect(estado(w, 'dre')).toContain('Tento de novo em 20 s (1 de 2)')
    await vi.advanceTimersByTimeAsync(20_000)
    await flushPromises()
    expect(relatorios.baixarArquivoDoContador).toHaveBeenCalledTimes(5)
    expect(salvos).toEqual([
      'livro-caixa_2026-11-01_2026-11-30.csv',
      'contas-a-pagar_2026-11-01_2026-11-30.csv',
      'dre_2026-11_2026-11.csv',
    ])
  })

  it('tenta de novo no máximo duas vezes; depois mostra a mensagem da API', async () => {
    relatorios.baixarArquivoDoContador.mockRejectedValue(ocupada())
    const w = montar()
    await flushPromises()
    await w.find('[data-baixar="contas-a-pagar"]').trigger('click')
    await flushPromises()
    expect(estado(w, 'contas-a-pagar')).toContain('(1 de 2)')
    await vi.advanceTimersByTimeAsync(30_000)
    await flushPromises()
    expect(estado(w, 'contas-a-pagar')).toContain('(2 de 2)')
    await vi.advanceTimersByTimeAsync(30_000)
    await flushPromises()
    expect(relatorios.baixarArquivoDoContador).toHaveBeenCalledTimes(3)
    expect(w.find('[data-estado="contas-a-pagar"]').attributes('data-fase')).toBe('erro')
    expect(estado(w, 'contas-a-pagar')).toBe(
      'Outros arquivos estão sendo gerados; tente em alguns segundos. Já tentei de novo duas vezes. Espere um pouco e baixe de novo.',
    )
    await vi.advanceTimersByTimeAsync(60_000)
    expect(relatorios.baixarArquivoDoContador).toHaveBeenCalledTimes(3)
    expect(texto(w.find('[data-baixar="contas-a-pagar"]'))).toBe('Tentar de novo')
  })

  it('a conexão cai no meio: "Não deu para baixar; tente de novo." e nada se salva', async () => {
    const fluxo = emFluxo()
    relatorios.baixarArquivoDoContador.mockReturnValue(fluxo.promessa)
    const w = montar()
    await flushPromises()
    await w.find('[data-baixar="livro"]').trigger('click')
    fluxo.cair(new TypeError('network error'))
    await flushPromises()
    expect(estado(w, 'livro')).toBe('Não deu para baixar; tente de novo.')
    expect(salvos).toEqual([])
    expect(URL.createObjectURL).not.toHaveBeenCalled()
  })

  it('o período longo demais: a recusa da API e o teto do arquivo', async () => {
    relatorios.baixarArquivoDoContador.mockRejectedValue(
      new ApiError('O período é longo demais.', 400, undefined, 'LONGO_DEMAIS', {
        codigo: 'FINANCEIRO_PERIODO_INVALIDO',
        detalhes: { maxDias: 366 },
      }),
    )
    const w = montar()
    await flushPromises()
    await w.find('[data-baixar="livro"]').trigger('click')
    await flushPromises()
    const linhaDoLivro = linha(w, 'livro')
    expect(texto(linhaDoLivro.find('[data-mensagem]'))).toBe(
      'O período é longo demais para este arquivo.',
    )
    expect(texto(linhaDoLivro.find('[data-explicacao]'))).toBe(
      'O livro e as contas a pagar vão até 366 dias (12 meses).',
    )
    await w.find('[data-baixar="dre"]').trigger('click')
    await flushPromises()
    expect(texto(linha(w, 'dre').find('[data-explicacao]'))).toBe('O resultado vai até 24 meses.')
  })

  it('o arquivo grande demais e a taxa excedida explicam o porquê', async () => {
    relatorios.baixarArquivoDoContador
      .mockRejectedValueOnce(
        new ApiError('Escolha um período menor.', 422, undefined, 'LINHAS', {
          codigo: 'FINANCEIRO_RELATORIO_GRANDE_DEMAIS',
          detalhes: { limite: 50000 },
        }),
      )
      .mockRejectedValueOnce(
        new ApiError('Muitas ações no financeiro em pouco tempo.', 429, undefined, undefined, {
          codigo: 'FINANCEIRO_TAXA_EXCEDIDA',
          detalhes: { tenteDeNovoEmSegundos: 222 },
        }),
      )
    const w = montar()
    await flushPromises()
    await w.find('[data-baixar="livro"]').trigger('click')
    await flushPromises()
    expect(estado(w, 'livro')).toBe(
      'Escolha um período menor. O arquivo passaria de 50.000 linhas.',
    )
    await w.find('[data-baixar="dre"]').trigger('click')
    await flushPromises()
    expect(estado(w, 'dre')).toBe(
      'Muitas ações no financeiro em pouco tempo. Dá para baixar de novo em 4 min.',
    )
  })

  it('trocar o período apaga o "Baixado" do período anterior', async () => {
    relatorios.baixarArquivoDoContador.mockResolvedValue(new Blob(['x']))
    const w = montar()
    await flushPromises()
    await w.find('[data-baixar="livro"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-estado="livro"]').exists()).toBe(true)
    w.findComponent(SelectButton).vm.$emit('update:modelValue', 'ESTE_MES')
    await flushPromises()
    expect(w.find('[data-estado="livro"]').exists()).toBe(false)
    expect(texto(w.find('[data-periodo-escolhido]'))).toBe('Arquivos de dezembro de 2026.')
  })
})
