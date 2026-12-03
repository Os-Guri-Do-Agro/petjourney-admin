/**
 * Mandar o recibo (PJ-BOQJ7I): o prazo padrão é 72 horas; gerar mostra o link, "Copiar link",
 * "Mandar por WhatsApp" e o aviso com a data; o WhatsApp vai ao celular do cadastro com a frase e
 * o link (sem celular, abre para escolher); o recibo de um pagamento usa a rota do pagamento.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import type { ContaDoCliente, RecebimentoDaConta } from '@/service/parceiro/financeiro-service'

import MandarReciboGaveta from '../MandarReciboGaveta.vue'

type Servico = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({
  criarLinkDoReciboDaConta: vi.fn<Servico['criarLinkDoReciboDaConta']>(),
  criarLinkDoReciboDoPagamento: vi.fn<Servico['criarLinkDoReciboDoPagamento']>(),
}))
const clientes = vi.hoisted(() => ({
  obterCliente: vi.fn<(id: string) => Promise<{ id: string; telefone: string | null }>>(),
}))

vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/service/parceiro/pacientes-service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/service/parceiro/pacientes-service')>()),
  ...clientes,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    parceiroQuery: () => ({ parceiroId: 'p1' }),
    store: { parceiroNome: 'Clínica Demo' },
  }),
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})

i18n.global.locale.value = 'pt'

const CONTA = {
  id: 'c7',
  numero: 7,
  clienteId: 'cli1',
  clienteNome: 'Bruno Alves',
} as ContaDoCliente

const LINK = {
  url: 'https://api.exemplo.test/public/financeiro/recibos/tok',
  caminho: '/public/financeiro/recibos/tok',
  expiraEm: '2026-12-05T23:55:00Z',
}

const GavetaFalsa = {
  props: ['visible', 'titulo', 'icone', 'largura'],
  template: '<div v-if="visible"><slot /><footer><slot name="pe" /></footer></div>',
}

const montados: VueWrapper[] = []

async function abrir(pagamento: RecebimentoDaConta | null = null) {
  const wrapper = mount(MandarReciboGaveta, {
    props: { conta: CONTA, pagamento, visible: true },
    global: { plugins: [i18n, PrimeVue, ToastService], stubs: { CadastroGaveta: GavetaFalsa } },
  })
  montados.push(wrapper)
  await flushPromises()

  return wrapper
}

beforeEach(() => {
  vi.clearAllMocks()
  clientes.obterCliente.mockResolvedValue({ id: 'cli1', telefone: '5511977776655' })
  servico.criarLinkDoReciboDaConta.mockResolvedValue(LINK)
  servico.criarLinkDoReciboDoPagamento.mockResolvedValue(LINK)
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
  vi.restoreAllMocks()
})

describe('Mandar recibo', () => {
  it('gera o link de 72 horas e mostra copiar, WhatsApp e o aviso com a data', async () => {
    const wrapper = await abrir()

    expect(wrapper.text()).toContain('Recibo da conta nº 7')
    await wrapper.find('[data-gerar]').trigger('click')
    await flushPromises()

    expect(servico.criarLinkDoReciboDaConta).toHaveBeenCalledWith('c7', 72, { parceiroId: 'p1' })
    expect((wrapper.find('[data-link]').element as HTMLInputElement).value).toBe(LINK.url)
    expect(wrapper.find('[data-aviso]').text()).toMatch(/Quem tiver o link vê o recibo até 05\/12/)
    expect(wrapper.find('[data-copiar]').exists()).toBe(true)
    expect(wrapper.text()).toContain('(11) 97777-6655')
  })

  it('o WhatsApp vai ao celular do cadastro com a frase e o link', async () => {
    const abrirJanela = vi.spyOn(window, 'open').mockReturnValue(null)
    const wrapper = await abrir()

    await wrapper.find('[data-gerar]').trigger('click')
    await flushPromises()
    await wrapper.find('[data-whatsapp]').trigger('click')

    const url = String(abrirJanela.mock.calls[0]![0])
    expect(url.startsWith('https://wa.me/5511977776655?text=')).toBe(true)
    const frase = decodeURIComponent(url.split('?text=')[1]!)
    expect(frase).toBe(`Olá, Bruno! Segue o recibo da conta nº 7 da Clínica Demo: ${LINK.url}`)
  })

  it('sem celular no cadastro, o WhatsApp abre para escolher o contato', async () => {
    clientes.obterCliente.mockResolvedValue({ id: 'cli1', telefone: null })
    const abrirJanela = vi.spyOn(window, 'open').mockReturnValue(null)
    const wrapper = await abrir()

    await wrapper.find('[data-gerar]').trigger('click')
    await flushPromises()
    await wrapper.find('[data-whatsapp]').trigger('click')

    expect(String(abrirJanela.mock.calls[0]![0]).startsWith('https://wa.me/?text=')).toBe(true)
    expect(wrapper.text()).toContain('Sem celular no cadastro')
  })

  it('o recibo de um pagamento usa a rota do pagamento', async () => {
    const wrapper = await abrir({
      id: 'r1',
      forma: 'PIX',
      valorCentavos: 2000,
    } as RecebimentoDaConta)

    expect(wrapper.text()).toMatch(/Recibo do pagamento em Pix de R\$\s20,00/)
    await wrapper.find('[data-gerar]').trigger('click')
    await flushPromises()

    expect(servico.criarLinkDoReciboDoPagamento).toHaveBeenCalledWith('r1', 72, {
      parceiroId: 'p1',
    })
  })
})
