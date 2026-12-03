/**
 * A faixa de situação das notas (PJ-GSJYRM): só para quem lê o financeiro (o GESTOR não vê nem
 * pede); rejeitadas em vermelho com o atalho para a lista filtrada; contingência em amarelo; os
 * números do mês numa linha; o 403 só esconde a faixa.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { ResumoFiscal } from '@/service/parceiro/financeiro-fiscal-service'

import FaixaDasNotas from '../FaixaDasNotas.vue'

type Fiscal = typeof import('@/service/parceiro/financeiro-fiscal-service')

const fiscal = vi.hoisted(() => ({ obterResumoFiscal: vi.fn<Fiscal['obterResumoFiscal']>() }))
const papel = vi.hoisted(() => ({ ler: true }))

vi.mock('@/service/parceiro/financeiro-fiscal-service', async (importOriginal) => ({
  ...(await importOriginal<Fiscal>()),
  ...fiscal,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    parceiroQuery: () => ({ parceiroId: 'p1' }),
    store: { temPermissao: (p: string) => p === 'financeiro.ler' && papel.ler },
  }),
}))

i18n.global.locale.value = 'pt'

function resumo(extra: Partial<ResumoFiscal> = {}): ResumoFiscal {
  return {
    configuracao: {} as ResumoFiscal['configuracao'],
    emitindo: 0,
    emContingencia: 0,
    rejeitadas: 0,
    autorizadasNoMes: 0,
    issNoMesCentavos: 0,
    ...extra,
  }
}

const montados: VueWrapper[] = []
const texto = (w: { text: () => string }) => w.text().replace(/\s+/g, ' ')

async function faixa() {
  const w = mount(FaixaDasNotas, { global: { plugins: [i18n, PrimeVue] } })
  montados.push(w)
  await flushPromises()
  return w
}

beforeEach(() => {
  papel.ler = true
})

afterEach(() => {
  montados.splice(0).forEach((w) => w.unmount())
  vi.clearAllMocks()
})

describe('FaixaDasNotas', () => {
  it('sem financeiro.ler (o GESTOR): nem pede, nem mostra', async () => {
    papel.ler = false
    const w = await faixa()

    expect(fiscal.obterResumoFiscal).not.toHaveBeenCalled()
    expect(w.find('[data-faixa-fiscal]').exists()).toBe(false)
  })

  it('tudo em ordem: só os números do mês, sem alerta', async () => {
    fiscal.obterResumoFiscal.mockResolvedValue(
      resumo({ autorizadasNoMes: 87, issNoMesCentavos: 26100, emitindo: 3 }),
    )
    const w = await faixa()

    expect(fiscal.obterResumoFiscal).toHaveBeenCalledWith({ parceiroId: 'p1' })
    const numero = (id: string) => [
      w.find(`[data-numero="${id}"] dt`).text(),
      w.find(`[data-numero="${id}"] dd`).text(),
    ]
    expect(numero('autorizadas')).toEqual(['Autorizadas no mês', '87'])
    expect(numero('iss')[1]).toMatch(/R\$\s?261,00/)
    expect(numero('emitindo')).toEqual(['Emitindo agora', '3'])
    expect(w.find('[data-rejeitadas]').exists()).toBe(false)
    expect(w.find('[data-contingencia]').exists()).toBe(false)
  })

  it('rejeitadas em vermelho com o atalho; contingência em amarelo', async () => {
    fiscal.obterResumoFiscal.mockResolvedValue(resumo({ rejeitadas: 1, emContingencia: 2 }))
    const w = await faixa()

    expect(texto(w.find('[data-rejeitadas]'))).toContain('1 nota rejeitada para corrigir')
    expect(w.find('[data-rejeitadas]').classes()).toContain('fdn__alerta--risco')
    expect(w.find('[data-contingencia]').text()).toBe(
      'O emissor de notas está fora do ar; 2 notas na fila saem sozinhas',
    )
    expect(w.find('[data-contingencia]').classes()).toContain('fdn__alerta--atencao')

    await w.find('[data-ver-rejeitadas]').trigger('click')
    expect(w.emitted('ver-rejeitadas')).toHaveLength(1)
  })

  it('no plural, as rejeitadas', async () => {
    fiscal.obterResumoFiscal.mockResolvedValue(resumo({ rejeitadas: 3 }))
    const w = await faixa()

    expect(texto(w.find('[data-rejeitadas]'))).toContain('3 notas rejeitadas para corrigir')
  })

  it('o 403 (papel mudou com a tela aberta) só esconde a faixa', async () => {
    fiscal.obterResumoFiscal.mockRejectedValue(
      new ApiError('Sem permissão.', 403, undefined, undefined, { codigo: 'SEM_PERMISSAO' }),
    )
    const w = await faixa()

    expect(w.find('[data-faixa-fiscal]').exists()).toBe(false)
  })
})
