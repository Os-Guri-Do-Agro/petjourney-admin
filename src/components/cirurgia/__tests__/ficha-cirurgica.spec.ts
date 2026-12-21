/**
 * As regras da ficha cirúrgica que a tela usa antes de mostrar um botão (PJ-NHSIRS): em que fase
 * cada checklist se marca, quem pode o quê em cada item e o resumo do que mudou quando a ficha volta
 * relida depois de um 409 `CIRURGIA_ALTERADA`. Da anestesia em diante (PJ-T5R6YP): as seções, o
 * "quando foi" dos registros, o ponto da monitoração, as confirmações e a GRAVE mais recente. Da
 * alta em diante (PJ-8CW620): o que ainda se libera ao responsável e o que o finalizar cobra.
 * Do pedido de 20/12: o termo vindo do documento, o que o "iniciar" confere antes do clique e a
 * recusa dele virando falta com lugar, a busca do medicamento e o estado de cada etapa da liberação.
 */
import { describe, expect, it } from 'vitest'

import { ITENS_PRE, type Cirurgia } from '@/service/parceiro/cirurgia-service'

import {
  acaoDoTermo,
  CONFIRMACAO_DO_TEXTO,
  comOffset,
  confirmacoesMarcadas,
  diasAteORetorno,
  ehSecao,
  estadoDaEtapa,
  etapaLiberavel,
  faltaDaRecusa,
  faltaQueImpede,
  faltasParaIniciar,
  fichaAberta,
  fichaEditavel,
  filtrarMedicamentos,
  graveMaisRecente,
  isoDoQuando,
  medidasDoPonto,
  momentoAberto,
  monitoracaoAberta,
  ondeResolve,
  oQueMudou,
  pesoDaAnestesia,
  problemaDoPonto,
  quandoInvalido,
  registroAberto,
  rotaDaFicha,
  SECAO_DA_FALTA_DA_CIRURGIA,
  secaoPadrao,
  semAcento,
  situacoesDoItem,
  tamanho,
  teveGrave,
} from '../ficha-cirurgica'
import { fichaDeExemplo, marcacao } from './ficha-de-exemplo'

const TODOS = { emergencia: false, podeMonitorar: true, podeEscrever: true }

describe('as fases', () => {
  it('o checklist de antes só se marca no pré; o de depois no intra e na recuperação', () => {
    expect(momentoAberto({ fase: 'PRE_OPERATORIO' }, 'PRE')).toBe(true)
    expect(momentoAberto({ fase: 'PRE_OPERATORIO' }, 'POS')).toBe(false)
    expect(momentoAberto({ fase: 'INTRAOPERATORIO' }, 'PRE')).toBe(false)
    expect(momentoAberto({ fase: 'INTRAOPERATORIO' }, 'POS')).toBe(true)
    expect(momentoAberto({ fase: 'RECUPERACAO' }, 'POS')).toBe(true)
    expect(momentoAberto({ fase: 'ALTA' }, 'POS')).toBe(false)
    expect(momentoAberto({ fase: 'CANCELADA' }, 'PRE')).toBe(false)
  })

  it('procedimento e equipe mudam no pré e no intra; alta e cancelada fecham a ficha', () => {
    expect(fichaEditavel({ fase: 'PRE_OPERATORIO' })).toBe(true)
    expect(fichaEditavel({ fase: 'INTRAOPERATORIO' })).toBe(true)
    expect(fichaEditavel({ fase: 'RECUPERACAO' })).toBe(false)
    expect(fichaAberta({ fase: 'RECUPERACAO' })).toBe(true)
    expect(fichaAberta({ fase: 'ALTA' })).toBe(false)
    expect(fichaAberta({ fase: 'CANCELADA' })).toBe(false)
  })
})

describe('situacoesDoItem', () => {
  it('identificação, peso e alergias só se conferem: nunca se dispensam', () => {
    for (const item of [
      'IDENTIFICACAO_DO_PACIENTE',
      'PESO_CONFERIDO',
      'ALERGIAS_CONFERIDAS',
    ] as const) {
      expect(situacoesDoItem(marcacao('PRE', item), TODOS)).toEqual(['CONFERIDO'])
      expect(situacoesDoItem(marcacao('PRE', item), { ...TODOS, emergencia: true })).toEqual([
        'CONFERIDO',
      ])
    }
  })

  it('o termo nunca "não se aplica" e só se dispensa na emergência', () => {
    const termo = marcacao('PRE', 'TERMO_ACEITO')
    expect(situacoesDoItem(termo, TODOS)).toEqual(['CONFERIDO'])
    expect(situacoesDoItem(termo, { ...TODOS, emergencia: true })).toEqual([
      'CONFERIDO',
      'DISPENSADO',
    ])
  })

  it('o termo se confere só aceito; recusado, nada se marca (a API recusa)', () => {
    const termo = marcacao('PRE', 'TERMO_ACEITO')
    expect(situacoesDoItem(termo, { ...TODOS, termo: 'ACEITO' })).toEqual(['CONFERIDO'])
    expect(situacoesDoItem(termo, { ...TODOS, termo: 'AUSENTE' })).toEqual([])
    expect(situacoesDoItem(termo, { ...TODOS, termo: 'PENDENTE' })).toEqual([])
    expect(situacoesDoItem(termo, { ...TODOS, termo: 'AUSENTE', emergencia: true })).toEqual([
      'DISPENSADO',
    ])
    expect(situacoesDoItem(termo, { ...TODOS, termo: 'RECUSADO', emergencia: true })).toEqual([])
    const enfermagem = { ...TODOS, podeEscrever: false, emergencia: true }
    expect(situacoesDoItem(termo, { ...enfermagem, termo: 'AUSENTE' })).toEqual([])
  })

  it('a linha do termo leva a emitir (sem termo) ou a registrar o aceite (esperando)', () => {
    expect(acaoDoTermo('AUSENTE')).toBe('EMITIR')
    expect(acaoDoTermo('PENDENTE')).toBe('ACEITE')
    expect(acaoDoTermo('ACEITO')).toBeNull()
    expect(acaoDoTermo('RECUSADO')).toBeNull()
  })

  it('a enfermagem confere sem dispensar e não troca o que um veterinário dispensou', () => {
    const enfermagem = { emergencia: false, podeMonitorar: true, podeEscrever: false }
    expect(situacoesDoItem(marcacao('PRE', 'ACESSO_VENOSO'), enfermagem)).toEqual([
      'CONFERIDO',
      'NAO_SE_APLICA',
    ])
    expect(
      situacoesDoItem(marcacao('PRE', 'ACESSO_VENOSO', { situacao: 'DISPENSADO' }), enfermagem),
    ).toEqual([])
  })

  it('quem não monitora não marca nada', () => {
    expect(
      situacoesDoItem(marcacao('PRE', 'ACESSO_VENOSO'), { ...TODOS, podeMonitorar: false }),
    ).toEqual([])
  })
})

describe('oQueMudou', () => {
  it('a ficha igual não mudou nada', () => {
    expect(oQueMudou(fichaDeExemplo(), fichaDeExemplo())).toEqual([])
  })

  it('conta a fase, a equipe e os itens do checklist marcados por outra pessoa', () => {
    const antes = fichaDeExemplo()
    const depois = fichaDeExemplo({
      fase: 'INTRAOPERATORIO',
      asa: 'III',
      equipe: [antes.equipe[0]!],
      checklist: {
        ...antes.checklist,
        pre: antes.checklist.pre.map((m) =>
          m.item === 'PESO_CONFERIDO' || m.item === 'JEJUM_DE_AGUA'
            ? { ...m, situacao: 'CONFERIDO', em: '2026-12-16T09:10:00-03:00' }
            : m,
        ),
      },
    })

    expect(oQueMudou(antes, depois)).toEqual([
      { tipo: 'fase', de: 'PRE_OPERATORIO', para: 'INTRAOPERATORIO' },
      { tipo: 'asa' },
      { tipo: 'equipe' },
      { tipo: 'checklist', itens: ['PESO_CONFERIDO', 'JEJUM_DE_AGUA'] },
    ])
  })

  it('o item marcado de novo, com a mesma situação e outra hora, também conta', () => {
    const antes = fichaDeExemplo()
    antes.checklist.pre[0] = { ...antes.checklist.pre[0]!, situacao: 'CONFERIDO', em: 'a' }
    const depois = fichaDeExemplo()
    depois.checklist.pre[0] = { ...depois.checklist.pre[0]!, situacao: 'CONFERIDO', em: 'b' }

    expect(oQueMudou(antes, depois)).toEqual([
      { tipo: 'checklist', itens: ['IDENTIFICACAO_DO_PACIENTE'] },
    ])
  })

  it('a mesma equipe em outra ordem não mudou', () => {
    const antes = fichaDeExemplo()
    const depois = fichaDeExemplo({ equipe: [...antes.equipe].reverse() })
    expect(oQueMudou(antes, depois)).toEqual([])
  })
})

describe('tamanho', () => {
  it('conta o que a pessoa vê: sem as pontas e com o acento como um caractere', () => {
    expect(tamanho('  sem jejum relatado  ')).toBe(18)
    expect(tamanho('ação')).toBe(4)
    expect(tamanho('🐕 cão')).toBe(5)
  })
})

describe('as seções', () => {
  it('no intraoperatório abre a monitoração; depois da alta, a alta; no resto, o checklist', () => {
    expect(secaoPadrao(fichaDeExemplo({ fase: 'INTRAOPERATORIO' }))).toBe('MONITORACAO')
    expect(secaoPadrao(fichaDeExemplo({ fase: 'RECUPERACAO' }))).toBe('CHECKLIST')
    expect(secaoPadrao(fichaDeExemplo({ fase: 'ALTA' }))).toBe('ALTA')
    expect(secaoPadrao(null)).toBe('CHECKLIST')
  })

  it('só aceita as cinco seções do endereço', () => {
    expect(ehSecao('ANESTESIA')).toBe(true)
    expect(ehSecao('ALTA')).toBe(true)
    expect(ehSecao('anestesia')).toBe(false)
    expect(ehSecao(undefined)).toBe(false)
  })

  it('o registro grava até a recuperação; a monitoração, só no intra e na recuperação', () => {
    const fases = ['PRE_OPERATORIO', 'INTRAOPERATORIO', 'RECUPERACAO', 'ALTA', 'CANCELADA'] as const
    expect(fases.map((fase) => registroAberto({ fase }))).toEqual([true, true, true, false, false])
    expect(fases.map((fase) => monitoracaoAberta({ fase }))).toEqual([
      false,
      true,
      true,
      false,
      false,
    ])
  })
})

describe('quando foi', () => {
  const agora = new Date(2026, 11, 17, 10, 0, 30)
  const as = (h: number, m: number) => new Date(2000, 0, 1, h, m)

  it('o ISO leva o offset do relógio e aponta o mesmo instante, sem os segundos', () => {
    const iso = comOffset(agora)
    expect(iso).toMatch(/^2026-12-17T10:00:00[+-]\d{2}:\d{2}$/)
    expect(Date.parse(iso)).toBe(new Date(2026, 11, 17, 10, 0, 0).getTime())
  })

  it('"mais cedo" pede a hora e não aceita o futuro (mais de 1 minuto)', () => {
    expect(quandoInvalido('MAIS_CEDO', null, agora)).toBe(true)
    expect(quandoInvalido('MAIS_CEDO', as(10, 5), agora)).toBe(true)
    expect(quandoInvalido('MAIS_CEDO', as(10, 1), agora)).toBe(false)
    expect(quandoInvalido('MAIS_CEDO', as(9, 30), agora)).toBe(false)
    expect(quandoInvalido('AGORA', null, agora)).toBe(false)
  })

  it('"ainda não" não manda nada; "mais cedo" é a hora escolhida, hoje', () => {
    expect(isoDoQuando('AINDA_NAO', as(9, 30), agora)).toBeUndefined()
    expect(isoDoQuando('AGORA', as(9, 30), agora)).toBe(comOffset(agora))
    expect(isoDoQuando('MAIS_CEDO', as(9, 30), agora)).toBe(
      comOffset(new Date(2026, 11, 17, 9, 30)),
    )
  })
})

describe('o ponto da monitoração', () => {
  it('pede ao menos uma medida', () => {
    expect(problemaDoPonto({})).toBe('VAZIO')
    expect(problemaDoPonto({ frequenciaCardiaca: null, spo2: null })).toBe('VAZIO')
  })

  it('aponta a primeira medida fora do que a API aceita', () => {
    expect(problemaDoPonto({ frequenciaCardiaca: 500 })).toBe('frequenciaCardiaca')
    expect(problemaDoPonto({ spo2: 98, temperaturaC: 19.9 })).toBe('temperaturaC')
    expect(problemaDoPonto({ frequenciaCardiaca: 0, temperaturaC: 45, etco2: 100 })).toBeNull()
  })

  it('manda só o que foi preenchido, com o zero', () => {
    expect(medidasDoPonto({ frequenciaCardiaca: 0, spo2: null, temperaturaC: 38.5 })).toEqual({
      frequenciaCardiaca: 0,
      temperaturaC: 38.5,
    })
  })
})

describe('confirmacoesMarcadas', () => {
  const campos = { ...CONFIRMACAO_DO_TEXTO, PESO_DIVERGENTE: 'pesoDivergenteConfirmado' } as const

  it('só o que a API pediu neste salvamento e a pessoa marcou', () => {
    expect(
      confirmacoesMarcadas(
        ['ALERGIA', 'PESO_DIVERGENTE'],
        { ALERGIA: true, PESO_DIVERGENTE: false, ESPECIE_PROIBIDA: true },
        campos,
      ),
    ).toEqual({ alergiaConfirmada: true })
  })

  it('aviso sem campo conhecido não vira confirmação', () => {
    expect(confirmacoesMarcadas(['OUTRO'], { OUTRO: true }, campos)).toEqual({})
  })
})

describe('graveMaisRecente', () => {
  const intercorrencia = (
    id: string,
    gravidade: Cirurgia['intercorrencias'][number]['gravidade'],
    registradaEm: string,
  ): Cirurgia['intercorrencias'][number] => ({
    id,
    em: registradaEm,
    fase: 'INTRAOPERATORIO',
    tipo: 'HIPOTENSAO',
    gravidade,
    conduta: 'Reposição volêmica.',
    desfecho: null,
    confirmacoesDaConduta: [],
    registradaEm,
    registradaPorProfissionalId: 'vet-1',
    registradaPorNome: 'Helena Prado',
  })

  it('a GRAVE registrada por último, ignorando as outras gravidades', () => {
    const f = {
      intercorrencias: [
        intercorrencia('a', 'GRAVE', '2026-12-17T10:00:00-03:00'),
        intercorrencia('b', 'LEVE', '2026-12-17T10:30:00-03:00'),
        intercorrencia('c', 'GRAVE', '2026-12-17T10:20:00-03:00'),
      ],
    }
    expect(graveMaisRecente(f)?.id).toBe('c')
    expect(graveMaisRecente({ intercorrencias: [] })).toBeUndefined()
  })
})

describe('a liberação ao responsável', () => {
  const liberada = (etapa: 'EM_RECUPERACAO' | 'ALTA') => ({
    etapa,
    liberadaEm: '2026-12-17T10:00:00-03:00',
    porProfissionalId: 'vet-1',
    porNome: 'Helena Prado',
  })

  it('"em recuperação" da recuperação em diante, enquanto nada foi liberado', () => {
    expect(etapaLiberavel({ fase: 'INTRAOPERATORIO', liberacao: null }, 'EM_RECUPERACAO')).toBe(
      false,
    )
    expect(etapaLiberavel({ fase: 'RECUPERACAO', liberacao: null }, 'EM_RECUPERACAO')).toBe(true)
    expect(etapaLiberavel({ fase: 'ALTA', liberacao: null }, 'EM_RECUPERACAO')).toBe(true)
    expect(
      etapaLiberavel(
        { fase: 'RECUPERACAO', liberacao: liberada('EM_RECUPERACAO') },
        'EM_RECUPERACAO',
      ),
    ).toBe(false)
  })

  it('a alta só depois da alta, e uma vez (só avança)', () => {
    expect(etapaLiberavel({ fase: 'RECUPERACAO', liberacao: null }, 'ALTA')).toBe(false)
    expect(etapaLiberavel({ fase: 'ALTA', liberacao: liberada('EM_RECUPERACAO') }, 'ALTA')).toBe(
      true,
    )
    expect(etapaLiberavel({ fase: 'ALTA', liberacao: liberada('ALTA') }, 'ALTA')).toBe(false)
  })

  it('a intercorrência grave explica a liberação sem aviso', () => {
    expect(teveGrave(fichaDeExemplo())).toBe(false)
    const grave = {
      id: 'i-1',
      em: '2026-12-17T10:00:00-03:00',
      fase: 'INTRAOPERATORIO' as const,
      tipo: 'HIPOTENSAO' as const,
      gravidade: 'GRAVE' as const,
      conduta: 'Reposição volêmica.',
      desfecho: null,
      confirmacoesDaConduta: [],
      registradaEm: '2026-12-17T10:00:00-03:00',
      registradaPorProfissionalId: 'vet-1',
      registradaPorNome: null,
    }
    expect(teveGrave(fichaDeExemplo({ intercorrencias: [grave] }))).toBe(true)
  })
})

describe('o estado de cada etapa da liberação', () => {
  const liberada = (etapa: 'EM_RECUPERACAO' | 'ALTA') => ({ etapa })

  it('antes da recuperação, nada é a vez', () => {
    for (const fase of ['PRE_OPERATORIO', 'INTRAOPERATORIO'] as const) {
      expect(estadoDaEtapa({ fase, liberacao: null }, 'EM_RECUPERACAO')).toBe('DEPOIS')
      expect(estadoDaEtapa({ fase, liberacao: null }, 'ALTA')).toBe('DEPOIS')
    }
  })

  it('na recuperação, "em recuperação" se libera; liberada, mostra o estado no lugar do botão', () => {
    expect(estadoDaEtapa({ fase: 'RECUPERACAO', liberacao: null }, 'EM_RECUPERACAO')).toBe(
      'LIBERAVEL',
    )
    expect(
      estadoDaEtapa(
        { fase: 'RECUPERACAO', liberacao: liberada('EM_RECUPERACAO') },
        'EM_RECUPERACAO',
      ),
    ).toBe('LIBERADA')
    expect(estadoDaEtapa({ fase: 'RECUPERACAO', liberacao: null }, 'ALTA')).toBe('DEPOIS')
  })

  it('na alta, só a alta é a vez: "em recuperação" não precisa mais', () => {
    expect(estadoDaEtapa({ fase: 'ALTA', liberacao: null }, 'EM_RECUPERACAO')).toBe('DISPENSAVEL')
    expect(estadoDaEtapa({ fase: 'ALTA', liberacao: null }, 'ALTA')).toBe('LIBERAVEL')
    expect(
      estadoDaEtapa({ fase: 'ALTA', liberacao: liberada('EM_RECUPERACAO') }, 'EM_RECUPERACAO'),
    ).toBe('LIBERADA')
    expect(estadoDaEtapa({ fase: 'ALTA', liberacao: liberada('EM_RECUPERACAO') }, 'ALTA')).toBe(
      'LIBERAVEL',
    )
  })

  it('a alta liberada: nenhum botão sobra', () => {
    const f = { fase: 'ALTA' as const, liberacao: liberada('ALTA') }
    expect(estadoDaEtapa(f, 'ALTA')).toBe('LIBERADA')
    expect(estadoDaEtapa(f, 'EM_RECUPERACAO')).toBe('DISPENSAVEL')
  })
})

describe('o que o iniciar confere', () => {
  /** O checklist de antes todo marcado, como a API devolve quando nada falta. */
  const completo = (resto: Partial<Cirurgia> = {}) => {
    const base = fichaDeExemplo()
    return fichaDeExemplo({
      checklist: {
        ...base.checklist,
        pre: ITENS_PRE.map((item) =>
          marcacao('PRE', item, {
            situacao: 'CONFERIDO',
            em: '2026-12-16T09:00:00-03:00',
            ...(item === 'PESO_CONFERIDO' ? { vistoPeloSistema: { pesoKg: '12.4' } } : {}),
          }),
        ),
        faltamPre: [],
      },
      ...resto,
    })
  }
  const anestesia = (pesoKg: number, pesoDivergenteConfirmadoEm: string | null = null) =>
    ({ pesoKg, pesoDivergenteConfirmadoEm }) as unknown as NonNullable<Cirurgia['anestesia']>

  it('sem nada marcado, falta o checklist inteiro, na ordem dele', () => {
    expect(faltasParaIniciar(fichaDeExemplo())).toEqual([
      { tipo: 'CHECKLIST', itens: [...ITENS_PRE], mudou: false },
    ])
  })

  it('tudo marcado, com equipe e termo aceito: nada falta', () => {
    expect(faltasParaIniciar(completo())).toEqual([])
  })

  it('a equipe sem cirurgião ou sem anestesista', () => {
    const f = completo()
    const soCirurgiao = f.equipe.filter((m) => m.papel === 'CIRURGIAO')
    expect(faltasParaIniciar({ ...f, equipe: soCirurgiao })).toEqual([{ tipo: 'SEM_ANESTESISTA' }])
    expect(faltasParaIniciar({ ...f, equipe: [] })).toEqual([
      { tipo: 'SEM_CIRURGIAO' },
      { tipo: 'SEM_ANESTESISTA' },
    ])
  })

  it('o termo recusado, ou conferido e depois anulado, impede', () => {
    const f = completo()
    expect(
      faltasParaIniciar({
        ...f,
        sistema: { ...f.sistema, termo: { situacao: 'RECUSADO', termoId: 't' } },
      }),
    ).toEqual([{ tipo: 'TERMO_RECUSADO' }])
    expect(
      faltasParaIniciar({
        ...f,
        sistema: { ...f.sistema, termo: { situacao: 'AUSENTE', termoId: null } },
      }),
    ).toEqual([{ tipo: 'TERMO_AUSENTE' }])
  })

  it('o peso da ficha anestésica a mais de 10% do conferido, sem confirmação depois dela', () => {
    expect(pesoDaAnestesia(completo())).toEqual({ situacao: 'SEM_FICHA' })
    expect(pesoDaAnestesia(fichaDeExemplo({ anestesia: anestesia(12) }))).toEqual({
      situacao: 'SEM_CONFERENCIA',
      fichaKg: 12,
    })
    // 12 contra 12,4: dentro dos 10%.
    expect(pesoDaAnestesia(completo({ anestesia: anestesia(12) })).situacao).toBe('CONFERE')
    expect(pesoDaAnestesia(completo({ anestesia: anestesia(8) }))).toEqual({
      situacao: 'DIVERGE',
      fichaKg: 8,
      conferidoKg: 12.4,
    })
    // A confirmação vale só se veio depois da conferência do peso (09:00).
    expect(
      pesoDaAnestesia(completo({ anestesia: anestesia(8, '2026-12-16T09:30:00-03:00') })).situacao,
    ).toBe('CONFIRMADO')
    expect(
      pesoDaAnestesia(completo({ anestesia: anestesia(8, '2026-12-16T08:30:00-03:00') })).situacao,
    ).toBe('DIVERGE')
    expect(faltasParaIniciar(completo({ anestesia: anestesia(8) }))).toEqual([
      { tipo: 'PESO_DIVERGENTE', fichaKg: 8, conferidoKg: 12.4 },
    ])
  })

  it('o checklist e a equipe impedem sem chamar a API; o peso e o termo, a API confere', () => {
    expect(faltaQueImpede({ tipo: 'CHECKLIST', itens: ['PESO_CONFERIDO'], mudou: false })).toBe(
      true,
    )
    expect(faltaQueImpede({ tipo: 'SEM_CIRURGIAO' })).toBe(true)
    expect(faltaQueImpede({ tipo: 'SEM_ANESTESISTA' })).toBe(true)
    expect(faltaQueImpede({ tipo: 'PESO_DIVERGENTE', fichaKg: 8, conferidoKg: 12 })).toBe(false)
    expect(faltaQueImpede({ tipo: 'TERMO_AUSENTE' })).toBe(false)
  })
})

describe('a recusa do iniciar vira falta com lugar', () => {
  it('cada código da API diz o que falta', () => {
    expect(
      faltaDaRecusa(
        'CIRURGIA_CHECKLIST_INCOMPLETO',
        { faltam: ['PESO_CONFERIDO'] },
        undefined,
        'x',
      ),
    ).toEqual({ tipo: 'CHECKLIST', itens: ['PESO_CONFERIDO'], mudou: false })
    expect(
      faltaDaRecusa(
        'CIRURGIA_CHECKLIST_INCOMPLETO',
        { faltam: ['ALERGIAS_CONFERIDAS'], reason: 'MUDOU_DESDE_A_MARCACAO' },
        undefined,
        'x',
      ),
    ).toEqual({ tipo: 'CHECKLIST', itens: ['ALERGIAS_CONFERIDAS'], mudou: true })
    expect(
      faltaDaRecusa(
        'ANESTESIA_PESO_DIVERGENTE',
        { pesoDaFichaKg: '8', conferidoKg: 12.4 },
        undefined,
        'x',
      ),
    ).toEqual({ tipo: 'PESO_DIVERGENTE', fichaKg: 8, conferidoKg: 12.4 })
    expect(faltaDaRecusa('ANESTESIA_PESO_DIVERGENTE', {}, undefined, 'x')).toEqual({
      tipo: 'PESO_DIVERGENTE',
      fichaKg: null,
      conferidoKg: null,
    })
    expect(faltaDaRecusa('CIRURGIA_TERMO_AUSENTE', {}, undefined, 'x')).toEqual({
      tipo: 'TERMO_AUSENTE',
    })
    expect(faltaDaRecusa('CIRURGIA_JEJUM_INSUFICIENTE', {}, undefined, 'x')).toEqual({
      tipo: 'CHECKLIST',
      itens: ['JEJUM_DE_ALIMENTO', 'JEJUM_DE_AGUA'],
      mudou: false,
    })
  })

  it('a equipe: o "sem anestesista" que a API manda como CRMV vira a falta certa', () => {
    expect(faltaDaRecusa('CIRURGIA_EQUIPE_SEM_CRMV', {}, 'SEM_ANESTESISTA', 'CRMV')).toEqual({
      tipo: 'SEM_ANESTESISTA',
    })
    expect(faltaDaRecusa('CIRURGIA_EQUIPE_SEM_CRMV', {}, undefined, 'Sem CRMV.')).toEqual({
      tipo: 'EQUIPE',
      mensagem: 'Sem CRMV.',
    })
    expect(
      faltaDaRecusa('CIRURGIA_EQUIPE_INVALIDA', { reason: 'SEM_CIRURGIAO' }, undefined, 'x'),
    ).toEqual({ tipo: 'SEM_CIRURGIAO' })
  })

  it('o que a tela não sabe apontar fica com a frase da API, sem lugar', () => {
    const falta = faltaDaRecusa('ATENDIMENTO_LIMITE', {}, undefined, 'Limite do atendimento.')
    expect(falta).toEqual({ tipo: 'OUTRA', mensagem: 'Limite do atendimento.' })
    expect(ondeResolve(falta)).toBeNull()
  })

  it('cada falta leva à aba que resolve', () => {
    expect(ondeResolve({ tipo: 'CHECKLIST', itens: [], mudou: false })).toBe('CHECKLIST')
    expect(ondeResolve({ tipo: 'TERMO_AUSENTE' })).toBe('CHECKLIST')
    expect(ondeResolve({ tipo: 'SEM_ANESTESISTA' })).toBe('EQUIPE')
    expect(ondeResolve({ tipo: 'PESO_DIVERGENTE', fichaKg: 8, conferidoKg: 12 })).toBe('ANESTESIA')
  })
})

describe('a busca do medicamento', () => {
  /** O catálogo da conta de demonstração em 20/12 (GET real), com um sinônimo de exemplo. */
  const CATALOGO = [
    ['Amoxicilina + Clavulanato 250 mg', 'Amoxicilina'],
    ['Carprofeno 25 mg', 'Carprofeno'],
    ['Cefalexina 300 mg', 'Cefalexina'],
    ['Dipirona 400ml', 'Teste'],
    ['Dipirona sódica 500 mg/mL', 'Dipirona'],
    ['Enrofloxacina 50 mg', 'Enrofloxacina'],
    ['Furosemida 40 mg', 'Furosemida'],
    ['Ivermectina 1%', 'Ivermectina'],
    ['Maropitant 10 mg/mL', 'Maropitant'],
    ['Meloxicam 2 mg/mL', 'Meloxicam'],
    ['Metronidazol 250 mg', 'Metronidazol'],
    ['Metronidazol 250 mg gato e cão QA 17/12', 'metronidazol'],
    ['Metronidazol 250 mg QA 17/12', 'metronidazol'],
    ['Omeprazol 10 mg', 'Omeprazol'],
    ['Prednisolona 20 mg', 'Prednisolona'],
  ].map(([nome, principioAtivo]) => ({
    nome: nome!,
    principioAtivo: principioAtivo!,
    sinonimosDoPrincipio: principioAtivo === 'Dipirona' ? ['Metamizol'] : [],
  }))
  const nomes = (termo: string) => filtrarMedicamentos(CATALOGO, termo).map((m) => m.nome)
  const DIPIRONAS = ['Dipirona 400ml', 'Dipirona sódica 500 mg/mL']

  it('"Dipirona" aparece com qualquer parte do nome, sem acento e sem caixa', () => {
    expect(nomes('Dipirona')).toEqual(DIPIRONAS)
    expect(nomes('dip')).toEqual(DIPIRONAS)
    expect(nomes('DIPIRONA')).toEqual(DIPIRONAS)
    expect(nomes('pirona')).toEqual(DIPIRONAS)
    expect(nomes('sodica')).toEqual(['Dipirona sódica 500 mg/mL'])
    expect(nomes('SÓDICA')).toEqual(['Dipirona sódica 500 mg/mL'])
  })

  it('uma letra já busca: o nome que começa com ela vem na frente', () => {
    const d = nomes('D')
    expect(d.slice(0, 2)).toEqual(DIPIRONAS)
    // Os que só contêm a letra vêm depois.
    expect(d).toContain('Furosemida 40 mg')
    expect(d).toContain('Prednisolona 20 mg')
    expect(d).not.toContain('Omeprazol 10 mg')
  })

  it('todas as palavras contam, em qualquer ordem; o princípio e o sinônimo também acham', () => {
    expect(nomes('dipirona 500')).toEqual(['Dipirona sódica 500 mg/mL'])
    expect(nomes('qa metronidazol')).toEqual([
      'Metronidazol 250 mg gato e cão QA 17/12',
      'Metronidazol 250 mg QA 17/12',
    ])
    expect(nomes('metamizol')).toEqual(['Dipirona sódica 500 mg/mL'])
    expect(nomes('cao')).toEqual(['Metronidazol 250 mg gato e cão QA 17/12'])
  })

  it('o vazio lista o catálogo inteiro pelo nome; o que não contém o termo não entra', () => {
    expect(nomes('')).toHaveLength(CATALOGO.length)
    expect(nomes('  ')[0]).toBe('Amoxicilina + Clavulanato 250 mg')
    expect(nomes('tram')).toEqual([])
  })

  it('não mexe na lista recebida', () => {
    const copia = CATALOGO.map((m) => m.nome)
    filtrarMedicamentos(CATALOGO, 'meto')
    expect(CATALOGO.map((m) => m.nome)).toEqual(copia)
  })

  it('semAcento iguala acento, caixa e espaços', () => {
    expect(semAcento('  Dipirona   Sódica ')).toBe('dipirona sodica')
    expect(semAcento(null)).toBe('')
  })
})

describe('o finalizar do atendimento com a ficha', () => {
  it('cada falta da cirurgia leva à seção da ficha que a resolve', () => {
    expect(rotaDaFicha('at-1', SECAO_DA_FALTA_DA_CIRURGIA.CIRURGIA_SEM_ALTA)).toBe(
      '/clinica/atendimento/at-1/cirurgia?secao=ALTA',
    )
    expect(SECAO_DA_FALTA_DA_CIRURGIA.ANESTESIA_SEM_FIM).toBe('ANESTESIA')
    expect(SECAO_DA_FALTA_DA_CIRURGIA.CIRURGIA_GRAVE_SEM_CONTATO).toBe('INTERCORRENCIAS')
    expect(SECAO_DA_FALTA_DA_CIRURGIA.QUEIXA).toBeUndefined()
    expect(rotaDaFicha('at-1')).toBe('/clinica/atendimento/at-1/cirurgia')
  })
})

describe('o retorno sugerido na alta', () => {
  it('conta os dias do atendimento até a data sugerida, no calendário', () => {
    expect(diasAteORetorno('2026-12-17', '2026-12-27', 365)).toBe(10)
    expect(diasAteORetorno('2026-12-28', '2027-01-07', 365)).toBe(10)
  })

  it('fora do que o campo aceita, não sugere', () => {
    expect(diasAteORetorno('2026-12-17', '2026-12-17', 365)).toBeNull()
    expect(diasAteORetorno('2026-12-17', '2026-12-10', 365)).toBeNull()
    expect(diasAteORetorno('2026-12-17', '2027-03-01', 60)).toBeNull()
    expect(diasAteORetorno('2026-12-17', 'data-ruim', 365)).toBeNull()
  })
})
