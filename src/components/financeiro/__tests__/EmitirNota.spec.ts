/**
 * Emitir a nota fiscal da conta (PJ-45LH65): a caixa da conta mostra a última nota ou "Emitir nota
 * fiscal" (sem nota viva); a prévia mostra o CPF mascarado, os valores e os avisos, e sem o token
 * "Emitir" fica desligado; emitir manda a Idempotency-Key, mostra "Emitindo..." e consulta até
 * autorizar; o emissor fora do ar põe na fila; a conta sem cliente oferece o CNPJ de uma empresa
 * (mexer na empresa pede "Atualizar a prévia"); a conta que já tem nota leva até ela.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { NotaFiscal, PreviaDaNota } from '@/service/parceiro/financeiro-fiscal-service'

import EmitirNotaGaveta from '../EmitirNotaGaveta.vue'
import NotaFiscalDaConta from '../NotaFiscalDaConta.vue'

type Fiscal = typeof import('@/service/parceiro/financeiro-fiscal-service')

const fiscal = vi.hoisted(() => ({
  previaDaNota: vi.fn<Fiscal['previaDaNota']>(),
  emitirNota: vi.fn<Fiscal['emitirNota']>(),
  obterNota: vi.fn<Fiscal['obterNota']>(),
  listarNotasDaConta: vi.fn<Fiscal['listarNotasDaConta']>(),
}))

vi.mock('@/service/parceiro/financeiro-fiscal-service', async (importOriginal) => ({
  ...(await importOriginal<Fiscal>()),
  ...fiscal,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }), store: {} }),
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})

i18n.global.locale.value = 'pt'

const CONTA = { id: 'c88', numero: 88 }

function previa(extra: Partial<PreviaDaNota> = {}): PreviaDaNota {
  return {
    comandaId: 'c88',
    comandaNumero: 88,
    tomador: {
      nome: 'Gustavo',
      documento: '***.966.995-**',
      tipoDocumento: 'CPF',
      email: 'gu@gmail.com',
      comEndereco: false,
    },
    valorServicosCentavos: 16000,
    valorDescontoCentavos: 0,
    baseCentavos: 16000,
    aliquotaIssBp: 200,
    valorIssCentavos: 320,
    issRetido: false,
    itemListaServico: '05.01',
    discriminacao: 'Serviços veterinários. Conta nº 88.\n1 x Consulta clínica: R$ 160,00',
    ambiente: 'HOMOLOGACAO',
    avisos: ['TEM_PRODUTO', 'HOMOLOGACAO'],
    ...extra,
  }
}

function nota(extra: Partial<NotaFiscal> = {}): NotaFiscal {
  return {
    id: 'n1',
    comandaId: 'c88',
    comandaNumero: 88,
    status: 'EMITINDO',
    ambiente: 'HOMOLOGACAO',
    provedor: 'FOCUS_NFE',
    numero: null,
    serie: '1',
    numeroRps: 1,
    codigoVerificacao: null,
    valorServicosCentavos: 16000,
    valorDescontoCentavos: 0,
    aliquotaIssBp: 200,
    valorIssCentavos: 320,
    issRetido: false,
    discriminacao: '',
    tomador: previa().tomador,
    temPdf: false,
    temXml: false,
    urlConsulta: null,
    mensagemDoProvedor: null,
    emContingencia: false,
    tentativas: 0,
    proximaTentativaEm: null,
    emitidaEm: null,
    cancelamentoPedidoEm: null,
    canceladaEm: null,
    motivoCancelamento: null,
    anonimizada: false,
    podeCancelar: false,
    podeReprocessar: false,
    criadoEm: '2026-12-03T13:00:00.000Z',
    versao: 1,
    ...extra,
  }
}

const global = {
  plugins: [i18n, PrimeVue, ToastService],
  stubs: {
    CadastroGaveta: {
      props: ['titulo'],
      template: '<div><h2>{{ titulo }}</h2><slot /><slot name="pe" /></div>',
    },
    RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
  },
}

const montados: VueWrapper[] = []
const texto = (w: { text: () => string }) => w.text().replace(/\s+/g, ' ')

beforeEach(() => {
  fiscal.previaDaNota.mockResolvedValue(previa())
})

afterEach(() => {
  montados.splice(0).forEach((w) => w.unmount())
  vi.clearAllMocks()
  vi.useRealTimers()
})

async function gaveta() {
  const wrapper = mount(EmitirNotaGaveta, { props: { visible: false, conta: CONTA }, global })
  montados.push(wrapper)
  await wrapper.setProps({ visible: true })
  await flushPromises()
  return wrapper
}

function erroDaApi(codigo: string, status: number, reason?: string, detalhes = {}) {
  return new ApiError('Recusado.', status, undefined, reason, { codigo, detalhes })
}

describe('EmitirNotaGaveta', () => {
  it('a prévia: CPF mascarado, valores, texto e avisos; não grava nada', async () => {
    const w = await gaveta()

    expect(fiscal.previaDaNota).toHaveBeenCalledWith({ comandaId: 'c88' }, { parceiroId: 'p1' })
    expect(w.find('[data-documento]').text()).toBe('***.966.995-**')
    expect(texto(w.find('[data-valores]'))).toContain('ISS (2,00%)')
    expect(w.find('[data-discriminacao]').text()).toContain('Conta nº 88.')
    expect(w.findAll('[data-aviso]').map((a) => a.attributes('data-aviso'))).toEqual([
      'TEM_PRODUTO',
      'HOMOLOGACAO',
    ])
    expect(fiscal.emitirNota).not.toHaveBeenCalled()
    expect(w.find('[data-emitir]').attributes('disabled')).toBeUndefined()
  })

  it('sem o token, avisa, leva à configuração e "Emitir" fica desligado', async () => {
    fiscal.previaDaNota.mockResolvedValue(previa({ avisos: ['HOMOLOGACAO', 'SEM_CREDENCIAL'] }))
    const w = await gaveta()

    expect(w.find('[data-aviso="SEM_CREDENCIAL"]').text()).toContain('Falta o token do emissor')
    expect(w.find('[data-ir-configuracao]').exists()).toBe(true)
    expect(w.find('[data-emitir]').attributes('disabled')).toBeDefined()
  })

  it('emitir manda a chave, mostra "Emitindo..." e consulta até autorizar', async () => {
    vi.useFakeTimers()
    fiscal.emitirNota.mockResolvedValue(nota())
    fiscal.obterNota.mockResolvedValue(nota({ status: 'AUTORIZADA', numero: '1007' }))
    const w = await gaveta()
    await w.find('form').trigger('submit')
    await flushPromises()

    const [corpo, chave] = fiscal.emitirNota.mock.calls[0]!
    expect(corpo).toEqual({ comandaId: 'c88' })
    expect(chave).toMatch(/^[0-9a-f-]{36}$/)
    expect(w.find('[data-situacao]').text()).toBe('Emitindo...')
    expect(w.emitted('mudou')).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(10_000)
    await flushPromises()
    expect(fiscal.obterNota).toHaveBeenCalledWith('n1', { parceiroId: 'p1' })
    expect(w.find('[data-situacao]').text()).toBe('Nota nº 1007 autorizada')
    expect(w.emitted('mudou')).toHaveLength(2)
  })

  it('o emissor fora do ar: a nota vai para a fila, sem pedir para tentar de novo', async () => {
    fiscal.emitirNota.mockResolvedValue(nota({ emContingencia: true }))
    const w = await gaveta()
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(texto(w.find('[data-resultado]'))).toContain(
      'A nota está na fila e sai sozinha quando ele voltar.',
    )
    expect(w.find('[data-emitir]').exists()).toBe(false)
    expect(fiscal.obterNota).not.toHaveBeenCalled()
  })

  it('rejeitada: mostra o motivo do emissor', async () => {
    fiscal.emitirNota.mockResolvedValue(
      nota({ status: 'REJEITADA', mensagemDoProvedor: 'E160: inscrição municipal inválida' }),
    )
    const w = await gaveta()
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(w.find('[data-situacao]').text()).toBe('A nota foi rejeitada')
    expect(w.find('[data-mensagem]').text()).toBe('E160: inscrição municipal inválida')
  })

  it('a conta que já tem nota leva até ela', async () => {
    fiscal.emitirNota.mockRejectedValue(
      erroDaApi('NOTA_FISCAL_JA_EMITIDA', 409, undefined, { notaFiscalId: 'n1' }),
    )
    const w = await gaveta()
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(w.find('[data-erro-nota]').text()).toContain('Esta conta já tem uma nota fiscal.')
    await w.find('[data-ver-nota]').trigger('click')
    const fechou = w.emitted('update:visible') ?? []
    expect(fechou[fechou.length - 1]).toEqual([false])
    expect(w.emitted('mudou')).toHaveLength(1)
  })

  it('sem cliente: oferece a empresa; mexer pede "Atualizar a prévia" e a prévia sai no CNPJ', async () => {
    fiscal.previaDaNota.mockRejectedValueOnce(
      erroDaApi('NOTA_FISCAL_SEM_TOMADOR', 409, 'SEM_CLIENTE', { faltam: ['cliente'] }),
    )
    const w = await gaveta()

    expect(w.find('[data-erro-nota]').text()).toContain('use o CNPJ de uma empresa')
    expect((w.find('#en-empresa').element as HTMLInputElement).checked).toBe(true)

    await w.find('[data-atualizar-previa]').trigger('click')
    expect(texto(w)).toContain('Confira o CNPJ (14 caracteres), a razão social e o e-mail.')
    expect(fiscal.previaDaNota).toHaveBeenCalledTimes(1)

    await w.find('#en-cnpj').setValue('11.444.777/0001-61')
    await w.find('#en-razao').setValue('Empresa Teste QA Ltda')
    fiscal.previaDaNota.mockResolvedValueOnce(
      previa({
        tomador: {
          nome: 'Empresa Teste QA Ltda',
          documento: '11444777000161',
          tipoDocumento: 'CNPJ',
          email: null,
          comEndereco: false,
        },
      }),
    )
    await w.find('[data-atualizar-previa]').trigger('click')
    await flushPromises()

    expect(fiscal.previaDaNota).toHaveBeenLastCalledWith(
      {
        comandaId: 'c88',
        tomadorEmpresa: { cnpj: '11444777000161', razaoSocial: 'Empresa Teste QA Ltda' },
      },
      { parceiroId: 'p1' },
    )
    expect(texto(w.find('[data-tomador]'))).toContain('Empresa Teste QA Ltda')
    expect(w.find('[data-atualizar-previa]').exists()).toBe(false)

    await w.find('#en-adicional').setValue('Paciente: Thor')
    expect(w.find('[data-atualizar-previa]').exists()).toBe(true)
    expect(w.find('[data-emitir]').attributes('disabled')).toBeDefined()
  })

  it.each([
    ['NOTA_FISCAL_TOMADOR_ANONIMIZADO', undefined, 'foram apagados a pedido dele'],
    ['NOTA_FISCAL_NAO_EMITIVEL', 'SEM_SERVICO', 'só tem produtos'],
    ['NOTA_FISCAL_SEM_TOMADOR', 'SEM_DOCUMENTO', 'Cadastre o CPF do cliente'],
    ['FISCAL_CNPJ_ALFANUMERICO_NAO_SUPORTADO', 'TOMADOR', 'CNPJ com letras'],
  ])('%s (%s) diz o que fazer', async (codigo, reason, frase) => {
    fiscal.previaDaNota.mockRejectedValueOnce(erroDaApi(codigo, 409, reason))
    const w = await gaveta()

    expect(w.find('[data-erro-nota]').text()).toContain(frase)
  })

  it('configuração incompleta leva à configuração fiscal', async () => {
    fiscal.previaDaNota.mockRejectedValueOnce(
      erroDaApi('FISCAL_NAO_CONFIGURADO', 409, undefined, { faltam: ['itemListaServico'] }),
    )
    const w = await gaveta()

    expect(w.find('[data-erro-nota]').text()).toContain('A configuração fiscal está incompleta.')
    expect(w.find('[data-erro-nota] [data-ir-configuracao]').exists()).toBe(true)
  })
})

async function caixa() {
  const wrapper = mount(NotaFiscalDaConta, {
    props: { conta: CONTA },
    global: { ...global, stubs: { ...global.stubs, EmitirNotaGaveta: true } },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

describe('NotaFiscalDaConta', () => {
  it('sem nota: o convite para emitir', async () => {
    fiscal.listarNotasDaConta.mockResolvedValue({ itens: [], proximoCursor: null })
    const w = await caixa()

    expect(fiscal.listarNotasDaConta).toHaveBeenCalledWith('c88', { parceiroId: 'p1' })
    expect(texto(w)).toContain('Esta conta ainda não tem nota fiscal.')
    expect(w.find('[data-emitir-nota]').exists()).toBe(true)
  })

  it('com nota autorizada: o número e a situação, sem "Emitir"', async () => {
    fiscal.listarNotasDaConta.mockResolvedValue({
      itens: [
        nota({ status: 'AUTORIZADA', numero: '1007', emitidaEm: '2026-12-03T13:32:00.000Z' }),
      ],
      proximoCursor: null,
    })
    const w = await caixa()

    expect(texto(w.find('[data-nota]'))).toContain('Nota nº 1007 Autorizada')
    expect(texto(w.find('[data-nota]'))).toContain('Emitida em 03/12 às 10:32')
    expect(w.find('[data-emitir-nota]').exists()).toBe(false)
  })

  it('a última rejeitada mostra o motivo e deixa emitir de novo', async () => {
    fiscal.listarNotasDaConta.mockResolvedValue({
      itens: [nota({ status: 'REJEITADA', mensagemDoProvedor: 'E160: inscrição inválida' })],
      proximoCursor: null,
    })
    const w = await caixa()

    expect(w.find('[data-nota]').attributes('data-status')).toBe('REJEITADA')
    expect(texto(w.find('[data-nota]'))).toContain('E160: inscrição inválida')
    expect(w.find('[data-emitir-nota]').exists()).toBe(true)
  })
})
