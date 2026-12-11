import { describe, expect, it } from 'vitest'

import { ApiError } from '@/service/api'
import type {
  Prancheta,
  RondaDaPrancheta,
  TarefaDaPrancheta,
} from '@/service/parceiro/hotel-rotina-service'

import {
  atrasadasPorHospede,
  comTarefaTrocada,
  deslocamentoDoIso,
  diasEntre,
  emLotes,
  esperaAntesDeTentarDeNovo,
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
