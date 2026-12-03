/**
 * O quadro "Pix aguardando confirmação" (PJ-CNIY09): pede só as pendentes; some sem nenhuma;
 * mostra as três primeiras com a conta ou a parcela, o valor e até quando vale; a que venceu sai
 * na hora; relê a cada minuto.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import type { CobrancaPix } from '@/service/parceiro/financeiro-pix-service'

import PixAguardando from '../PixAguardando.vue'

type Pix = typeof import('@/service/parceiro/financeiro-pix-service')

const pix = vi.hoisted(() => ({
  listarCobrancasPix: vi.fn<Pix['listarCobrancasPix']>(),
}))

vi.mock('@/service/parceiro/financeiro-pix-service', async (importOriginal) => ({
  ...(await importOriginal<Pix>()),
  ...pix,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }), store: {} }),
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})
vi.mock('vue-router', () => ({
  RouterLink: {
    props: ['to', 'replace'],
    template: '<a :data-para="JSON.stringify(to)"><slot /></a>',
  },
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ replace: vi.fn<(destino: unknown) => void>() }),
}))

i18n.global.locale.value = 'pt'

function cobranca(n: number, extra: Partial<CobrancaPix> = {}): CobrancaPix {
  return {
    id: `cp${n}`,
    status: 'PENDENTE',
    comandaId: `c${n}`,
    comandaNumero: 70 + n,
    parcelaAReceberId: null,
    parcela: null,
    valorCentavos: 5000 * n,
    jurosCentavos: 0,
    multaCentavos: 0,
    txid: 'TXID',
    copiaECola: '000201',
    qrSvg: null,
    chave: {
      id: 'ck1',
      tipo: 'EMAIL',
      chaveMascarada: 'pix@clinica.com',
      nomeRecebedor: 'CLINICA',
      padrao: true,
    },
    expiraEm: new Date(Date.now() + 20 * 60_000).toISOString(),
    criadoEm: new Date().toISOString(),
    confirmadaEm: null,
    canceladaEm: null,
    recebimentoId: null,
    comprovantes: 0,
    ...extra,
  }
}

const montados: VueWrapper[] = []

async function montar() {
  const wrapper = mount(PixAguardando, {
    global: { plugins: [i18n, PrimeVue], stubs: { DetalheDoPix: true } },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
  vi.useRealTimers()
})

describe('Pix aguardando confirmação', () => {
  it('pede só as pendentes e some quando não há nenhuma', async () => {
    pix.listarCobrancasPix.mockResolvedValue({ itens: [], proximoCursor: null })
    const wrapper = await montar()

    expect(pix.listarCobrancasPix).toHaveBeenCalledWith(
      { status: 'PENDENTE', limit: 20 },
      { parceiroId: 'p1' },
    )
    expect(wrapper.find('[data-pix-aguardando]').exists()).toBe(false)
  })

  it('mostra quantas são e as três primeiras, com a conta ou a parcela e o valor', async () => {
    pix.listarCobrancasPix.mockResolvedValue({
      itens: [
        cobranca(1),
        cobranca(2, { comandaId: null, comandaNumero: null, parcela: '1/2', comprovantes: 1 }),
        cobranca(3),
        cobranca(4),
      ],
      proximoCursor: null,
    })
    const wrapper = await montar()

    const quadro = wrapper.find('[data-pix-aguardando]')
    const texto = quadro.text().replace(/\s+/g, ' ')
    expect(texto).toContain('Pix aguardando confirmação')
    expect(quadro.find('[data-quantos]').text()).toBe('4')
    expect(wrapper.findAll('[data-pix-pendente]')).toHaveLength(3)
    expect(texto).toContain('Conta nº 71')
    expect(texto).toMatch(/R\$\s50,00/)
    expect(texto).toContain('Parcela 1 de 2 do crediário')
    expect(texto).toContain('1 comprovante')
    expect(texto).not.toContain('Conta nº 74')

    const para = JSON.parse(wrapper.find('[data-pix-pendente="cp1"] a').attributes('data-para')!)
    expect(para).toEqual({ query: { pix: 'cp1' } })
  })

  it('com mais páginas, a conta diz que há mais', async () => {
    pix.listarCobrancasPix.mockResolvedValue({ itens: [cobranca(1)], proximoCursor: 'c2' })
    const wrapper = await montar()

    expect(wrapper.find('[data-quantos]').text()).toBe('1+')
  })

  it('a que venceu sai do quadro sem esperar a API, e o quadro relê a cada minuto', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    pix.listarCobrancasPix.mockResolvedValue({
      itens: [cobranca(1, { expiraEm: new Date(Date.now() + 30_000).toISOString() }), cobranca(2)],
      proximoCursor: null,
    })
    const wrapper = await montar()
    expect(wrapper.findAll('[data-pix-pendente]')).toHaveLength(2)

    pix.listarCobrancasPix.mockReturnValue(new Promise(() => {}))
    vi.advanceTimersByTime(60_000)
    await flushPromises()

    expect(pix.listarCobrancasPix).toHaveBeenCalledTimes(2)
    expect(wrapper.findAll('[data-pix-pendente]')).toHaveLength(1)
    expect(wrapper.find('[data-pix-pendente="cp1"]').exists()).toBe(false)
  })
})
