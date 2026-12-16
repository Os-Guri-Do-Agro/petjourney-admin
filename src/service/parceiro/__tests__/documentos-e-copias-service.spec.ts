/**
 * Documentos clínicos, laudos e cópia do prontuário pela API (E4-06, PJ-0EK0TY): as rotas, a
 * Idempotency-Key e a senha do emitir (que não derruba a sessão), o multipart dos laudos e o filtro
 * dos pedidos de cópia.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

const sessao = vi.hoisted(() => ({ limpar: vi.fn() }))

vi.mock('@/service/auth/auth-session', () => ({
  getAccessToken: () => 'token-de-teste',
  clearAuthSession: sessao.limpar,
}))

const JSON_HEADERS = { 'content-type': 'application/json' }

async function carregar() {
  vi.resetModules()
  vi.stubEnv('VITE_API_URL', 'https://api.exemplo.test')

  return {
    documentos: await import('../documentos-service'),
    copias: await import('../copias-service'),
  }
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
  const headers = new Headers(init?.headers)
  return {
    metodo: init?.method ?? 'GET',
    caminho: `${endereco.pathname}${endereco.search}`,
    corpo: init?.body,
    chave: headers.get('Idempotency-Key'),
    tipo: headers.get('Content-Type'),
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  sessao.limpar.mockReset()
})

describe('documentos clínicos pela API', () => {
  it('a lista do paciente leva o atendimento só quando há um', async () => {
    const { documentos } = await carregar()
    const fetchMock = responder({ itens: [], proximoCursor: null })
    await documentos.listarDocumentosDoPaciente('pac-1', { atendimentoId: 'at-1' })
    expect(ultima(fetchMock).caminho).toBe(
      '/parceiro/portal/clinica/pacientes/pac-1/documentos?atendimentoId=at-1&limit=20',
    )
    await documentos.listarDocumentosDoPaciente('pac-1')
    expect(ultima(fetchMock).caminho).toBe(
      '/parceiro/portal/clinica/pacientes/pac-1/documentos?limit=20',
    )
  })

  it('a lista da clínica leva só os filtros escolhidos e nunca pede mais de 50 (N35)', async () => {
    const { documentos } = await carregar()
    const fetchMock = responder({ itens: [], proximoCursor: null })
    await documentos.listarDocumentosDaClinica({ aceite: 'PENDENTE' }, {}, { parceiroId: 'p-1' })
    expect(ultima(fetchMock).caminho).toBe(
      '/parceiro/portal/clinica/documentos?aceite=PENDENTE&limit=50&parceiroId=p-1',
    )
    await documentos.listarDocumentosDaClinica(
      { tipo: 'TERMO_RECUSA', status: 'EMITIDO', pacienteId: 'pac-1' },
      { cursor: 'c-2', limit: 100 },
    )
    expect(ultima(fetchMock).caminho).toBe(
      '/parceiro/portal/clinica/documentos?tipo=TERMO_RECUSA&status=EMITIDO&pacienteId=pac-1&cursor=c-2&limit=50',
    )
  })

  it('emitir leva a senha, o aceite pelo app e a Idempotency-Key', async () => {
    const { documentos } = await carregar()
    const fetchMock = responder({ id: 'doc-1' })
    await documentos.emitirDocumento('doc-1', { senha: 'segredo', aceitePeloApp: true }, 'chave-1')
    const pedido = ultima(fetchMock)
    expect(pedido).toMatchObject({
      metodo: 'POST',
      caminho: '/parceiro/portal/clinica/documentos/doc-1/emitir',
      chave: 'chave-1',
    })
    expect(JSON.parse(String(pedido.corpo))).toEqual({ senha: 'segredo', aceitePeloApp: true })
  })

  it('a senha errada no emitir não derruba a sessão', async () => {
    const { documentos } = await carregar()
    responder({ statusCode: 401, codigo: 'ASSINATURA_SENHA_INCORRETA', message: 'Senha' }, 401)
    await expect(
      documentos.emitirDocumento('doc-1', { senha: 'errada' }, 'chave-1'),
    ).rejects.toMatchObject({ codigo: 'ASSINATURA_SENHA_INCORRETA' })
    expect(sessao.limpar).not.toHaveBeenCalled()
  })

  it('os laudos vão em multipart, sem Content-Type de JSON', async () => {
    const { documentos } = await carregar()
    const fetchMock = responder({ itens: [] })
    const arquivo = new File(['%PDF-1.4'], 'hemograma.pdf', { type: 'application/pdf' })
    await documentos.anexarLaudos('at-1', {
      arquivos: [arquivo, arquivo],
      nomeDoExame: 'Hemograma',
      dataDoResultado: '2026-11-05',
    })
    const pedido = ultima(fetchMock)
    expect(pedido.caminho).toBe('/parceiro/portal/clinica/atendimentos/at-1/laudos')
    expect(pedido.tipo).toBeNull()
    const form = pedido.corpo as FormData
    expect(form.getAll('file')).toHaveLength(2)
    expect(form.get('nomeDoExame')).toBe('Hemograma')
    expect(form.get('dataDoResultado')).toBe('2026-11-05')
  })
})

describe('o PDF do documento anulado, pela API (PJ-V7KGUO)', () => {
  it('pede o arquivo com o token, sem cache, e devolve o blob', async () => {
    const { documentos } = await carregar()
    /* Corpo em texto, e não um Blob: o Response do Node 22 (o do CI) não lê o Blob do jsdom. */
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('%PDF-1.4', {
        status: 200,
        headers: { 'content-type': 'application/pdf', 'cache-control': 'no-store, private' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const pdf = await documentos.arquivoDoPdfDoDocumento('doc-1', { parceiroId: 'p-1' })

    const [url, init] = fetchMock.mock.calls[0]!
    expect(String(url)).toBe(
      'https://api.exemplo.test/parceiro/portal/clinica/documentos/doc-1/pdf/arquivo?parceiroId=p-1',
    )
    expect(init?.cache).toBe('no-store')
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-de-teste')
    expect(pdf.type).toBe('application/pdf')
  })

  it('o 429 OCUPADO vira ApiError com o código e o reason', async () => {
    const { documentos } = await carregar()
    responder(
      {
        statusCode: 429,
        message: 'Muitos PDFs abrindo agora.',
        codigo: 'PDF_LEITURA_TAXA_EXCEDIDA',
        reason: 'OCUPADO',
        tenteDeNovoEmSegundos: 5,
      },
      429,
    )

    await expect(documentos.arquivoDoPdfDoDocumento('doc-1')).rejects.toMatchObject({
      statusCode: 429,
      codigo: 'PDF_LEITURA_TAXA_EXCEDIDA',
      reason: 'OCUPADO',
      /* A frase da API ganha a espera (`tenteDeNovoEmSegundos`), como todo 429. */
      message: expect.stringContaining('Muitos PDFs abrindo agora.'),
    })
  })
})

describe('cópia do prontuário pela API', () => {
  it('a lista leva a situação e o limite', async () => {
    const { copias } = await carregar()
    const fetchMock = responder({ itens: [], proximoCursor: null })
    await copias.listarPedidosDeCopia({ situacao: 'ENCERRADOS', cursor: 'c2' })
    expect(ultima(fetchMock).caminho).toBe(
      '/parceiro/portal/clinica/pedidos-de-copia?situacao=ENCERRADOS&cursor=c2&limit=30',
    )
  })

  it('gerar com um período manda o de e o até; sem período, um corpo vazio', async () => {
    const { copias } = await carregar()
    const fetchMock = responder({ id: 'pc-1', status: 'GERANDO' }, 202)
    await copias.gerarCopia('pc-1', { de: '2026-01-01', ate: '2026-06-30' })
    let pedido = ultima(fetchMock)
    expect(pedido.caminho).toBe('/parceiro/portal/clinica/pedidos-de-copia/pc-1/gerar')
    expect(JSON.parse(String(pedido.corpo))).toEqual({ de: '2026-01-01', ate: '2026-06-30' })
    await copias.gerarCopia('pc-1')
    pedido = ultima(fetchMock)
    expect(JSON.parse(String(pedido.corpo))).toEqual({})
  })

  it('entregar leva o canal', async () => {
    const { copias } = await carregar()
    const fetchMock = responder({ id: 'pc-1', status: 'ENTREGUE' })
    await copias.entregarCopia('pc-1', 'EMAIL_DO_RESPONSAVEL', { parceiroId: 'p1' })
    const pedido = ultima(fetchMock)
    expect(pedido.caminho).toBe(
      '/parceiro/portal/clinica/pedidos-de-copia/pc-1/entregar?parceiroId=p1',
    )
    expect(JSON.parse(String(pedido.corpo))).toEqual({ canal: 'EMAIL_DO_RESPONSAVEL' })
  })

  it('só os pedidos sem fim pedem ação', async () => {
    const { copias } = await carregar()
    expect(
      (['ABERTO', 'PRORROGADO', 'GERANDO', 'PRONTO'] as const).every(copias.pedidoAberto),
    ).toBe(true)
    expect(
      (['ENTREGUE', 'RECUSADO', 'ENCERRADO_NA_EXCLUSAO'] as const).some(copias.pedidoAberto),
    ).toBe(false)
  })
})
