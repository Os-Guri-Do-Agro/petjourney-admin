/**
 * O PDF da receita cancelada pela API (ttl-nao-e-teto, PJ-PB2UB4): a rota de arquivo, com o token e
 * sem cache, e o 503 da leitura com o código e a frase da API.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/service/auth/auth-session', () => ({
  getAccessToken: () => 'token-de-teste',
  clearAuthSession: vi.fn<() => void>(),
}))

async function carregar() {
  vi.resetModules()
  vi.stubEnv('VITE_API_URL', 'https://api.exemplo.test')
  return import('../receitas-service')
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('o PDF da receita cancelada, pela API', () => {
  it('pede o arquivo com o token, sem cache, e devolve o blob', async () => {
    const receitas = await carregar()
    /* Corpo em texto, e não um Blob: o Response do Node 22 (o do CI) não lê o Blob do jsdom. */
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('%PDF-1.4', {
        status: 200,
        headers: { 'content-type': 'application/pdf', 'cache-control': 'no-store, private' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const pdf = await receitas.arquivoDoPdfDaReceita('rec-1', { parceiroId: 'p-1' })

    const [url, init] = fetchMock.mock.calls[0]!
    expect(String(url)).toBe(
      'https://api.exemplo.test/parceiro/portal/clinica/receitas/rec-1/pdf/arquivo?parceiroId=p-1',
    )
    expect(init?.cache).toBe('no-store')
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-de-teste')
    expect(pdf.type).toBe('application/pdf')
  })

  it('o 503 da leitura vira ApiError com PDF_INDISPONIVEL_NA_LEITURA e a frase da API', async () => {
    const receitas = await carregar()
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(
        new Response(
          JSON.stringify({
            statusCode: 503,
            message: 'O PDF não está disponível agora.',
            codigo: 'PDF_INDISPONIVEL_NA_LEITURA',
          }),
          { status: 503, headers: { 'content-type': 'application/json' } },
        ),
      ),
    )

    await expect(receitas.arquivoDoPdfDaReceita('rec-1')).rejects.toMatchObject({
      statusCode: 503,
      codigo: 'PDF_INDISPONIVEL_NA_LEITURA',
      message: 'O PDF não está disponível agora.',
    })
  })
})
