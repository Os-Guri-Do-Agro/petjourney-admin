import { describe, expect, it } from 'vitest'

import type { ItemDaLista } from '@/service/parceiro/hotel-reservas-service'

import {
  agruparPorDia,
  agruparPorMes,
  diasEntre,
  doMes,
  faltaDocumento,
  faltaSinal,
  janelaDoMes,
  janelaDoSelo,
  mesAnterior,
  separarAntes,
  somarDias,
  vivasPrimeiro,
} from '../lista-de-reservas'

function item(id: string, entrada: string, extra: Partial<ItemDaLista> = {}): ItemDaLista {
  return {
    id,
    status: 'CONFIRMADA',
    origem: 'BALCAO',
    entradaPrevista: `${entrada}T08:00:00-03:00`,
    saidaPrevista: `${entrada}T12:00:00-03:00`,
    diarias: 1,
    acomodacao: { id: 'a', nome: 'Suíte 1' },
    animais: [],
    pendenteHaHoras: null,
    motivoCancelamento: null,
    ...extra,
  }
}

describe('datas da lista', () => {
  it('soma dias atravessando o mês e o ano', () => {
    expect(somarDias('2026-12-31', 1)).toBe('2027-01-01')
    expect(somarDias('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('conta os dias entre duas datas', () => {
    expect(diasEntre('2026-12-10', '2026-12-10')).toBe(0)
    expect(diasEntre('2026-12-30', '2027-01-02')).toBe(3)
    expect(diasEntre('2026-12-10', '2026-12-08')).toBe(-2)
  })
})

describe('agruparPorDia (Próximas)', () => {
  const hoje = '2026-12-10'

  it('agrupa pelo dia da entrada, do mais próximo, e põe o que entrou antes de hoje no alto', () => {
    const grupos = agruparPorDia(
      [
        item('ontem', '2026-12-09'),
        item('hoje-1', '2026-12-10'),
        item('hoje-2', '2026-12-10'),
        item('sexta', '2026-12-12'),
        item('semana-passada', '2026-12-03'),
      ],
      hoje,
    )

    expect(grupos.map((g) => [g.chave, g.itens.map((i) => i.id)])).toEqual([
      ['antes', ['ontem', 'semana-passada']],
      ['2026-12-10', ['hoje-1', 'hoje-2']],
      ['2026-12-12', ['sexta']],
    ])
    expect(grupos[0]!.dia).toBeNull()
  })

  it('sem nada antes de hoje, não cria o grupo vazio', () => {
    expect(agruparPorDia([item('a', '2026-12-11')], hoje).map((g) => g.chave)).toEqual([
      '2026-12-11',
    ])
  })

  it('lê a data da parede da casa, não a do fuso do navegador', () => {
    const tarde = item('noite', '2026-12-10', { entradaPrevista: '2026-12-10T23:30:00-03:00' })
    expect(agruparPorDia([tarde], hoje)[0]!.chave).toBe('2026-12-10')
  })
})

describe('vivasPrimeiro (o grupo de antes de hoje)', () => {
  it('põe as vivas antes das que terminaram, sem mudar a ordem dentro de cada parte', () => {
    const itens = [
      item('saiu', '2026-12-07', { status: 'ENCERRADA' }),
      item('na-casa', '2026-12-08', { status: 'HOSPEDADO' }),
      item('cancelada', '2026-12-08', { status: 'CANCELADA' }),
      item('atrasada', '2026-12-09', { status: 'CONFIRMADA' }),
    ]
    expect(vivasPrimeiro(itens).map((i) => i.id)).toEqual([
      'na-casa',
      'atrasada',
      'saiu',
      'cancelada',
    ])
  })
})

describe('separarAntes (o grupo de antes de hoje recolhido)', () => {
  it('deixa à mostra a pendente e a confirmada que não entraram; o resto vem na casa e depois terminadas', () => {
    const itens = [
      item('saiu', '2026-12-07', { status: 'ENCERRADA' }),
      item('na-casa', '2026-12-08', { status: 'HOSPEDADO' }),
      item('pendente', '2026-12-08', { status: 'PENDENTE' }),
      item('cancelada', '2026-12-08', { status: 'CANCELADA' }),
      item('atrasada', '2026-12-09', { status: 'CONFIRMADA' }),
      item('outra-na-casa', '2026-12-09', { status: 'HOSPEDADO' }),
    ]
    const { esperadas, resto } = separarAntes(itens)
    expect(esperadas.map((i) => i.id)).toEqual(['pendente', 'atrasada'])
    expect(resto.map((i) => i.id)).toEqual(['na-casa', 'outra-na-casa', 'saiu', 'cancelada'])
  })
})

describe('agruparPorMes (Histórico)', () => {
  it('do mês mais recente para o mais antigo, e a entrada mais recente primeiro no mês', () => {
    const grupos = agruparPorMes([
      item('nov-2', '2026-11-20'),
      item('dez-1', '2026-12-01'),
      item('nov-1', '2026-11-03'),
      item('dez-8', '2026-12-08'),
    ])

    expect(grupos.map((g) => [g.chave, g.itens.map((i) => i.id)])).toEqual([
      ['2026-12', ['dez-8', 'dez-1']],
      ['2026-11', ['nov-2', 'nov-1']],
    ])
  })
})

describe('janelas do histórico', () => {
  it('o mês inteiro, e o mês de hoje só até hoje', () => {
    expect(janelaDoMes('2026-11', '2026-12-10')).toEqual({ de: '2026-11-01', ate: '2026-11-30' })
    expect(janelaDoMes('2026-12', '2026-12-10')).toEqual({ de: '2026-12-01', ate: '2026-12-10' })
    expect(janelaDoMes('2028-02', '2029-01-01')).toEqual({ de: '2028-02-01', ate: '2028-02-29' })
  })

  it('volta um mês, atravessando o ano', () => {
    expect(mesAnterior('2026-12')).toBe('2026-11')
    expect(mesAnterior('2027-01')).toBe('2026-12')
  })

  it('fica só com quem entrou no mês (a janela traz quem entrou antes e saiu nele)', () => {
    const doOutroMes = item('nov', '2026-11-29', { saidaPrevista: '2026-12-02T12:00:00-03:00' })
    expect(doMes([doOutroMes, item('dez', '2026-12-02')], '2026-12').map((i) => i.id)).toEqual([
      'dez',
    ])
  })
})

describe('o que falta', () => {
  it('falta o sinal só na viva com o pago abaixo dele, e só com os valores', () => {
    expect(faltaSinal(item('a', '2026-12-10', { pagoCentavos: 0, sinalCentavos: 3000 }))).toBe(true)
    expect(faltaSinal(item('b', '2026-12-10', { pagoCentavos: 3000, sinalCentavos: 3000 }))).toBe(
      false,
    )
    expect(
      faltaSinal(
        item('c', '2026-12-10', { status: 'ENCERRADA', pagoCentavos: 0, sinalCentavos: 3000 }),
      ),
    ).toBe(false)
    /* O cuidador não recebe dinheiro: sem os campos, nunca "sem sinal". */
    expect(faltaSinal(item('d', '2026-12-10'))).toBe(false)
  })

  it('a documentação só aparece quando cobra ação', () => {
    expect(faltaDocumento('AUSENTE')).toBe('AUSENTE')
    expect(faltaDocumento('VENCE_DURANTE')).toBe('VENCE_DURANTE')
    expect(faltaDocumento('OK')).toBeNull()
    expect(faltaDocumento('DISPENSADO')).toBeNull()
    expect(faltaDocumento(undefined)).toBeNull()
  })

  it('pede o selo da grade de ontem até a última entrada viva, no teto de 45 dias', () => {
    const hoje = '2026-12-10'
    expect(janelaDoSelo([item('a', '2026-12-20')], hoje)).toEqual({
      de: '2026-12-09',
      ate: '2026-12-20',
    })
    expect(janelaDoSelo([item('a', '2027-06-01')], hoje)).toEqual({
      de: '2026-12-09',
      ate: '2027-01-22',
    })
    expect(janelaDoSelo([item('a', '2026-12-20', { status: 'ENCERRADA' })], hoje)).toBeNull()
  })
})
