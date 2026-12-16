/**
 * As contas do painel do hotel lido numa resposta (`telas/painel`, PJ-LJEOMH): quem chega, quem
 * sai com o que trava, a ordem de "Na casa" e o que entra na pauta.
 */
import { describe, expect, it } from 'vitest'

import type { Hospede } from '@/service/parceiro/hotel-estadia-service'
import type { ItemDaLista } from '@/service/parceiro/hotel-reservas-service'
import type {
  Prancheta,
  TarefaDaPrancheta,
  TurnoAtual,
} from '@/service/parceiro/hotel-rotina-service'
import type { SaidaDoPainel } from '@/service/parceiro/telas-service'

import {
  assuntosDaPauta,
  chegamHoje,
  cuidadosEmAberto,
  dosesDeHoje,
  naCasa,
  noitesNaCasa,
  ocorrenciasPorEstadia,
  passagemCortada,
  pesoNaCasa,
  prontaParaSair,
  remediosPendentes,
  saidasNoPainel,
} from '../painel-do-hotel'

const HOJE = '2026-12-15'

function reserva(parcial: Partial<ItemDaLista> & { id: string }): ItemDaLista {
  return {
    status: 'CONFIRMADA',
    origem: 'BALCAO',
    entradaPrevista: `${HOJE}T10:00:00-03:00`,
    saidaPrevista: '2026-12-18T12:00:00-03:00',
    diarias: 3,
    acomodacao: { id: 'a1', nome: 'Baia 1' },
    animais: [
      {
        pacienteId: `pac-${parcial.id}`,
        nome: 'Mel',
        especie: 'CACHORRO',
        porte: 'MEDIO',
        papel: 'PRINCIPAL',
      },
    ],
    pendenteHaHoras: null,
    motivoCancelamento: null,
    ...parcial,
  }
}

function hospede(parcial: Partial<Hospede> & { hospedagemId: string }): Hospede {
  return {
    reservaId: `res-${parcial.hospedagemId}`,
    pacienteId: `pac-${parcial.hospedagemId}`,
    pacienteNome: 'Bento',
    especie: 'CACHORRO',
    fotoUrl: null,
    acomodacaoId: 'a1',
    acomodacaoNome: 'Baia 1',
    entradaEm: '2026-12-13T09:00:00-03:00',
    saidaPrevista: '2026-12-18T12:00:00-03:00',
    adaptacao: 'TRANQUILO',
    atrasado: false,
    tom: 'OK',
    alertas: [],
    tarefas: null,
    boletimRetido: false,
    ...parcial,
  }
}

function tarefa(parcial: Partial<TarefaDaPrancheta> & { id: string }): TarefaDaPrancheta {
  return {
    hospedagemId: 'h1',
    pacienteNome: 'Bento',
    especie: 'CACHORRO',
    acomodacaoId: 'a1',
    acomodacaoNome: 'Baia 1',
    blocoId: 'b1',
    kind: 'MEDICACAO',
    descricao: 'Dipirona 1 gota/kg',
    previstaPara: `${HOJE}T08:00:00-03:00`,
    dia: HOJE,
    hora: '08:00',
    status: 'PENDENTE',
    situacao: 'FUTURA',
    tempo: 'ADIANTE',
    motivo: null,
    observacao: null,
    executadaEm: null,
    executadaPorId: null,
    executadaPorNome: null,
    ...parcial,
  }
}

function prancheta(linhas: TarefaDaPrancheta[], parcial: Partial<Prancheta> = {}): Prancheta {
  return {
    dia: HOJE,
    agora: `${HOJE}T09:00:00-03:00`,
    truncado: false,
    atrasoTruncado: false,
    progresso: { total: linhas.length, resolvidas: 0 },
    atrasadas: 0,
    medicacoesAtrasadas: 0,
    rotinasParadas: 0,
    tom: 'NEUTRO',
    proxima: null,
    rondas: [
      {
        chave: 'r1',
        dia: HOJE,
        hora: '08:00',
        kind: 'MEDICACAO',
        total: linhas.length,
        pendentes: linhas.length,
        aceitaLote: false,
        grupos: [{ blocoId: 'b1', nome: 'Bloco A', linhas }],
      },
    ],
    hospedes: [],
    vagas: null,
    ...parcial,
  }
}

function turno(parcial: Partial<TurnoAtual> = {}): TurnoAtual {
  return {
    agora: `${HOJE}T09:00:00-03:00`,
    atual: null,
    sugerido: null,
    seguinte: {
      kind: 'TARDE',
      inicio: `${HOJE}T13:00:00-03:00`,
      fimPrevisto: `${HOJE}T19:00:00-03:00`,
    },
    pendencias: [],
    pendenciasTruncado: false,
    ocorrenciasSemContato: [],
    ocorrenciasSemContatoTotal: 0,
    passagemRecebida: null,
    ...parcial,
  }
}

function saida(parcial: Partial<SaidaDoPainel> & { hospedagemId: string }): SaidaDoPainel {
  return {
    reservaId: `res-${parcial.hospedagemId}`,
    pacienteId: `pac-${parcial.hospedagemId}`,
    saidaPrevista: `${HOJE}T12:00:00-03:00`,
    atrasado: false,
    impedimentos: [],
    ...parcial,
  }
}

describe('chegamHoje', () => {
  it('só as pendentes e confirmadas com a entrada no dia da casa, pela hora', () => {
    const lista = chegamHoje(
      [
        reserva({ id: 'tarde', entradaPrevista: `${HOJE}T15:00:00-03:00` }),
        reserva({ id: 'cedo', status: 'PENDENTE', entradaPrevista: `${HOJE}T08:00:00-03:00` }),
        reserva({ id: 'hospedada', status: 'HOSPEDADO' }),
        reserva({ id: 'amanha', entradaPrevista: '2026-12-16T08:00:00-03:00' }),
        reserva({ id: 'cancelada', status: 'CANCELADA' }),
      ],
      HOJE,
    )

    expect(lista.map((item) => item.id)).toEqual(['cedo', 'tarde'])
  })
})

describe('saidasNoPainel', () => {
  it('põe o rosto do hóspede, cai na reserva fora da primeira página e ordena pela hora', () => {
    const lista = saidasNoPainel(
      [
        saida({
          hospedagemId: 'h2',
          saidaPrevista: `${HOJE}T17:00:00-03:00`,
          reservaId: 'r2',
          pacienteId: 'p2',
        }),
        saida({ hospedagemId: 'h1', saidaPrevista: '2026-12-14T12:00:00-03:00', atrasado: true }),
        saida({ hospedagemId: 'h3' }),
      ],
      [hospede({ hospedagemId: 'h1', pacienteNome: 'Zeus', fotoUrl: 'https://foto' })],
      [
        reserva({
          id: 'r2',
          acomodacao: { id: 'a9', nome: 'Suíte 2' },
          animais: [
            { pacienteId: 'p2', nome: 'Amora', especie: 'GATO', porte: null, papel: 'PRINCIPAL' },
          ],
        }),
      ],
    )

    expect(lista.map((item) => [item.nome, item.acomodacaoNome, item.fotoUrl])).toEqual([
      ['Zeus', 'Baia 1', 'https://foto'],
      ['', '', null],
      ['Amora', 'Suíte 2', null],
    ])
  })

  it('pronta para sair só sem impedimento e sem saldo a receber', () => {
    expect(prontaParaSair(saida({ hospedagemId: 'h1' }))).toBe(true)
    expect(prontaParaSair(saida({ hospedagemId: 'h1', saldoCentavos: -500 }))).toBe(true)
    expect(prontaParaSair(saida({ hospedagemId: 'h1', saldoCentavos: 30000 }))).toBe(false)
    expect(
      prontaParaSair(
        saida({ hospedagemId: 'h1', impedimentos: [{ kind: 'PESO_DE_SAIDA', ids: [] }] }),
      ),
    ).toBe(false)
  })
})

describe('na casa', () => {
  it('ordena por ligação, remédio atrasado, boletim, remédio na hora e o resto pela acomodação', () => {
    const remedios = remediosPendentes(
      prancheta([
        tarefa({ id: 't1', hospedagemId: 'atrasado', situacao: 'ATRASADA' }),
        tarefa({ id: 't2', hospedagemId: 'na-hora', situacao: 'NA_JANELA' }),
        tarefa({ id: 't3', hospedagemId: 'feito', status: 'FEITA', situacao: 'FEITA' }),
      ]),
    )
    const ocorrencias = ocorrenciasPorEstadia(
      turno({
        ocorrenciasSemContato: [
          {
            id: 'o1',
            hospedagemId: 'ligar',
            pacienteNome: 'Thor',
            kind: 'BRIGA',
            registradaEm: HOJE,
            tentativas: 0,
          },
        ],
      }),
    )

    const ordem = naCasa(
      [
        hospede({ hospedagemId: 'bem-10', acomodacaoNome: 'Baia 10' }),
        hospede({ hospedagemId: 'bem-2', acomodacaoNome: 'Baia 2' }),
        hospede({ hospedagemId: 'feito' }),
        hospede({ hospedagemId: 'na-hora' }),
        hospede({ hospedagemId: 'boletim', boletimRetido: true }),
        hospede({ hospedagemId: 'atrasado' }),
        hospede({ hospedagemId: 'ligar' }),
      ],
      ocorrencias,
      remedios,
    )

    expect(ordem.map((item) => item.hospede.hospedagemId)).toEqual([
      'ligar',
      'atrasado',
      'boletim',
      'na-hora',
      'feito',
      'bem-2',
      'bem-10',
    ])
    expect(ordem.find((item) => item.hospede.hospedagemId === 'feito')?.remedio).toBeNull()
  })

  it('o peso do remédio adiante fica entre o da hora e o de quem está bem', () => {
    expect(pesoNaCasa({ ocorrencia: false, remedio: 'FUTURA', boletimRetido: false })).toBe(4)
    expect(pesoNaCasa({ ocorrencia: false, remedio: null, boletimRetido: false })).toBe(5)
  })

  it('conta as noites pelo dia da casa, com pelo menos uma', () => {
    expect(noitesNaCasa('2026-12-13T21:00:00-03:00', HOJE)).toBe(2)
    expect(noitesNaCasa(`${HOJE}T08:00:00-03:00`, HOJE)).toBe(1)
  })
})

describe('assuntosDaPauta', () => {
  it('traz toda ocorrência sem contato, mesmo de quem não está na primeira página', () => {
    const assuntos = assuntosDaPauta(
      turno({
        ocorrenciasSemContato: [
          {
            id: 'o1',
            hospedagemId: 'fora',
            pacienteNome: 'Luna',
            kind: 'LESAO',
            registradaEm: HOJE,
            tentativas: 1,
          },
          {
            id: 'o2',
            hospedagemId: 'fora',
            pacienteNome: 'Luna',
            kind: 'BRIGA',
            registradaEm: HOJE,
            tentativas: 0,
          },
          {
            id: 'o3',
            hospedagemId: 'h1',
            pacienteNome: 'Bento',
            kind: 'VOMITO',
            registradaEm: HOJE,
            tentativas: 0,
          },
        ],
      }),
      [
        hospede({ hospedagemId: 'h1', boletimRetido: true }),
        hospede({ hospedagemId: 'h2', boletimRetido: true }),
      ],
      prancheta([], { atrasadas: 4, medicacoesAtrasadas: 1, tom: 'RISCO' }),
    )

    expect(assuntos).toEqual([
      { tipo: 'ocorrencia', hospedagemId: 'fora', pacienteNome: 'Luna', quantas: 2 },
      { tipo: 'ocorrencia', hospedagemId: 'h1', pacienteNome: 'Bento', quantas: 1 },
      { tipo: 'boletim', hospede: expect.objectContaining({ hospedagemId: 'h2' }) },
      { tipo: 'rotina', atrasadas: 4, medicacoes: 1, tom: 'risco' },
    ])
  })

  it('sem a passagem (sem hotel.rotina) e sem atraso, só o boletim', () => {
    const assuntos = assuntosDaPauta(
      null,
      [hospede({ hospedagemId: 'h1', boletimRetido: true })],
      prancheta([]),
    )

    expect(assuntos.map((assunto) => assunto.tipo)).toEqual(['boletim'])
  })
})

describe('bem-estar e cortes', () => {
  it('as doses de hoje em ordem de relógio, e os cuidados de hoje em aberto', () => {
    const lida = prancheta([
      tarefa({ id: 'tarde', previstaPara: `${HOJE}T18:00:00-03:00`, hora: '18:00' }),
      tarefa({ id: 'cedo', status: 'FEITA', situacao: 'FEITA' }),
      tarefa({ id: 'ontem', dia: '2026-12-14', previstaPara: '2026-12-14T20:00:00-03:00' }),
      tarefa({ id: 'curativo', kind: 'CUIDADO' }),
      tarefa({ id: 'curativo-feito', kind: 'CUIDADO', status: 'FEITA', situacao: 'FEITA' }),
      tarefa({ id: 'curativo-de-ontem', kind: 'CUIDADO', dia: '2026-12-14', situacao: 'ATRASADA' }),
    ])

    expect(dosesDeHoje(lida, HOJE).map((item) => item.id)).toEqual(['cedo', 'tarde'])
    expect(cuidadosEmAberto(lida, HOJE).map((item) => item.id)).toEqual(['curativo'])
  })

  it('a passagem cortada avisa pela lista do turno ou pela passagem recebida', () => {
    expect(passagemCortada(turno())).toBe(false)
    expect(passagemCortada(turno({ pendenciasTruncado: true }))).toBe(true)
    expect(
      passagemCortada(
        turno({
          passagemRecebida: {
            turnoId: 't0',
            entregueEm: HOJE,
            entreguePor: null,
            nota: '',
            destravadoPeloDono: false,
            pendencias: [],
            pendenciasTruncado: true,
          },
        }),
      ),
    ).toBe(true)
    expect(passagemCortada(null)).toBe(false)
  })
})
