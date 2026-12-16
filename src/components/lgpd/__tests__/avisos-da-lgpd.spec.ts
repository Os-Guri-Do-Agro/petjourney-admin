/**
 * O aviso e o contador dos pedidos do titular (PJ-553BQ3): o toque no aviso de prazo abre o pedido,
 * e a aba "Pedidos do titular" leva o contador da API, com o tom dela.
 */
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import type { Pendencia } from '@/service/parceiro/pendencias-service'

import { rotaDoAvisoDaLgpd } from '../avisos-da-lgpd'
import { useAbasDaLgpd } from '../useAbasDaLgpd'

const lista = vi.hoisted(() => ({ valor: [] as Pendencia[] }))

vi.mock('@/composables/usePendenciasDoPortal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/composables/usePendenciasDoPortal')>()),
  usePendenciasDoPortal: () => ({ lista: { value: lista.valor } }),
}))
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => i18n.global,
}))

i18n.global.locale.value = 'pt'

function pendencia(valor: number | null, tom: Pendencia['tom']): Pendencia {
  return {
    chave: 'pedidosDoTitular',
    modulo: 'PORTAL',
    valor,
    tom,
    rota: '/lgpd/pedidos-do-titular',
    destinosDoMenu: [],
  } as Pendencia
}

beforeEach(() => {
  setActivePinia(createPinia())
  lista.valor = []
})

describe('rotaDoAvisoDaLgpd', () => {
  it('o aviso de prazo abre o pedido; sem o id, a lista', () => {
    expect(
      rotaDoAvisoDaLgpd({
        tipo: 'EXPORTACAO_DO_TITULAR_PRAZO',
        dados: { parceiroId: 'p1', pedidoId: 'cm9x/1', venceEm: '2026-12-18' },
      }),
    ).toBe('/lgpd/pedidos-do-titular/cm9x%2F1')
    expect(rotaDoAvisoDaLgpd({ tipo: 'EXPORTACAO_DO_TITULAR_PRAZO', dados: {} })).toBe(
      '/lgpd/pedidos-do-titular',
    )
  })

  it('outro aviso não é da LGPD', () => {
    expect(rotaDoAvisoDaLgpd({ tipo: 'CHAVE_PIX_ALTERADA', dados: {} })).toBeNull()
  })
})

describe('useAbasDaLgpd', () => {
  it('a aba dos pedidos leva o contador da API, em vermelho com pedido vencido', () => {
    lista.valor = [pendencia(3, 'RISCO')]
    const pedidos = useAbasDaLgpd().value[1]

    expect(pedidos).toMatchObject({ selo: 3, tom: 'risco' })
    expect(pedidos?.tituloDoSelo).toBe('3 pedidos de dados do titular esperando resposta')
  })

  it('zero, contador que falhou ou ausente não viram selo', () => {
    for (const valor of [0, null]) {
      lista.valor = [pendencia(valor, 'NEUTRO')]
      expect(useAbasDaLgpd().value[1]?.selo).toBeUndefined()
    }
    lista.valor = []
    expect(useAbasDaLgpd().value[1]?.selo).toBeUndefined()
  })
})
