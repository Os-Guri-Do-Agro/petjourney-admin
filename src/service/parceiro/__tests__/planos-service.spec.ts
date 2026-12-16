/**
 * Os modelos de plano de acompanhamento pela API (PJ-VQD00P): as rotas dos dois escopos, o criar e o
 * duplicar com a Idempotency-Key, o editar com a versão, a ordem com a lista inteira e a conta dos
 * passos no plano (a repetição conta todas as vezes).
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

const LISTA = { itens: [], limites: { ativos: 0, maximoDeAtivos: 100 } }

describe('modelos de plano pela API', () => {
  it('lista os da clínica e os seus, cada um na rota dele, com os arquivados só quando pedidos', async () => {
    const { listarModelosDePlano } = await loadService()
    const fetchMock = responder(LISTA)

    await listarModelosDePlano('CLINICA', {}, { parceiroId: 'p1' })
    expect(ultima(fetchMock).caminho).toBe('/parceiro/portal/clinica/planos-modelo?parceiroId=p1')

    await listarModelosDePlano('PESSOAL', { arquivados: true }, { parceiroId: 'p1' })
    expect(ultima(fetchMock).caminho).toBe(
      '/parceiro/portal/clinica/meus-planos-modelo?parceiroId=p1&arquivados=true',
    )
  })

  it('cria com a chave de idempotência e o corpo do contrato', async () => {
    const { criarModeloDePlano } = await loadService()
    const fetchMock = responder({ id: 'm1' })
    const corpo = {
      nome: 'Doença renal crônica',
      especies: ['GATO' as const],
      passos: [
        { kind: 'RETORNO' as const, diasApos: 15 },
        { kind: 'PESAGEM' as const, diasApos: 30, repeteACadaDias: 30, repeticoes: 6 },
      ],
    }

    await criarModeloDePlano('CLINICA', corpo, 'chave-1', { parceiroId: 'p1' })
    const chamada = ultima(fetchMock)
    expect(chamada.metodo).toBe('POST')
    expect(chamada.caminho).toBe('/parceiro/portal/clinica/planos-modelo?parceiroId=p1')
    expect(chamada.chave).toBe('chave-1')
    expect(chamada.corpo).toEqual(corpo)
  })

  it('edita com a versão, por PATCH, na rota do escopo', async () => {
    const { editarModeloDePlano } = await loadService()
    const fetchMock = responder({ id: 'm1' })

    await editarModeloDePlano('PESSOAL', 'm 1', { versao: 3, nome: 'Diabetes' })
    const chamada = ultima(fetchMock)
    expect(chamada.metodo).toBe('PATCH')
    expect(chamada.caminho).toBe('/parceiro/portal/clinica/meus-planos-modelo/m%201')
    expect(chamada.corpo).toEqual({ versao: 3, nome: 'Diabetes' })
  })

  it('duplica no escopo de destino: "copiar para os meus" vai na rota dos pessoais', async () => {
    const { duplicarModeloDePlano } = await loadService()
    const fetchMock = responder({ id: 'm2' })

    await duplicarModeloDePlano('PESSOAL', 'm1', 'chave-2', { parceiroId: 'p1' })
    const chamada = ultima(fetchMock)
    expect(chamada.metodo).toBe('POST')
    expect(chamada.caminho).toBe(
      '/parceiro/portal/clinica/meus-planos-modelo/m1/duplicar?parceiroId=p1',
    )
    expect(chamada.chave).toBe('chave-2')
    expect(chamada.corpo).toEqual({})
  })

  it('arquiva, desarquiva e manda a ordem nova com todos os ids', async () => {
    const { arquivarModeloDePlano, desarquivarModeloDePlano, ordenarModelosDePlano } =
      await loadService()
    const fetchMock = responder(LISTA)

    await arquivarModeloDePlano('CLINICA', 'm1')
    expect(ultima(fetchMock)).toMatchObject({
      metodo: 'POST',
      caminho: '/parceiro/portal/clinica/planos-modelo/m1/arquivar',
    })

    await desarquivarModeloDePlano('CLINICA', 'm1')
    expect(ultima(fetchMock).caminho).toBe('/parceiro/portal/clinica/planos-modelo/m1/desarquivar')

    await ordenarModelosDePlano('CLINICA', ['m2', 'm1'])
    expect(ultima(fetchMock)).toMatchObject({
      metodo: 'PUT',
      caminho: '/parceiro/portal/clinica/planos-modelo/ordem',
      corpo: { ids: ['m2', 'm1'] },
    })
  })

  it('conta os passos no plano como a API: a repetição conta todas as vezes', async () => {
    const { passosNoPlano } = await loadService()

    expect(
      passosNoPlano([{ repeticoes: null }, {}, { repeticoes: 6 }, { repeticoes: undefined }]),
    ).toBe(9)
  })
})
