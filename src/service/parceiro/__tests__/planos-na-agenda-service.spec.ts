/**
 * O plano ligado à agenda e ao pedido de exame (PJ-JX6DQV): a lista "a agendar" da recepção por
 * cursor, agendar o retorno e ligar um horário com a Idempotency-Key, ligar o pedido de exame, e o
 * período do passo como a API confere (7 dias antes da data-alvo até o fim da tolerância).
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

  return import('../planos-service')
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
    corpo: init?.body ? JSON.parse(String(init.body)) : undefined,
    chave: new Headers(init?.headers).get('Idempotency-Key'),
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const C = '/parceiro/portal/clinica'

describe('o plano na agenda pela API', () => {
  it('lê a lista "a agendar" por cursor, com o parceiro', async () => {
    const { listarPassosAAgendar } = await loadService()
    const fetchMock = responder({ hoje: '2026-12-17', itens: [], proximoCursor: null })

    const pagina = await listarPassosAAgendar({}, { parceiroId: 'p1' })
    expect(pagina.hoje).toBe('2026-12-17')
    expect(ultima(fetchMock).caminho).toBe(`${C}/planos-a-agendar?parceiroId=p1&limit=50`)

    await listarPassosAAgendar({ cursor: 'c2', limit: 20 })
    expect(ultima(fetchMock).caminho).toBe(`${C}/planos-a-agendar?cursor=c2&limit=20`)
  })

  it('agenda o retorno do passo com o tipo, o horário e a chave', async () => {
    const { agendarPasso } = await loadService()
    const fetchMock = responder({ id: 'ag1', agendamentos: [], desfazerToken: 't1' })

    const mutacao = await agendarPasso(
      'ps1',
      { tipoId: 'tp1', inicio: '2026-12-18T09:00:00-03:00', profissionalId: 'pr1' },
      'k1',
    )
    expect(mutacao.desfazerToken).toBe('t1')
    expect(ultima(fetchMock)).toEqual({
      metodo: 'POST',
      caminho: `${C}/planos/passos/ps1/agendar`,
      corpo: { tipoId: 'tp1', inicio: '2026-12-18T09:00:00-03:00', profissionalId: 'pr1' },
      chave: 'k1',
    })
  })

  it('liga um horário e um pedido de exame ao passo, cada um com a sua chave', async () => {
    const { vincularAgendamento, vincularPedido } = await loadService()
    const fetchMock = responder({ id: 'ps1' })

    await vincularAgendamento('ps1', 'ag9', 'k2', { parceiroId: 'p1' })
    expect(ultima(fetchMock)).toEqual({
      metodo: 'POST',
      caminho: `${C}/planos/passos/ps1/vincular-agendamento?parceiroId=p1`,
      corpo: { agendamentoId: 'ag9' },
      chave: 'k2',
    })

    await vincularPedido('ps2', 'pe7', 'k3')
    expect(ultima(fetchMock)).toEqual({
      metodo: 'POST',
      caminho: `${C}/planos/passos/ps2/vincular-pedido`,
      corpo: { pedidoId: 'pe7' },
      chave: 'k3',
    })
  })

  it('conta o período do passo de 7 dias antes da data-alvo até o fim da tolerância', async () => {
    const { janelaDoPasso, somarDiasAoDia } = await loadService()

    expect(janelaDoPasso({ dataAlvo: '2026-12-18', toleranciaDias: 3 })).toEqual({
      de: '2026-12-11',
      ate: '2026-12-21',
    })
    expect(janelaDoPasso({ dataAlvo: '2027-01-02', toleranciaDias: 0 })).toEqual({
      de: '2026-12-26',
      ate: '2027-01-02',
    })
    expect(somarDiasAoDia('2026-02-27', 2)).toBe('2026-03-01')
  })

  it('lê a janela do 422 FORA_DA_JANELA, e nada quando ela não veio', async () => {
    const { janelaDoErro } = await loadService()

    expect(janelaDoErro({ janela: { de: '2026-12-11', ate: '2026-12-21' } })).toEqual({
      de: '2026-12-11',
      ate: '2026-12-21',
    })
    expect(
      janelaDoErro({ janela: { de: '2026-12-11T00:00:00-03:00', ate: '2026-12-21' } }),
    ).toEqual({ de: '2026-12-11', ate: '2026-12-21' })
    expect(janelaDoErro({})).toBeNull()
    expect(janelaDoErro({ janela: 'x' })).toBeNull()
    expect(janelaDoErro(undefined)).toBeNull()
  })
})
