/**
 * A busca do medicamento das gavetas (pedido de 20/12): sem a espécie, o catálogo pequeno vem
 * inteiro ao abrir e se filtra na tela; o grande vai à API a cada termo, e só a resposta mais nova
 * vale.
 */
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Medicamento } from '@/service/parceiro/catalogos-service'

import { useBuscaDeMedicamentos } from '../useBuscaDeMedicamentos'

type Servico = typeof import('@/service/parceiro/catalogos-service')

const servico = vi.hoisted(() => ({ buscarMedicamentos: vi.fn<Servico['buscarMedicamentos']>() }))

vi.mock('@/service/parceiro/catalogos-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))

const med = (id: string, nome: string, principioAtivo = nome) =>
  ({ id, nome, principioAtivo, sinonimosDoPrincipio: [], doses: [] }) as unknown as Medicamento

const PEQUENO = [
  med('m1', 'Dipirona sódica 500 mg/mL', 'Dipirona'),
  med('m2', 'Dipirona 400ml', 'Teste'),
  med('m3', 'Meloxicam 2 mg/mL'),
]

const nomes = (lista: Medicamento[]) => lista.map((m) => m.nome)

beforeEach(() => {
  servico.buscarMedicamentos.mockReset()
})

describe('useBuscaDeMedicamentos', () => {
  it('ao abrir, pede o catálogo inteiro sem a espécie', async () => {
    servico.buscarMedicamentos.mockResolvedValue(PEQUENO)
    const busca = useBuscaDeMedicamentos()
    await busca.abrir()

    expect(servico.buscarMedicamentos).toHaveBeenCalledTimes(1)
    expect(servico.buscarMedicamentos).toHaveBeenCalledWith({ limite: 50 }, { parceiroId: 'p1' })
    expect(busca.catalogoCompleto.value).toBe(true)
    expect(busca.atraso.value).toBe(0)
  })

  it('catálogo pequeno: o foco lista tudo e cada letra filtra na tela, sem ir à API', async () => {
    servico.buscarMedicamentos.mockResolvedValue(PEQUENO)
    const busca = useBuscaDeMedicamentos()
    void busca.abrir()

    // O foco chega antes do catálogo: a busca espera por ele.
    const foco = busca.buscar({ query: '' })
    expect(busca.buscando.value).toBe(true)
    await foco
    expect(nomes(busca.sugestoes.value)).toEqual([
      'Dipirona 400ml',
      'Dipirona sódica 500 mg/mL',
      'Meloxicam 2 mg/mL',
    ])

    await busca.buscar({ query: 'Dipirona' })
    expect(nomes(busca.sugestoes.value)).toEqual(['Dipirona 400ml', 'Dipirona sódica 500 mg/mL'])
    await busca.buscar({ query: 'I' })
    expect(busca.sugestoes.value.length).toBe(3)
    expect(busca.buscando.value).toBe(false)
    expect(servico.buscarMedicamentos).toHaveBeenCalledTimes(1)
  })

  it('catálogo grande: cada termo vai à API sem a espécie, e o que contém o termo vem na frente', async () => {
    const grande = Array.from({ length: 50 }, (_, i) => med(`g${i}`, `Remédio ${i}`))
    servico.buscarMedicamentos
      .mockResolvedValueOnce(grande)
      .mockResolvedValueOnce([med('a1', 'Amoxicilina 250 mg'), med('t1', 'Tramadol 50 mg')])
    const busca = useBuscaDeMedicamentos()
    await busca.abrir()
    expect(busca.catalogoCompleto.value).toBe(false)
    expect(busca.atraso.value).toBe(300)

    await busca.buscar({ query: 'tram' })
    expect(servico.buscarMedicamentos).toHaveBeenLastCalledWith(
      { q: 'tram', limite: 12 },
      { parceiroId: 'p1' },
    )
    expect(nomes(busca.sugestoes.value)).toEqual(['Tramadol 50 mg'])
  })

  it('só a resposta mais nova vale', async () => {
    const grande = Array.from({ length: 50 }, (_, i) => med(`g${i}`, `Remédio ${i}`))
    let responderVelha: (lista: Medicamento[]) => void = () => {}
    servico.buscarMedicamentos
      .mockResolvedValueOnce(grande)
      .mockReturnValueOnce(new Promise<Medicamento[]>((r) => (responderVelha = r)))
      .mockResolvedValueOnce([med('d1', 'Dipirona sódica 500 mg/mL', 'Dipirona')])
    const busca = useBuscaDeMedicamentos()
    await busca.abrir()

    const velha = busca.buscar({ query: 'di' })
    await busca.buscar({ query: 'dipirona' })
    responderVelha([med('x1', 'Diazepam 10 mg')])
    await velha
    await flushPromises()

    expect(nomes(busca.sugestoes.value)).toEqual(['Dipirona sódica 500 mg/mL'])
    expect(busca.buscando.value).toBe(false)
  })

  it('sem o catálogo (a API falhou), a busca ainda vai à API a cada termo', async () => {
    servico.buscarMedicamentos
      .mockRejectedValueOnce(new Error('rede'))
      .mockResolvedValueOnce([med('d1', 'Dipirona sódica 500 mg/mL', 'Dipirona')])
    const busca = useBuscaDeMedicamentos()
    await busca.abrir()

    await busca.buscar({ query: 'dip' })
    expect(nomes(busca.sugestoes.value)).toEqual(['Dipirona sódica 500 mg/mL'])
  })

  it('abrir de novo limpa a lista anterior', async () => {
    servico.buscarMedicamentos.mockResolvedValue(PEQUENO)
    const busca = useBuscaDeMedicamentos()
    await busca.abrir()
    await busca.buscar({ query: 'melox' })
    expect(busca.sugestoes.value).toHaveLength(1)

    void busca.abrir()
    expect(busca.sugestoes.value).toEqual([])
  })
})
