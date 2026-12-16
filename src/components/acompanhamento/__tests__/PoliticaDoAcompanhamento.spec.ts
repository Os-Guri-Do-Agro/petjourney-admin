/**
 * A política do acompanhamento (PJ-4ROLYN): lê o padrão, salva os dias e os tipos escolhidos e
 * mostra a escolha, trava o quarto dia, pede pelo menos um e mostra a frase da API nos dias fora da
 * regra.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { PoliticaDeAcompanhamento } from '@/service/parceiro/acompanhamento-service'

import PoliticaDoAcompanhamento from '../PoliticaDoAcompanhamento.vue'

type Servico = typeof import('@/service/parceiro/acompanhamento-service')

const servico = vi.hoisted(() => ({
  obterPoliticaDeAcompanhamento: vi.fn<Servico['obterPoliticaDeAcompanhamento']>(),
  salvarPoliticaDeAcompanhamento: vi.fn<Servico['salvarPoliticaDeAcompanhamento']>(),
}))
const toast = vi.hoisted(() => ({ add: vi.fn<(mensagem: unknown) => void>() }))

vi.mock('@/service/parceiro/acompanhamento-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))
vi.mock('primevue/usetoast', () => ({ useToast: () => toast }))

i18n.global.locale.value = 'pt'

function politica(extra: Partial<PoliticaDeAcompanhamento> = {}): PoliticaDeAcompanhamento {
  return {
    ativo: true,
    diasApos: [1],
    tiposAlvo: ['CONSULTA', 'CIRURGIA', 'EMERGENCIA'],
    personalizada: false,
    atualizadoEm: null,
    limites: {
      diasMin: 1,
      diasMax: 14,
      quantosMax: 3,
      tiposPossiveis: ['CONSULTA', 'RETORNO', 'VACINA', 'EXAME', 'CIRURGIA', 'EMERGENCIA'],
    },
    ...extra,
  }
}

const montados: VueWrapper[] = []

async function montar(podeEditar = true) {
  const wrapper = mount(PoliticaDoAcompanhamento, {
    props: { podeEditar },
    global: { plugins: [i18n, PrimeVue] },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

function dia(wrapper: VueWrapper, n: number) {
  const achado = wrapper.findAll('.pa__dias button').find((b) => b.text() === String(n))
  if (!achado) throw new Error(`sem o dia ${n}`)
  return achado
}

function tipo(wrapper: VueWrapper, rotulo: string) {
  const achado = wrapper
    .findAll('.pa__escolha:not(.pa__dias) button')
    .find((b) => b.text() === rotulo)
  if (!achado) throw new Error(`sem o tipo ${rotulo}`)
  return achado
}

async function salvar(wrapper: VueWrapper) {
  await wrapper.find('form').trigger('submit')
  await flushPromises()
}

beforeEach(() => {
  for (const fn of Object.values(servico)) fn.mockReset()
  toast.add.mockReset()
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
})

describe('PoliticaDoAcompanhamento', () => {
  it('mostra o padrão de quem nunca salvou', async () => {
    servico.obterPoliticaDeAcompanhamento.mockResolvedValue(politica())
    const wrapper = await montar()

    expect(wrapper.text()).toContain('Padrão')
    expect(dia(wrapper, 1).attributes('aria-pressed')).toBe('true')
    expect(dia(wrapper, 7).attributes('aria-pressed')).toBe('false')
    expect(tipo(wrapper, 'Cirurgia').attributes('aria-pressed')).toBe('true')
    expect(tipo(wrapper, 'Retorno').attributes('aria-pressed')).toBe('false')
    expect(wrapper.text()).toContain('A pergunta sai 1 dia depois.')
  })

  it('salva 1 e 7 dias, só consulta e cirurgia, e mostra a escolha', async () => {
    servico.obterPoliticaDeAcompanhamento.mockResolvedValue(politica())
    servico.salvarPoliticaDeAcompanhamento.mockResolvedValue(
      politica({
        diasApos: [1, 7],
        tiposAlvo: ['CONSULTA', 'CIRURGIA'],
        personalizada: true,
        atualizadoEm: '2026-12-16T10:00:00-03:00',
      }),
    )
    const wrapper = await montar()

    await dia(wrapper, 7).trigger('click')
    await tipo(wrapper, 'Emergência').trigger('click')
    await salvar(wrapper)

    expect(servico.salvarPoliticaDeAcompanhamento).toHaveBeenCalledWith(
      { ativo: true, diasApos: [1, 7], tiposAlvo: ['CONSULTA', 'CIRURGIA'] },
      { parceiroId: 'p1' },
    )
    expect(wrapper.text()).toContain('A pergunta sai 1 e 7 dias depois.')
    expect(wrapper.text()).not.toContain('Padrão')
    expect(tipo(wrapper, 'Emergência').attributes('aria-pressed')).toBe('false')
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ summary: 'Política do acompanhamento salva' }),
    )
  })

  it('com 3 dias escolhidos, os outros ficam travados', async () => {
    servico.obterPoliticaDeAcompanhamento.mockResolvedValue(politica({ diasApos: [1, 3, 7] }))
    const wrapper = await montar()

    expect(dia(wrapper, 2).attributes('disabled')).toBeDefined()
    expect(dia(wrapper, 3).attributes('disabled')).toBeUndefined()
  })

  it('pede pelo menos um dia antes de salvar', async () => {
    servico.obterPoliticaDeAcompanhamento.mockResolvedValue(politica())
    const wrapper = await montar()

    await dia(wrapper, 1).trigger('click')
    await salvar(wrapper)

    expect(servico.salvarPoliticaDeAcompanhamento).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Escolha pelo menos um dia.')
  })

  it('mostra a frase da API nos dias fora da regra', async () => {
    servico.obterPoliticaDeAcompanhamento.mockResolvedValue(politica())
    servico.salvarPoliticaDeAcompanhamento.mockRejectedValue(
      new ApiError('Escolha de 1 a 3 dias diferentes.', 400, 'Bad Request', undefined, {
        codigo: 'POLITICA_DIAS_INVALIDOS',
        detalhes: { minimo: 1, maximo: 14, maximoDeDias: 3 },
      }),
    )
    const wrapper = await montar()

    await salvar(wrapper)

    expect(wrapper.text()).toContain('Escolha de 1 a 3 dias diferentes.')
    expect(toast.add).not.toHaveBeenCalled()
  })

  it('sem poder editar, tudo fica só para ler', async () => {
    servico.obterPoliticaDeAcompanhamento.mockResolvedValue(politica())
    const wrapper = await montar(false)

    expect(dia(wrapper, 1).attributes('disabled')).toBeDefined()
    expect(wrapper.find('button[type="submit"]').exists()).toBe(false)
  })
})
