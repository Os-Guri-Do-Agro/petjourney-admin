/**
 * A conta de cada linha (PJ-X9AUVP): uma chamada de lote para a tela (até 50 por vez), nunca uma
 * por linha; relê no máximo a cada 60 s; o atendimento novo vai na hora, sozinho; sem permissão,
 * nada; e só diz que há conta quando alguma linha tem.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'

import type { ContaResumo } from '@/service/parceiro/financeiro-integracoes-service'

import { useContasDaLista, type OrigemDaLista } from '../useContasDaLista'

type Integracoes = typeof import('@/service/parceiro/financeiro-integracoes-service')

const servico = vi.hoisted(() => ({
  listarContasEmLote: vi.fn<Integracoes['listarContasEmLote']>(),
}))

vi.mock('@/service/parceiro/financeiro-integracoes-service', async (importOriginal) => ({
  ...(await importOriginal<Integracoes>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))

function conta(numero: number, saldo = 15000): ContaResumo {
  return {
    id: `c${numero}`,
    numero,
    status: 'ABERTA',
    origem: 'ATENDIMENTO',
    totalCentavos: 15000,
    recebidoCentavos: 15000 - saldo,
    saldoCentavos: saldo,
    itensSemPreco: 0,
  }
}

/** A API responde com conta para quem termina em número par e `null` para o resto. */
function responder() {
  const linhas = (lista: readonly string[] = []) =>
    lista.map((id) => ({
      origemId: id,
      conta: Number(id.replace(/\D/g, '')) % 2 === 0 ? conta(Number(id.replace(/\D/g, ''))) : null,
    }))
  servico.listarContasEmLote.mockImplementation(async (ids) => ({
    atendimentos: linhas(ids.atendimentoIds),
    reservas: linhas(ids.reservaIds),
  }))
}

const ids = ref<string[]>([])
const ativo = ref(true)
let lido: ReturnType<typeof useContasDaLista>
const montados: VueWrapper[] = []

async function montar(origem?: OrigemDaLista) {
  const wrapper = mount(
    defineComponent({
      setup() {
        lido = useContasDaLista(
          () => ids.value,
          () => ativo.value,
          origem,
        )
        return () => h('div')
      },
    }),
  )
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
  vi.clearAllMocks()
  ids.value = ['a1', 'a2']
  ativo.value = true
  responder()
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
  vi.useRealTimers()
})

describe('useContasDaLista', () => {
  it('pede a tela inteira numa chamada só', async () => {
    await montar()

    expect(servico.listarContasEmLote).toHaveBeenCalledTimes(1)
    expect(servico.listarContasEmLote).toHaveBeenCalledWith(
      { atendimentoIds: ['a1', 'a2'] },
      { parceiroId: 'p1' },
    )
    expect(lido.contas.value).toEqual({ a1: null, a2: conta(2) })
    expect(lido.algumaTemConta.value).toBe(true)
  })

  it('mais de 50 atendimentos vão em lotes de 50', async () => {
    ids.value = Array.from({ length: 120 }, (_, i) => `a${i}`)
    await montar()

    const lotes = servico.listarContasEmLote.mock.calls.map(([pedido]) => pedido.atendimentoIds)
    expect(lotes.map((lote) => lote?.length)).toEqual([50, 50, 20])
  })

  it('relê no máximo a cada 60 s', async () => {
    await montar()

    vi.advanceTimersByTime(50_000)
    await flushPromises()
    expect(servico.listarContasEmLote).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(10_000)
    await flushPromises()
    expect(servico.listarContasEmLote).toHaveBeenCalledTimes(2)
    expect(servico.listarContasEmLote).toHaveBeenLastCalledWith(
      { atendimentoIds: ['a1', 'a2'] },
      { parceiroId: 'p1' },
    )
  })

  it('o atendimento novo vai na hora, sozinho', async () => {
    await montar()

    ids.value = ['a1', 'a2', 'a4']
    await flushPromises()

    expect(servico.listarContasEmLote).toHaveBeenCalledTimes(2)
    expect(servico.listarContasEmLote).toHaveBeenLastCalledWith(
      { atendimentoIds: ['a4'] },
      { parceiroId: 'p1' },
    )
    expect(lido.contas.value.a4).toEqual(conta(4))
  })

  it('sem permissão (ou sem atendimento), não pede nada', async () => {
    ativo.value = false
    await montar()
    vi.advanceTimersByTime(120_000)
    await flushPromises()

    expect(servico.listarContasEmLote).not.toHaveBeenCalled()
  })

  it('o mapa do hotel pede as reservas da tela numa chamada só (PJ-BJO56S)', async () => {
    ids.value = ['r1', 'r2', 'r2']
    await montar('reservas')

    expect(servico.listarContasEmLote).toHaveBeenCalledTimes(1)
    expect(servico.listarContasEmLote).toHaveBeenCalledWith(
      { reservaIds: ['r1', 'r2'] },
      { parceiroId: 'p1' },
    )
    expect(lido.contas.value).toEqual({ r1: null, r2: conta(2) })

    vi.advanceTimersByTime(60_000)
    await flushPromises()
    expect(servico.listarContasEmLote).toHaveBeenCalledTimes(2)
    expect(servico.listarContasEmLote).toHaveBeenLastCalledWith(
      { reservaIds: ['r1', 'r2'] },
      { parceiroId: 'p1' },
    )
  })

  it('nenhuma linha com conta: a lista não mostra a conta', async () => {
    ids.value = ['a1', 'a3']
    await montar()

    expect(lido.contas.value).toEqual({ a1: null, a3: null })
    expect(lido.algumaTemConta.value).toBe(false)
  })
})
