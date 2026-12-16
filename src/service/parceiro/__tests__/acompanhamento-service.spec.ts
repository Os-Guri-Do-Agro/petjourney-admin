/**
 * Os acompanhamentos pela API (PJ-WRVOH6): a lista manda só os filtros preenchidos (o "sem contato"
 * só quando ligado) e o contato sai com a Idempotency-Key, `{}` sem nota e `{ nota }` com ela.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/service/auth/auth-session', () => ({
  getAccessToken: () => 'token-de-teste',
  clearAuthSession: vi.fn<() => void>(),
}))

const JSON_HEADERS = { 'content-type': 'application/json' }

async function loadService() {
  vi.resetModules()
  vi.stubEnv('VITE_API_URL', 'https://api.exemplo.test')

  return import('../acompanhamento-service')
}

function responder(data: unknown) {
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(
    async () =>
      new Response(JSON.stringify({ statusCode: 200, message: 'ok', data }), {
        status: 200,
        headers: JSON_HEADERS,
      }),
  )
  vi.stubGlobal('fetch', fetchMock)

  return fetchMock
}

function ultima(fetchMock: ReturnType<typeof responder>) {
  const [url, init] = fetchMock.mock.calls[fetchMock.mock.calls.length - 1]!
  const endereco = new URL(String(url))
  return {
    metodo: init?.method ?? 'GET',
    caminho: `${endereco.pathname}${endereco.search}`,
    corpoCru: init?.body ? String(init.body) : undefined,
    chave: new Headers(init?.headers).get('Idempotency-Key'),
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('acompanhamentos pela API', () => {
  it('abre a piora sem contato com os dois filtros e o parceiro', async () => {
    const { listarAcompanhamentos } = await loadService()
    const fetchMock = responder({ fuso: 'America/Sao_Paulo', itens: [], proximoCursor: null })
    await listarAcompanhamentos({ situacao: 'PIOR', semContato: true }, { parceiroId: 'p1' })
    expect(ultima(fetchMock).caminho).toBe(
      '/parceiro/portal/clinica/acompanhamentos?parceiroId=p1&situacao=PIOR&semContato=true',
    )
  })

  it('não manda o "sem contato" desligado nem o que está vazio; o cursor segue', async () => {
    const { listarAcompanhamentos } = await loadService()
    const fetchMock = responder({ fuso: 'America/Sao_Paulo', itens: [], proximoCursor: null })
    await listarAcompanhamentos(
      { situacao: null, semContato: false, pacienteId: 'pac-1', cursor: 'c2' },
      { parceiroId: 'p1' },
    )
    expect(ultima(fetchMock).caminho).toBe(
      '/parceiro/portal/clinica/acompanhamentos?parceiroId=p1&pacienteId=pac-1&cursor=c2',
    )
  })

  it('registra o contato sem nota com o corpo {} e a chave do pedido', async () => {
    const { registrarContatoDoAcompanhamento } = await loadService()
    const fetchMock = responder({ id: 'ac-1' })
    await registrarContatoDoAcompanhamento('ac-1', '   ', 'chave-1', { parceiroId: 'p1' })
    expect(ultima(fetchMock)).toEqual({
      metodo: 'POST',
      caminho: '/parceiro/portal/clinica/acompanhamentos/ac-1/contato?parceiroId=p1',
      corpoCru: '{}',
      chave: 'chave-1',
    })
  })

  it('registra o contato com a nota aparada', async () => {
    const { registrarContatoDoAcompanhamento } = await loadService()
    const fetchMock = responder({ id: 'ac-1' })
    await registrarContatoDoAcompanhamento('ac-1', '  Vem amanhã às 9 h. ', 'chave-2')
    expect(ultima(fetchMock).corpoCru).toBe('{"nota":"Vem amanhã às 9 h."}')
  })
})
