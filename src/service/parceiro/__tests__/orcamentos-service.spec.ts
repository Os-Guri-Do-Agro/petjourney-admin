/**
 * O orçamento do tratamento pela API (PJ-4DSDCA): a tabela para montar, a lista, criar com a
 * Idempotency-Key, editar o rascunho, enviar, revisar, cancelar com o motivo e o PDF, e as regras da
 * tela (o que cada situação deixa fazer, o tipo e a fase do item que vem da tabela, a leitura dos
 * erros com a linha, as linhas e o campo).
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('@/service/auth/auth-session', () => ({
  getAccessToken: () => 'token-de-teste',
  clearAuthSession: vi.fn<() => void>(),
}))

const JSON_HEADERS = { 'content-type': 'application/json' }

async function loadService() {
  vi.resetModules()
  vi.stubEnv('VITE_API_URL', 'https://api.exemplo.test')

  return import('../orcamentos-service')
}

function responder(data: unknown, status = 200) {
  const corpo = status < 300 ? { statusCode: status, message: 'ok', data } : data
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockImplementation(
      async () => new Response(JSON.stringify(corpo), { status, headers: JSON_HEADERS }),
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
    cache: init?.cache,
  }
}

/*
 * A primeira importação transforma o serviço e o cliente da API: com a máquina ocupada, isso passa
 * dos 5 s do primeiro teste. Aquecida aqui, cada teste só reimporta do cache.
 */
beforeAll(async () => {
  await import('../orcamentos-service')
}, 60_000)

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const B = '/parceiro/portal/clinica/orcamentos'

describe('o orçamento do tratamento pela API', () => {
  it('busca na tabela de preços pelo nome e pelo tipo', async () => {
    const { tabelaDoOrcamento } = await loadService()
    const fetchMock = responder({ itens: [], podeLancarAvulso: false })

    await tabelaDoOrcamento({ q: ' hemo ', tipo: 'SERVICO' }, { parceiroId: 'p1' })
    expect(ultima(fetchMock).caminho).toBe(`${B}/tabela?parceiroId=p1&q=hemo&tipo=SERVICO`)

    await tabelaDoOrcamento()
    expect(ultima(fetchMock).caminho).toBe(`${B}/tabela`)
  })

  it('lista por situação, paciente e cursor; a ficha lê os do paciente', async () => {
    const { listarOrcamentos, orcamentosDoPaciente } = await loadService()
    const fetchMock = responder({ itens: [], proximoCursor: null })

    await listarOrcamentos({ status: 'VENCIDO', pacienteId: 'pac1', cursor: 'c2' })
    expect(ultima(fetchMock).caminho).toBe(`${B}?pacienteId=pac1&status=VENCIDO&cursor=c2`)

    await listarOrcamentos({ status: null })
    expect(ultima(fetchMock).caminho).toBe(B)

    await orcamentosDoPaciente('pac1', { parceiroId: 'p1' })
    expect(ultima(fetchMock).caminho).toBe(
      '/parceiro/portal/pacientes/pac1/orcamentos?parceiroId=p1',
    )
  })

  it('cria com a Idempotency-Key e edita o rascunho com a lista inteira', async () => {
    const { criarOrcamento, editarOrcamento, obterOrcamento } = await loadService()
    const fetchMock = responder({ id: 'o1' })
    const itens = [
      { fase: 'CONSULTA' as const, kind: 'ATENDIMENTO' as const, quantidade: 1 },
      {
        fase: 'EXAMES' as const,
        kind: 'EXAME' as const,
        itemCobravelId: 'i2',
        quantidade: 1,
        obrigatorio: true,
      },
    ]

    await criarOrcamento({ pacienteId: 'pac1', validadeDias: 15, itens }, 'chave-1')
    expect(ultima(fetchMock)).toMatchObject({
      metodo: 'POST',
      caminho: B,
      corpo: { pacienteId: 'pac1', validadeDias: 15, itens },
      chave: 'chave-1',
    })

    await editarOrcamento('o1', { titulo: null, itens })
    expect(ultima(fetchMock)).toMatchObject({
      metodo: 'PATCH',
      caminho: `${B}/o1`,
      corpo: { titulo: null, itens },
      chave: null,
    })

    await obterOrcamento('o1', 1, { parceiroId: 'p1' })
    expect(ultima(fetchMock).caminho).toBe(`${B}/o1?parceiroId=p1&versao=1`)
  })

  it('envia, revisa e cancela; o motivo só vai quando há', async () => {
    const { cancelarOrcamento, enviarOrcamento, revisarOrcamento } = await loadService()
    const fetchMock = responder({ id: 'o1' })

    await enviarOrcamento('o1')
    expect(ultima(fetchMock)).toMatchObject({ metodo: 'POST', caminho: `${B}/o1/enviar` })

    await revisarOrcamento('o1')
    expect(ultima(fetchMock)).toMatchObject({ metodo: 'POST', caminho: `${B}/o1/revisar` })

    await cancelarOrcamento('o1', null)
    expect(ultima(fetchMock)).toMatchObject({ caminho: `${B}/o1/cancelar`, corpo: {} })

    await cancelarOrcamento('o1', 'O responsável preferiu outra clínica.')
    expect(ultima(fetchMock).corpo).toEqual({ motivo: 'O responsável preferiu outra clínica.' })
  })

  it('baixa o PDF com o token e sem guardar', async () => {
    const { nomeDoPdf, pdfDoOrcamento } = await loadService()
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation(
        async () =>
          new Response('%PDF-1.4', { status: 200, headers: { 'content-type': 'application/pdf' } }),
      )
    vi.stubGlobal('fetch', fetchMock)

    const pdf = await pdfDoOrcamento('o1')
    expect(ultima(fetchMock)).toMatchObject({ caminho: `${B}/o1/pdf`, cache: 'no-store' })
    expect(pdf.size).toBe(8)
    expect(nomeDoPdf({ numero: 12, versao: 2 })).toBe('orcamento-12-v2.pdf')
  })

  it('o 409 do item desativado chega com as ordens das linhas', async () => {
    const { enviarOrcamento, lerErroDoOrcamento } = await loadService()
    responder(
      {
        statusCode: 409,
        message: 'Um item da tabela foi desativado.',
        codigo: 'ORCAMENTO_ITEM_INDISPONIVEL',
        ordens: [0, 2],
      },
      409,
    )

    const erro = await enviarOrcamento('o1').catch((e: unknown) => e)
    expect(lerErroDoOrcamento(erro, 'x')).toMatchObject({
      codigo: 'ORCAMENTO_ITEM_INDISPONIVEL',
      mensagem: 'Um item da tabela foi desativado.',
      ordens: [0, 2],
      ordem: null,
      status: 409,
    })
  })

  it('o 422 do texto que o PDF não imprime aponta o campo', async () => {
    const { enviarOrcamento, lerErroDoOrcamento } = await loadService()
    responder(
      {
        statusCode: 422,
        message: 'O PDF não imprime este texto.',
        codigo: 'ORCAMENTO_TEXTO_NAO_IMPRIMIVEL',
        campo: 'itens.1.descricao',
        caracteres: ['中'],
      },
      422,
    )

    const erro = await enviarOrcamento('o1').catch((e: unknown) => e)
    expect(lerErroDoOrcamento(erro, 'x')).toMatchObject({
      codigo: 'ORCAMENTO_TEXTO_NAO_IMPRIMIVEL',
      campo: 'itens.1.descricao',
    })
  })

  it('o preço que não se troca aponta a linha pela ordem', async () => {
    const { criarOrcamento, lerErroDoOrcamento } = await loadService()
    responder(
      {
        statusCode: 403,
        message: 'Este preço segue a tabela.',
        codigo: 'PRECO_NAO_EDITAVEL',
        reason: 'PRECO_DA_TABELA',
        ordem: 1,
      },
      403,
    )

    const erro = await criarOrcamento({ pacienteId: 'p', itens: [] }, 'k').catch((e: unknown) => e)
    expect(lerErroDoOrcamento(erro, 'x')).toMatchObject({
      codigo: 'PRECO_NAO_EDITAVEL',
      reason: 'PRECO_DA_TABELA',
      ordem: 1,
    })
  })
})

describe('as regras da tela do orçamento', () => {
  it('cada situação deixa fazer o que a tabela do guia diz', async () => {
    const { acoesDoOrcamento } = await loadService()

    expect(acoesDoOrcamento({ status: 'RASCUNHO', enviadoEm: null })).toEqual({
      editar: true,
      enviar: true,
      revisar: false,
      cancelar: true,
      pdf: false,
    })
    expect(acoesDoOrcamento({ status: 'ENVIADO', enviadoEm: 'x' })).toMatchObject({
      editar: false,
      revisar: true,
      cancelar: true,
      pdf: true,
    })
    expect(acoesDoOrcamento({ status: 'VENCIDO', enviadoEm: 'x' }).revisar).toBe(true)
    expect(acoesDoOrcamento({ status: 'RECUSADO', enviadoEm: 'x' })).toMatchObject({
      revisar: true,
      cancelar: false,
    })
    expect(acoesDoOrcamento({ status: 'APROVADO_PARCIAL', enviadoEm: 'x' })).toMatchObject({
      revisar: false,
      cancelar: true,
      pdf: true,
    })
    expect(acoesDoOrcamento({ status: 'CANCELADO', enviadoEm: null }).pdf).toBe(false)
    expect(acoesDoOrcamento({ status: 'CANCELADO', enviadoEm: 'x' }).pdf).toBe(true)
  })

  it('cancelar pede o motivo depois do primeiro envio, mesmo revisado', async () => {
    const { cancelarPedeMotivo } = await loadService()

    expect(cancelarPedeMotivo({ publicadoEm: null })).toBe(false)
    expect(cancelarPedeMotivo({ publicadoEm: '2026-12-17T10:00:00-03:00' })).toBe(true)
  })

  it('o item da tabela começa com o tipo e a fase que combinam', async () => {
    const { faseDoKind, kindDaTabela } = await loadService()

    expect(kindDaTabela({ tipo: 'SERVICO', tipoDeAtendimentoId: null })).toBe('ATENDIMENTO')
    expect(kindDaTabela({ tipo: 'OUTRO', tipoDeAtendimentoId: 'tipo-1' })).toBe('ATENDIMENTO')
    expect(kindDaTabela({ tipo: 'OUTRO', tipoDeAtendimentoId: null })).toBe('OUTRO')
    // o tipo da tabela vem antes da ligação com a agenda
    expect(kindDaTabela({ tipo: 'PROCEDIMENTO', tipoDeAtendimentoId: 'tipo-1' })).toBe(
      'PROCEDIMENTO',
    )
    expect(kindDaTabela({ tipo: 'PRODUTO', tipoDeAtendimentoId: null })).toBe('MEDICAMENTO')
    expect(kindDaTabela({ tipo: 'VACINA', tipoDeAtendimentoId: null })).toBe('MEDICAMENTO')
    expect(kindDaTabela({ tipo: 'DIARIA_HOTEL', tipoDeAtendimentoId: null })).toBe('DIARIA')

    expect(faseDoKind('ATENDIMENTO')).toBe('CONSULTA')
    expect(faseDoKind('EXAME')).toBe('EXAMES')
    expect(faseDoKind('PROCEDIMENTO')).toBe('CIRURGIA')
    expect(faseDoKind('OUTRO')).toBe('OUTRA')
  })

  it('agrupa os itens pela fase, na ordem do tratamento, e soma em centavos', async () => {
    const { itensPorFase, totalDoItem } = await loadService()

    const grupos = itensPorFase([
      { fase: 'POS' as const, id: 'a' },
      { fase: 'CONSULTA' as const, id: 'b' },
      { fase: 'POS' as const, id: 'c' },
    ])
    expect(grupos.map((g) => [g.fase, g.itens.map((i) => i.id)])).toEqual([
      ['CONSULTA', ['b']],
      ['POS', ['a', 'c']],
    ])
    expect(totalDoItem(3, 1999)).toBe(5997)
    expect(totalDoItem(null, 1000)).toBe(0)
  })
})
