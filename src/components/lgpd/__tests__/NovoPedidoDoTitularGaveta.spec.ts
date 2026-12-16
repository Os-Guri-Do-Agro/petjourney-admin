/**
 * Registrar o pedido de dados do titular (PJ-43IFYL): a conferência da identidade é obrigatória, o
 * prazo de 15 dias aparece antes de registrar, o pedido repetido volta como "já existia" e o
 * cliente juntado a outro leva ao cadastro que ficou.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import Select from 'primevue/select'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { PedidoDoTitular } from '@/service/parceiro/lgpd-service'

import NovoPedidoDoTitularGaveta from '../NovoPedidoDoTitularGaveta.vue'

type Servico = typeof import('@/service/parceiro/lgpd-service')

const servico = vi.hoisted(() => ({
  registrarPedidoDoTitular: vi.fn<Servico['registrarPedidoDoTitular']>(),
}))

vi.mock('@/service/parceiro/lgpd-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))
/* Hoje na clínica: 15/12/2026 (o prazo vence em 30/12). */
vi.mock('../useHojeDaClinica', () => ({ useHojeDaClinica: () => computed(() => '2026-12-15') }))

i18n.global.locale.value = 'pt'

const CLIENTE = { id: 'cli1', nome: 'Marina Prado' }

const montados: VueWrapper[] = []

function montar() {
  const wrapper = mount(NovoPedidoDoTitularGaveta, {
    props: { cliente: CLIENTE, visible: false },
    global: {
      plugins: [i18n, PrimeVue],
      stubs: { CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' } },
    },
  })
  montados.push(wrapper)
  return wrapper
}

async function abrir(wrapper: VueWrapper) {
  await wrapper.setProps({ visible: true })
}

async function preencher(wrapper: VueWrapper, { identidade = true } = {}) {
  wrapper.findComponent(Select).vm.$emit('update:modelValue', 'EMAIL')
  await wrapper.find('#npt-motivo').setValue('Quer uma cópia dos dados do cadastro.')
  if (identidade) await wrapper.find('#npt-identidade').setValue(true)
}

async function registrar(wrapper: VueWrapper) {
  await wrapper.find('form').trigger('submit')
  await flushPromises()
}

beforeEach(() => {
  servico.registrarPedidoDoTitular.mockReset()
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('rede desligada no teste'))),
  )
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
  vi.unstubAllGlobals()
})

describe('NovoPedidoDoTitularGaveta', () => {
  it('mostra o prazo de 15 dias e não registra sem conferir a identidade', async () => {
    const wrapper = montar()
    await abrir(wrapper)

    expect(wrapper.text()).toContain('vence em 30 de dez. de 2026')

    await preencher(wrapper, { identidade: false })
    await registrar(wrapper)

    expect(servico.registrarPedidoDoTitular).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Confira a identidade de quem pede antes de registrar.')
  })

  it('registra e avisa quando o cliente já tinha um pedido aberto', async () => {
    const existente = { id: 'e1', status: 'ABERTO' } as PedidoDoTitular
    servico.registrarPedidoDoTitular.mockResolvedValue({ pedido: existente, jaExistia: true })
    const wrapper = montar()
    await abrir(wrapper)

    await preencher(wrapper)
    await registrar(wrapper)

    expect(servico.registrarPedidoDoTitular).toHaveBeenCalledWith(
      {
        clienteId: 'cli1',
        canal: 'EMAIL',
        motivo: 'Quer uma cópia dos dados do cadastro.',
        identidadeConferida: true,
      },
      { parceiroId: 'p1' },
    )
    expect(wrapper.emitted('registrado')?.[0]).toEqual([existente, true])
    const visivel = wrapper.emitted('update:visible') ?? []
    expect(visivel[visivel.length - 1]).toEqual([false])
  })

  it('o cliente juntado a outro leva ao cadastro que ficou', async () => {
    servico.registrarPedidoDoTitular.mockRejectedValue(
      new ApiError('Este cadastro foi juntado a outro.', 409, undefined, undefined, {
        codigo: 'CADASTRO_MESCLADO',
        detalhes: { mescladoEmId: 'cli2' },
      }),
    )
    const wrapper = montar()
    await abrir(wrapper)

    await preencher(wrapper)
    await registrar(wrapper)

    expect(wrapper.text()).toContain('Este cadastro foi juntado a outro.')
    const botao = wrapper.findAll('button').find((b) => b.text() === 'Abrir o cadastro que ficou')
    await botao?.trigger('click')

    expect(wrapper.emitted('mesclado')).toHaveLength(1)
  })
})
