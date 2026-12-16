/**
 * A ficha cirúrgica pela API (PJ-NHSIRS): sem ficha a leitura devolve `null` (a tela oferece
 * abrir), as escritas levam a `Idempotency-Key` e o caminho do item do checklist, e o erro chega
 * com o código para a tela decidir.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

import { fichaDeExemplo } from '@/components/cirurgia/__tests__/ficha-de-exemplo'

const JSON_HEADERS = { 'content-type': 'application/json' }
const BASE = 'https://api.exemplo.test/parceiro/portal/clinica/atendimentos/at-1/cirurgia'

async function loadService() {
  vi.resetModules()
  vi.stubEnv('VITE_API_URL', 'https://api.exemplo.test')

  return import('../cirurgia-service')
}

function responder(status: number, corpo: unknown) {
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response(JSON.stringify(corpo), { status, headers: JSON_HEADERS }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const cabecalho = (init: RequestInit | undefined, nome: string) =>
  new Headers(init?.headers).get(nome)

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('lerCirurgia', () => {
  it('sem ficha (404 CIRURGIA_NAO_ABERTA) devolve null', async () => {
    const { lerCirurgia } = await loadService()
    responder(404, {
      statusCode: 404,
      message: 'Este atendimento ainda não tem ficha cirúrgica.',
      codigo: 'CIRURGIA_NAO_ABERTA',
    })

    await expect(lerCirurgia('at-1', { parceiroId: 'p1' })).resolves.toBeNull()
  })

  it('outro erro sobe com o código', async () => {
    const { lerCirurgia } = await loadService()
    responder(403, { statusCode: 403, message: 'Sem acesso.', codigo: 'SEM_PERMISSAO' })

    await expect(lerCirurgia('at-1')).rejects.toMatchObject({
      statusCode: 403,
      codigo: 'SEM_PERMISSAO',
    })
  })

  it('com ficha, lê na clínica da sessão', async () => {
    const { lerCirurgia } = await loadService()
    const ficha = fichaDeExemplo()
    const fetchMock = responder(200, { statusCode: 200, message: 'ok', data: ficha })

    await expect(lerCirurgia('at-1', { parceiroId: 'p1' })).resolves.toEqual(ficha)
    expect(String(fetchMock.mock.calls[0]![0])).toBe(`${BASE}?parceiroId=p1`)
  })
})

describe('as escritas', () => {
  it('o item do checklist vai por PUT no caminho do momento, com a chave', async () => {
    const { marcarItem } = await loadService()
    const fetchMock = responder(200, { statusCode: 200, message: 'ok', data: fichaDeExemplo() })

    await marcarItem(
      'at-1',
      'PRE',
      'JEJUM_DE_AGUA',
      { situacao: 'CONFERIDO', valorRelatado: 3 },
      'k1',
    )

    const [url, init] = fetchMock.mock.calls[0]!
    expect(String(url)).toBe(`${BASE}/checklist/PRE/JEJUM_DE_AGUA`)
    expect(init?.method).toBe('PUT')
    expect(cabecalho(init, 'Idempotency-Key')).toBe('k1')
    expect(JSON.parse(String(init?.body))).toEqual({ situacao: 'CONFERIDO', valorRelatado: 3 })
  })

  it('iniciar e terminar mandam a versão lida', async () => {
    const { passarDeFase } = await loadService()
    const fetchMock = responder(200, { statusCode: 200, message: 'ok', data: fichaDeExemplo() })

    await passarDeFase('at-1', 'iniciar', 3, 'k2')

    const [url, init] = fetchMock.mock.calls[0]!
    expect(String(url)).toBe(`${BASE}/iniciar`)
    expect(init?.method).toBe('POST')
    expect(cabecalho(init, 'Idempotency-Key')).toBe('k2')
    expect(JSON.parse(String(init?.body))).toEqual({ versao: 3 })
  })

  it('o 409 do checklist incompleto chega com os itens que faltam e o motivo', async () => {
    const { passarDeFase } = await loadService()
    responder(409, {
      statusCode: 409,
      message: 'O peso mudou depois da marcação.',
      codigo: 'CIRURGIA_CHECKLIST_INCOMPLETO',
      reason: 'MUDOU_DESDE_A_MARCACAO',
      faltam: ['PESO_CONFERIDO'],
    })

    await expect(passarDeFase('at-1', 'iniciar', 3, 'k3')).rejects.toMatchObject({
      statusCode: 409,
      codigo: 'CIRURGIA_CHECKLIST_INCOMPLETO',
      reason: 'MUDOU_DESDE_A_MARCACAO',
      detalhes: expect.objectContaining({ faltam: ['PESO_CONFERIDO'] }),
    })
  })

  it('liberar não leva chave (a API não aceita na liberação)', async () => {
    const { liberarCirurgia } = await loadService()
    const fetchMock = responder(200, {
      statusCode: 200,
      message: 'ok',
      data: {
        id: 'cir-1',
        publicado: true,
        motivo: null,
        etapa: 'ALTA',
        liberadaEm: 'x',
        avisado: true,
      },
    })

    await liberarCirurgia('at-1', 'ALTA')

    const [, init] = fetchMock.mock.calls[0]!
    expect(cabecalho(init, 'Idempotency-Key')).toBeNull()
  })
})

describe('comPonto e comFarmaco', () => {
  it('o ponto novo entra na ordem do horário e as duas versões sobem', async () => {
    const { comPonto } = await loadService()
    const ponto = (id: string, em: string) => ({
      id,
      em,
      frequenciaCardiaca: 90,
      frequenciaRespiratoria: 20,
      spo2: 98,
      temperaturaC: 38,
      pressaoSistolica: null,
      pressaoDiastolica: null,
      pressaoMedia: null,
      etco2: null,
      foraDeOrdem: false,
      foraDaFaixa: [],
      nota: null,
      registradoPorProfissionalId: 'vet-1',
      registradoPorNome: 'Helena Prado',
      anuladoEm: null,
      motivoDaAnulacao: null,
    })
    const ficha = fichaDeExemplo({
      pontos: [ponto('p1', '2026-12-16T09:00:00-03:00'), ponto('p3', '2026-12-16T09:10:00-03:00')],
    })

    const nova = comPonto(ficha, {
      id: 'cir-1',
      ponto: { ...ponto('p2', '2026-12-16T09:05:00-03:00'), foraDeOrdem: true },
      versao: 3,
      versaoDoRegistro: 7,
    })

    expect(nova.pontos.map((p) => p.id)).toEqual(['p1', 'p2', 'p3'])
    expect(nova.versaoDoRegistro).toBe(7)

    const anulado = comPonto(nova, {
      id: 'cir-1',
      ponto: { ...ponto('p1', '2026-12-16T09:00:00-03:00'), anuladoEm: 'agora' },
      versao: 3,
      versaoDoRegistro: 8,
    })
    expect(anulado.pontos).toHaveLength(3)
    expect(anulado.pontos[0]!.anuladoEm).toBe('agora')
  })
})
