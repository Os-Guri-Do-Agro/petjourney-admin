/**
 * O modo demonstração responde a ficha cirúrgica como a API (PJ-NHSIRS, PJ-T5R6YP, PJ-8CW620): às
 * 10:40 a castração do Duque está em recuperação com dados de verdade; a alta pede o checklist do
 * pós e o contato depois da grave; a versão velha dá 409; a prévia faz a conta da dose.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

type Ficha = {
  fase: string
  versao: number
  versaoDoRegistro: number
  graveSemContato: boolean
  checklist: { faltamPre: string[]; faltamPos: string[] }
  farmacos: { medicamentoId: string; quantidade: number; anuladoEm: string | null }[]
  pontos: { anuladoEm: string | null }[]
  intercorrencias: { gravidade: string }[]
  contatos: unknown[]
  liberacao: { etapa: string } | null
  anestesia: { pesoKg: number; fimEm: string | null } | null
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a resposta de cada rota tem a sua forma
type Dados = any
type Resposta = { status: number; data: Dados; codigo?: string; extra: Record<string, unknown> }

let despachar: (caminho: string, init: RequestInit) => Promise<Response>
let atendimentoId = ''
let lasanha = ''
let base = ''

async function chamar(metodo: string, caminho: string, corpo?: unknown): Promise<Resposta> {
  const r = await despachar(caminho, {
    method: metodo,
    ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
  })
  const json = (await r.json()) as { data: Dados; codigo?: string } & Record<string, unknown>
  return { status: r.status, data: json.data, codigo: json.codigo, extra: json }
}

const ficha = async () => (await chamar('GET', base)).data as Ficha

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  /*
   * Um dia fixo, e não o de hoje: a agenda da demonstração sorteia o histórico a partir do dia (a
   * emergência da Lasanha cai em um dia ou em outro) e não abre no domingo (`gerarHoje`), quando o
   * Duque some. Com "hoje", o teste falhava em alguns dias, como no domingo 20/12/2026.
   */
  vi.setSystemTime(new Date(2026, 11, 17, 10, 40, 0, 0))
  const roteador = await import('../roteador')
  const { registrarCirurgia } = await import('../rotas/cirurgia')
  const { AGENDAMENTOS } = await import('../base/agenda')
  const { DUQUE, LASANHA } = await import('../dados/cirurgia')
  registrarCirurgia()
  despachar = roteador.despachar
  atendimentoId =
    AGENDAMENTOS.find((a) => a.pacienteId === DUQUE && a.tipoId === 'demo-tipo-cirurgia')
      ?.atendimentoId ?? ''
  lasanha = LASANHA
  base = `/parceiro/portal/clinica/atendimentos/${atendimentoId}/cirurgia`
})

afterAll(() => {
  vi.useRealTimers()
})

describe('ficha cirúrgica na demonstração', () => {
  it('às 10:40 o Duque está em recuperação, com anestesia, fármacos, pontos e a hipotensão leve', async () => {
    expect(atendimentoId).toMatch(/^demo-atd-/)
    const f = await ficha()
    expect(f.fase).toBe('RECUPERACAO')
    expect(f.checklist.faltamPre).toEqual([])
    expect(f.checklist.faltamPos).toEqual([
      'CURATIVO_E_SUTURA_CONFERIDOS',
      'ANALGESIA_PROGRAMADA',
      'INSTRUCOES_DE_ALTA_ENTREGUES',
    ])
    expect(f.anestesia?.fimEm).toBeTruthy()
    expect(f.farmacos).toHaveLength(6)
    expect(f.pontos.length).toBeGreaterThan(10)
    expect(f.pontos.filter((p) => p.anuladoEm)).toHaveLength(1)
    expect(f.intercorrencias.map((i) => i.gravidade)).toEqual(['LEVE'])
    expect(f.contatos).toHaveLength(1)
    expect(f.liberacao?.etapa).toBe('EM_RECUPERACAO')
  })

  it('a prévia faz a conta da dose e recusa acima de 3 vezes o teto', async () => {
    const r = await chamar('POST', `${base}/anestesia/farmacos/previa`, {
      momento: 'RESGATE',
      medicamentoId: 'demo-med-dexmedetomidina',
      via: 'INTRAVENOSA',
      mgPorKg: 0.005,
    })
    expect(r.status).toBe(200)
    expect(r.data.passos.map((p: { tipo: string }) => p.tipo)).toEqual([
      'PESO_POR_DOSE',
      'DOSE_POR_CONCENTRACAO',
    ])
    expect(r.data.confirmacoesPendentes).toEqual([])
    const acima = await chamar('POST', `${base}/anestesia/farmacos/previa`, {
      momento: 'RESGATE',
      medicamentoId: 'demo-med-dexmedetomidina',
      via: 'INTRAVENOSA',
      mgPorKg: 0.05,
    })
    expect(acima.status).toBe(422)
    expect(acima.codigo).toBe('DOSE_MUITO_ACIMA_DA_FAIXA')
  })

  it('a versão velha dá 409 CIRURGIA_ALTERADA com a versão atual', async () => {
    const f = await ficha()
    const r = await chamar('PATCH', base, { versao: f.versao - 1, asa: 'II' })
    expect(r.status).toBe(409)
    expect(r.codigo).toBe('CIRURGIA_ALTERADA')
    expect(r.extra.versaoAtual).toBe(f.versao)
  })

  it('a alta pede o pós e o contato depois da grave; depois libera a alta', async () => {
    let f = await ficha()
    const semPos = await chamar('POST', `${base}/alta`, {
      versao: f.versao,
      destinoDaAlta: 'CASA',
      instrucoesDeAlta: 'Colar por 7 dias e repouso relativo.',
    })
    expect(semPos.status).toBe(409)
    expect(semPos.codigo).toBe('CIRURGIA_CHECKLIST_INCOMPLETO')
    expect(semPos.extra.faltam).toEqual(f.checklist.faltamPos)

    for (const item of f.checklist.faltamPos) {
      const r = await chamar('PUT', `${base}/checklist/POS/${item}`, { situacao: 'CONFERIDO' })
      expect(r.status).toBe(200)
    }

    const grave = await chamar('POST', `${base}/intercorrencias`, {
      em: new Date().toISOString(),
      tipo: 'HEMORRAGIA',
      gravidade: 'GRAVE',
      conduta: 'Compressão e revisão da ligadura.',
    })
    expect(grave.data.graveSemContato).toBe(true)

    f = await ficha()
    const travada = await chamar('POST', `${base}/alta`, {
      versao: f.versao,
      destinoDaAlta: 'CASA',
      instrucoesDeAlta: 'Colar por 7 dias e repouso relativo.',
    })
    expect(travada.codigo).toBe('CIRURGIA_GRAVE_SEM_CONTATO')

    const velho = await chamar('POST', `${base}/contato`, {
      versaoDoRegistro: f.versaoDoRegistro - 1,
      motivo: 'INTERCORRENCIA_GRAVE',
      canal: 'TELEFONE',
    })
    expect(velho.codigo).toBe('CIRURGIA_ALTERADA')
    expect(velho.extra.versaoDoRegistroAtual).toBe(f.versaoDoRegistro)

    const contato = await chamar('POST', `${base}/contato`, {
      versaoDoRegistro: f.versaoDoRegistro,
      motivo: 'INTERCORRENCIA_GRAVE',
      canal: 'TELEFONE',
    })
    expect(contato.data.graveSemContato).toBe(false)

    f = await ficha()
    const alta = await chamar('POST', `${base}/alta`, {
      versao: f.versao,
      destinoDaAlta: 'CASA',
      instrucoesDeAlta: 'Colar por 7 dias e repouso relativo.',
      cuidados: ['COLAR_ELIZABETANO', 'REPOUSO'],
      retiradaDePontosEmDias: 10,
    })
    expect(alta.status).toBe(200)
    expect(alta.data.fase).toBe('ALTA')
    expect(alta.data.alta.retornoSugeridoEm).toBeTruthy()

    const liberada = await chamar('POST', `${base}/liberar`, { etapa: 'ALTA' })
    expect(liberada.data).toMatchObject({ publicado: true, etapa: 'ALTA', avisado: false })
  })

  it('o histórico traz a cirurgia de cada paciente', async () => {
    const duque = await chamar('GET', '/parceiro/portal/pacientes/demo-pac-002-2/cirurgias')
    expect(duque.data.itens).toHaveLength(1)
    const outra = await chamar('GET', `/parceiro/portal/pacientes/${lasanha}/cirurgias`)
    expect(outra.data.itens[0]).toMatchObject({ fase: 'ALTA', emergencia: true })
  })
})
