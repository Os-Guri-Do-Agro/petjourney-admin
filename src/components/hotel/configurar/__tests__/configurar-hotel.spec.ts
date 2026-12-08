import { describe, expect, it } from 'vitest'

import type {
  AcomodacaoDaCasa,
  CasaDoHotel,
  EspecieDaCasa,
  KindDeExigencia,
} from '@/service/parceiro/hotel-casa-service'
import { KINDS_DE_EXIGENCIA } from '@/service/parceiro/hotel-casa-service'

import {
  comOMesmoNome,
  desenhoPelasEspecies,
  exigenciaDoGuia,
  exigenciasParaACasa,
  hotelPronto,
  nomeComparavel,
  nomeLimpo,
  nomesDasAcomodacoes,
  passosFeitos,
  primeiroPorFazer,
  quantosFeitos,
} from '../configurar-hotel'

/* Só os campos que as regras do guia leem: o resto da leitura da casa não muda nada aqui. */
function acomodacao(
  nome: string,
  especiesAceitas: EspecieDaCasa[] = ['CACHORRO'],
  ativa = true,
): AcomodacaoDaCasa {
  return { id: nome, nome, ativa, especiesAceitas } as unknown as AcomodacaoDaCasa
}

function casa(
  parcial: {
    padrao?: boolean
    tarifas?: number
    acomodacoes?: AcomodacaoDaCasa[]
    exigencias?: KindDeExigencia[]
  } = {},
): CasaDoHotel {
  return {
    politica: { padrao: parcial.padrao ?? true },
    tarifas: Array.from({ length: parcial.tarifas ?? 0 }, (_, i) => ({ id: `t${i}` })),
    acomodacoes: parcial.acomodacoes ?? [],
    exigencias: (parcial.exigencias ?? []).map((kind) => ({ id: kind, kind })),
  } as unknown as CasaDoHotel
}

describe('hotelPronto', () => {
  it('a casa vazia não recebe hóspede', () => {
    expect(hotelPronto(casa())).toBe(false)
  })

  it('basta uma acomodação ativa', () => {
    expect(hotelPronto(casa({ acomodacoes: [acomodacao('Suíte 1')] }))).toBe(true)
  })

  it('acomodação fora de operação não conta', () => {
    expect(hotelPronto(casa({ acomodacoes: [acomodacao('Suíte 1', ['CACHORRO'], false)] }))).toBe(
      false,
    )
  })
})

describe('passosFeitos', () => {
  it('na casa nova, nada está feito e o primeiro passo são as regras', () => {
    const feitos = passosFeitos(casa())
    expect(feitos).toEqual({ regras: false, preco: false, acomodacoes: false, exigencias: false })
    expect(primeiroPorFazer(feitos)).toBe('regras')
    expect(quantosFeitos(feitos)).toBe(0)
  })

  it('a política salva uma vez deixa de ser o padrão do sistema', () => {
    expect(passosFeitos(casa({ padrao: false })).regras).toBe(true)
  })

  it('segue para o primeiro passo por fazer, na ordem da dependência', () => {
    const feitos = passosFeitos(casa({ padrao: false, tarifas: 1 }))
    expect(primeiroPorFazer(feitos)).toBe('acomodacoes')
    expect(quantosFeitos(feitos)).toBe(2)
  })

  it('não exigir nada, por escolha, conta como feito', () => {
    expect(passosFeitos(casa()).exigencias).toBe(false)
    expect(passosFeitos(casa(), true).exigencias).toBe(true)
    expect(passosFeitos(casa({ exigencias: ['VERMIFUGO'] })).exigencias).toBe(true)
  })

  it('com tudo feito, não há próximo passo', () => {
    const feitos = passosFeitos(
      casa({
        padrao: false,
        tarifas: 1,
        acomodacoes: [acomodacao('Suíte 1')],
        exigencias: ['VERMIFUGO'],
      }),
    )
    expect(primeiroPorFazer(feitos)).toBeNull()
    expect(quantosFeitos(feitos)).toBe(4)
  })
})

describe('nomes', () => {
  it('compara como a API: sem caixa, sem acento, sem espaço sobrando', () => {
    expect(nomeComparavel('  Suíte   Grande ')).toBe('suite grande')
    expect(nomeComparavel('SUITE GRANDE')).toBe(nomeComparavel('suíte grande'))
  })

  it('limpa o nome sem mudar a grafia', () => {
    expect(nomeLimpo('  Ala   Norte ')).toBe('Ala Norte')
  })

  it('reaproveita o corredor que já existe com o mesmo nome', () => {
    const blocos = [
      { id: 'b1', nome: 'Canil' },
      { id: 'b2', nome: 'Gatil' },
    ]
    expect(comOMesmoNome(blocos, ' canil ')?.id).toBe('b1')
    expect(comOMesmoNome(blocos, 'Aviário')).toBeNull()
  })
})

describe('nomesDasAcomodacoes', () => {
  it('numera a partir de 1', () => {
    expect(nomesDasAcomodacoes('Suíte', 3, [])).toEqual(['Suíte 1', 'Suíte 2', 'Suíte 3'])
  })

  it('um segundo grupo do mesmo tipo continua a numeração', () => {
    expect(nomesDasAcomodacoes('Suíte', 2, ['Suíte 1', 'suite 2', 'Suíte 3'])).toEqual([
      'Suíte 4',
      'Suíte 5',
    ])
  })

  it('pula só os números já usados', () => {
    expect(nomesDasAcomodacoes('Baia', 3, ['Baia 2'])).toEqual(['Baia 1', 'Baia 3', 'Baia 4'])
  })

  it('usa o nome-base limpo', () => {
    expect(nomesDasAcomodacoes('  Quarto   coletivo ', 1, [])).toEqual(['Quarto coletivo 1'])
  })
})

describe('desenhoPelasEspecies', () => {
  it('uma espécie ganha o desenho dela', () => {
    expect(desenhoPelasEspecies(['CACHORRO'])).toBe('CAO')
    expect(desenhoPelasEspecies(['GATO'])).toBe('GATO')
    expect(desenhoPelasEspecies(['AVE'])).toBe('PASSARO')
    expect(desenhoPelasEspecies(['COELHO'])).toBe('COELHO')
  })

  it('espécies misturadas, ou sem desenho próprio, ficam com a casa', () => {
    expect(desenhoPelasEspecies(['CACHORRO', 'GATO'])).toBe('CASA')
    expect(desenhoPelasEspecies(['REPTIL'])).toBe('CASA')
  })
})

describe('exigências', () => {
  it('sem acomodação, todas aparecem', () => {
    expect(exigenciasParaACasa(casa())).toEqual([...KINDS_DE_EXIGENCIA])
  })

  it('num gatil, as vacinas só de cão somem', () => {
    const kinds = exigenciasParaACasa(casa({ acomodacoes: [acomodacao('Gatil 1', ['GATO'])] }))
    expect(kinds).toContain('VACINA_POLIVALENTE')
    expect(kinds).toContain('VERMIFUGO')
    expect(kinds).not.toContain('VACINA_TOSSE_CANIS')
    expect(kinds).not.toContain('VACINA_GIARDIA')
  })

  it('só com aves, nenhuma vacina de cão e gato aparece', () => {
    const kinds = exigenciasParaACasa(casa({ acomodacoes: [acomodacao('Aviário 1', ['AVE'])] }))
    expect(kinds.some((kind) => kind.startsWith('VACINA_'))).toBe(false)
    expect(kinds).toContain('TERMO_RESPONSABILIDADE')
  })

  it('a vacina vai com as espécies dela e vale 12 meses', () => {
    expect(exigenciaDoGuia('VACINA_TOSSE_CANIS', true)).toEqual({
      kind: 'VACINA_TOSSE_CANIS',
      bloqueia: true,
      especies: ['CACHORRO'],
      validadeMeses: 12,
    })
  })

  it('o resto vale para todas as espécies (lista vazia), e o termo não vence', () => {
    expect(exigenciaDoGuia('VERMIFUGO', false)).toEqual({
      kind: 'VERMIFUGO',
      bloqueia: false,
      especies: [],
      validadeMeses: 12,
    })
    expect(exigenciaDoGuia('TERMO_RESPONSABILIDADE', true).validadeMeses).toBeNull()
  })
})
