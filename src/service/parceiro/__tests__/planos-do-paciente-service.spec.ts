/**
 * O plano de acompanhamento do paciente pela API (PJ-7I6JYD): criar no atendimento e na ficha com a
 * Idempotency-Key, os modelos usáveis com o atendimento (o `sugerido`), as ações do plano com a
 * versão, a retomada com todas as datas, concluir, dispensar e reabrir o passo, e as regras da tela
 * (plano vivo, passo aberto, até quando reabrir).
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

describe('o plano do paciente pela API', () => {
  it('lista os modelos usáveis do paciente com o atendimento, para a API marcar o sugerido', async () => {
    const { modelosUsaveisDoPaciente } = await loadService()
    const fetchMock = responder({ itens: [] })

    await modelosUsaveisDoPaciente('pac1', { atendimentoId: 'atd1' }, { parceiroId: 'p1' })
    expect(ultima(fetchMock).caminho).toBe(
      `${C}/pacientes/pac1/planos-modelo?parceiroId=p1&atendimentoId=atd1`,
    )

    await modelosUsaveisDoPaciente('pac1')
    expect(ultima(fetchMock).caminho).toBe(`${C}/pacientes/pac1/planos-modelo`)
  })

  it('cria no atendimento e na ficha com a Idempotency-Key, cada um na sua rota', async () => {
    const { criarPlanoDoAtendimento, criarPlanoDoPaciente } = await loadService()
    const fetchMock = responder({ id: 'pl1' })

    await criarPlanoDoAtendimento(
      'atd1',
      { modeloId: 'm1', versaoDoModelo: 2, diagnosticoId: 'd1' },
      'chave-1',
    )
    expect(ultima(fetchMock)).toMatchObject({
      metodo: 'POST',
      caminho: `${C}/atendimentos/atd1/plano`,
      corpo: { modeloId: 'm1', versaoDoModelo: 2, diagnosticoId: 'd1' },
      chave: 'chave-1',
    })

    await criarPlanoDoPaciente(
      'pac1',
      { modeloId: 'm1', versaoDoModelo: 2, diagnosticoTexto: 'Doença renal crônica' },
      'chave-2',
    )
    expect(ultima(fetchMock)).toMatchObject({
      metodo: 'POST',
      caminho: `${C}/pacientes/pac1/planos`,
      chave: 'chave-2',
    })
  })

  it('lê os planos do paciente, o plano e o histórico pelo cursor', async () => {
    const { listarPlanosDoPaciente, listarEventosDoPlano, obterPlano } = await loadService()
    const fetchMock = responder({ itens: [], proximoCursor: null })

    await listarPlanosDoPaciente('pac1', 'c2')
    expect(ultima(fetchMock).caminho).toBe(`${C}/pacientes/pac1/planos?cursor=c2`)

    await obterPlano('pl1', { parceiroId: 'p1' })
    expect(ultima(fetchMock).caminho).toBe(`${C}/planos/pl1?parceiroId=p1`)

    await listarEventosDoPlano('pl1', null)
    expect(ultima(fetchMock).caminho).toBe(`${C}/planos/pl1/eventos`)
  })

  it('ativa, pausa, retoma com as datas e cancela sempre com a versão', async () => {
    const { ativarPlano, cancelarPlano, pausarPlano, retomarPlano } = await loadService()
    const fetchMock = responder({ id: 'pl1' })

    await ativarPlano('pl1', 1)
    expect(ultima(fetchMock)).toMatchObject({
      metodo: 'POST',
      caminho: `${C}/planos/pl1/ativar`,
      corpo: { versao: 1 },
    })

    await pausarPlano('pl1', 2)
    expect(ultima(fetchMock)).toMatchObject({
      caminho: `${C}/planos/pl1/pausar`,
      corpo: { versao: 2 },
    })

    await retomarPlano('pl1', {
      versao: 3,
      datas: [{ passoId: 'ps1', dataAlvo: '2027-01-15' }],
    })
    expect(ultima(fetchMock)).toMatchObject({
      caminho: `${C}/planos/pl1/retomar`,
      corpo: { versao: 3, datas: [{ passoId: 'ps1', dataAlvo: '2027-01-15' }] },
    })

    await cancelarPlano('pl1', {
      versao: 4,
      motivo: 'DECISAO_CLINICA',
      nota: 'O responsável mudou de cidade.',
    })
    expect(ultima(fetchMock)).toMatchObject({
      caminho: `${C}/planos/pl1/cancelar`,
      corpo: { versao: 4, motivo: 'DECISAO_CLINICA', nota: 'O responsável mudou de cidade.' },
    })
  })

  it('libera ao responsável e retira do app com a versão (PJ-BHCK89)', async () => {
    const { liberarPlano, retirarPlano } = await loadService()
    const fetchMock = responder({ id: 'pl1' })

    await liberarPlano('pl1', 5)
    expect(ultima(fetchMock)).toMatchObject({
      metodo: 'POST',
      caminho: `${C}/planos/pl1/liberar`,
      corpo: { versao: 5 },
    })

    await retirarPlano('pl1', 6)
    expect(ultima(fetchMock)).toMatchObject({
      metodo: 'POST',
      caminho: `${C}/planos/pl1/retirar`,
      corpo: { versao: 6 },
    })
  })

  it('conclui a pesagem com o peso confirmado, dispensa com a nota e reabre sem corpo', async () => {
    const { concluirPasso, dispensarPasso, reabrirPasso } = await loadService()
    const fetchMock = responder({ id: 'pl1', aviso: null })

    await concluirPasso('ps1', { pesoKg: 90, confirmarPesoImplausivel: true, nota: null }, 'k1')
    expect(ultima(fetchMock)).toMatchObject({
      metodo: 'POST',
      caminho: `${C}/planos/passos/ps1/concluir`,
      corpo: { pesoKg: 90, confirmarPesoImplausivel: true, nota: null },
      chave: 'k1',
    })

    await dispensarPasso('ps2', 'Não precisa mais.', 'k2')
    expect(ultima(fetchMock)).toMatchObject({
      caminho: `${C}/planos/passos/ps2/dispensar`,
      corpo: { nota: 'Não precisa mais.' },
      chave: 'k2',
    })

    await reabrirPasso('ps1')
    expect(ultima(fetchMock)).toMatchObject({
      metodo: 'POST',
      caminho: `${C}/planos/passos/ps1/reabrir`,
      corpo: undefined,
    })
  })
})

describe('as regras da tela do plano', () => {
  it('só o rascunho, o ativo e o pausado ainda mudam', async () => {
    const { planoVivo } = await loadService()

    expect(['RASCUNHO', 'ATIVO', 'PAUSADO'].every((s) => planoVivo(s as never))).toBe(true)
    expect(planoVivo('CONCLUIDO')).toBe(false)
    expect(planoVivo('CANCELADO')).toBe(false)
  })

  it('o passo pendente ou agendado está aberto; o reabrir vale até o reabrirAte', async () => {
    const { passoAberto, podeReabrir } = await loadService()
    const agora = Date.parse('2026-12-17T12:00:00Z')

    expect(passoAberto({ status: 'PENDENTE' })).toBe(true)
    expect(passoAberto({ status: 'AGENDADO' })).toBe(true)
    expect(passoAberto({ status: 'CONCLUIDO' })).toBe(false)

    expect(podeReabrir({ status: 'CONCLUIDO', reabrirAte: '2026-12-24T05:50:10Z' }, agora)).toBe(
      true,
    )
    expect(podeReabrir({ status: 'CONCLUIDO', reabrirAte: '2026-12-10T05:50:10Z' }, agora)).toBe(
      false,
    )
    expect(podeReabrir({ status: 'DISPENSADO', reabrirAte: null }, agora)).toBe(false)
    expect(podeReabrir({ status: 'PENDENTE', reabrirAte: '2026-12-24T05:50:10Z' }, agora)).toBe(
      false,
    )
  })

  it('o app vê a liberação feita para o vínculo de agora (PJ-BHCK89)', async () => {
    const { liberadoAgora } = await loadService()
    const liberado = { em: '2026-12-17T06:00:00Z', porProfissionalNome: 'Dra. Ana' }

    expect(liberadoAgora({ liberado: null })).toBe(false)
    expect(liberadoAgora({ liberado: { ...liberado, valeParaOVinculoAtual: true } })).toBe(true)
    expect(liberadoAgora({ liberado: { ...liberado, valeParaOVinculoAtual: false } })).toBe(false)
  })
})
