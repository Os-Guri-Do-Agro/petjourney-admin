/**
 * Exportar as notas do mês para o contador (PJ-FNZJPP): o mês corrente de saída, o CSV pedido com o
 * mês escolhido e baixado como arquivo com o nome do mês; a recusa da API (o limite de 5000 notas)
 * fica na gaveta.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import DatePicker from 'primevue/datepicker'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'

import ExportarNotasGaveta from '../ExportarNotasGaveta.vue'

type Fiscal = typeof import('@/service/parceiro/financeiro-fiscal-service')

const fiscal = vi.hoisted(() => ({
  baixarRelatorioFiscal: vi.fn<Fiscal['baixarRelatorioFiscal']>(),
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

const montados: VueWrapper[] = []
const baixados: { href: string; download: string }[] = []

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-03T15:00:00.000Z'))
  URL.createObjectURL = vi.fn<(b: Blob) => string>(() => 'blob:csv')
  URL.revokeObjectURL = vi.fn<(u: string) => void>()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    baixados.push({ href: this.href, download: this.download })
  })
})

afterEach(() => {
  montados.splice(0).forEach((w) => w.unmount())
  baixados.splice(0)
  vi.restoreAllMocks()
  vi.clearAllMocks()
  vi.useRealTimers()
})

async function gaveta() {
  const w = mount(ExportarNotasGaveta, {
    props: { visible: false },
    global: {
      plugins: [i18n, PrimeVue, ToastService],
      stubs: { CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' } },
    },
  })
  montados.push(w)
  await w.setProps({ visible: true })
  await flushPromises()
  return w
}

describe('ExportarNotasGaveta', () => {
  it('o mês corrente de saída; baixa o CSV com o nome do mês', async () => {
    fiscal.baixarRelatorioFiscal.mockResolvedValue(new Blob(['Numero;Serie\r\n']))
    const w = await gaveta()

    expect(w.find('[data-mes-escolhido]').text()).toBe('Notas de dezembro de 2026')
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(fiscal.baixarRelatorioFiscal).toHaveBeenCalledWith('2026-12', { parceiroId: 'p1' })
    expect(baixados).toEqual([{ href: 'blob:csv', download: 'notas-fiscais-2026-12.csv' }])
    expect(w.emitted('update:visible')?.[0]).toEqual([false])
  })

  it('outro mês escolhido no calendário vai à API', async () => {
    fiscal.baixarRelatorioFiscal.mockResolvedValue(new Blob(['x']))
    const w = await gaveta()
    w.findComponent(DatePicker).vm.$emit('update:modelValue', new Date(2026, 10, 1))
    await flushPromises()
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(fiscal.baixarRelatorioFiscal).toHaveBeenCalledWith('2026-11', { parceiroId: 'p1' })
    expect(baixados[0]?.download).toBe('notas-fiscais-2026-11.csv')
  })

  it('a recusa (mais de 5000 notas) fica na gaveta, sem baixar nada', async () => {
    fiscal.baixarRelatorioFiscal.mockRejectedValue(
      new ApiError('O mês tem mais de 5000 notas.', 409, undefined, undefined, {
        codigo: 'FINANCEIRO_LIMITE',
      }),
    )
    const w = await gaveta()
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(w.find('[data-erro-exportar]').text()).toBe('O mês tem mais de 5000 notas.')
    expect(baixados).toHaveLength(0)
    expect(w.emitted('update:visible')).toBeUndefined()
  })
})
