/**
 * Notas fiscais › Configuração (PJ-DHUX1V): o checklist diz o que falta ("Falta: configuração",
 * "Falta: token do emissor") e some quando está pronta; o CNPJ com letras mostra a faixa; "emitir ao
 * fechar" regrava a configuração e mostra desde quando. O token: o campo sempre volta vazio, o
 * recusado avisa e não some sozinho, o `INDISPONIVEL` mostra a faixa com "Testar de novo". A gaveta
 * em passos manda o CNPJ só com letras e números e o código do IBGE; o erro volta ao passo do campo.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import ToastService from 'primevue/toastservice'
import ToggleSwitch from 'primevue/toggleswitch'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type {
  ConfiguracaoFiscal,
  CredencialFiscal,
} from '@/service/parceiro/financeiro-fiscal-service'

import ConfiguracaoFiscalTela from '../ConfiguracaoFiscal.vue'
import DadosFiscaisGaveta from '../DadosFiscaisGaveta.vue'
import { corpoDaConfiguracao, oQueFalta } from '../fiscal'
import TokenDoEmissor from '../TokenDoEmissor.vue'

type Fiscal = typeof import('@/service/parceiro/financeiro-fiscal-service')
type Municipios = typeof import('@/service/brasil/municipios-service')

const fiscal = vi.hoisted(() => ({
  obterConfiguracaoFiscal: vi.fn<Fiscal['obterConfiguracaoFiscal']>(),
  salvarConfiguracaoFiscal: vi.fn<Fiscal['salvarConfiguracaoFiscal']>(),
  salvarCredencialFiscal: vi.fn<Fiscal['salvarCredencialFiscal']>(),
  testarCredencialFiscal: vi.fn<Fiscal['testarCredencialFiscal']>(),
  removerCredencialFiscal: vi.fn<Fiscal['removerCredencialFiscal']>(),
}))
const municipios = vi.hoisted(() => ({
  listarMunicipios: vi.fn<Municipios['listarMunicipios']>(),
}))

vi.mock('@/service/parceiro/financeiro-fiscal-service', async (importOriginal) => ({
  ...(await importOriginal<Fiscal>()),
  ...fiscal,
}))
vi.mock('@/service/brasil/municipios-service', async (importOriginal) => ({
  ...(await importOriginal<Municipios>()),
  ...municipios,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }), store: {} }),
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})

i18n.global.locale.value = 'pt'

const VAZIA: ConfiguracaoFiscal = {
  salva: false,
  pronta: false,
  faltam: ['configuracao'],
  avisos: [],
  cnpj: null,
  razaoSocial: null,
  nomeFantasia: null,
  inscricaoMunicipal: null,
  inscricaoEstadual: null,
  regime: null,
  codigoMunicipioIbge: null,
  uf: null,
  itemListaServico: null,
  codigoServicoMunicipal: null,
  cnae: null,
  aliquotaIssBp: null,
  issRetido: false,
  serieRps: null,
  proximoNumeroRps: null,
  ambiente: 'HOMOLOGACAO',
  provedor: null,
  emitirAoFechar: false,
  emitirAoFecharDesde: null,
  textoPadraoDiscriminacao: null,
  atualizadoEm: null,
  credencial: null,
}

function salva(extra: Partial<ConfiguracaoFiscal> = {}): ConfiguracaoFiscal {
  return {
    ...VAZIA,
    salva: true,
    faltam: ['credencial'],
    cnpj: '11222333000181',
    razaoSocial: 'Clínica e Hotel Demo Ltda',
    inscricaoMunicipal: '1234567',
    regime: 'SIMPLES_NACIONAL',
    codigoMunicipioIbge: '5002704',
    uf: 'MS',
    itemListaServico: '05.01',
    aliquotaIssBp: 200,
    serieRps: '1',
    proximoNumeroRps: 7,
    provedor: 'FOCUS_NFE',
    atualizadoEm: '2026-12-03T07:00:00.000Z',
    ...extra,
  }
}

const CREDENCIAL: CredencialFiscal = {
  provedor: 'FOCUS_NFE',
  finalDoToken: 'ab12',
  criadaEm: '2026-12-03T13:00:00.000Z',
  legivel: true,
}

const global = {
  plugins: [i18n, PrimeVue, ToastService],
  stubs: {
    CadastroGaveta: {
      props: ['titulo'],
      template: '<div><h2>{{ titulo }}</h2><slot /><slot name="pe" /></div>',
    },
    ConfirmActionDialog: true,
  },
}

const montados: VueWrapper[] = []
const texto = (w: { text: () => string }) => w.text().replace(/\s+/g, ' ')

beforeEach(() => {
  municipios.listarMunicipios.mockResolvedValue([
    { codigo: '5002704', nome: 'Campo Grande', uf: 'MS' },
    { codigo: '5003702', nome: 'Dourados', uf: 'MS' },
  ])
})

afterEach(() => {
  montados.splice(0).forEach((w) => w.unmount())
  vi.clearAllMocks()
})

describe('fiscal.ts', () => {
  it('o corpo para regravar sai do que está salvo, sem o próximo número', () => {
    expect(corpoDaConfiguracao(VAZIA)).toBeNull()
    const corpo = corpoDaConfiguracao(salva(), { emitirAoFechar: true })
    expect(corpo).toMatchObject({
      cnpj: '11222333000181',
      codigoMunicipioIbge: '5002704',
      aliquotaIssBp: 200,
      provedor: 'FOCUS_NFE',
      emitirAoFechar: true,
    })
    expect(corpo).not.toHaveProperty('proximoNumeroRps')
  })

  it('o que falta vem na ordem do checklist', () => {
    expect(oQueFalta(['credencial', 'outro', 'itemListaServico'])).toEqual([
      'itemListaServico',
      'credencial',
      'outro',
    ])
  })
})

async function tela(configuracao: ConfiguracaoFiscal) {
  fiscal.obterConfiguracaoFiscal.mockResolvedValue(configuracao)
  const wrapper = mount(ConfiguracaoFiscalTela, {
    global: {
      ...global,
      stubs: {
        ...global.stubs,
        UiPagina: { props: ['carregando', 'erro', 'resumo'], template: '<div><slot /></div>' },
        DadosFiscaisGaveta: true,
        TokenDoEmissor: true,
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

describe('ConfiguracaoFiscal (a tela)', () => {
  it('sem nada salvo: "Falta: configuração" e o convite para preencher', async () => {
    const w = await tela(VAZIA)

    expect(w.find('[data-falta]').text()).toBe('Falta: configuração')
    expect(texto(w.find('[data-checklist]'))).toContain('Preencha os dados fiscais')
    expect(w.find('[data-preencher]').exists()).toBe(true)
    expect(w.findComponent(ToggleSwitch).props('disabled')).toBe(true)
  })

  it('salva sem token: "Falta: token do emissor" e o resumo dos dados com o nome do município', async () => {
    const w = await tela(salva())

    expect(w.find('[data-falta]').text()).toBe('Falta: token do emissor')
    const clinica = texto(w.find('[data-parte="clinica"]'))
    expect(clinica).toContain('11.222.333/0001-81')
    expect(clinica).toContain('Campo Grande (MS)')
    expect(texto(w.find('[data-parte="servico"]'))).toContain('05.01 · Medicina veterinária')
    expect(texto(w.find('[data-parte="numeracao"]'))).toContain('Homologação')
  })

  it('pronta: só a linha "Pronta para emitir notas", sem os passos', async () => {
    const w = await tela(salva({ faltam: [], pronta: true, credencial: CREDENCIAL }))

    expect(texto(w.find('[data-checklist]'))).toContain('Pronta para emitir notas')
    expect(w.find('[data-checklist]').attributes('data-pronta')).toBeDefined()
    expect(w.find('.ui-passos').exists()).toBe(false)
  })

  it('CNPJ com letras: a faixa do aviso', async () => {
    const w = await tela(
      salva({ cnpj: '12ABC34501DE35', avisos: ['CNPJ_ALFANUMERICO_NAO_SUPORTADO'] }),
    )

    expect(w.find('[data-aviso-cnpj]').text()).toContain(
      'O emissor ainda não aceita CNPJ com letras',
    )
  })

  it('"emitir ao fechar" regrava a configuração e mostra desde quando', async () => {
    const w = await tela(salva())
    fiscal.salvarConfiguracaoFiscal.mockResolvedValue(
      salva({ emitirAoFechar: true, emitirAoFecharDesde: '2026-12-03T13:32:00.000Z' }),
    )

    w.findComponent(ToggleSwitch).vm.$emit('update:modelValue', true)
    await flushPromises()

    expect(fiscal.salvarConfiguracaoFiscal).toHaveBeenCalledWith(
      expect.objectContaining({ emitirAoFechar: true, cnpj: '11222333000181' }),
      { parceiroId: 'p1' },
    )
    expect(fiscal.salvarConfiguracaoFiscal.mock.calls[0]![0]).not.toHaveProperty('proximoNumeroRps')
    expect(w.find('[data-ligada-desde]').text()).toMatch(
      /^Emissão automática ligada desde 03\/12 às 10:32\./,
    )
  })
})

async function token(configuracao: ConfiguracaoFiscal) {
  const wrapper = mount(TokenDoEmissor, { props: { configuracao }, global })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

function erroDaApi(codigo: string, status: number, detalhes: Record<string, unknown> = {}) {
  return new ApiError('Recusado.', status, undefined, undefined, { codigo, detalhes })
}

describe('TokenDoEmissor', () => {
  it('sem os dados salvos, o campo espera', async () => {
    const w = await token(VAZIA)

    expect(w.find('#cf-token').attributes('disabled')).toBeDefined()
    expect(texto(w)).toContain('Salve os dados fiscais antes de colar o token.')
    expect(w.find('[data-passos-focus]').exists()).toBe(true)
  })

  it('salvar manda o token, limpa o campo e avisa a tela', async () => {
    fiscal.salvarCredencialFiscal.mockResolvedValue({
      resultado: 'OK',
      ambiente: 'HOMOLOGACAO',
      credencial: CREDENCIAL,
    })
    const w = await token(salva())
    await w.find('#cf-token').setValue('token-de-homologacao')
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(fiscal.salvarCredencialFiscal).toHaveBeenCalledWith('token-de-homologacao', {
      parceiroId: 'p1',
    })
    expect((w.find('#cf-token').element as HTMLInputElement).value).toBe('')
    expect(w.emitted('mudou')).toHaveLength(1)
  })

  it('recusado: o aviso fica (mesmo com o campo limpo) e nada muda', async () => {
    fiscal.salvarCredencialFiscal.mockRejectedValue(
      erroDaApi('FISCAL_CREDENCIAL_RECUSADA', 422, { ambiente: 'HOMOLOGACAO' }),
    )
    const w = await token(salva())
    await w.find('#cf-token').setValue('token-errado')
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(w.find('[data-erro-token]').text()).toBe(
      'O emissor recusou o token. Confira se copiou o token de homologação.',
    )
    expect((w.find('#cf-token').element as HTMLInputElement).value).toBe('')
    expect(w.emitted('mudou')).toBeUndefined()

    await w.find('#cf-token').setValue('o')
    expect(w.find('[data-erro-token]').exists()).toBe(false)
  })

  it('INDISPONIVEL: a faixa amarela com "Testar de novo"', async () => {
    fiscal.salvarCredencialFiscal.mockResolvedValue({
      resultado: 'INDISPONIVEL',
      ambiente: 'HOMOLOGACAO',
      credencial: CREDENCIAL,
    })
    fiscal.testarCredencialFiscal.mockResolvedValue({
      resultado: 'OK',
      ambiente: 'HOMOLOGACAO',
      credencial: CREDENCIAL,
    })
    const w = await token(salva({ credencial: CREDENCIAL }))
    await w.find('#cf-token').setValue('token')
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(w.find('[data-indisponivel]').text()).toContain(
      'O emissor de notas não respondeu agora. O token foi salvo sem conferência.',
    )
    expect(w.find('[data-testar]').exists()).toBe(false)
    await w.find('[data-testar-de-novo]').trigger('click')
    await flushPromises()
    expect(fiscal.testarCredencialFiscal).toHaveBeenCalledWith({ parceiroId: 'p1' })
    expect(w.find('[data-indisponivel]').exists()).toBe(false)
  })

  it('o token salvo aparece só pelo final e a data', async () => {
    const w = await token(salva({ credencial: CREDENCIAL, faltam: [], pronta: true }))

    expect(w.find('[data-final]').text()).toBe('Token terminado em ab12, salvo em 03/12 às 10:00')
    expect(w.find('[data-passos-focus]').exists()).toBe(false)
    await w.find('[data-ajuda]').trigger('click')
    expect(w.findAll('[data-passos-focus] li')).toHaveLength(4)
  })
})

async function gaveta(configuracao: ConfiguracaoFiscal | null, passoInicial = 0) {
  const wrapper = mount(DadosFiscaisGaveta, {
    props: { visible: false, configuracao, passoInicial },
    global,
  })
  montados.push(wrapper)
  await wrapper.setProps({ visible: true })
  await flushPromises()
  return wrapper
}

function campo(w: VueWrapper, id: string) {
  return w.findAllComponents(InputText).find((c) => c.attributes('id') === id)!
}
function numero(w: VueWrapper, id: string) {
  return w.findAllComponents(InputNumber).find((c) => c.props('inputId') === id)!
}
function escolha(w: VueWrapper, id: string) {
  return w.findAllComponents(Select).find((c) => c.props('inputId') === id)!
}
async function avancar(w: VueWrapper) {
  await w.find('form').trigger('submit')
  await flushPromises()
}

describe('DadosFiscaisGaveta', () => {
  it('três passos; manda o CNPJ sem pontuação, o código do IBGE e o ISS em pontos-base', async () => {
    fiscal.salvarConfiguracaoFiscal.mockResolvedValue(salva())
    const w = await gaveta(VAZIA)

    await campo(w, 'df-cnpj').setValue('11.222.333/0001-81')
    await campo(w, 'df-razao').setValue('Clínica e Hotel Demo Ltda')
    await campo(w, 'df-im').setValue('1234567')
    escolha(w, 'df-regime').vm.$emit('update:modelValue', 'SIMPLES_NACIONAL')
    escolha(w, 'df-uf').vm.$emit('update:modelValue', 'MS')
    await flushPromises()
    expect(municipios.listarMunicipios).toHaveBeenCalledWith('MS')
    w.findComponent({ name: 'AutoComplete' }).vm.$emit('update:modelValue', {
      codigo: '5002704',
      nome: 'Campo Grande',
      uf: 'MS',
    })
    await flushPromises()
    expect(w.find('[data-codigo-ibge]').text()).toBe('Código IBGE 5002704')
    await avancar(w)

    escolha(w, 'df-item').vm.$emit('update:modelValue', '05.01')
    numero(w, 'df-aliquota').vm.$emit('update:modelValue', 2)
    await avancar(w)
    await avancar(w)

    expect(fiscal.salvarConfiguracaoFiscal).toHaveBeenCalledWith(
      expect.objectContaining({
        cnpj: '11222333000181',
        razaoSocial: 'Clínica e Hotel Demo Ltda',
        inscricaoMunicipal: '1234567',
        regime: 'SIMPLES_NACIONAL',
        codigoMunicipioIbge: '5002704',
        uf: 'MS',
        itemListaServico: '05.01',
        aliquotaIssBp: 200,
        serieRps: '1',
        proximoNumeroRps: 1,
        ambiente: 'HOMOLOGACAO',
        provedor: 'FOCUS_NFE',
        emitirAoFechar: false,
      }),
      { parceiroId: 'p1' },
    )
    expect(w.emitted('salva')).toHaveLength(1)
  })

  it('o passo não anda com campo faltando nem com o CNPJ que não confere', async () => {
    const w = await gaveta(VAZIA)
    await campo(w, 'df-cnpj').setValue('11.222.333/0001-80')
    await avancar(w)

    expect(w.find('[aria-current="step"]').text()).toContain('A clínica')
    expect(texto(w)).toContain('Este CNPJ não confere. Confira os 14 caracteres.')
    expect(texto(w)).toContain('Escolha a UF e a cidade da clínica.')
  })

  it('CNPJ_DIFERENTE_DO_CADASTRO volta ao primeiro passo, no campo do CNPJ', async () => {
    fiscal.salvarConfiguracaoFiscal.mockRejectedValue(
      new ApiError('Outro CNPJ.', 400, undefined, 'CNPJ_DIFERENTE_DO_CADASTRO', {
        codigo: 'FISCAL_CONFIGURACAO_INVALIDA',
        detalhes: { campo: 'cnpj' },
      }),
    )
    const w = await gaveta(salva(), 2)
    await avancar(w)

    expect(w.find('[aria-current="step"]').text()).toContain('A clínica')
    expect(w.find('[data-erro-cnpj]').text()).toBe('Use o CNPJ do cadastro da clínica (Perfil).')
  })

  it('na edição, o próximo número só vai se mudou; NUMERO_PARA_TRAS fica no passo da numeração', async () => {
    fiscal.salvarConfiguracaoFiscal.mockResolvedValueOnce(salva())
    let w = await gaveta(salva(), 2)
    await avancar(w)
    expect(fiscal.salvarConfiguracaoFiscal.mock.calls[0]![0]).not.toHaveProperty('proximoNumeroRps')

    fiscal.salvarConfiguracaoFiscal.mockRejectedValueOnce(
      new ApiError('Para trás.', 400, undefined, 'NUMERO_PARA_TRAS', {
        codigo: 'FISCAL_CONFIGURACAO_INVALIDA',
        detalhes: { atual: 7 },
      }),
    )
    w = await gaveta(salva(), 2)
    numero(w, 'df-numero').vm.$emit('update:modelValue', 3)
    await avancar(w)

    expect(fiscal.salvarConfiguracaoFiscal.mock.calls[1]![0]).toMatchObject({
      proximoNumeroRps: 3,
    })
    expect(w.find('[data-erro-numeracao]').text()).toBe('O próximo número não volta: o atual é 7.')
  })

  it('trocar o ambiente com token salvo avisa que o token é outro', async () => {
    const w = await gaveta(salva({ credencial: CREDENCIAL }), 2)
    expect(w.find('[data-trocou-ambiente]').exists()).toBe(false)

    w.findComponent({ name: 'SelectButton' }).vm.$emit('update:modelValue', 'PRODUCAO')
    await flushPromises()
    expect(w.find('[data-trocou-ambiente]').text()).toContain(
      'Trocar o ambiente pede o token do novo ambiente',
    )
  })

  it('sem o serviço do IBGE, o código se escreve à mão', async () => {
    municipios.listarMunicipios.mockRejectedValue(new Error('rede'))
    const w = await gaveta(salva())

    expect(texto(w)).toContain('Não deu para buscar as cidades agora.')
    expect((w.find('#df-codigo').element as HTMLInputElement).value).toBe('5002704')
  })
})
