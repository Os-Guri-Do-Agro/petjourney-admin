import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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
const enviarPacote = vi.fn<(...args: unknown[]) => Promise<unknown>>()
const dividir = vi.fn<(...args: unknown[]) => Promise<unknown>>()

vi.mock('@/service/parceiro/importacao-historico-service', async (original) => ({
  ...(await original<typeof import('@/service/parceiro/importacao-historico-service')>()),
  listarImportacoesDeHistorico: (...args: unknown[]) => listar(...args),
  obterImportacaoDeHistorico: (...args: unknown[]) => obter(...args),
  lerResumoDoHistorico: (...args: unknown[]) => lerResumo(...args),
  confirmarImportacaoDeHistorico: (...args: unknown[]) => confirmar(...args),
  responderVacinasDoHistorico: (...args: unknown[]) => responder(...args),
  enviarPacoteDoHistorico: (...args: unknown[]) => enviarPacote(...args),
}))

vi.mock('@/components/importacao-historico/pacotes-do-historico', async (original) => ({
  ...(await original<typeof import('@/components/importacao-historico/pacotes-do-historico')>()),
  pacotesDoZip: (...args: unknown[]) => dividir(...args),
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

describe('store da importação do histórico: o zip dos anexos', () => {
  const PACOTE_1 = { nome: 'exames-1.zip', arquivo: 'bytes-1', entradas: 2 }
  const PACOTE_2 = { nome: 'exames-2.zip', arquivo: 'bytes-2', entradas: 1 }
  const ZIP = { name: 'exames.zip' } as File

  function recebido(parte: Record<string, unknown>) {
    return {
      recebidos: 0,
      jaRecebidos: 0,
      semLinha: 0,
      recusados: 0,
      restantes: 0,
      arquivos: [],
      anexosRecebidos: 0,
      anexosEsperados: 3,
      ...parte,
    }
  }

  async function pronta() {
    listar.mockResolvedValue({ itens: [importacao('PRONTA')], proximoCursor: null })
    lerResumo.mockResolvedValue({ ...RESUMO, anexosEsperados: 3, anexosRecebidos: 0 })
    const store = useImportacaoDoHistoricoStore()
    await store.retomar()
    await store.lerResumo()
    return store
  }

  beforeEach(() => {
    setActivePinia(createPinia())
    for (const fn of [listar, obter, lerResumo, confirmar, responder, enviarPacote, dividir]) {
      fn.mockReset()
    }
    dividir.mockResolvedValue({ pacotes: [PACOTE_1, PACOTE_2], grandesDemais: ['video.mp4'] })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('manda um pacote por vez e soma o que voltou', async () => {
    const store = await pronta()
    enviarPacote
      .mockResolvedValueOnce(
        recebido({
          recebidos: 2,
          arquivos: [
            { arquivo: 'a.pdf', situacao: 'RECEBIDO' },
            { arquivo: 'b.pdf', situacao: 'RECEBIDO' },
          ],
          anexosRecebidos: 2,
        }),
      )
      .mockResolvedValueOnce(
        recebido({
          recusados: 1,
          arquivos: [{ arquivo: 'programa.exe', situacao: 'ANEXO_TIPO_PROIBIDO' }],
          anexosRecebidos: 2,
        }),
      )

    await store.enviarAnexos([ZIP])

    expect(enviarPacote.mock.calls.map((c) => c[2])).toEqual([PACOTE_1.nome, PACOTE_2.nome])
    expect(store.anexos).toBeNull()
    expect(store.anexosEnviados).toMatchObject({
      recebidos: 2,
      recusados: 1,
      grandesDemais: ['video.mp4'],
      anexosRecebidos: 2,
      anexosEsperados: 3,
    })
    expect(store.anexosEnviados?.arquivos.map((a) => a.situacao)).toEqual([
      'RECEBIDO',
      'RECEBIDO',
      'ANEXO_TIPO_PROIBIDO',
    ])
    /* A prévia é relida no fim: o anexo que chegou passa a entrar. */
    expect(lerResumo).toHaveBeenCalledTimes(2)
  })

  it('com restantes, o mesmo pacote sai de novo, e o que chegou continua recebido', async () => {
    dividir.mockResolvedValue({ pacotes: [PACOTE_1], grandesDemais: [] })
    const store = await pronta()
    enviarPacote
      .mockResolvedValueOnce(
        recebido({
          recebidos: 1,
          restantes: 1,
          arquivos: [
            { arquivo: 'a.pdf', situacao: 'RECEBIDO' },
            { arquivo: 'b.pdf', situacao: 'PACOTE_CHEIO' },
          ],
          anexosRecebidos: 1,
        }),
      )
      .mockResolvedValueOnce(
        recebido({
          recebidos: 1,
          jaRecebidos: 1,
          arquivos: [
            { arquivo: 'a.pdf', situacao: 'JA_RECEBIDO' },
            { arquivo: 'b.pdf', situacao: 'RECEBIDO' },
          ],
          anexosRecebidos: 2,
        }),
      )

    await store.enviarAnexos([ZIP])

    expect(enviarPacote).toHaveBeenCalledTimes(2)
    expect(enviarPacote.mock.calls[1]![2]).toBe(PACOTE_1.nome)
    expect(store.anexosEnviados).toMatchObject({ recebidos: 2, jaRecebidos: 0, restantes: 0 })
    expect(store.anexosEnviados?.arquivos).toEqual([
      { arquivo: 'a.pdf', situacao: 'RECEBIDO' },
      { arquivo: 'b.pdf', situacao: 'RECEBIDO' },
    ])
  })

  it('restantes sem nada novo chegando não repete para sempre', async () => {
    dividir.mockResolvedValue({ pacotes: [PACOTE_1], grandesDemais: [] })
    const store = await pronta()
    enviarPacote.mockResolvedValue(
      recebido({ restantes: 2, arquivos: [{ arquivo: 'a.pdf', situacao: 'PACOTE_CHEIO' }] }),
    )

    await store.enviarAnexos([ZIP])

    expect(enviarPacote).toHaveBeenCalledTimes(1)
    expect(store.anexosEnviados?.restantes).toBe(2)
  })

  it('com o servidor ocupado, espera o tempo pedido e manda o mesmo pacote (nunca dois juntos)', async () => {
    vi.useFakeTimers()
    dividir.mockResolvedValue({ pacotes: [PACOTE_1], grandesDemais: [] })
    const store = await pronta()
    enviarPacote
      .mockRejectedValueOnce(
        new ApiError('Outros pacotes estão sendo abertos.', 503, 'Service Unavailable', undefined, {
          codigo: 'HISTORICO_PACOTES_OCUPADO',
          detalhes: { tenteDeNovoEmSegundos: 30 },
        }),
      )
      .mockResolvedValueOnce(recebido({ recebidos: 3, anexosRecebidos: 3 }))

    const envio = store.enviarAnexos([ZIP])
    await vi.waitFor(() => expect(store.anexos?.esperandoAte).toBeTruthy())
    expect(enviarPacote).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(29_000)
    expect(enviarPacote).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1_000)
    await envio

    expect(enviarPacote).toHaveBeenCalledTimes(2)
    expect(store.anexosEnviados?.anexosRecebidos).toBe(3)
    expect(store.anexos).toBeNull()
  })

  it('outro erro para no pacote, e o tentar de novo segue dele', async () => {
    const store = await pronta()
    enviarPacote
      .mockResolvedValueOnce(recebido({ recebidos: 2, anexosRecebidos: 2 }))
      .mockRejectedValueOnce(
        new ApiError('Armazém fora do ar.', 503, 'Service Unavailable', undefined, {
          codigo: 'HISTORICO_ARMAZEM_INDISPONIVEL',
        }),
      )
      .mockResolvedValueOnce(recebido({ recebidos: 1, anexosRecebidos: 3 }))

    await expect(store.enviarAnexos([ZIP])).rejects.toMatchObject({
      codigo: 'HISTORICO_ARMAZEM_INDISPONIVEL',
    })
    expect(store.anexos).toMatchObject({ parte: 2, partes: 2, parado: true })
    expect(store.podeMandarAnexos).toBe(true)

    await store.tentarAnexosDeNovo()
    expect(enviarPacote.mock.calls.map((c) => c[2])).toEqual([
      PACOTE_1.nome,
      PACOTE_2.nome,
      PACOTE_2.nome,
    ])
    expect(store.anexosEnviados).toMatchObject({ recebidos: 3, anexosRecebidos: 3 })
    expect(store.anexos).toBeNull()
  })

  it('só com as linhas todas lá e nada gravado', async () => {
    listar.mockResolvedValue({ itens: [importacao('RECEBENDO_LINHAS')], proximoCursor: null })
    const store = useImportacaoDoHistoricoStore()
    await store.retomar()

    expect(store.podeMandarAnexos).toBe(false)
    await store.enviarAnexos([ZIP])
    expect(dividir).not.toHaveBeenCalled()
    expect(enviarPacote).not.toHaveBeenCalled()
  })
})
