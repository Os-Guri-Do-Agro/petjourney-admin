/**
 * Os chamados de suporte pela API (PJ-B9Z9TK): abrir sai com a `Idempotency-Key` e o parceiro; o
 * anexo vai em multipart, campo `file`, na mensagem do chamado; a lista manda só os filtros
 * preenchidos.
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

  return import('../suporte-service')
}

function responder(data: unknown, status = 200) {
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(
    async () =>
      new Response(JSON.stringify({ statusCode: status, message: 'ok', data }), {
        status,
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
    corpo: init?.body,
    chave: new Headers(init?.headers).get('Idempotency-Key'),
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('chamados de suporte pela API', () => {
  it('abre o chamado com a chave e o parceiro, e devolve o chamado inteiro', async () => {
    const { abrirChamado } = await loadService()
    const fetchMock = responder({ id: 'ch1', protocolo: 'SUP-2026-000123' }, 201)
    const corpo = {
      categoria: 'PROBLEMA' as const,
      assunto: 'QA 17/12 teste',
      descricao: 'Chamado de teste, pode fechar.',
      tela: 'clinica.agenda',
    }

    const chamado = await abrirChamado(corpo, 'chave-1', { parceiroId: 'p1' })

    const pedido = ultima(fetchMock)
    expect(pedido.metodo).toBe('POST')
    expect(pedido.caminho).toBe('/parceiro/portal/suporte/chamados?parceiroId=p1')
    expect(pedido.chave).toBe('chave-1')
    expect(JSON.parse(String(pedido.corpo))).toEqual(corpo)
    expect(chamado.protocolo).toBe('SUP-2026-000123')
  })

  it('manda o anexo em multipart, campo file, na mensagem do chamado', async () => {
    const { anexarNoChamado } = await loadService()
    const fetchMock = responder({ id: 'a1', nome: 'tela.png', mimetype: 'image/png', tamanho: 4 })
    const arquivo = new File(['png!'], 'tela.png', { type: 'image/png' })

    await anexarNoChamado('ch 1', 'm1', arquivo, { parceiroId: 'p1' })

    const pedido = ultima(fetchMock)
    expect(pedido.metodo).toBe('POST')
    expect(pedido.caminho).toBe(
      '/parceiro/portal/suporte/chamados/ch%201/mensagens/m1/anexos?parceiroId=p1',
    )
    expect(pedido.corpo).toBeInstanceOf(FormData)
    expect((pedido.corpo as FormData).get('file')).toBe(arquivo)
  })

  it('lista com só os filtros preenchidos', async () => {
    const { listarChamados } = await loadService()
    const fetchMock = responder({ data: [], meta: { total: 0 } })

    await listarChamados({ limit: 50 }, { parceiroId: 'p1' })
    expect(ultima(fetchMock).caminho).toBe(
      '/parceiro/portal/suporte/chamados?parceiroId=p1&limit=50',
    )

    await listarChamados(
      { escopo: 'clinica', status: 'EM_ANDAMENTO', page: 2 },
      { parceiroId: 'p1' },
    )
    expect(ultima(fetchMock).caminho).toBe(
      '/parceiro/portal/suporte/chamados?parceiroId=p1&escopo=clinica&status=EM_ANDAMENTO&page=2',
    )
  })

  it('lê o chamado e as mensagens anteriores pelo cursor', async () => {
    const { lerChamado, mensagensAnteriores } = await loadService()
    const fetchMock = responder({ mensagens: [], maisAntigas: null })

    await lerChamado('ch1', { parceiroId: 'p1' })
    expect(ultima(fetchMock).caminho).toBe('/parceiro/portal/suporte/chamados/ch1?parceiroId=p1')

    await mensagensAnteriores('ch1', 'm 9', { parceiroId: 'p1' })
    expect(ultima(fetchMock).caminho).toBe(
      '/parceiro/portal/suporte/chamados/ch1/mensagens?parceiroId=p1&antesDe=m+9&limit=50',
    )
  })

  it('responde com a chave e o texto; resolve; pede a URL do anexo', async () => {
    const { responderChamado, resolverChamado, urlDoAnexoDoChamado } = await loadService()
    const fetchMock = responder({ id: 'ch1' })

    await responderChamado('ch1', '<b>oi</b>', 'chave-2', { parceiroId: 'p1' })
    let pedido = ultima(fetchMock)
    expect(pedido.metodo).toBe('POST')
    expect(pedido.caminho).toBe('/parceiro/portal/suporte/chamados/ch1/mensagens?parceiroId=p1')
    expect(pedido.chave).toBe('chave-2')
    expect(JSON.parse(String(pedido.corpo))).toEqual({ texto: '<b>oi</b>' })

    await resolverChamado('ch1', { parceiroId: 'p1' })
    pedido = ultima(fetchMock)
    expect(pedido.metodo).toBe('POST')
    expect(pedido.caminho).toBe('/parceiro/portal/suporte/chamados/ch1/resolver?parceiroId=p1')

    await urlDoAnexoDoChamado('ch1', 'a1', { parceiroId: 'p1' })
    pedido = ultima(fetchMock)
    expect(pedido.metodo).toBe('GET')
    expect(pedido.caminho).toBe('/parceiro/portal/suporte/chamados/ch1/anexos/a1/url?parceiroId=p1')
  })
})
