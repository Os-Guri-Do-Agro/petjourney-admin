import { describe, expect, it } from 'vitest'

import { ApiError } from '@/service/api'
import type {
  Prancheta,
  RondaDaPrancheta,
  TarefaDaPrancheta,
} from '@/service/parceiro/hotel-rotina-service'

import {
  atrasadasPorHospede,
  atrasoRecenteInteiro,
  comTarefaTrocada,
  deslocamentoDoIso,
  diasEntre,
  emLotes,
  esperaAntesDeTentarDeNovo,
  ficouSemRegistro,
  focoQueAindaVale,
  horaDaParede,
  idsParaARonda,
  lerComUmaEspera,
  lerHorarios,
  ocorrenciasNaOrdem,
  paredeAgora,
  pedeLigacao,
  podeDesfazerTarefa,
  podeRebaixarGrave,
  primeirasAtrasadas,
  recorteDasProximasHoras,
  rondasPorTempo,
  separarSemRegistro,
  somarDias,
  tarefasPorId,
  tempoDaRonda,
} from '../rotina-do-hotel'

function tarefa(parcial: Partial<TarefaDaPrancheta> = {}): TarefaDaPrancheta {
  return {
    id: 't1',
    hospedagemId: 'h1',
    pacienteNome: 'Thor',
    especie: 'CACHORRO',
    acomodacaoId: 'a1',
    acomodacaoNome: 'Baia 1',
    blocoId: 'b1',
    kind: 'AGUA',
    descricao: 'Água',
    previstaPara: '2026-11-09T12:00:00-03:00',
    dia: '2026-11-09',
    hora: '12:00',
    status: 'PENDENTE',
    situacao: 'NA_JANELA',
    tempo: 'AGORA',
    motivo: null,
    observacao: null,
    executadaEm: null,
    executadaPorId: null,
    executadaPorNome: null,
    ...parcial,
  }
}

function ronda(linhas: TarefaDaPrancheta[], parcial: Partial<RondaDaPrancheta> = {}) {
  return {
    chave: 'AGUA-12:00',
    dia: '2026-11-09',
    hora: '12:00',
    kind: 'AGUA',
    total: linhas.length,
    pendentes: linhas.filter((l) => l.status === 'PENDENTE').length,
    aceitaLote: true,
    grupos: [{ blocoId: 'b1', nome: 'Bloco A', linhas }],
    ...parcial,
  } as RondaDaPrancheta
}

describe('ROTINA_OCUPADA', () => {
  const ocupada = (segundos?: number) =>
    new ApiError('ocupada', 503, undefined, undefined, {
      codigo: 'ROTINA_OCUPADA',
      detalhes: segundos === undefined ? {} : { tenteDeNovoEmSegundos: segundos },
    })

  it('espera o tempo pedido e tenta de novo em silêncio na primeira vez', () => {
    expect(esperaAntesDeTentarDeNovo(ocupada(3), 0)).toBe(3000)
  })

  it('mostra o erro na segunda vez', () => {
    expect(esperaAntesDeTentarDeNovo(ocupada(3), 1)).toBeNull()
  })

  it('sem o tempo, espera 5 s; nunca mais de um minuto', () => {
    expect(esperaAntesDeTentarDeNovo(ocupada(), 0)).toBe(5000)
    expect(esperaAntesDeTentarDeNovo(ocupada(600), 0)).toBe(60_000)
  })

  it('outro erro não é ocupada', () => {
    const outro = new ApiError('x', 409, undefined, undefined, { codigo: 'TAREFA_SUSPENSA' })
    expect(esperaAntesDeTentarDeNovo(outro, 0)).toBeNull()
    expect(esperaAntesDeTentarDeNovo(new Error('rede'), 0)).toBeNull()
  })
})

describe('recorte das próximas horas', () => {
  it('lê a hora da parede da casa no ISO, sem converter fuso', () => {
    expect(horaDaParede('2026-11-09T14:20:00-03:00')).toBe(14)
    expect(horaDaParede('lixo')).toBeNull()
  })

  it('vai de uma hora antes a quatro depois', () => {
    expect(recorteDasProximasHoras(14)).toEqual({ de: '13:00', ate: '19:00' })
  })

  it('não começa antes da meia-noite', () => {
    expect(recorteDasProximasHoras(0)).toEqual({ de: '00:00', ate: '05:00' })
  })

  it('perto do fim do dia vai até o fim, sem 24:00', () => {
    expect(recorteDasProximasHoras(20)).toEqual({ de: '19:00' })
    expect(recorteDasProximasHoras(18)).toEqual({ de: '17:00', ate: '23:00' })
  })
})

describe('dias', () => {
  it('soma e conta dias no calendário', () => {
    expect(somarDias('2026-11-01', -1)).toBe('2026-10-31')
    expect(somarDias('2026-12-31', 1)).toBe('2027-01-01')
    expect(diasEntre('2026-11-09', '2026-11-08')).toBe(-1)
    expect(diasEntre('2026-11-09', '2026-11-11')).toBe(2)
  })
})

describe('rondas', () => {
  it('a ronda com uma linha da vez fica inteira em "agora"', () => {
    const r = ronda([
      tarefa({ id: 'a', status: 'FEITA', situacao: 'FEITA', tempo: 'PASSADO' }),
      tarefa({ id: 'b' }),
    ])
    expect(tempoDaRonda(r)).toBe('AGORA')
  })

  it('reparte por tempo', () => {
    const agora = ronda([tarefa()])
    const adiante = ronda([tarefa({ situacao: 'FUTURA', tempo: 'ADIANTE' })], { chave: 'x' })
    const passado = ronda([tarefa({ status: 'FEITA', situacao: 'FEITA', tempo: 'PASSADO' })], {
      chave: 'y',
    })
    const partes = rondasPorTempo([adiante, passado, agora])
    expect(partes.AGORA).toEqual([agora])
    expect(partes.ADIANTE).toEqual([adiante])
    expect(partes.PASSADO).toEqual([passado])
  })

  it('manda só as pendentes que a tela mostrou, já na janela', () => {
    const r = ronda([
      tarefa({ id: 'a' }),
      tarefa({ id: 'b', situacao: 'ATRASADA' }),
      tarefa({ id: 'c', status: 'FEITA', situacao: 'FEITA', tempo: 'PASSADO' }),
    ])
    expect(idsParaARonda(r)).toEqual(['a', 'b'])
  })

  it('não oferece lote para medicação, ronda de um ou ronda adiantada', () => {
    expect(
      idsParaARonda(ronda([tarefa({ id: 'a' }), tarefa({ id: 'b' })], { aceitaLote: false })),
    ).toEqual([])
    expect(
      idsParaARonda(
        ronda([tarefa({ id: 'a', kind: 'MEDICACAO' }), tarefa({ id: 'b', kind: 'MEDICACAO' })], {
          kind: 'MEDICACAO',
        }),
      ),
    ).toEqual([])
    expect(idsParaARonda(ronda([tarefa({ id: 'a' })]))).toEqual([])
    expect(
      idsParaARonda(
        ronda([tarefa({ id: 'a' }), tarefa({ id: 'b', situacao: 'FUTURA', tempo: 'ADIANTE' })]),
      ),
    ).toEqual([])
  })

  it('divide em lotes de 60', () => {
    const ids = Array.from({ length: 130 }, (_, i) => `t${i}`)
    const lotes = emLotes(ids, 60)
    expect(lotes.map((lote) => lote.length)).toEqual([60, 60, 10])
    expect(lotes.flat()).toEqual(ids)
  })

  it('acha a tarefa do foco pelo id', () => {
    const mapa = tarefasPorId([ronda([tarefa({ id: 'foco' })])])
    expect(mapa.get('foco')?.pacienteNome).toBe('Thor')
  })
})

describe('desfazer', () => {
  const agora = Date.parse('2026-11-09T15:00:00-03:00')
  const feita = tarefa({
    status: 'FEITA',
    situacao: 'FEITA',
    executadaPorId: 'prof-daniel',
    executadaPorNome: 'Daniel',
    executadaEm: '2026-11-09T12:05:00-03:00',
  })

  it('só quem registrou (pelo id da ficha), em até 12 h', () => {
    expect(podeDesfazerTarefa(feita, 'prof-daniel', agora)).toBe(true)
    expect(podeDesfazerTarefa(feita, 'prof-ana', agora)).toBe(false)
    expect(podeDesfazerTarefa(feita, null, agora)).toBe(false)
    expect(podeDesfazerTarefa(feita, 'prof-daniel', agora + 12 * 3600 * 1000)).toBe(false)
  })

  it('dois profissionais com o mesmo nome não se confundem (N38)', () => {
    const doOutroDaniel = { ...feita, executadaPorId: 'prof-daniel-2' }
    expect(podeDesfazerTarefa(doOutroDaniel, 'prof-daniel', agora)).toBe(false)
  })

  it('ficha de outro parceiro (executadaPorId nulo) não se desfaz por aqui', () => {
    expect(podeDesfazerTarefa({ ...feita, executadaPorId: null }, 'prof-daniel', agora)).toBe(false)
  })

  it('pendente e suspensa não se desfazem', () => {
    expect(podeDesfazerTarefa(tarefa(), 'prof-daniel', agora)).toBe(false)
    expect(podeDesfazerTarefa({ ...feita, status: 'SUSPENSA' }, 'prof-daniel', agora)).toBe(false)
  })
})

describe('horários', () => {
  it('ordena e tira os repetidos', () => {
    expect(lerHorarios('18:00, 07:00 12:00;07:00')).toEqual({
      horarios: ['07:00', '12:00', '18:00'],
      erro: '',
    })
  })

  it('recusa 9:00 e 24:00', () => {
    expect(lerHorarios('9:00').erro).toBe('FORMATO')
    expect(lerHorarios('24:00').erro).toBe('FORMATO')
  })

  it('no máximo 12', () => {
    const treze = Array.from({ length: 13 }, (_, i) => `${String(i + 6).padStart(2, '0')}:00`)
    expect(lerHorarios(treze.join(',')).erro).toBe('DEMAIS')
    expect(lerHorarios('').horarios).toEqual([])
  })
})

describe('ocorrências e a R3', () => {
  const grave = {
    gravidade: 'GRAVE' as const,
    exigeContato: true,
    semContato: true,
    travaAPassagem: true,
    tentativas: 0,
    contato: null,
    semResposta: null,
  }

  it('a grave sem contato pede a ligação, mesmo com o sem resposta', () => {
    expect(pedeLigacao(grave)).toBe(true)
    expect(pedeLigacao({ ...grave, semContato: false })).toBe(false)
  })

  it('a grave só desce antes da primeira tentativa', () => {
    expect(podeRebaixarGrave(grave)).toBe(true)
    expect(podeRebaixarGrave({ ...grave, tentativas: 1 })).toBe(false)
    expect(
      podeRebaixarGrave({ ...grave, semResposta: { nota: 'tentamos', em: '2026-11-09T10:00' } }),
    ).toBe(false)
    expect(podeRebaixarGrave({ ...grave, gravidade: 'MODERADA' })).toBe(false)
  })

  it('as que travam a passagem vêm primeiro, depois as que retêm o boletim', () => {
    const lista = [
      { id: 'leve', travaAPassagem: false, semContato: false },
      { id: 'retém', travaAPassagem: false, semContato: true },
      { id: 'trava', travaAPassagem: true, semContato: true },
    ]
    expect(ocorrenciasNaOrdem(lista).map((item) => item.id)).toEqual(['trava', 'retém', 'leve'])
  })
})

describe('a ronda repartida pelo tempo de cada linha (10/12/2026)', () => {
  it('a ronda com linhas nas duas partes aparece nas duas, cada uma com as suas linhas', () => {
    const feita = tarefa({ id: 'feita', status: 'FEITA', situacao: 'FEITA', tempo: 'PASSADO' })
    const pendente = tarefa({ id: 'pendente' })
    const r = ronda([feita, pendente])
    const partes = rondasPorTempo([r])
    expect(partes.AGORA).toHaveLength(1)
    expect(partes.PASSADO).toHaveLength(1)
    expect(partes.AGORA[0]!.grupos[0]!.linhas.map((l) => l.id)).toEqual(['pendente'])
    expect(partes.PASSADO[0]!.grupos[0]!.linhas.map((l) => l.id)).toEqual(['feita'])
    /* O cabeçalho continua o da ronda inteira: "1 de 2 resolvidas". */
    expect(partes.AGORA[0]!.total).toBe(2)
    expect(partes.PASSADO[0]!.pendentes).toBe(1)
  })

  it('o grupo que fica sem linha naquela parte sai', () => {
    const r = ronda([tarefa({ id: 'a' })], {
      grupos: [
        { blocoId: 'b1', nome: 'Bloco A', linhas: [tarefa({ id: 'a' })] },
        {
          blocoId: 'b2',
          nome: 'Bloco B',
          linhas: [tarefa({ id: 'b', status: 'FEITA', situacao: 'FEITA', tempo: 'PASSADO' })],
        },
      ],
    } as Partial<RondaDaPrancheta>)
    const partes = rondasPorTempo([r])
    expect(partes.AGORA[0]!.grupos.map((g) => g.blocoId)).toEqual(['b1'])
    expect(partes.PASSADO[0]!.grupos.map((g) => g.blocoId)).toEqual(['b2'])
  })
})

describe('as atrasadas de cada hóspede (item 0.0)', () => {
  const atrasada = (parcial: Partial<TarefaDaPrancheta>) =>
    tarefa({ situacao: 'ATRASADA', ...parcial })

  it('junta as pendentes atrasadas por estadia, o remédio primeiro e depois a mais antiga', () => {
    const r = ronda([
      atrasada({ id: 'agua-18', previstaPara: '2026-11-09T18:00:00-03:00' }),
      atrasada({ id: 'agua-12', previstaPara: '2026-11-09T12:00:00-03:00' }),
      atrasada({ id: 'remedio', kind: 'MEDICACAO', previstaPara: '2026-11-09T20:00:00-03:00' }),
      atrasada({ id: 'outro', hospedagemId: 'h2' }),
      tarefa({ id: 'na-janela' }),
      atrasada({ id: 'feita', status: 'FEITA' }),
    ])
    const mapa = atrasadasPorHospede([r])
    expect(mapa.get('h1')!.map((t) => t.id)).toEqual(['remedio', 'agua-12', 'agua-18'])
    expect(mapa.get('h2')!.map((t) => t.id)).toEqual(['outro'])
  })

  it('a frase mostra as duas primeiras e conta o resto', () => {
    expect(primeirasAtrasadas(['a', 'b', 'c', 'd'])).toEqual({ mostradas: ['a', 'b'], resto: 2 })
    expect(primeirasAtrasadas(['a'])).toEqual({ mostradas: ['a'], resto: 0 })
  })
})

describe('a prancheta com a tarefa que a API devolveu', () => {
  function prancheta(linhas: TarefaDaPrancheta[]): Prancheta {
    const resolvidas = linhas.filter((l) => l.status !== 'PENDENTE').length
    return {
      rondas: [ronda(linhas)],
      hospedes: [{ hospedagemId: 'h1', progresso: { resolvidas, total: linhas.length } }],
      progresso: { resolvidas, total: linhas.length },
      atrasadas: linhas.filter((l) => l.situacao === 'ATRASADA').length,
      medicacoesAtrasadas: linhas.filter((l) => l.situacao === 'ATRASADA' && l.kind === 'MEDICACAO')
        .length,
    } as unknown as Prancheta
  }

  it('marcar a atrasada refaz as contas da ronda, do hóspede e do dia', () => {
    const antes = prancheta([
      tarefa({ id: 'a', kind: 'MEDICACAO', situacao: 'ATRASADA' }),
      tarefa({ id: 'b' }),
    ])
    const feita = tarefa({ id: 'a', kind: 'MEDICACAO', status: 'FEITA', situacao: 'FEITA' })
    const depois = comTarefaTrocada(antes, feita)
    expect(depois.rondas[0]!.pendentes).toBe(1)
    expect(depois.hospedes[0]!.progresso.resolvidas).toBe(1)
    expect(depois.progresso.resolvidas).toBe(1)
    expect(depois.atrasadas).toBe(0)
    expect(depois.medicacoesAtrasadas).toBe(0)
    expect(depois.rondas[0]!.grupos[0]!.linhas[0]).toBe(feita)
  })

  it('desfazer volta as contas; tarefa que a prancheta não tem não muda nada', () => {
    const marcada = prancheta([tarefa({ id: 'a', status: 'FEITA', situacao: 'FEITA' })])
    const desfeita = comTarefaTrocada(marcada, tarefa({ id: 'a' }))
    expect(desfeita.rondas[0]!.pendentes).toBe(1)
    expect(desfeita.progresso.resolvidas).toBe(0)
    expect(desfeita.hospedes[0]!.progresso.resolvidas).toBe(0)
    expect(comTarefaTrocada(marcada, tarefa({ id: 'outra' }))).toBe(marcada)
  })
})

describe('o atraso que ficou sem registro (14/12/2026)', () => {
  /* 14/12 às 17:30 na casa: o prazo de 12 horas vai até 05:30 do mesmo dia. */
  const agora = Date.parse('2026-12-14T17:30:00-03:00')
  const naHora = (dia: string, hora: string) => ({
    previstaPara: `${dia}T${hora}:00-03:00`,
    dia,
    hora,
  })
  const atrasada = (parcial: Partial<TarefaDaPrancheta>) =>
    tarefa({ situacao: 'ATRASADA', ...parcial })
  const rondaDe = (
    dia: string,
    hora: string,
    kind: TarefaDaPrancheta['kind'],
    linhas: TarefaDaPrancheta[],
  ) => ronda(linhas, { chave: `${dia}|${hora}|${kind}`, dia, hora, kind })

  it('a pendente fica sem registro só depois de 12 horas; a registrada, nunca', () => {
    expect(ficouSemRegistro(tarefa(naHora('2026-12-14', '05:29')), agora)).toBe(true)
    expect(ficouSemRegistro(tarefa(naHora('2026-12-14', '05:30')), agora)).toBe(false)
    expect(ficouSemRegistro(tarefa(naHora('2026-12-14', '07:00')), agora)).toBe(false)
    expect(
      ficouSemRegistro(tarefa({ ...naHora('2026-12-10', '07:00'), status: 'FEITA' }), agora),
    ).toBe(false)
    expect(ficouSemRegistro(tarefa({ previstaPara: 'lixo' }), agora)).toBe(false)
  })

  it('tira as que passaram das rondas e as junta por dia, do mais recente para o mais antigo', () => {
    const velha = (id: string, dia: string, hora: string, h = 'h1') =>
      atrasada({ id, hospedagemId: h, ...naHora(dia, hora) })
    const doDia13 = rondaDe('2026-12-13', '07:00', 'AGUA', [
      velha('a13', '2026-12-13', '07:00'),
      velha('b13', '2026-12-13', '07:00', 'h2'),
    ])
    const remedio12 = rondaDe('2026-12-12', '08:00', 'MEDICACAO', [
      atrasada({ id: 'r12', kind: 'MEDICACAO', ...naHora('2026-12-12', '08:00') }),
    ])
    const deHoje = rondaDe('2026-12-14', '07:00', 'AGUA', [
      atrasada({ id: 'hoje', ...naHora('2026-12-14', '07:00') }),
    ])
    const separado = separarSemRegistro([remedio12, doDia13, deHoje], agora)

    expect(separado.rondas).toEqual([deHoje])
    expect(separado.rondas[0]).toBe(deHoje)
    expect(separado.dias.map((d) => d.dia)).toEqual(['2026-12-13', '2026-12-12'])
    expect(separado.dias[0]).toMatchObject({ tarefas: 2, medicacoes: 0 })
    expect(separado.dias[1]).toMatchObject({ tarefas: 1, medicacoes: 1 })
    expect(separado.tarefas).toBe(3)
    expect(separado.medicacoes).toBe(1)
    expect(separado.porHospede.get('h1')).toBe(2)
    expect(separado.porHospede.get('h2')).toBe(1)
  })

  it('a ronda velha com registradas deixa as registradas, com a conta da ronda inteira', () => {
    const feita = tarefa({
      id: 'feita',
      ...naHora('2026-12-13', '07:00'),
      status: 'FEITA',
      situacao: 'FEITA',
      tempo: 'PASSADO',
    })
    const esquecida = atrasada({ id: 'esquecida', ...naHora('2026-12-13', '07:00') })
    const r = rondaDe('2026-12-13', '07:00', 'AGUA', [feita, esquecida])
    const separado = separarSemRegistro([r], agora)

    expect(separado.rondas).toHaveLength(1)
    expect(separado.rondas[0]!.grupos[0]!.linhas.map((l) => l.id)).toEqual(['feita'])
    expect(separado.dias[0]!.rondas[0]!.grupos[0]!.linhas.map((l) => l.id)).toEqual(['esquecida'])
    /* "1 de 2 resolvidas" nas duas partes: o cabeçalho é o da ronda inteira. */
    expect(separado.rondas[0]!.total).toBe(2)
    expect(separado.dias[0]!.rondas[0]!.pendentes).toBe(1)
    expect(rondasPorTempo(separado.rondas).PASSADO).toHaveLength(1)
  })

  it('sem nada velho, devolve as mesmas rondas e nenhum dia', () => {
    const r = rondaDe('2026-12-14', '17:00', 'AGUA', [tarefa(naHora('2026-12-14', '17:00'))])
    const separado = separarSemRegistro([r], agora)
    expect(separado.rondas[0]).toBe(r)
    expect(separado.dias).toEqual([])
    expect(separado.tarefas).toBe(0)
  })

  it('as atrasadas de cada hóspede ficam só com as que ainda dá para registrar', () => {
    const separado = separarSemRegistro(
      [
        rondaDe('2026-12-12', '07:00', 'AGUA', [
          atrasada({ id: 'velha', ...naHora('2026-12-12', '07:00') }),
        ]),
        rondaDe('2026-12-14', '12:00', 'AGUA', [
          atrasada({ id: 'recente', ...naHora('2026-12-14', '12:00') }),
        ]),
      ],
      agora,
    )
    expect(
      atrasadasPorHospede(separado.rondas)
        .get('h1')!
        .map((t) => t.id),
    ).toEqual(['recente'])
  })

  describe('o atraso recente veio inteiro?', () => {
    const prancheta = (atrasoTruncado: boolean, rondas: RondaDaPrancheta[]) => ({
      atrasoTruncado,
      rondas,
    })
    const recente = rondaDe('2026-12-14', '12:00', 'AGUA', [
      atrasada({ id: 'recente', ...naHora('2026-12-14', '12:00') }),
    ])
    const velhaAgua = rondaDe('2026-12-12', '07:00', 'AGUA', [
      atrasada({ id: 'velha', ...naHora('2026-12-12', '07:00') }),
    ])
    const velhoRemedio = rondaDe('2026-12-12', '08:00', 'MEDICACAO', [
      atrasada({ id: 'remedio', kind: 'MEDICACAO', ...naHora('2026-12-12', '08:00') }),
    ])

    it('sem corte, sim', () => {
      expect(atrasoRecenteInteiro(prancheta(false, [recente]), agora)).toBe(true)
    })

    it('com corte, só se veio alguma das outras que já passou das 12 horas', () => {
      expect(atrasoRecenteInteiro(prancheta(true, [velhaAgua, recente]), agora)).toBe(true)
      expect(atrasoRecenteInteiro(prancheta(true, [recente]), agora)).toBe(false)
      /* Remédio velho não prova nada: ele vem antes das outras, inteiro ou cortado. */
      expect(atrasoRecenteInteiro(prancheta(true, [velhoRemedio, recente]), agora)).toBe(false)
    })
  })

  it('o foco do cartão pula a que ficou sem registro: a atrasada mais antiga que vale, ou a próxima', () => {
    const velha = atrasada({ id: 'velha', ...naHora('2026-12-12', '07:00') })
    const das12 = atrasada({ id: 'das-12', ...naHora('2026-12-14', '12:00') })
    const das09 = atrasada({ id: 'das-09', ...naHora('2026-12-14', '09:00') })
    const das18 = tarefa({ id: 'das-18', situacao: 'NA_JANELA', ...naHora('2026-12-14', '18:00') })
    const das20 = tarefa({ id: 'das-20', situacao: 'FUTURA', ...naHora('2026-12-14', '20:00') })
    expect(focoQueAindaVale([velha, das12, das09, das20, das18], agora)?.id).toBe('das-09')
    expect(focoQueAindaVale([velha, das20, das18], agora)?.id).toBe('das-18')
    expect(focoQueAindaVale([velha], agora)).toBeNull()
  })
})

describe('a parede da casa', () => {
  it('lê o deslocamento do ISO', () => {
    expect(deslocamentoDoIso('2026-12-10T07:00:00-03:00')).toBe(-180)
    expect(deslocamentoDoIso('2026-12-10T07:00:00+0530')).toBe(330)
    expect(deslocamentoDoIso('2026-12-10T10:00:00Z')).toBe(0)
    expect(deslocamentoDoIso('2026-12-10T10:00:00')).toBeNull()
  })

  it('dá o dia e a hora da casa pelo offset, e não pelo do aparelho', () => {
    const agora = Date.UTC(2026, 11, 10, 2, 30) /* 02:30 UTC = 23:30 do dia 9 em -03:00 */
    expect(paredeAgora('2026-12-14T12:00:00-03:00', agora)).toEqual({
      dia: '2026-12-09',
      hora: '23:30',
    })
    expect(paredeAgora('2026-12-14T12:00:00Z', agora)).toEqual({ dia: '2026-12-10', hora: '02:30' })
  })
})

describe('uma leitura com uma espera', () => {
  const ocupada = () =>
    new ApiError('ocupada', 503, undefined, undefined, {
      codigo: 'ROTINA_OCUPADA',
      detalhes: { tenteDeNovoEmSegundos: 2 },
    })

  it('ocupada, espera o pedido e tenta de novo uma vez, em silêncio', async () => {
    const esperas: number[] = []
    let vezes = 0
    const lida = await lerComUmaEspera(
      async () => {
        vezes += 1
        if (vezes === 1) throw ocupada()
        return 'ok'
      },
      async (ms) => void esperas.push(ms),
    )
    expect(lida).toBe('ok')
    expect(esperas).toEqual([2000])
  })

  it('o segundo erro sobe; outro erro sobe na hora', async () => {
    const esperar = async () => {}
    await expect(
      lerComUmaEspera(async () => {
        throw ocupada()
      }, esperar),
    ).rejects.toBeInstanceOf(ApiError)
    let vezes = 0
    await expect(
      lerComUmaEspera(async () => {
        vezes += 1
        throw new Error('rede')
      }, esperar),
    ).rejects.toThrow('rede')
    expect(vezes).toBe(1)
  })
})
