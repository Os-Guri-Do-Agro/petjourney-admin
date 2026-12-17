/**
 * Finalizar, retificar, contato e liberar o resultado pela API (PJ-9SZOMI): as rotas, a
 * Idempotency-Key, e o 401 da senha da assinatura que não derruba a sessão (qualquer outro 401
 * derruba).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

const sessao = vi.hoisted(() => ({ limpar: vi.fn<() => void>() }))

vi.mock('@/service/auth/auth-session', () => ({
  getAccessToken: () => 'token-de-teste',
  clearAuthSession: sessao.limpar,
}))

const JSON_HEADERS = { 'content-type': 'application/json' }

async function carregar() {
  vi.resetModules()
  vi.stubEnv('VITE_API_URL', 'https://api.exemplo.test')
  return import('../exames-service')
}

function responder(data: unknown, status = 200) {
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockImplementation(
      async () =>
        new Response(
          JSON.stringify(status >= 400 ? data : { statusCode: status, message: 'ok', data }),
          { status, headers: JSON_HEADERS },
        ),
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
  sessao.limpar.mockReset()
})

describe('exames-service: finalizar e liberar', () => {
  it('finaliza com a chave de idempotência e a senha no corpo', async () => {
    const exames = await carregar()
    const fetchMock = responder({ id: 'r1', status: 'FINAL' })

    await exames.finalizarResultado('r1', { versao: 3, senha: 'segredo' }, 'chave-1', {
      parceiroId: 'p1',
    })

    expect(ultima(fetchMock)).toEqual({
      metodo: 'POST',
      caminho: '/parceiro/portal/clinica/resultados/r1/finalizar?parceiroId=p1',
      corpo: { versao: 3, senha: 'segredo' },
      chave: 'chave-1',
    })
  })

  it('o 401 da senha da assinatura não derruba a sessão; outro 401 derruba', async () => {
    const exames = await carregar()
    responder(
      { statusCode: 401, message: 'Confirme a sua senha.', codigo: 'ASSINATURA_SENHA_EXIGIDA' },
      401,
    )
    await expect(
      exames.retificarResultado('r1', { versao: 2, motivo: 'Valor errado', valores: [] }, 'c'),
    ).rejects.toMatchObject({ codigo: 'ASSINATURA_SENHA_EXIGIDA' })
    expect(sessao.limpar).not.toHaveBeenCalled()

    responder({ statusCode: 401, message: 'Sessão expirada.' }, 401)
    await expect(exames.finalizarResultado('r1', { versao: 2 }, 'c')).rejects.toBeTruthy()
    expect(sessao.limpar).toHaveBeenCalledTimes(1)
  })

  it('registra o contato e libera nas rotas do resultado, sem chave', async () => {
    const exames = await carregar()
    const fetchMock = responder({ id: 'r1', status: 'FINAL' })

    await exames.registrarContato('r1', { canal: 'TELEFONE', versao: 4 })
    expect(ultima(fetchMock)).toMatchObject({
      caminho: '/parceiro/portal/clinica/resultados/r1/contato',
      corpo: { canal: 'TELEFONE', versao: 4 },
      chave: null,
    })

    await exames.liberarResultado('r1', { versao: 5 })
    expect(ultima(fetchMock)).toMatchObject({
      caminho: '/parceiro/portal/clinica/resultados/r1/liberar',
      corpo: { versao: 5 },
    })
  })
})
