import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const JSON_HEADERS = { 'content-type': 'application/json' }

async function loadServices() {
  vi.resetModules()
  vi.stubEnv('VITE_API_URL', 'https://api.exemplo.test')

  return {
    ...(await import('../pendencias-service')),
    ...(await import('../avisos-service')),
  }
}

function mockFetch(data: unknown = {}) {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
    new Response(JSON.stringify({ statusCode: 200, message: 'ok', data }), {
      headers: JSON_HEADERS,
    }),
  )

  vi.stubGlobal('fetch', fetchMock)

  return fetchMock
}

function chamada(fetchMock: ReturnType<typeof mockFetch>) {
  const [url, init] = fetchMock.mock.calls[0] ?? []

  return { url: String(url), method: init?.method ?? 'GET', body: init?.body }
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('pendencias-service', () => {
  it('pede o menu inteiro numa chamada, pelo parceiro', async () => {
    const { listarPendencias } = await loadServices()
    const fetchMock = mockFetch([])

    await listarPendencias({ parceiroId: 'p1' })

    expect(chamada(fetchMock).url).toBe(
      'https://api.exemplo.test/parceiro/portal/pendencias?parceiroId=p1',
    )
  })

  it('a rota antiga da Clínica chega como a de hoje, com a busca junto', async () => {
    const { listarPendencias } = await loadServices()
    mockFetch([
      { chave: 'fila', modulo: 'CLINICA', rota: '/veterinario/fila', valor: 2, tom: 'NEUTRO' },
      { chave: 'x', modulo: 'CLINICA', rota: '/veterinario?aba=1', valor: 1, tom: 'NEUTRO' },
      {
        chave: 'convitesPendentes',
        modulo: 'PORTAL',
        rota: '/parceiro/equipe',
        valor: 0,
        tom: 'NEUTRO',
      },
      { chave: 'y', modulo: 'CLINICA', rota: '/veterinarios', valor: 1, tom: 'NEUTRO' },
    ])

    const lista = await listarPendencias({ parceiroId: 'p1' })

    expect(lista.map((item) => item.rota)).toEqual([
      '/clinica/fila',
      '/clinica?aba=1',
      '/parceiro/equipe',
      '/veterinarios',
    ])
  })

  it('os contadores da rotina do hotel chegam nas telas do portal', async () => {
    const { rotaDoPortal } = await loadServices()

    expect(rotaDoPortal('/hotel/prancheta')).toBe('/hotel/rotina')
    expect(rotaDoPortal('/hotel/passagem')).toBe('/hotel/rotina')
    expect(rotaDoPortal('/hotel/boletins')).toBe('/hotel/hospedes')
    expect(rotaDoPortal('/hotel/prancheta?filtro=x')).toBe('/hotel/rotina?filtro=x')
    expect(rotaDoPortal('/hotel/hospedes')).toBe('/hotel/hospedes')
    expect(rotaDoPortal('/hotel/boletins-velhos')).toBe('/hotel/boletins-velhos')
  })

  it('os passos de plano vencidos levam às Atividades, sem lista de planos na API (D47)', async () => {
    const { rotaDoPortal } = await loadServices()

    expect(rotaDoPortal('/clinica/planos?situacao=ATRASADO')).toBe('/clinica/atividades')
    expect(rotaDoPortal('/clinica/planos')).toBe('/clinica/atividades')
    expect(rotaDoPortal('/clinica/planos/pl1')).toBe('/clinica/planos/pl1')
    expect(rotaDoPortal('/clinica/planos-a-agendar')).toBe('/clinica/planos-a-agendar')
    expect(rotaDoPortal('/clinica/planos-modelo')).toBe('/clinica/planos-modelo')
  })

  it('a tela do contador é a rota sem a busca', async () => {
    const { telaDaRota } = await loadServices()

    expect(telaDaRota('/clinica/documentos?aceite=PENDENTE')).toBe('/clinica/documentos')
    expect(telaDaRota('/clinica/estoque')).toBe('/clinica/estoque')
  })
})

describe('avisos-service', () => {
  it('recorta o inbox pelo parceiro e pagina pelo cursor', async () => {
    const { listarAvisos } = await loadServices()
    const fetchMock = mockFetch({ itens: [], proximoCursor: null, naoLidas: 3 })

    await listarAvisos({ parceiroId: 'p1', cursor: 'n9', limit: 20 })

    expect(chamada(fetchMock).url).toBe(
      'https://api.exemplo.test/notificacao?parceiroId=p1&cursor=n9&limit=20',
    )
  })

  it('abrir um aviso grava o toque como vindo da lista', async () => {
    const { abrirAviso } = await loadServices()
    const fetchMock = mockFetch({ naoLidas: 0 })

    await abrirAviso('n1')

    const { url, method, body } = chamada(fetchMock)
    expect(url).toBe('https://api.exemplo.test/notificacao/n1/toque')
    expect(method).toBe('PATCH')
    expect(JSON.parse(String(body))).toEqual({ origem: 'INBOX' })
  })

  it('"marcar todas" vai sempre com o parceiro, para não marcar a conta inteira (N8)', async () => {
    const { marcarAvisosDoParceiroComoLidos } = await loadServices()
    const fetchMock = mockFetch({ atualizadas: 3, naoLidas: 2, naoLidasDoParceiro: 0 })

    const lidos = await marcarAvisosDoParceiroComoLidos('p1')

    expect(chamada(fetchMock)).toMatchObject({
      url: 'https://api.exemplo.test/notificacao/read-all?parceiroId=p1',
      method: 'PATCH',
    })
    expect(lidos).toEqual({ atualizadas: 3, naoLidas: 2, naoLidasDoParceiro: 0 })
  })
})
