import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

async function loadService() {
  vi.resetModules()
  vi.stubEnv('VITE_API_URL', 'https://api.exemplo.test')

  return import('../lgpd-service')
}

function mockFetch(resposta: () => Response) {
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => resposta())
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function envelope(data: unknown) {
  return new Response(JSON.stringify({ statusCode: 200, message: 'ok', data }), {
    headers: { 'content-type': 'application/json' },
  })
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('lgpd-service: consentimentos (PJ-KLSP99)', () => {
  it('manda só os filtros escolhidos, com o cursor da página seguinte', async () => {
    const { listarConsentimentos } = await loadService()
    const fetchMock = mockFetch(() =>
      envelope({ itens: [], proximoCursor: null, de: '2026-09-17', ate: '2026-12-15' }),
    )

    const pagina = await listarConsentimentos(
      {
        tipo: 'TERMO_CLINICO',
        estado: null,
        de: '2026-01-01',
        ate: '2026-03-31',
        clienteId: 'cli 1',
        cursor: 'c2',
        limit: 50,
      },
      { parceiroId: 'p1' },
    )

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      'https://api.exemplo.test/parceiro/portal/lgpd/consentimentos?parceiroId=p1&tipo=TERMO_CLINICO&de=2026-01-01&ate=2026-03-31&clienteId=cli+1&cursor=c2&limit=50',
    )
    expect(pagina.de).toBe('2026-09-17')
  })

  it('sem filtro, deixa o período com a API (os últimos 90 dias da clínica)', async () => {
    const { listarConsentimentos } = await loadService()
    const fetchMock = mockFetch(() =>
      envelope({ itens: [], proximoCursor: null, de: '2026-09-17', ate: '2026-12-15' }),
    )

    await listarConsentimentos({ limit: 50 })

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      'https://api.exemplo.test/parceiro/portal/lgpd/consentimentos?limit=50',
    )
  })

  it('o CSV vai pela mesma query, sem cursor, e volta como arquivo', async () => {
    const { baixarCsvDosConsentimentos } = await loadService()
    const conteudo = '﻿data;tipo\r\n'
    const fetchMock = mockFetch(
      () => new Response(conteudo, { headers: { 'content-type': 'text/csv; charset=utf-8' } }),
    )

    const arquivo = await baixarCsvDosConsentimentos(
      { tipo: null, estado: 'REVOGADO', de: '2026-12-01', ate: '2026-12-15' },
      { parceiroId: 'p1' },
    )

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      'https://api.exemplo.test/parceiro/portal/lgpd/consentimentos.csv?parceiroId=p1&estado=REVOGADO&de=2026-12-01&ate=2026-12-15',
    )
    expect(arquivo).toBeInstanceOf(Blob)
    expect(arquivo.size).toBeGreaterThan(0)
  })

  it('o arquivo salvo leva o período no nome', async () => {
    const { nomeDoCsv } = await loadService()
    expect(nomeDoCsv({ de: '2026-09-17', ate: '2026-12-15' })).toBe(
      'consentimentos_2026-09-17_2026-12-15.csv',
    )
  })
})
