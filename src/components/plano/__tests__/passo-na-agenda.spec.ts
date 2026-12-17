/**
 * O passo do plano na agenda e no pedido de exame (PJ-JX6DQV): os tipos que servem ao retorno, de
 * onde sugerir, onde procurar os horários do paciente, o período do passo e os pedidos que dá para
 * ligar ao passo de exame.
 */
import { describe, expect, it } from 'vitest'

import type { AgendamentoDaAgendaDto } from '@/service/contrato/openapi'
import type { TipoDeAtendimento } from '@/service/parceiro/agenda-config-service'
import type { PedidoDeExame } from '@/service/parceiro/exames-service'

import {
  horariosDoPaciente,
  intervalosDaBusca,
  noPeriodo,
  pedidosParaOPasso,
  sugerirAPartirDe,
  temOsExamesDoPasso,
  tiposDoRetorno,
} from '../passo-na-agenda'

const tipo = (id: string, kind: TipoDeAtendimento['kind']) =>
  ({ id, kind, nome: id }) as TipoDeAtendimento

const horario = (
  id: string,
  inicio: string,
  extra: Partial<AgendamentoDaAgendaDto> & { pacienteId?: string } = {},
) =>
  ({
    id,
    inicio,
    status: 'AGENDADO',
    tipoId: 'consulta',
    ...extra,
    paciente: { id: extra.pacienteId ?? 'pac1' },
  }) as AgendamentoDaAgendaDto

const pedido = (id: string, solicitadoEm: string, extra: Partial<PedidoDeExame> = {}) =>
  ({
    id,
    pacienteId: 'pac1',
    status: 'SOLICITADO',
    solicitadoEm,
    exames: [],
    ...extra,
  }) as PedidoDeExame

describe('o passo do plano na agenda', () => {
  it('serve ao retorno só tipo de consulta ou de retorno, os de retorno primeiro', () => {
    const tipos = [tipo('c', 'CONSULTA'), tipo('v', 'VACINA'), tipo('r', 'RETORNO')]
    expect(tiposDoRetorno(tipos).map((item) => item.id)).toEqual(['r', 'c'])
  })

  it('sugere a partir da data-alvo, ou de hoje quando ela já passou', () => {
    expect(sugerirAPartirDe({ dataAlvo: '2026-12-20' }, '2026-12-17')).toBe('2026-12-20')
    expect(sugerirAPartirDe({ dataAlvo: '2026-12-10' }, '2026-12-17')).toBe('2026-12-17')
  })

  it('procura do período do passo em diante, e depois de hoje quando o passo venceu', () => {
    expect(intervalosDaBusca({ dataAlvo: '2026-12-18', toleranciaDias: 3 }, '2026-12-17')).toEqual([
      { de: '2026-12-11', ate: '2027-01-10' },
    ])
    /* Vencido há pouco: o resto dos próximos 30 dias numa segunda leitura. */
    expect(intervalosDaBusca({ dataAlvo: '2026-11-30', toleranciaDias: 3 }, '2026-12-17')).toEqual([
      { de: '2026-11-23', ate: '2026-12-23' },
      { de: '2026-12-24', ate: '2027-01-16' },
    ])
    /* Vencido há muito: o período e os próximos 30 dias. */
    expect(intervalosDaBusca({ dataAlvo: '2026-10-01', toleranciaDias: 3 }, '2026-12-17')).toEqual([
      { de: '2026-09-24', ate: '2026-10-24' },
      { de: '2026-12-17', ate: '2027-01-16' },
    ])
  })

  it('mostra só os horários do paciente que dá para ligar, do mais cedo, sem repetir', () => {
    const tipos = [tipo('consulta', 'CONSULTA'), tipo('vacina', 'VACINA')]
    const lista = [
      horario('a', '2026-12-20T10:00:00-03:00'),
      horario('b', '2026-12-18T09:00:00-03:00'),
      horario('a', '2026-12-20T10:00:00-03:00'),
      horario('c', '2026-12-19T09:00:00-03:00', { pacienteId: 'outro' }),
      horario('d', '2026-12-19T09:00:00-03:00', { status: 'CANCELADO' }),
      horario('e', '2026-12-19T09:00:00-03:00', { status: 'FALTA' }),
      horario('f', '2026-12-19T09:00:00-03:00', { tipoId: 'vacina' }),
    ]

    expect(horariosDoPaciente(lista, 'pac1', tipos).map((item) => item.id)).toEqual(['b', 'a'])
    /* Sem os tipos lidos, não filtra pelo tipo: a API confere. */
    expect(horariosDoPaciente(lista, 'pac1', []).map((item) => item.id)).toEqual(['b', 'f', 'a'])
  })

  it('confere o período pelo dia da clínica, com as duas pontas', () => {
    const passo = { dataAlvo: '2026-12-18', toleranciaDias: 3 }
    expect(noPeriodo('2026-12-11T08:00:00-03:00', passo)).toBe(true)
    expect(noPeriodo('2026-12-21T23:30:00-03:00', passo)).toBe(true)
    expect(noPeriodo('2026-12-10T18:00:00-03:00', passo)).toBe(false)
    expect(noPeriodo('2026-12-22T08:00:00-03:00', passo)).toBe(false)
  })
})

describe('o passo de exame e o pedido', () => {
  const creatinina = { id: 'i1', exameId: 'creat', nome: 'Creatinina' }
  const ureia = { id: 'i2', exameId: 'ureia', nome: 'Ureia' }

  it('o pedido serve quando tem todos os exames do passo', () => {
    const exames = [creatinina, ureia] as PedidoDeExame['exames']
    expect(temOsExamesDoPasso({ exames }, ['creat'])).toBe(true)
    expect(temOsExamesDoPasso({ exames }, ['creat', 'ureia'])).toBe(true)
    expect(temOsExamesDoPasso({ exames: [creatinina] as PedidoDeExame['exames'] }, ['ureia'])).toBe(
      false,
    )
  })

  it('lista os pedidos do paciente desde o início do plano, os completos primeiro', () => {
    const completo = [creatinina] as PedidoDeExame['exames']
    const pedidos = [
      pedido('novo', '2026-12-16T10:00:00-03:00'),
      pedido('certo', '2026-12-10T10:00:00-03:00', { exames: completo }),
      pedido('antes', '2026-11-01T10:00:00-03:00', { exames: completo }),
      pedido('cancelado', '2026-12-12T10:00:00-03:00', { status: 'CANCELADO', exames: completo }),
      pedido('outro', '2026-12-12T10:00:00-03:00', { pacienteId: 'pac2', exames: completo }),
      pedido('meio', '2026-12-14T10:00:00-03:00'),
    ]

    const lista = pedidosParaOPasso(
      pedidos,
      { pacienteId: 'pac1', iniciadoEm: '2026-12-03' },
      { id: 'ps1', exameIds: ['creat'] },
    )
    expect(lista.map((item) => [item.pedido.id, item.completo])).toEqual([
      ['certo', true],
      ['novo', false],
      ['meio', false],
    ])
  })

  it('marca e põe por último o pedido já ligado a outro passo do plano', () => {
    const completo = [creatinina] as PedidoDeExame['exames']
    const pedidos = [
      pedido('ligado', '2026-12-16T10:00:00-03:00', { exames: completo }),
      pedido('livre', '2026-12-10T10:00:00-03:00', { exames: completo }),
      pedido('deste', '2026-12-09T10:00:00-03:00', { exames: completo }),
    ]
    const plano = {
      pacienteId: 'pac1',
      iniciadoEm: '2026-12-03',
      passos: [
        { id: 'ps1', pedidoDeExameId: 'deste' },
        { id: 'ps2', pedidoDeExameId: 'ligado' },
        { id: 'ps3', pedidoDeExameId: null },
      ],
    }

    const lista = pedidosParaOPasso(pedidos, plano, { id: 'ps1', exameIds: ['creat'] })
    expect(lista.map((item) => [item.pedido.id, item.ligado])).toEqual([
      ['livre', false],
      ['deste', false],
      ['ligado', true],
    ])
  })
})
