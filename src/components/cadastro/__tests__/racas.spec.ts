import { describe, expect, it } from 'vitest'

import { racasDaEspecie, sugerirRacas } from '@/components/cadastro/racas'

describe('sugestões de raça ao digitar (cadastro do paciente, 20/12/2026)', () => {
  it('sugere as raças da espécie que começam com o que foi digitado, sem olhar acento', () => {
    expect(sugerirRacas('pequi', 'CACHORRO')).toEqual(['Pequinês'])
    expect(sugerirRacas('shi', 'CACHORRO').slice(0, 2)).toEqual(['Shih Tzu', 'Shiba Inu'])
  })

  it('acha a raça por outro nome e por uma palavra do meio do nome', () => {
    expect(sugerirRacas('vira', 'CACHORRO')).toEqual(['SRD (sem raça definida)'])
    expect(sugerirRacas('srd', 'GATO')).toEqual(['SRD (sem raça definida)'])
    expect(sugerirRacas('salsicha', 'CACHORRO')).toEqual(['Dachshund (Salsicha)'])
    expect(sugerirRacas('alem', 'CACHORRO')).toContain('Pastor Alemão')
  })

  it('a raça de gato não aparece para cachorro, e vice-versa', () => {
    expect(sugerirRacas('persa', 'CACHORRO')).toEqual([])
    expect(sugerirRacas('poodle', 'GATO')).toEqual([])
    expect(sugerirRacas('persa', 'GATO')).toEqual(['Persa'])
  })

  it('primeiro o que começa com o termo, depois o que só o contém, com teto', () => {
    const lista = sugerirRacas('ter', 'CACHORRO')
    expect(lista[0]).toBe('Terra Nova')
    expect(lista).toContain('Yorkshire Terrier')
    expect(sugerirRacas('a', 'CACHORRO')).toHaveLength(8)
  })

  it('sem espécie, sugere de cães e gatos; espécie sem lista ou termo vazio não sugere nada', () => {
    expect(sugerirRacas('malt', null)).toEqual(['Maltês'])
    expect(sugerirRacas('maine', null)).toEqual(['Maine Coon'])
    expect(sugerirRacas('x', 'PEIXE')).toEqual([])
    expect(sugerirRacas('   ', 'CACHORRO')).toEqual([])
  })

  it('cada raça aparece uma vez só em cada lista', () => {
    for (const especie of [
      'CACHORRO',
      'GATO',
      'COELHO',
      'ROEDOR',
      'AVE',
      'REPTIL',
      null,
    ] as const) {
      const nomes = racasDaEspecie(especie).map((raca) => raca.nome)
      expect(new Set(nomes).size).toBe(nomes.length)
    }
  })
})
