/**
 * Os kits de prescrição pela API (PJ-4F5HPF): as rotas dos dois escopos, o criar e o duplicar com a
 * Idempotency-Key, o editar com a versão, a ordem com a lista inteira, o item sem dose e as rotas
 * sem corpo sem `Content-Type` (o Fastify responde 400 ao JSON vazio).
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

  return import('../protocolos-service')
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
  const cabecalhos = new Headers(init?.headers)
  return {
    metodo: init?.method ?? 'GET',
    caminho: `${endereco.pathname}${endereco.search}`,
    corpo: init?.body ? JSON.parse(String(init.body)) : undefined,
    chave: cabecalhos.get('Idempotency-Key'),
    tipo: cabecalhos.get('Content-Type'),
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const LISTA = { itens: [], limites: { ativos: 0, maximoDeAtivos: 200 } }

describe('kits de prescrição pela API', () => {
  it('lista os da clínica e os seus, cada um na rota dele, com os arquivados só quando pedidos', async () => {
    const { listarKits } = await loadService()
    const fetchMock = responder(LISTA)

    await listarKits('CLINICA', {}, { parceiroId: 'p1' })
    expect(ultima(fetchMock).caminho).toBe('/parceiro/portal/clinica/protocolos?parceiroId=p1')

    await listarKits('PESSOAL', { arquivados: true }, { parceiroId: 'p1' })
    expect(ultima(fetchMock).caminho).toBe(
      '/parceiro/portal/clinica/meus-protocolos?parceiroId=p1&arquivados=true',
    )
  })

  it('cria com a chave de idempotência e o remédio só com o ponto da faixa, nunca a dose', async () => {
    const { criarKit } = await loadService()
    const fetchMock = responder({ id: 'k1' })
    const corpo = {
      nome: 'Gastroenterite aguda',
      especies: ['CACHORRO' as const],
      itens: [
        {
          tipo: 'MEDICAMENTO' as const,
          medicamentoId: 'med-1',
          via: 'ORAL' as const,
          frequenciaHoras: 12,
          duracaoDias: 5,
          pontoDaFaixa: 'MEIO' as const,
          instrucoes: 'Com comida',
          critico: false,
        },
        { tipo: 'EXAME' as const, exameId: 'ex-1' },
        { tipo: 'ORIENTACAO' as const, orientacao: 'Água à vontade' },
      ],
    }

    await criarKit('CLINICA', corpo, 'chave-1', { parceiroId: 'p1' })
    const chamada = ultima(fetchMock)
    expect(chamada.metodo).toBe('POST')
    expect(chamada.caminho).toBe('/parceiro/portal/clinica/protocolos?parceiroId=p1')
    expect(chamada.chave).toBe('chave-1')
    expect(chamada.corpo).toEqual(corpo)
    expect(JSON.stringify(chamada.corpo)).not.toMatch(/mgPorKg|quantidade|fracao/)
  })

  it('edita com a versão e lê o kit inteiro no escopo dele', async () => {
    const { editarKit, obterKit } = await loadService()
    const fetchMock = responder({ id: 'k1', versao: 3 })

    await editarKit('PESSOAL', 'k1', { versao: 2, nome: 'Novo nome' }, { parceiroId: 'p1' })
    expect(ultima(fetchMock)).toMatchObject({
      metodo: 'PATCH',
      caminho: '/parceiro/portal/clinica/meus-protocolos/k1?parceiroId=p1',
      corpo: { versao: 2, nome: 'Novo nome' },
    })

    await obterKit('CLINICA', 'k 1')
    expect(ultima(fetchMock)).toMatchObject({
      metodo: 'GET',
      caminho: '/parceiro/portal/clinica/protocolos/k%201',
    })
  })

  it('"copiar para os meus" duplica pela rota dos pessoais, com a chave', async () => {
    const { duplicarKit } = await loadService()
    const fetchMock = responder({ id: 'k2' })

    await duplicarKit('PESSOAL', 'k1', 'chave-2', { parceiroId: 'p1' })
    expect(ultima(fetchMock)).toMatchObject({
      metodo: 'POST',
      caminho: '/parceiro/portal/clinica/meus-protocolos/k1/duplicar?parceiroId=p1',
      chave: 'chave-2',
      corpo: {},
    })
  })

  it('arquivar e desarquivar vão sem corpo e sem Content-Type', async () => {
    const { arquivarKit, desarquivarKit } = await loadService()
    const fetchMock = responder({ id: 'k1' })

    await arquivarKit('CLINICA', 'k1', { parceiroId: 'p1' })
    expect(ultima(fetchMock)).toMatchObject({
      metodo: 'POST',
      caminho: '/parceiro/portal/clinica/protocolos/k1/arquivar?parceiroId=p1',
      corpo: undefined,
      tipo: null,
    })

    await desarquivarKit('PESSOAL', 'k1')
    expect(ultima(fetchMock)).toMatchObject({
      caminho: '/parceiro/portal/clinica/meus-protocolos/k1/desarquivar',
      corpo: undefined,
      tipo: null,
    })
  })

  it('a ordem manda todos os ativos, na ordem nova', async () => {
    const { ordenarKits } = await loadService()
    const fetchMock = responder(LISTA)

    await ordenarKits('CLINICA', ['k2', 'k1'], { parceiroId: 'p1' })
    expect(ultima(fetchMock)).toMatchObject({
      metodo: 'PUT',
      caminho: '/parceiro/portal/clinica/protocolos/ordem?parceiroId=p1',
      corpo: { ids: ['k2', 'k1'] },
    })
  })
})
