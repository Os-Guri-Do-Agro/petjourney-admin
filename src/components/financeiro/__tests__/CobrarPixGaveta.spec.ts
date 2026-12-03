/**
 * Cobrar por Pix (PJ-PHFQ98): "no balcão agora" pede 30 minutos sem aviso; "de casa", 24 horas com
 * o aviso; o QR vira imagem (data URL), com o valor, o recebedor, a validade, "Copiar código" e o
 * txid; gerar de novo mostra que o anterior caiu; na parcela o valor não se escolhe e os encargos
 * aparecem; sem chave, a recepção vê a quem pedir; mais do que falta oferece cobrar o saldo.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { CobrancaPixGerada } from '@/service/parceiro/financeiro-pix-service'
import type { ContaDoCliente, ParcelaAReceber } from '@/service/parceiro/financeiro-service'

import CobrarPixGaveta from '../CobrarPixGaveta.vue'

type Pix = typeof import('@/service/parceiro/financeiro-pix-service')
type Nucleo = typeof import('@/service/parceiro/financeiro-service')

const pix = vi.hoisted(() => ({
  gerarCobrancaPix: vi.fn<Pix['gerarCobrancaPix']>(),
  confirmarCobrancaPix: vi.fn<Pix['confirmarCobrancaPix']>(),
  cancelarCobrancaPix: vi.fn<Pix['cancelarCobrancaPix']>(),
  obterCobrancaPix: vi.fn<Pix['obterCobrancaPix']>(),
}))
const nucleo = vi.hoisted(() => ({
  listarChavesPixAtivas: vi.fn<Nucleo['listarChavesPixAtivas']>(),
}))
const dono = vi.hoisted(() => ({ isDono: false }))

vi.mock('@/service/parceiro/financeiro-pix-service', async (importOriginal) => ({
  ...(await importOriginal<Pix>()),
  ...pix,
}))
vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Nucleo>()),
  ...nucleo,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }), store: dono }),
}))
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  RouterLink: { props: ['to'], template: '<a :data-para="to"><slot /></a>' },
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})

i18n.global.locale.value = 'pt'

const CHAVE = {
  id: 'ck1',
  tipo: 'EMAIL',
  chaveMascarada: 'pix@clinica.com',
  nomeRecebedor: 'CLINICA DEMO',
  padrao: true,
} as const

function gerada(extra: Partial<CobrancaPixGerada> = {}): CobrancaPixGerada {
  return {
    id: 'cp1',
    status: 'PENDENTE',
    comandaId: 'c1',
    comandaNumero: 59,
    parcelaAReceberId: null,
    parcela: null,
    valorCentavos: 15000,
    jurosCentavos: 0,
    multaCentavos: 0,
    txid: 'ZWDOEI2E6ZV47B64G1ON5JD5B',
    copiaECola: '00020126550014br.gov.bcb.pix',
    qrSvg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    chave: CHAVE,
    expiraEm: new Date(Date.now() + 30 * 60_000).toISOString(),
    criadoEm: new Date().toISOString(),
    confirmadaEm: null,
    canceladaEm: null,
    recebimentoId: null,
    comprovantes: 0,
    avisoNoApp: false,
    substituidas: 0,
    ...extra,
  } as CobrancaPixGerada
}

const CONTA = { id: 'c1', numero: 59 } as ContaDoCliente

const GavetaFalsa = {
  props: ['visible', 'titulo', 'icone', 'largura'],
  template:
    '<div v-if="visible"><h2>{{ titulo }}</h2><slot /><footer><slot name="pe" /></footer></div>',
}

const montados: VueWrapper[] = []

async function abrir(props: Record<string, unknown> = { conta: CONTA, aReceber: 15000 }) {
  const wrapper = mount(CobrarPixGaveta, {
    props: { visible: true, ...props },
    global: {
      plugins: [i18n, PrimeVue, ToastService],
      stubs: {
        CadastroGaveta: GavetaFalsa,
        RouterLink: { template: '<a><slot /></a>' },
        ComprovantesDoPix: true,
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()

  return wrapper
}

function botao(wrapper: VueWrapper, seletor: string) {
  return wrapper.find(seletor)
}

beforeEach(() => {
  vi.clearAllMocks()
  dono.isDono = false
  nucleo.listarChavesPixAtivas.mockResolvedValue({ itens: [CHAVE] })
  pix.gerarCobrancaPix.mockResolvedValue(gerada())
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
})

describe('Cobrar por Pix', () => {
  it('no balcão: 30 minutos, sem aviso; mostra o QR, o valor, o recebedor e o txid', async () => {
    const wrapper = await abrir()

    expect(wrapper.find('h2').text()).toBe('Pix da conta nº 59')
    await botao(wrapper, '[data-gerar-pix]').trigger('click')
    await flushPromises()

    expect(pix.gerarCobrancaPix).toHaveBeenCalledWith(
      { comandaId: 'c1', valorCentavos: 15000, validadeMinutos: 30, avisarNoApp: false },
      { parceiroId: 'p1' },
    )
    expect(wrapper.find('[data-qr]').attributes('src')).toMatch(/^data:image\/svg\+xml/)
    expect(wrapper.find('[data-valor]').text()).toMatch(/R\$\s150,00/)
    expect(wrapper.find('[data-recebedor]').text()).toContain('pix@clinica.com')
    expect(wrapper.find('[data-validade]').text()).toMatch(/Vale por \d\d:\d\d/)
    expect(wrapper.find('[data-txid]').text()).toContain('ZWDOEI2E6ZV47B64G1ON5JD5B')
    expect(wrapper.find('[data-copiar-codigo]').exists()).toBe(true)
  })

  it('de casa: 24 horas com o aviso, e a tela diz quando o cliente foi avisado', async () => {
    pix.gerarCobrancaPix.mockResolvedValue(gerada({ avisoNoApp: true }))
    const wrapper = await abrir()

    const deCasa = wrapper.findAll('.p-togglebutton').find((b) => b.text().includes('De casa'))!
    await deCasa.trigger('click')
    await botao(wrapper, '[data-gerar-pix]').trigger('click')
    await flushPromises()

    expect(pix.gerarCobrancaPix.mock.calls[0]![0]).toMatchObject({
      validadeMinutos: 1440,
      avisarNoApp: true,
    })
    expect(wrapper.find('[data-aviso-app]').text()).toBe('O cliente recebeu um aviso no app.')
  })

  it('gerar de novo mostra que o QR anterior foi cancelado', async () => {
    pix.gerarCobrancaPix
      .mockResolvedValueOnce(gerada())
      .mockResolvedValueOnce(gerada({ id: 'cp2', substituidas: 1 }))
    const wrapper = await abrir()

    await botao(wrapper, '[data-gerar-pix]').trigger('click')
    await flushPromises()
    await botao(wrapper, '[data-gerar-de-novo]').trigger('click')
    await botao(wrapper, '[data-gerar-pix]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-substituidas]').text()).toBe(
      'O QR anterior desta cobrança foi cancelado.',
    )
  })

  it('na parcela o valor não se escolhe e os encargos aparecem', async () => {
    const parcela = {
      id: 'pa1',
      numero: 2,
      deTotal: 3,
      restanteCentavos: 10000,
      jurosSugeridosCentavos: 150,
      multaSugeridaCentavos: 200,
    } as ParcelaAReceber
    pix.gerarCobrancaPix.mockResolvedValue(
      gerada({
        parcelaAReceberId: 'pa1',
        valorCentavos: 10350,
        jurosCentavos: 150,
        multaCentavos: 200,
      }),
    )
    const wrapper = await abrir({ parcela })

    expect(wrapper.find('#cpx-valor').exists()).toBe(false)
    expect(wrapper.find('[data-valor-parcela]').text()).toMatch(/R\$\s103,50/)
    expect(wrapper.find('[data-valor-parcela]').text()).toMatch(/Inclui R\$\s3,50 de juros e multa/)

    await botao(wrapper, '[data-gerar-pix]').trigger('click')
    await flushPromises()

    expect(pix.gerarCobrancaPix.mock.calls[0]![0]).toEqual({
      parcelaAReceberId: 'pa1',
      validadeMinutos: 30,
      avisarNoApp: false,
    })
    expect(wrapper.find('[data-encargos]').text()).toMatch(/Inclui R\$\s3,50 de juros e multa/)
  })

  it('sem chave, a recepção vê a quem pedir e não gera', async () => {
    nucleo.listarChavesPixAtivas.mockResolvedValue({ itens: [] })
    const wrapper = await abrir()

    expect(wrapper.find('[data-sem-chave]').text()).toContain(
      'Peça a quem cuida do financeiro para cadastrar a chave Pix.',
    )
    expect(wrapper.find('[data-gerar-pix]').exists()).toBe(false)
  })

  it('mais do que falta: a frase da API e "Cobrar" o saldo', async () => {
    pix.gerarCobrancaPix.mockRejectedValue(
      new ApiError('O valor é maior do que falta pagar.', 409, undefined, undefined, {
        codigo: 'RECEBIMENTO_ACIMA_DO_SALDO',
        detalhes: { saldoCentavos: 15000 },
      }),
    )
    const wrapper = await abrir()

    await botao(wrapper, '[data-gerar-pix]').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('O valor é maior do que falta pagar.')
    expect(wrapper.findAll('button').some((b) => /Cobrar R\$\s150,00/.test(b.text()))).toBe(true)
  })
})

describe('confirmar e cancelar (PJ-M7ZAML)', () => {
  async function comQr() {
    const wrapper = await abrir()
    await wrapper.find('[data-gerar-pix]').trigger('click')
    await flushPromises()
    return wrapper
  }

  it('"Já caiu, confirmar" registra uma vez, avisa a conta e oferece os recibos', async () => {
    pix.confirmarCobrancaPix.mockResolvedValue({
      ...gerada({ status: 'CONFIRMADA', recebimentoId: 'r1' }),
      repetido: false,
    } as never)
    const wrapper = await comQr()

    const confirmar = wrapper.find('[data-confirmar-pix]')
    await confirmar.trigger('click')
    await confirmar.trigger('click')
    await flushPromises()

    expect(pix.confirmarCobrancaPix).toHaveBeenCalledTimes(1)
    expect(pix.confirmarCobrancaPix).toHaveBeenCalledWith('cp1', {}, { parceiroId: 'p1' })
    expect(wrapper.find('[data-confirmada]').text()).toContain('Pix confirmado')
    expect(wrapper.emitted('confirmada')).toHaveLength(1)
    expect(wrapper.find('[data-recibo-pix]').exists()).toBe(true)

    await wrapper.find('[data-mandar-recibo-pix]').trigger('click')
    expect(wrapper.emitted('mandar-recibo')?.[0]?.[0]).toEqual({
      id: 'r1',
      forma: 'PIX',
      valorCentavos: 15000,
      comandaId: 'c1',
    })
    const visivel = wrapper.emitted('update:visible') ?? []
    expect(visivel[visivel.length - 1]).toEqual([false])
  })

  it('vencida: a frase da API e a orientação de registrar como Pix comum', async () => {
    pix.confirmarCobrancaPix.mockRejectedValue(
      new ApiError(
        'Esta cobrança Pix já foi confirmada, cancelada ou expirou.',
        409,
        undefined,
        undefined,
        {
          codigo: 'PIX_COBRANCA_NAO_PENDENTE',
          detalhes: { status: 'EXPIRADA' },
        },
      ),
    )
    const wrapper = await comQr()

    await wrapper.find('[data-confirmar-pix]').trigger('click')
    await flushPromises()

    const erro = wrapper.find('[data-erro-qr]').text()
    expect(erro).toContain('Esta cobrança Pix já foi confirmada, cancelada ou expirou.')
    expect(erro).toContain('registre como pagamento Pix em "Receber"')
  })

  it('"Cancelar cobrança" tira o QR do ar', async () => {
    pix.cancelarCobrancaPix.mockResolvedValue({ ...gerada({ status: 'CANCELADA' }) } as never)
    const wrapper = await comQr()

    await wrapper.find('[data-cancelar-cobranca]').trigger('click')
    await flushPromises()

    expect(pix.cancelarCobrancaPix).toHaveBeenCalledWith('cp1', { parceiroId: 'p1' })
    expect(wrapper.find('[data-cancelada]').text()).toContain('Cobrança cancelada')
    expect(wrapper.find('[data-qr]').exists()).toBe(false)
  })
})

describe('a cobrança que já existe (PJ-CNIY09)', () => {
  const DAQUI_A_POUCO = new Date(Date.now() + 20 * 60_000).toISOString()
  const HA_POUCO = new Date(Date.now() - 5 * 60_000).toISOString()

  function lida(extra: Partial<CobrancaPixGerada> = {}) {
    const {
      avisoNoApp: _a,
      substituidas: _s,
      ...resto
    } = gerada({ expiraEm: DAQUI_A_POUCO, ...extra })
    return resto
  }

  it('pendente: abre com o QR, "Abrir a conta" e sem "Gerar de novo"', async () => {
    pix.obterCobrancaPix.mockResolvedValue(lida())
    const wrapper = await abrir({ cobrancaId: 'cp1' })

    expect(pix.obterCobrancaPix).toHaveBeenCalledWith('cp1', { parceiroId: 'p1' })
    expect(nucleo.listarChavesPixAtivas).not.toHaveBeenCalled()
    expect(wrapper.find('h2').text()).toBe('Pix da conta nº 59')
    expect(wrapper.find('[data-qr]').exists()).toBe(true)
    expect(wrapper.find('[data-gerar-de-novo]').exists()).toBe(false)
    expect(wrapper.find('[data-abrir-conta]').text()).toContain('Abrir a conta nº 59')
    expect(wrapper.find('[data-abrir-conta]').attributes('data-para')).toBe(
      '/clinica/caixa/conta/c1',
    )
    expect(wrapper.find('[data-confirmar-pix]').exists()).toBe(true)
  })

  it('a pendente que venceu agora abre como vencida, com a orientação', async () => {
    pix.obterCobrancaPix.mockResolvedValue(lida({ expiraEm: HA_POUCO }))
    const wrapper = await abrir({ cobrancaId: 'cp1' })

    const vencida = wrapper.find('[data-vencida]').text()
    expect(vencida).toContain('Cobrança vencida')
    expect(vencida).toContain('O QR venceu em')
    expect(vencida).toContain('registre como pagamento Pix em "Receber"')
    expect(wrapper.find('[data-qr]').exists()).toBe(false)
    expect(wrapper.find('[data-confirmar-pix]').exists()).toBe(false)
  })

  it('confirmada: quando foi, os recibos e, sem a conta (parcela), sem "Mandar recibo"', async () => {
    pix.obterCobrancaPix.mockResolvedValue(
      lida({
        status: 'CONFIRMADA',
        confirmadaEm: '2026-12-03T04:10:00.000Z',
        recebimentoId: 'r1',
        comandaId: null,
        comandaNumero: null,
        parcela: '1/2',
      }),
    )
    const wrapper = await abrir({ cobrancaId: 'cp1' })

    expect(wrapper.find('h2').text()).toBe('Pix da parcela 1 de 2')
    expect(wrapper.find('[data-confirmada-em]').text()).toContain('Confirmado em')
    expect(wrapper.find('[data-recibo-pix]').exists()).toBe(true)
    expect(wrapper.find('[data-mandar-recibo-pix]').exists()).toBe(false)
    expect(wrapper.find('[data-abrir-conta]').exists()).toBe(false)
  })

  it('confirmada de uma conta: "Mandar recibo" leva a conta junto', async () => {
    pix.obterCobrancaPix.mockResolvedValue(
      lida({ status: 'CONFIRMADA', confirmadaEm: '2026-12-03T04:10:00.000Z', recebimentoId: 'r1' }),
    )
    const wrapper = await abrir({ cobrancaId: 'cp1' })

    await wrapper.find('[data-mandar-recibo-pix]').trigger('click')

    expect(wrapper.emitted('mandar-recibo')?.[0]).toEqual([
      { id: 'r1', forma: 'PIX', valorCentavos: 15000, comandaId: 'c1' },
    ])
  })

  it('cancelada: quando foi e sem "Gerar outra"', async () => {
    pix.obterCobrancaPix.mockResolvedValue(
      lida({ status: 'CANCELADA', canceladaEm: '2026-12-03T04:10:00.000Z' }),
    )
    const wrapper = await abrir({ cobrancaId: 'cp1' })

    expect(wrapper.find('[data-cancelada-em]').text()).toContain('Cancelada em')
    expect(wrapper.text()).not.toContain('Gerar outra')
  })

  it('cancelar daqui avisa quem lista', async () => {
    pix.obterCobrancaPix.mockResolvedValue(lida())
    pix.cancelarCobrancaPix.mockResolvedValue({ ...lida({ status: 'CANCELADA' }) })
    const wrapper = await abrir({ cobrancaId: 'cp1' })

    await wrapper.find('[data-cancelar-cobranca]').trigger('click')
    await flushPromises()

    expect(wrapper.emitted('cancelada')).toHaveLength(1)
  })

  it('outra clínica ou que não existe: a frase da API', async () => {
    pix.obterCobrancaPix.mockRejectedValue(
      new ApiError('Registro não encontrado.', 403, undefined, undefined, {
        codigo: 'OWNERSHIP_FORBIDDEN',
      }),
    )
    const wrapper = await abrir({ cobrancaId: 'cpX' })

    expect(wrapper.find('[data-erro-detalhe]').text()).toContain('Registro não encontrado.')
    expect(wrapper.find('h2').text()).toBe('Cobrança Pix')
  })
})
