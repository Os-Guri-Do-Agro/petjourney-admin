/**
 * O "agora" do detalhe da reserva: o dia da casa pelo offset da própria reserva, o que falta na
 * ordem do balcão e a ação que vai em destaque no alto da tela.
 */
import { describe, expect, it } from 'vitest'

import type { ReservaDetalhe } from '@/service/parceiro/hotel-reservas-service'

import {
  acaoPrincipal,
  diasEntre,
  haQuanto,
  hojeNaCasa,
  offsetEmMinutos,
  pendenciasDaReserva,
} from '../situacao-da-reserva'

const ENVIO = {
  id: 'e1',
  status: 'EM_ANALISE',
  canal: 'APP',
  enviadoEm: '2027-03-01T09:00:00-03:00',
  enviadoPorNome: 'Marina',
  apresentadoEm: '2027-02-20',
  documento: { tipo: 'FOTO', bytes: 1000 },
  observacao: null,
  recusa: null,
  respondidoEm: null,
  respondidoPorNome: null,
}

function reserva(extra: Record<string, unknown> = {}): ReservaDetalhe {
  return {
    id: 'r1',
    status: 'PENDENTE',
    entradaPrevista: '2027-03-10T14:00:00-03:00',
    saidaPrevista: '2027-03-12T12:00:00-03:00',
    pagoCentavos: 5000,
    saldoCentavos: 45000,
    orcamento: { totalCentavos: 50000, sinalCentavos: 15000, linhas: [] },
    admissao: [],
    ...extra,
  } as unknown as ReservaDetalhe
}

const HOJE = '2027-03-05'

describe('o dia da casa', () => {
  it('lê o offset do instante da API', () => {
    expect(offsetEmMinutos('2027-03-10T14:00:00-03:00')).toBe(-180)
    expect(offsetEmMinutos('2027-03-10T14:00:00+05:30')).toBe(330)
    expect(offsetEmMinutos('2027-03-10T14:00:00Z')).toBe(0)
    expect(offsetEmMinutos('2027-03-10')).toBeNull()
  })

  it('o hoje é o da parede da casa, não o do fuso do navegador', () => {
    /* 02:30 em UTC ainda é 23:30 do dia anterior em São Paulo. */
    const agora = new Date('2027-03-11T02:30:00Z')
    expect(hojeNaCasa('2027-03-10T14:00:00-03:00', agora)).toBe('2027-03-10')
    expect(hojeNaCasa('2027-03-10T14:00:00+00:00', agora)).toBe('2027-03-11')
  })

  it('conta os dias de calendário, com sinal', () => {
    expect(diasEntre('2027-03-05', '2027-03-10T14:00:00-03:00')).toBe(5)
    expect(diasEntre('2027-03-10', '2027-03-05')).toBe(-5)
    expect(diasEntre('2027-02-28', '2027-03-01')).toBe(1)
  })

  it('diz há quanto tempo, no idioma da casa', () => {
    const agora = Date.parse('2027-03-01T11:00:00-03:00')
    expect(haQuanto('2027-03-01T09:00:00-03:00', agora, 'pt-BR')).toContain('2')
    expect(haQuanto('2027-03-01T10:59:50-03:00', agora, 'pt-BR')).toContain('1')
    expect(haQuanto('2027-02-26T11:00:00-03:00', agora, 'pt-BR')).toContain('3')
  })
})

describe('o que falta, na ordem do balcão', () => {
  it('pendente: o sinal, o que o responsável mandou e a documentação que impede a entrada', () => {
    const r = reserva({
      admissao: [
        {
          pacienteId: 'a1',
          itens: [
            { kind: 'VACINA_V10', situacao: 'AUSENTE', bloqueia: true },
            { kind: 'ANTIPULGAS', situacao: 'VENCE_DURANTE', bloqueia: false },
            {
              kind: 'VACINA_ANTIRRABICA',
              situacao: 'AUSENTE',
              bloqueia: true,
              envioDoResponsavel: ENVIO,
            },
          ],
        },
      ],
    })
    const tipos = pendenciasDaReserva(r, HOJE).map((p) => p.tipo)
    expect(tipos).toEqual(['SINAL', 'ENVIO', 'DOCUMENTO', 'VENCE_DURANTE'])
    expect(pendenciasDaReserva(r, HOJE)[0]).toMatchObject({ faltaCentavos: 10000 })
  })

  it('confirmada com a entrada que passou: a entrada primeiro, o saldo por último', () => {
    const r = reserva({ status: 'CONFIRMADA', pagoCentavos: 15000, saldoCentavos: 35000 })
    const tipos = pendenciasDaReserva(r, '2027-03-11').map((p) => p.tipo)
    expect(tipos).toEqual(['ENTRADA_PASSOU', 'SALDO'])
  })

  it('confirmada que ficou abaixo do sinal volta a pedir o sinal, sem o saldo', () => {
    const r = reserva({ status: 'CONFIRMADA', pagoCentavos: 10000, abaixoDoSinal: true })
    expect(pendenciasDaReserva(r, HOJE).map((p) => p.tipo)).toEqual(['SINAL'])
  })

  it('na casa: só o que o responsável mandou e o saldo', () => {
    const r = reserva({
      status: 'HOSPEDADO',
      pagoCentavos: 15000,
      saldoCentavos: 35000,
      admissao: [
        {
          pacienteId: 'a1',
          itens: [
            { kind: 'VACINA_V10', situacao: 'VENCIDO', bloqueia: true },
            { kind: 'ANTIPULGAS', situacao: 'AUSENTE', bloqueia: false, envioDoResponsavel: ENVIO },
          ],
        },
      ],
    })
    expect(pendenciasDaReserva(r, HOJE).map((p) => p.tipo)).toEqual(['ENVIO', 'SALDO'])
  })

  it('sem o orçamento (quem não vê valores), nem sinal nem saldo', () => {
    const r = reserva({ orcamento: null })
    expect(pendenciasDaReserva(r, HOJE)).toEqual([])
  })

  it('reserva que terminou não tem nada', () => {
    for (const status of ['ENCERRADA', 'CANCELADA', 'NAO_COMPARECEU'])
      expect(pendenciasDaReserva(reserva({ status }), HOJE)).toEqual([])
  })
})

describe('a ação em destaque', () => {
  const pode = { pagamento: true, checkIn: true, checkOut: true }

  it('segue o estado: pagamento na pendente, check-in na confirmada, check-out na casa', () => {
    expect(acaoPrincipal(reserva(), pode)).toBe('PAGAMENTO')
    expect(acaoPrincipal(reserva({ status: 'CONFIRMADA' }), pode)).toBe('CHECKIN')
    expect(acaoPrincipal(reserva({ status: 'HOSPEDADO' }), pode)).toBe('CHECKOUT')
    expect(acaoPrincipal(reserva({ status: 'ENCERRADA' }), pode)).toBeNull()
  })

  it('sem a permissão ou sem o orçamento, nada em destaque', () => {
    expect(acaoPrincipal(reserva(), { ...pode, pagamento: false })).toBeNull()
    expect(acaoPrincipal(reserva({ orcamento: null }), pode)).toBeNull()
    expect(acaoPrincipal(reserva({ status: 'CONFIRMADA' }), { ...pode, checkIn: false })).toBeNull()
  })
})
