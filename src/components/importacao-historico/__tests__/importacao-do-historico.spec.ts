import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/service/api'
import type {
  ImportacaoDeHistorico,
  ResumoDoHistorico,
  StatusDoHistorico,
} from '@/service/parceiro/importacao-historico-service'
import { tiposSemPermissao } from '@/service/parceiro/importacao-historico-service'
import { useImportacaoDoHistoricoStore } from '@/stores/importacao-do-historico'

const listar = vi.fn<(...args: unknown[]) => Promise<unknown>>()
const obter = vi.fn<(...args: unknown[]) => Promise<unknown>>()
const lerResumo = vi.fn<(...args: unknown[]) => Promise<unknown>>()
const confirmar = vi.fn<(...args: unknown[]) => Promise<unknown>>()

vi.mock('@/service/parceiro/importacao-historico-service', async (original) => ({
  ...(await original<typeof import('@/service/parceiro/importacao-historico-service')>()),
  listarImportacoesDeHistorico: (...args: unknown[]) => listar(...args),
  obterImportacaoDeHistorico: (...args: unknown[]) => obter(...args),
  lerResumoDoHistorico: (...args: unknown[]) => lerResumo(...args),
  confirmarImportacaoDeHistorico: (...args: unknown[]) => confirmar(...args),
}))

function importacao(status: StatusDoHistorico, id = 'imp-1') {
  return { id, status, arquivoNome: 'vacinas.csv' } as unknown as ImportacaoDeHistorico
}

const RESUMO = {
  status: 'PRONTA',
  porTipo: [{ tipo: 'PESO', linhas: 2, entram: 1, duplicados: 0, naoEntram: 1, emDuvida: 0 }],
  duvidasAbertas: 0,
} as unknown as ResumoDoHistorico

describe('tiposSemPermissao', () => {
  it('o GESTOR não confirma vacina, consulta nem anexo; peso e alergia, sim', () => {
    const gestor = new Set(['paciente.escrever', 'importacao.executar'])
    const tem = (permissao: string) => gestor.has(permissao)
    expect(tiposSemPermissao(['PESO', 'ALERGIA'], tem)).toEqual([])
    expect(tiposSemPermissao(['VACINA', 'PESO', 'CONSULTA', 'ANEXO'], tem)).toEqual([
      'VACINA',
      'CONSULTA',
      'ANEXO',
    ])
  })

  it('o dono tem todas', () => {
    expect(tiposSemPermissao(['VACINA', 'CONSULTA', 'PESO'], () => true)).toEqual([])
  })
})

describe('store da importação do histórico: prévia e confirmar', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    for (const fn of [listar, obter, lerResumo, confirmar]) fn.mockReset()
  })

  it('a aberta com as linhas no servidor volta direto na prévia', async () => {
    listar.mockResolvedValue({ itens: [importacao('COM_DUVIDAS')], proximoCursor: null })
    const store = useImportacaoDoHistoricoStore()
    await store.retomar()
    expect(store.etapa).toBe('previa')
  })

  it('a que ainda recebe linhas fica nas colunas, e a prévia não abre', async () => {
    listar.mockResolvedValue({ itens: [importacao('RECEBENDO_LINHAS')], proximoCursor: null })
    const store = useImportacaoDoHistoricoStore()
    await store.retomar()
    store.irPara('previa')
    expect(store.etapa).toBe('colunas')
  })

  it('confirmar leva ao passo de importar', async () => {
    listar.mockResolvedValue({ itens: [importacao('PRONTA')], proximoCursor: null })
    lerResumo.mockResolvedValue(RESUMO)
    confirmar.mockResolvedValue(importacao('PROCESSANDO'))
    const store = useImportacaoDoHistoricoStore()
    await store.retomar()
    await store.lerResumo()
    expect(store.resumo).toEqual(RESUMO)

    await store.confirmar()
    expect(store.importacao?.status).toBe('PROCESSANDO')
    expect(store.etapa).toBe('importar')
    expect(store.resumo).toBeNull()
  })

  it('a recusa relê o status e a prévia antes de seguir para a tela', async () => {
    listar.mockResolvedValue({ itens: [importacao('PRONTA')], proximoCursor: null })
    confirmar.mockRejectedValue(
      new ApiError('Há vacinas sem escolha.', 409, 'Conflict', undefined, {
        codigo: 'HISTORICO_COM_DUVIDAS',
        detalhes: { duvidasAbertas: 2 },
      }),
    )
    obter.mockResolvedValue(importacao('COM_DUVIDAS'))
    lerResumo.mockResolvedValue({ ...RESUMO, duvidasAbertas: 2 })
    const store = useImportacaoDoHistoricoStore()
    await store.retomar()

    await expect(store.confirmar()).rejects.toMatchObject({ codigo: 'HISTORICO_COM_DUVIDAS' })
    expect(store.importacao?.status).toBe('COM_DUVIDAS')
    expect(store.resumo?.duvidasAbertas).toBe(2)
    expect(store.etapa).toBe('previa')
  })
})
