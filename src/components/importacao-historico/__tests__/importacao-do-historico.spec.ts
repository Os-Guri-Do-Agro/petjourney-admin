import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/service/api'
import type {
  ImportacaoDeHistorico,
  ResumoDoHistorico,
  StatusDoHistorico,
} from '@/service/parceiro/importacao-historico-service'
import {
  parouNoDesfazer,
  podeDesfazerImportacao,
  tiposSemPermissao,
} from '@/service/parceiro/importacao-historico-service'
import { useImportacaoDoHistoricoStore } from '@/stores/importacao-do-historico'

const listar = vi.fn<(...args: unknown[]) => Promise<unknown>>()
const obter = vi.fn<(...args: unknown[]) => Promise<unknown>>()
const lerResumo = vi.fn<(...args: unknown[]) => Promise<unknown>>()
const confirmar = vi.fn<(...args: unknown[]) => Promise<unknown>>()
const responder = vi.fn<(...args: unknown[]) => Promise<unknown>>()
const enviarPacote = vi.fn<(...args: unknown[]) => Promise<unknown>>()
const dividir = vi.fn<(...args: unknown[]) => Promise<unknown>>()
const pausar = vi.fn<(...args: unknown[]) => Promise<unknown>>()
const continuar = vi.fn<(...args: unknown[]) => Promise<unknown>>()
const desfazer = vi.fn<(...args: unknown[]) => Promise<unknown>>()

vi.mock('@/service/parceiro/importacao-historico-service', async (original) => ({
  ...(await original<typeof import('@/service/parceiro/importacao-historico-service')>()),
  listarImportacoesDeHistorico: (...args: unknown[]) => listar(...args),
  obterImportacaoDeHistorico: (...args: unknown[]) => obter(...args),
  lerResumoDoHistorico: (...args: unknown[]) => lerResumo(...args),
  confirmarImportacaoDeHistorico: (...args: unknown[]) => confirmar(...args),
  responderVacinasDoHistorico: (...args: unknown[]) => responder(...args),
  enviarPacoteDoHistorico: (...args: unknown[]) => enviarPacote(...args),
  pausarImportacaoDeHistorico: (...args: unknown[]) => pausar(...args),
  continuarImportacaoDeHistorico: (...args: unknown[]) => continuar(...args),
  desfazerImportacaoDeHistorico: (...args: unknown[]) => desfazer(...args),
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

describe('store da importação do histórico: acompanhar, pausar e desfazer', () => {
  function confirmada(status: StatusDoHistorico, extra: Partial<ImportacaoDeHistorico> = {}) {
    return {
      ...importacao(status),
      confirmadaEm: '2026-12-17T10:00:00-03:00',
      aGravar: 400,
      processadas: 200,
      criados: 200,
      desfazer: null,
      ...extra,
    } as ImportacaoDeHistorico
  }

  beforeEach(() => {
    setActivePinia(createPinia())
    for (const fn of [listar, obter, lerResumo, pausar, continuar, desfazer]) fn.mockReset()
  })

  it('a confirmada fica no passo de importar mesmo depois de acabar, até começar outra', async () => {
    listar.mockResolvedValue({ itens: [confirmada('PROCESSANDO')], proximoCursor: null })
    obter.mockResolvedValue(confirmada('CONCLUIDA', { processadas: 400, criados: 390 }))
    const store = useImportacaoDoHistoricoStore()
    await store.retomar()
    expect(store.etapa).toBe('importar')

    await store.atualizar()
    expect(store.importacao?.status).toBe('CONCLUIDA')
    expect(store.etapa).toBe('importar')

    store.recomecar()
    expect(store.importacao).toBeNull()
    expect(store.etapa).toBe('arquivos')
  })

  it('a descartada antes de confirmar não fica no passo de importar', async () => {
    const store = useImportacaoDoHistoricoStore()
    store.importacao = importacao('CANCELADA')
    expect(store.etapa).toBe('arquivos')
  })

  it('pausar e continuar trocam o status pela resposta da API', async () => {
    listar.mockResolvedValue({ itens: [confirmada('PROCESSANDO')], proximoCursor: null })
    pausar.mockResolvedValue(confirmada('PAUSADA'))
    continuar.mockResolvedValue(confirmada('PROCESSANDO'))
    const store = useImportacaoDoHistoricoStore()
    await store.retomar()

    await store.pausar()
    expect(pausar).toHaveBeenCalledWith('imp-1', undefined)
    expect(store.importacao?.status).toBe('PAUSADA')
    expect(store.historico[0]?.status).toBe('PAUSADA')

    await store.continuar()
    expect(store.importacao?.status).toBe('PROCESSANDO')
  })

  it('uma leitura que volta depois de pausar não traz de volta o status antigo', async () => {
    listar.mockResolvedValue({ itens: [confirmada('PROCESSANDO')], proximoCursor: null })
    let responderLeitura: (valor: unknown) => void = () => undefined
    obter.mockImplementation(() => new Promise((pronto) => (responderLeitura = pronto)))
    pausar.mockResolvedValue(confirmada('PAUSADA'))
    const store = useImportacaoDoHistoricoStore()
    await store.retomar()

    const leitura = store.atualizar()
    await store.pausar()
    responderLeitura(confirmada('PROCESSANDO', { processadas: 210 }))
    await leitura
    expect(store.importacao?.status).toBe('PAUSADA')
  })

  it('desfazer recusado (lote no ar) segue para a tela, e o status é relido', async () => {
    listar.mockResolvedValue({ itens: [confirmada('PAUSADA')], proximoCursor: null })
    desfazer.mockRejectedValue(
      new ApiError('A importação está ocupada.', 409, 'Conflict', undefined, {
        codigo: 'HISTORICO_OCUPADA',
      }),
    )
    obter.mockResolvedValue(confirmada('PAUSADA', { processadas: 400 }))
    const store = useImportacaoDoHistoricoStore()
    await store.retomar()

    await expect(store.desfazer()).rejects.toMatchObject({ codigo: 'HISTORICO_OCUPADA' })
    await vi.waitFor(() => expect(store.importacao?.processadas).toBe(400))
    expect(store.importacao?.status).toBe('PAUSADA')
  })

  it('abrir uma anterior confirmada leva ao fim dela; a descartada não abre', async () => {
    const anterior = confirmada('CONCLUIDA', { id: 'imp-0' })
    listar.mockResolvedValue({
      itens: [anterior, importacao('CANCELADA', 'imp-x')],
      proximoCursor: null,
    })
    obter.mockResolvedValue(anterior)
    const store = useImportacaoDoHistoricoStore()
    await store.retomar()
    expect(store.importacao).toBeNull()

    store.abrirAnterior(importacao('CANCELADA', 'imp-x'))
    expect(store.importacao).toBeNull()

    store.abrirAnterior(anterior)
    expect(store.importacao?.id).toBe('imp-0')
    expect(store.etapa).toBe('importar')
    await vi.waitFor(() => expect(obter).toHaveBeenCalledWith('imp-0', undefined))
  })
})

describe('podeDesfazerImportacao', () => {
  function com(status: StatusDoHistorico, extra: Partial<ImportacaoDeHistorico> = {}) {
    return {
      ...importacao(status),
      confirmadaEm: '2026-12-17T10:00:00-03:00',
      processadas: 10,
      desfazer: null,
      ultimoErro: null,
      ...extra,
    } as ImportacaoDeHistorico
  }

  it('vale com algo gravado e nada gravando agora', () => {
    expect(podeDesfazerImportacao(com('CONCLUIDA'))).toBe(true)
    expect(podeDesfazerImportacao(com('PAUSADA'))).toBe(true)
    expect(podeDesfazerImportacao(com('FALHOU'))).toBe(true)
    expect(podeDesfazerImportacao(com('PROCESSANDO'))).toBe(false)
    expect(podeDesfazerImportacao(com('DESFAZENDO'))).toBe(false)
    expect(podeDesfazerImportacao(com('PAUSADA', { processadas: 0 }))).toBe(false)
    expect(podeDesfazerImportacao(com('CANCELADA', { confirmadaEm: null }))).toBe(false)
  })

  it('desfeita, só de novo se algo ficou; parada no desfazer, só continuar', () => {
    const desfeita = { fase: 'FIM', removidos: 5, ficaram: 0 } as const
    expect(podeDesfazerImportacao(com('DESFEITA', { desfazer: desfeita }))).toBe(false)
    expect(podeDesfazerImportacao(com('DESFEITA', { desfazer: { ...desfeita, ficaram: 2 } }))).toBe(
      true,
    )
    const parada = com('FALHOU', { desfazer: { fase: 'REGISTROS', removidos: 1, ficaram: 0 } })
    expect(parouNoDesfazer(parada)).toBe(true)
    expect(podeDesfazerImportacao(parada)).toBe(false)
  })
})
