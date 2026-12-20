import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const JSON_HEADERS = { 'content-type': 'application/json' }
const HTML_HEADERS = { 'content-type': 'text/html; charset=utf-8' }

async function loadApi(baseUrl: string | undefined) {
  vi.resetModules()

  vi.stubEnv('VITE_API_URL', baseUrl ?? '')

  return import('../api')
}

function mockFetch(response: Response) {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(response)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('apiFetch', () => {
  it('falha com causa nomeada quando a build não tem base URL', async () => {
    const { apiFetch, ApiError } = await loadApi(undefined)
    const fetchMock = mockFetch(new Response('{}', { headers: JSON_HEADERS }))

    await expect(apiFetch('/auth/login')).rejects.toMatchObject({
      reason: 'API_URL_MISSING',
    })
    await expect(apiFetch('/auth/login')).rejects.toBeInstanceOf(ApiError)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejeita 200 que devolve HTML em vez de JSON (fallback do SPA)', async () => {
    const { apiFetch } = await loadApi('https://api.exemplo.test')
    mockFetch(new Response('<!DOCTYPE html><html></html>', { headers: HTML_HEADERS }))

    await expect(apiFetch('/auth/login', { method: 'POST', body: '{}' })).rejects.toMatchObject({
      statusCode: 200,
      reason: 'RESPOSTA_NAO_JSON',
    })
  })

  it('sem rede: a frase da casa no lugar do "Failed to fetch" do navegador', async () => {
    const { apiFetch, ApiError } = await loadApi('https://api.exemplo.test')
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch')),
    )

    const erro = await apiFetch('/clinica/pacientes').catch((e: unknown) => e)

    expect(erro).toBeInstanceOf(ApiError)
    expect(erro).toMatchObject({ statusCode: 0, reason: 'SEM_CONEXAO' })
    expect((erro as Error).message).not.toContain('Failed to fetch')
  })

  it('cancelamento de propósito (AbortError) segue como veio', async () => {
    const { apiFetch } = await loadApi('https://api.exemplo.test')
    const abortado = new DOMException('The operation was aborted.', 'AbortError')
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(abortado))

    await expect(apiFetch('/clinica/pacientes')).rejects.toBe(abortado)
  })

  it('remove barra final da base para não gerar // no path', async () => {
    const { apiFetch } = await loadApi('https://api.exemplo.test/')
    const fetchMock = mockFetch(new Response('{"ok":true}', { headers: JSON_HEADERS }))

    await apiFetch('/auth/login')

    expect(fetchMock).toHaveBeenCalledWith('https://api.exemplo.test/auth/login', expect.anything())
  })

  it('completa com https a base sem protocolo, em vez de cair na origem do painel', async () => {
    const { apiFetch } = await loadApi('api.exemplo.test/')
    const fetchMock = mockFetch(new Response('{"ok":true}', { headers: JSON_HEADERS }))

    await apiFetch('/auth/login')

    expect(fetchMock).toHaveBeenCalledWith('https://api.exemplo.test/auth/login', expect.anything())
  })

  it('mantém o protocolo que a base já traz', async () => {
    const { getApiUrl } = await loadApi('http://localhost:3000')

    expect(getApiUrl()).toBe('http://localhost:3000')
  })

  it('aceita resposta sem corpo (204 de DELETE)', async () => {
    const { apiFetch } = await loadApi('https://api.exemplo.test')
    mockFetch(new Response(null, { status: 204 }))

    await expect(
      apiFetch('/parceiro/portal/equipe/1', { method: 'DELETE' }),
    ).resolves.toBeUndefined()
  })

  it('usa a message do backend quando o erro vem em JSON', async () => {
    const { apiFetch } = await loadApi('https://api.exemplo.test')
    mockFetch(
      new Response(
        JSON.stringify({ message: 'Credenciais inválidas', reason: 'INVALID_CREDENTIALS' }),
        {
          status: 401,
          headers: JSON_HEADERS,
        },
      ),
    )

    await expect(apiFetch('/auth/login')).rejects.toMatchObject({
      statusCode: 401,
      message: 'Credenciais inválidas',
      reason: 'INVALID_CREDENTIALS',
    })
  })

  it('guarda o codigo e o resto do corpo de erro (PJ-4BI7TE)', async () => {
    const { apiFetch } = await loadApi('https://api.exemplo.test')
    mockFetch(
      new Response(
        JSON.stringify({
          statusCode: 429,
          timestamp: '2026-10-28T22:00:00.000Z',
          path: '/auth/reset-password-authenticated',
          message: 'Muitas tentativas de senha. Aguarde alguns minutos e tente de novo.',
          codigo: 'SENHA_TENTATIVAS_EXCEDIDAS',
          tenteDeNovoEmSegundos: 840,
        }),
        { status: 429, headers: JSON_HEADERS },
      ),
    )

    const error = await apiFetch('/auth/reset-password-authenticated', {
      method: 'POST',
      body: '{}',
    }).catch((reason: unknown) => reason)

    expect(error).toMatchObject({
      statusCode: 429,
      codigo: 'SENHA_TENTATIVAS_EXCEDIDAS',
      detalhes: { tenteDeNovoEmSegundos: 840 },
    })
  })

  it('não tenta parsear corpo de erro quando o gateway devolve HTML', async () => {
    const { apiFetch } = await loadApi('https://api.exemplo.test')
    mockFetch(new Response('<html>502 Bad Gateway</html>', { status: 502, headers: HTML_HEADERS }))

    const error = await apiFetch('/auth/login').catch((reason: unknown) => reason)

    expect(error).toMatchObject({ statusCode: 502 })
    // A message é a frase traduzida do servidor fora do ar, nunca o HTML do gateway.
    expect((error as Error).message).not.toContain('<html>')
    expect((error as Error).message).not.toBe('')
  })

  it('5xx genérico não mostra o texto do servidor em inglês', async () => {
    const { apiFetch } = await loadApi('https://api.exemplo.test')
    mockFetch(
      new Response(JSON.stringify({ statusCode: 500, message: 'Internal server error' }), {
        status: 500,
        headers: JSON_HEADERS,
      }),
    )

    const error = await apiFetch('/parceiro/portal/dashboard').catch((reason: unknown) => reason)

    expect(error).toMatchObject({ statusCode: 500 })
    expect((error as Error).message).not.toContain('Internal server error')
  })

  it('5xx com codigo mantém a mensagem da API, que já vem traduzida', async () => {
    const { apiFetch } = await loadApi('https://api.exemplo.test')
    mockFetch(
      new Response(JSON.stringify({ message: 'Serviço de QR fora do ar.', codigo: 'QR_FORA' }), {
        status: 503,
        headers: JSON_HEADERS,
      }),
    )

    await expect(apiFetch('/parceiro/portal/indicacao')).rejects.toMatchObject({
      statusCode: 503,
      codigo: 'QR_FORA',
      message: 'Serviço de QR fora do ar.',
    })
  })

  it('lista do validador (400) vira frase da casa, sem o texto técnico em inglês', async () => {
    const { apiFetch } = await loadApi('https://api.exemplo.test')
    mockFetch(
      new Response(
        JSON.stringify({
          statusCode: 400,
          message: ['token must be longer than or equal to 16 characters'],
          error: 'Bad Request',
        }),
        { status: 400, headers: JSON_HEADERS },
      ),
    )

    const error = await apiFetch('/parceiro/portal/equipe/convites/previa-por-link', {
      method: 'POST',
      body: '{"token":"abc"}',
    }).catch((reason: unknown) => reason)

    expect(error).toMatchObject({ statusCode: 400, error: 'Bad Request' })
    expect((error as Error).message).not.toContain('token must')
  })

  it('429 com tenteDeNovoEmSegundos diz quanto esperar, e o número fica nos detalhes (N51b)', async () => {
    const { apiFetch } = await loadApi('https://api.exemplo.test')
    const mensagem = 'Muitos pedidos em pouco tempo. Aguarde alguns minutos e tente de novo.'
    mockFetch(
      new Response(
        JSON.stringify({
          statusCode: 429,
          message: mensagem,
          codigo: 'ATENDIMENTO_TAXA_EXCEDIDA',
          limite: 600,
          tenteDeNovoEmSegundos: 90,
        }),
        { status: 429, headers: { ...JSON_HEADERS, 'Retry-After': '90' } },
      ),
    )

    const error = await apiFetch('/parceiro/portal/clinica/documentos').catch((e: unknown) => e)

    expect(error).toMatchObject({
      statusCode: 429,
      codigo: 'ATENDIMENTO_TAXA_EXCEDIDA',
      detalhes: { limite: 600, tenteDeNovoEmSegundos: 90 },
    })
    const texto = (error as Error).message
    expect(texto.startsWith(mensagem)).toBe(true)
    expect(texto.length).toBeGreaterThan(mensagem.length)
    expect(texto).toContain('2')
  })

  it('429 sem tenteDeNovoEmSegundos fica com a frase da API como veio', async () => {
    const { apiFetch } = await loadApi('https://api.exemplo.test')
    mockFetch(
      new Response(JSON.stringify({ statusCode: 429, message: 'Aguarde.', codigo: 'X' }), {
        status: 429,
        headers: JSON_HEADERS,
      }),
    )

    await expect(apiFetch('/parceiro/portal/x')).rejects.toMatchObject({ message: 'Aguarde.' })
  })

  it('espera de uma hora ou mais vai em horas: o teto de upload do dia espera até a meia-noite', async () => {
    const { apiFetch } = await loadApi('https://api.exemplo.test')
    const mensagem =
      'O estabelecimento chegou ao limite de arquivos enviados hoje. Tente de novo amanhã.'
    mockFetch(
      new Response(
        JSON.stringify({
          statusCode: 429,
          message: mensagem,
          codigo: 'PARCEIRO_UPLOAD_TETO_DIARIO',
          limiteMb: 200,
          tenteDeNovoEmSegundos: 32_000,
        }),
        { status: 429, headers: JSON_HEADERS },
      ),
    )

    const error = await apiFetch('/parceiro/portal/clinica/documentos').catch((e: unknown) => e)
    const texto = (error as Error).message

    expect(error).toMatchObject({
      codigo: 'PARCEIRO_UPLOAD_TETO_DIARIO',
      detalhes: { limiteMb: 200 },
    })
    expect(texto.startsWith(mensagem)).toBe(true)
    expect(texto).toContain('9')
    expect(texto).not.toContain('534')
  })
})

describe('apiFetch — 401 com sessão aberta', () => {
  /** Token que só expira em 2100: o 401 é da API, não do relógio. */
  const TOKEN = `x.${btoa(JSON.stringify({ userId: 'u-1', exp: 4102444800 }))}.y`

  function resposta401() {
    return new Response(JSON.stringify({ message: 'A senha antiga está incorreta' }), {
      status: 401,
      headers: JSON_HEADERS,
    })
  }

  it('sessão que caiu: limpa o token e avisa a raiz', async () => {
    const { apiFetch, EVENTO_SESSAO_EXPIRADA } = await loadApi('https://api.exemplo.test')
    localStorage.setItem('access_token', TOKEN)
    mockFetch(resposta401())
    const ouvinte = vi.fn<() => void>()
    window.addEventListener(EVENTO_SESSAO_EXPIRADA, ouvinte)

    await expect(apiFetch('/parceiro/portal/status')).rejects.toMatchObject({ statusCode: 401 })

    expect(localStorage.getItem('access_token')).toBeNull()
    expect(ouvinte).toHaveBeenCalledTimes(1)
    window.removeEventListener(EVENTO_SESSAO_EXPIRADA, ouvinte)
  })

  it('senha atual errada na troca de senha: o 401 é do campo e a sessão fica', async () => {
    const { apiFetch, EVENTO_SESSAO_EXPIRADA } = await loadApi('https://api.exemplo.test')
    localStorage.setItem('access_token', TOKEN)
    mockFetch(resposta401())
    const ouvinte = vi.fn<() => void>()
    window.addEventListener(EVENTO_SESSAO_EXPIRADA, ouvinte)

    await expect(
      apiFetch(
        '/auth/reset-password-authenticated',
        { method: 'POST', body: '{}' },
        { manterSessaoEm401: true },
      ),
    ).rejects.toMatchObject({ statusCode: 401, message: 'A senha antiga está incorreta' })

    expect(localStorage.getItem('access_token')).toBe(TOKEN)
    expect(ouvinte).not.toHaveBeenCalled()
    window.removeEventListener(EVENTO_SESSAO_EXPIRADA, ouvinte)
  })

  it('token que venceu com a página aberta: some, avisa a raiz uma vez e a chamada vai sem ele', async () => {
    /* Relato de 20/12/2026: o token vencia, a chamada ia sem ele, o 401 voltava "sem sessão" e a
       pessoa ficava na tela, sem menu e sem ir à entrada. */
    const vencido = `x.${btoa(JSON.stringify({ userId: 'u-1', exp: 1_000_000 }))}.y`
    const { apiFetch, EVENTO_SESSAO_EXPIRADA } = await loadApi('https://api.exemplo.test')
    localStorage.setItem('access_token', vencido)
    localStorage.setItem('refresh_token', 'r-1')
    const fetchMock = mockFetch(resposta401())
    const ouvinte = vi.fn<() => void>()
    window.addEventListener(EVENTO_SESSAO_EXPIRADA, ouvinte)

    await expect(apiFetch('/parceiro/portal/status')).rejects.toMatchObject({ statusCode: 401 })
    await expect(apiFetch('/parceiro/portal/eu')).rejects.toMatchObject({ statusCode: 401 })

    expect(localStorage.getItem('access_token')).toBeNull()
    expect(localStorage.getItem('refresh_token')).toBeNull()
    expect(ouvinte).toHaveBeenCalledTimes(1)
    const cabecalhos = new Headers(fetchMock.mock.calls[0]?.[1]?.headers)
    expect(cabecalhos.has('Authorization')).toBe(false)
    window.removeEventListener(EVENTO_SESSAO_EXPIRADA, ouvinte)
  })

  it('401 do login, sem sessão, não dispara o aviso de sessão expirada', async () => {
    const { apiFetch, EVENTO_SESSAO_EXPIRADA } = await loadApi('https://api.exemplo.test')
    mockFetch(resposta401())
    const ouvinte = vi.fn<() => void>()
    window.addEventListener(EVENTO_SESSAO_EXPIRADA, ouvinte)

    await expect(apiFetch('/auth/login', { method: 'POST', body: '{}' })).rejects.toMatchObject({
      statusCode: 401,
    })

    expect(ouvinte).not.toHaveBeenCalled()
    window.removeEventListener(EVENTO_SESSAO_EXPIRADA, ouvinte)
  })
})

describe('apiFetchArquivo (o PDF do recibo, PJ-SZUKG4)', () => {
  it('baixa o arquivo com o token e o idioma, e devolve o Blob', async () => {
    const token = `x.${btoa(JSON.stringify({ userId: 'u-1', exp: 4102444800 }))}.y`
    localStorage.setItem('access_token', token)
    const { apiFetchArquivo } = await loadApi('https://api.exemplo.test')
    const fetchMock = mockFetch(
      new Response('%PDF-1.7', { headers: { 'content-type': 'application/pdf' } }),
    )

    const pdf = await apiFetchArquivo('/parceiro/portal/financeiro/comandas/c1/recibo')

    expect(await pdf.text()).toBe('%PDF-1.7')
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('https://api.exemplo.test/parceiro/portal/financeiro/comandas/c1/recibo')
    const headers = new Headers(init?.headers)
    expect(headers.get('Authorization')).toBe(`Bearer ${token}`)
    expect(headers.get('Accept-Language')).toBeTruthy()
  })

  it('a recusa da API vira ApiError com o código, como no JSON', async () => {
    const { apiFetchArquivo, ApiError } = await loadApi('https://api.exemplo.test')
    mockFetch(
      new Response(
        JSON.stringify({ message: 'Muitos recibos sendo gerados.', codigo: 'RECIBO_OCUPADO' }),
        { status: 503, headers: JSON_HEADERS },
      ),
    )

    const erro = await apiFetchArquivo('/recibo').catch((e: unknown) => e)

    expect(erro).toBeInstanceOf(ApiError)
    expect(erro).toMatchObject({ statusCode: 503, codigo: 'RECIBO_OCUPADO' })
  })
})

describe('o tempo de espera na frase do erro', () => {
  it('o 503 de "ocupado" com tenteDeNovoEmSegundos ganha o tempo, como o 429', async () => {
    const { apiFetch } = await loadApi('https://api.exemplo.test')
    mockFetch(
      new Response(
        JSON.stringify({
          message: 'Muitos recibos sendo gerados agora.',
          codigo: 'RECIBO_OCUPADO',
          tenteDeNovoEmSegundos: 20,
        }),
        { status: 503, headers: JSON_HEADERS },
      ),
    )

    const erro = (await apiFetch('/recibo/link', { method: 'POST', body: '{}' }).catch(
      (e: unknown) => e,
    )) as Error

    expect(erro.message).toContain('Muitos recibos sendo gerados agora.')
    expect(erro.message).toMatch(/^Muitos recibos sendo gerados agora\. .*\b20\b/)
  })
})
