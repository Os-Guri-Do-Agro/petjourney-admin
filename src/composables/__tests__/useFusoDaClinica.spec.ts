/**
 * O fuso da clínica (PJ-6FF6S8): lido uma vez por parceiro em `GET /parceiro/portal/estabelecimento`,
 * trocado com a empresa, `undefined` enquanto lê, sem perfil ou na falha (que não fica guardada).
 */
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick } from 'vue'

import type { Estabelecimento } from '@/service/parceiro/estabelecimento-service'
import { useParceiroStore } from '@/stores/parceiro'

import { esquecerFusosDasClinicas, lerFusoDaClinica, useFusoDaClinica } from '../useFusoDaClinica'

type Servico = typeof import('@/service/parceiro/estabelecimento-service')

const servico = vi.hoisted(() => ({
  obterEstabelecimento: vi.fn<Servico['obterEstabelecimento']>(),
}))

vi.mock('@/service/parceiro/estabelecimento-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  obterEstabelecimento: servico.obterEstabelecimento,
}))

function estabelecimento(fusoHorario: string | null): Estabelecimento {
  return { perfil: fusoHorario ? { fusoHorario } : null } as unknown as Estabelecimento
}

const FUSOS: Record<string, string> = { p1: 'America/Sao_Paulo', p2: 'America/Cuiaba' }

beforeEach(() => {
  setActivePinia(createPinia())
  esquecerFusosDasClinicas()
  servico.obterEstabelecimento.mockImplementation((params) =>
    Promise.resolve(estabelecimento(FUSOS[params?.parceiroId ?? ''] ?? null)),
  )
})

afterEach(() => {
  vi.clearAllMocks()
})

async function assentar() {
  await Promise.resolve()
  await Promise.resolve()
  await nextTick()
}

describe('useFusoDaClinica', () => {
  it('lê o fuso uma vez por parceiro', async () => {
    expect(await lerFusoDaClinica('p1')).toBe('America/Sao_Paulo')
    expect(await lerFusoDaClinica('p1')).toBe('America/Sao_Paulo')
    expect(servico.obterEstabelecimento).toHaveBeenCalledTimes(1)
    expect(servico.obterEstabelecimento).toHaveBeenCalledWith({ parceiroId: 'p1' })
  })

  it('undefined enquanto lê; depois, o fuso; trocar de empresa lê o da outra', async () => {
    const store = useParceiroStore()
    store.parceiroId = 'p1'
    const escopo = effectScope()
    const fuso = escopo.run(() => useFusoDaClinica())!

    expect(fuso.value).toBeUndefined()
    await assentar()
    expect(fuso.value).toBe('America/Sao_Paulo')

    store.parceiroId = 'p2'
    await nextTick()
    expect(fuso.value).toBeUndefined()
    await assentar()
    expect(fuso.value).toBe('America/Cuiaba')

    escopo.stop()
  })

  it('sem perfil salvo, undefined', async () => {
    expect(await lerFusoDaClinica('sem-perfil')).toBeUndefined()
  })

  it('a falha dá undefined e não fica guardada: a próxima leitura tenta de novo', async () => {
    servico.obterEstabelecimento.mockRejectedValueOnce(new Error('rede'))

    expect(await lerFusoDaClinica('p1')).toBeUndefined()
    expect(await lerFusoDaClinica('p1')).toBe('America/Sao_Paulo')
    expect(servico.obterEstabelecimento).toHaveBeenCalledTimes(2)
  })
})
