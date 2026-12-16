/**
 * A triagem pela API (guia `triagem.md`, PJ-D9JIC4): a chegada leva a triagem só quando a recepção
 * mudou algo; o registro manda a `versao` só com a triagem gravada; toda escrita leva a
 * `Idempotency-Key`; "chamar de novo" espera `proximaChamadaEm`; o erro sai pelo `codigo`.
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

  return import('../triagem-service')
}

function responder(status: number, corpo: unknown) {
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
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('as rotas da triagem', () => {
  it('lê a triagem do horário com o parceiro', async () => {
    const { lerTriagem } = await loadService()
    const fetchMock = responder(200, { statusCode: 200, data: { existe: false, versao: 0 } })
    await lerTriagem('ag 1', { parceiroId: 'p1' })
    expect(ultima(fetchMock)).toMatchObject({
      metodo: 'GET',
      caminho: '/parceiro/portal/clinica/agendamentos/ag%201/triagem?parceiroId=p1',
    })
  })

  it('o registro vai por PUT, com o corpo e a Idempotency-Key', async () => {
    const { registrarTriagem } = await loadService()
    const fetchMock = responder(200, { statusCode: 200, data: { existe: true, versao: 2 } })
    await registrarTriagem('ag1', { chamarDeNovo: true, versao: 1 }, 'chave-1')
    expect(ultima(fetchMock)).toEqual({
      metodo: 'PUT',
      caminho: '/parceiro/portal/clinica/agendamentos/ag1/triagem/registro',
      corpo: { chamarDeNovo: true, versao: 1 },
      chave: 'chave-1',
    })
  })

  it('a chegada simples vai só com a versão; com triagem, os dois juntos', async () => {
    const { chegarComTriagem } = await loadService()
    const fetchMock = responder(200, { statusCode: 200, data: { id: 'ag1', agendamentos: [] } })
    await chegarComTriagem('ag1', 4, null, 'c1')
    expect(ultima(fetchMock)).toMatchObject({
      metodo: 'POST',
      caminho: '/parceiro/portal/clinica/agendamentos/ag1/chegada',
      corpo: { versao: 4 },
      chave: 'c1',
    })
    await chegarComTriagem('ag1', 4, { queixa: 'vomitando', sinalDeAtencao: true }, 'c2')
    expect(ultima(fetchMock).corpo).toEqual({
      versao: 4,
      triagem: { queixa: 'vomitando', sinalDeAtencao: true },
    })
  })

  it('o 429 do chamar de novo traz a hora da próxima chamada', async () => {
    const { registrarTriagem, lerErroDaTriagem } = await loadService()
    responder(429, {
      statusCode: 429,
      message: 'A equipe já foi chamada.',
      codigo: 'TRIAGEM_CHAMADA_RECENTE',
      janela: 'AGENDAMENTO',
      tenteDeNovoEmSegundos: 300,
      proximaChamadaEm: '2026-12-16T13:22:00.000Z',
    })
    const err = await registrarTriagem('ag1', { chamarDeNovo: true, versao: 1 }, 'k').catch(
      (e: unknown) => e,
    )
    expect(lerErroDaTriagem(err, 'x')).toMatchObject({
      codigo: 'TRIAGEM_CHAMADA_RECENTE',
      status: 429,
      proximaChamadaEm: '2026-12-16T13:22:00.000Z',
      tenteDeNovoEmSegundos: 300,
    })
  })

  it('o 409 de outra pessoa traz a versão de agora', async () => {
    const { registrarTriagem, lerErroDaTriagem } = await loadService()
    responder(409, {
      statusCode: 409,
      message: 'A triagem mudou.',
      codigo: 'TRIAGEM_ALTERADA',
      versaoAtual: 3,
    })
    const err = await registrarTriagem('ag1', { queixa: 'x', versao: 1 }, 'k').catch(
      (e: unknown) => e,
    )
    expect(lerErroDaTriagem(err, 'x')).toMatchObject({ codigo: 'TRIAGEM_ALTERADA', versaoAtual: 3 })
  })
})

describe('as regras da recepção', () => {
  it('a queixa conta como a API: code points, depois de aparar', async () => {
    const { tamanhoDaQueixa, queixaCabe, QUEIXA_MAX } = await loadService()
    expect(tamanhoDaQueixa('  vômito 😀 ')).toBe(8)
    expect(queixaCabe('a'.repeat(QUEIXA_MAX))).toBe(true)
    expect(queixaCabe('a'.repeat(QUEIXA_MAX + 1))).toBe(false)
  })

  it('a chegada leva só o que mudou: nada mudou, chegada simples', async () => {
    const { triagemParaAChegada } = await loadService()
    expect(triagemParaAChegada({ queixa: '', sinal: false }, null)).toBeNull()
    expect(triagemParaAChegada({ queixa: '  ', sinal: true }, null)).toEqual({
      sinalDeAtencao: true,
    })
    /* O sinal gravado pelo telefone chama na chegada simples: não vai de novo. */
    expect(
      triagemParaAChegada(
        { queixa: 'vomitando', sinal: true },
        { queixa: 'vomitando', sinalDeAtencao: true },
      ),
    ).toBeNull()
    expect(
      triagemParaAChegada(
        { queixa: 'vomitando desde ontem', sinal: true },
        { queixa: 'vomitando', sinalDeAtencao: true },
      ),
    ).toEqual({ queixa: 'vomitando desde ontem' })
  })

  it('o registro manda a versão só com a triagem gravada', async () => {
    const { registroDoRascunho } = await loadService()
    expect(registroDoRascunho({ queixa: '', sinal: false }, null)).toBeNull()
    expect(registroDoRascunho({ queixa: 'mancando', sinal: true }, null)).toEqual({
      queixa: 'mancando',
      sinalDeAtencao: true,
    })
    expect(
      registroDoRascunho(
        { queixa: 'mancando', sinal: true },
        { existe: true, versao: 2, queixa: null, sinalDeAtencao: false },
      ),
    ).toEqual({ queixa: 'mancando', sinalDeAtencao: true, versao: 2 })
  })

  it('chamar de novo só com o sinal ligado e depois da próxima chamada', async () => {
    const { podeChamarDeNovo } = await loadService()
    const agora = Date.parse('2026-12-16T10:15:00-03:00')
    expect(podeChamarDeNovo(null, agora)).toBe(false)
    expect(podeChamarDeNovo({ sinalDeAtencao: false, proximaChamadaEm: null }, agora)).toBe(false)
    expect(
      podeChamarDeNovo(
        { sinalDeAtencao: true, proximaChamadaEm: '2026-12-16T10:22:00-03:00' },
        agora,
      ),
    ).toBe(false)
    expect(
      podeChamarDeNovo(
        { sinalDeAtencao: true, proximaChamadaEm: '2026-12-16T10:10:00-03:00' },
        agora,
      ),
    ).toBe(true)
  })

  it('a recepção registra até o atendimento começar', async () => {
    const { triagemAberta } = await loadService()
    expect(['AGENDADO', 'CONFIRMADO', 'AGUARDANDO'].every(triagemAberta)).toBe(true)
    expect(['EM_ATENDIMENTO', 'FINALIZADO', 'CANCELADO', 'FALTA'].some(triagemAberta)).toBe(false)
  })
})

/* PJ-3KJADS: a cor, a escala e o histórico. */
describe('a cor da triagem', () => {
  const ESCALA = {
    niveis: [
      { nivel: 1, cor: 'VERMELHO', nomes: { 'pt-BR': 'Imediato', 'es-419': 'Inmediato' } },
      { nivel: 2, cor: 'LARANJA', nomes: { 'pt-BR': 'Muito urgente' } },
      { nivel: 3, cor: 'AMARELO', nomes: {} },
      { nivel: 4, cor: 'VERDE', nomes: {} },
      { nivel: 5, cor: 'AZUL', nomes: {} },
    ],
  } as never

  it('a classificação vai por PUT, com a versão e a Idempotency-Key', async () => {
    const { classificarTriagem } = await loadService()
    const fetchMock = responder(200, { statusCode: 200, data: { cor: 'VERMELHO', versao: 3 } })
    await classificarTriagem('ag1', { cor: 'VERMELHO', versao: 2 }, 'k-cor', { parceiroId: 'p1' })
    expect(ultima(fetchMock)).toEqual({
      metodo: 'PUT',
      caminho: '/parceiro/portal/clinica/agendamentos/ag1/triagem/classificacao?parceiroId=p1',
      corpo: { cor: 'VERMELHO', versao: 2 },
      chave: 'k-cor',
    })
  })

  it('a escala e o histórico são leituras da clínica', async () => {
    const { lerEscala, lerHistorico } = await loadService()
    const fetchMock = responder(200, { statusCode: 200, data: { niveis: [], reavaliacoes: [] } })
    await lerEscala({ parceiroId: 'p1' })
    expect(ultima(fetchMock)).toMatchObject({
      metodo: 'GET',
      caminho: '/parceiro/portal/clinica/triagem/escala?parceiroId=p1',
    })
    await lerHistorico('ag1')
    expect(ultima(fetchMock)).toMatchObject({
      metodo: 'GET',
      caminho: '/parceiro/portal/clinica/agendamentos/ag1/triagem/historico',
    })
  })

  it('o nome vem da escala no idioma da tela, e sem ele em português', async () => {
    const { nomeNaEscala } = await loadService()
    const nomes = { 'pt-BR': 'Imediato', 'es-419': 'Inmediato', 'sr-Latn': 'Odmah' }
    expect(nomeNaEscala(nomes, 'es')).toBe('Inmediato')
    expect(nomeNaEscala(nomes, 'sr')).toBe('Odmah')
    expect(nomeNaEscala(nomes, 'ar')).toBe('Imediato')
    expect(nomeNaEscala(undefined, 'pt')).toBe('')
  })

  it('baixar a prioridade é ir para um nível maior; a primeira cor nunca baixa', async () => {
    const { baixaAPrioridade } = await loadService()
    expect(baixaAPrioridade('VERMELHO', 'VERDE', ESCALA)).toBe(true)
    expect(baixaAPrioridade('VERDE', 'VERMELHO', ESCALA)).toBe(false)
    expect(baixaAPrioridade('AMARELO', 'AMARELO', ESCALA)).toBe(false)
    expect(baixaAPrioridade(null, 'AZUL', ESCALA)).toBe(false)
    /* Sem a escala, vale a ordem das cores. */
    expect(baixaAPrioridade('LARANJA', 'AZUL')).toBe(true)
  })

  it('o motivo vai de 5 a 200 caracteres', async () => {
    const { motivoCabe } = await loadService()
    expect(motivoCabe('   abc  ')).toBe(false)
    expect(motivoCabe('melhorou')).toBe(true)
    expect(motivoCabe('a'.repeat(201))).toBe(false)
  })

  it('o formulário manda a queixa só se mudou e o motivo só quando baixa', async () => {
    const { classificacaoDoFormulario } = await loadService()
    expect(
      classificacaoDoFormulario({ cor: 'LARANJA', queixa: '', motivo: '' }, null, ESCALA),
    ).toEqual({ cor: 'LARANJA', versao: 0 })
    expect(
      classificacaoDoFormulario(
        { cor: 'VERDE', queixa: ' vomitando ', motivo: ' parou de vomitar ' },
        { versao: 4, cor: 'VERMELHO', queixa: 'vomitando' },
        ESCALA,
      ),
    ).toEqual({ cor: 'VERDE', versao: 4, motivo: 'parou de vomitar' })
    expect(
      classificacaoDoFormulario(
        { cor: 'VERMELHO', queixa: 'convulsão', motivo: 'ignorado' },
        { versao: 1, cor: 'AMARELO', queixa: 'vomitando' },
        ESCALA,
      ),
    ).toEqual({ cor: 'VERMELHO', versao: 1, queixa: 'convulsão' })
  })
})

describe('a emergência avulsa', () => {
  const VAZIO = {
    animal: 'NOVO' as const,
    pacienteId: null,
    especie: null,
    especieOutra: '',
    nome: '',
    responsavel: '',
    telefone: '',
    queixa: '',
    profissionalId: null,
  }

  it('vai por POST na clínica, com o corpo e a Idempotency-Key', async () => {
    const { abrirEmergencia } = await loadService()
    const fetchMock = responder(201, { statusCode: 201, data: { id: 'ag9' } })
    await abrirEmergencia({ paciente: { especie: 'CACHORRO' } }, 'chave-1', { parceiroId: 'p1' })
    expect(ultima(fetchMock)).toEqual({
      metodo: 'POST',
      caminho: '/parceiro/portal/clinica/triagem/emergencias?parceiroId=p1',
      corpo: { paciente: { especie: 'CACHORRO' } },
      chave: 'chave-1',
    })
  })

  it('só a espécie e a queixa: o responsável fica de fora (não identificado)', async () => {
    const { corpoDaEmergencia } = await loadService()
    expect(
      corpoDaEmergencia({ ...VAZIO, especie: 'CACHORRO', queixa: '  cão grande, atropelado ' }),
    ).toEqual({ paciente: { especie: 'CACHORRO' }, queixa: 'cão grande, atropelado' })
  })

  it('o animal novo leva o nome, a outra espécie e o responsável que se souber', async () => {
    const { corpoDaEmergencia } = await loadService()
    expect(
      corpoDaEmergencia({
        ...VAZIO,
        especie: 'OUTRO',
        especieOutra: ' furão ',
        nome: 'Pipoca',
        telefone: '(67) 99999-0000',
        profissionalId: 'pr2',
      }),
    ).toEqual({
      paciente: { especie: 'OUTRO', nome: 'Pipoca', especieOutra: 'furão' },
      cliente: { telefone: '(67) 99999-0000' },
      profissionalId: 'pr2',
    })
  })

  it('o paciente da casa vai só pelo id, sem responsável', async () => {
    const { corpoDaEmergencia } = await loadService()
    expect(
      corpoDaEmergencia({
        ...VAZIO,
        animal: 'CADASTRADO',
        pacienteId: 'pac1',
        especie: 'GATO',
        responsavel: 'Rita',
      }),
    ).toEqual({ pacienteId: 'pac1' })
  })

  it('o que falta: a espécie, a outra espécie, o paciente e quem atende depois do 422', async () => {
    const { faltasDaEmergencia } = await loadService()
    expect(faltasDaEmergencia(VAZIO)).toEqual(['ESPECIE'])
    expect(faltasDaEmergencia({ ...VAZIO, especie: 'OUTRO' })).toEqual(['ESPECIE_OUTRA'])
    expect(faltasDaEmergencia({ ...VAZIO, especie: 'GATO', responsavel: 'R' })).toEqual([
      'RESPONSAVEL',
    ])
    expect(faltasDaEmergencia({ ...VAZIO, animal: 'CADASTRADO' })).toEqual(['PACIENTE'])
    expect(faltasDaEmergencia({ ...VAZIO, especie: 'GATO' }, true)).toEqual(['PROFISSIONAL'])
    expect(faltasDaEmergencia({ ...VAZIO, especie: 'GATO', queixa: 'x'.repeat(201) })).toEqual([
      'QUEIXA',
    ])
  })

  it('o 422 sem quem atende traz os candidatos', async () => {
    const { abrirEmergencia, candidatosDoErro, lerErroDaTriagem } = await loadService()
    responder(422, {
      statusCode: 422,
      message: 'Diga quem atende.',
      codigo: 'TRIAGEM_SEM_PROFISSIONAL',
      candidatos: [
        { id: 'pr1', nome: 'Dra. Helena' },
        { id: 'pr2', nome: 'Dr. Caio' },
      ],
    })
    const err = await abrirEmergencia({ paciente: { especie: 'GATO' } }, 'k').catch(
      (e: unknown) => e,
    )
    expect(lerErroDaTriagem(err, 'x').codigo).toBe('TRIAGEM_SEM_PROFISSIONAL')
    expect(candidatosDoErro(err)).toEqual([
      { id: 'pr1', nome: 'Dra. Helena' },
      { id: 'pr2', nome: 'Dr. Caio' },
    ])
    expect(candidatosDoErro(new Error('rede'))).toEqual([])
  })
})
