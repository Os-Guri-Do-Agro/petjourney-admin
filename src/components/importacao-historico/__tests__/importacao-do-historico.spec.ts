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
const responder = vi.fn<(...args: unknown[]) => Promise<unknown>>()

vi.mock('@/service/parceiro/importacao-historico-service', async (original) => ({
  ...(await original<typeof import('@/service/parceiro/importacao-historico-service')>()),
  listarImportacoesDeHistorico: (...args: unknown[]) => listar(...args),
  obterImportacaoDeHistorico: (...args: unknown[]) => obter(...args),
  lerResumoDoHistorico: (...args: unknown[]) => lerResumo(...args),
  confirmarImportacaoDeHistorico: (...args: unknown[]) => confirmar(...args),
  responderVacinasDoHistorico: (...args: unknown[]) => responder(...args),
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
    for (const fn of [listar, obter, lerResumo, confirmar, responder]) fn.mockReset()
  })

  it('a aberta com as linhas no servidor volta na prévia, ou nas vacinas com dúvida', async () => {
    listar.mockResolvedValue({ itens: [importacao('PRONTA')], proximoCursor: null })
    const store = useImportacaoDoHistoricoStore()
    await store.retomar()
    expect(store.etapa).toBe('previa')

    setActivePinia(createPinia())
    listar.mockResolvedValue({ itens: [importacao('COM_DUVIDAS')], proximoCursor: null })
    const outra = useImportacaoDoHistoricoStore()
    await outra.retomar()
    expect(outra.etapa).toBe('vacinas')
  })

  it('responder as vacinas troca o status e esquece a prévia antiga', async () => {
    listar.mockResolvedValue({ itens: [importacao('COM_DUVIDAS')], proximoCursor: null })
    lerResumo.mockResolvedValue({ ...RESUMO, duvidasAbertas: 1 })
    responder.mockResolvedValue({ status: 'PRONTA', duvidasAbertas: 0 })
    const store = useImportacaoDoHistoricoStore()
    await store.retomar()
    await store.lerResumo()

    const resposta = await store.responderVacinas([{ nome: 'Raiva', vacinaId: null }])
    expect(responder).toHaveBeenCalledWith('imp-1', [{ nome: 'Raiva', vacinaId: null }], undefined)
    expect(resposta?.duvidasAbertas).toBe(0)
    expect(store.importacao?.status).toBe('PRONTA')
    expect(store.resumo).toBeNull()
    expect(store.etapa).toBe('vacinas')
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

  it('a recusa segue para a tela, e o status e a prévia são relidos', async () => {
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
    await vi.waitFor(() => expect(store.resumo?.duvidasAbertas).toBe(2))
    expect(store.importacao?.status).toBe('COM_DUVIDAS')
    expect(store.etapa).toBe('previa')
  })
})
