/**
 * A triagem de quem está na sala de espera, como o Meu dia lê do bloco `salaDeEspera` (PJ-3KJADS):
 * o que veio passa como veio; o que faltou vira "sem" (nunca um valor inventado).
 */
import { describe, expect, it } from 'vitest'

import { triagemDoItem } from '../useMeuDiaDaClinica'

describe('triagemDoItem', () => {
  it('leva a cor, o sinal, os selos, a queixa e a meta passada', () => {
    expect(
      triagemDoItem({
        id: 'ag1',
        cor: 'LARANJA',
        nivelEfetivo: 2,
        sinalDeAtencao: true,
        faltaClassificar: false,
        faltaReavaliar: true,
        queixa: 'vomitando desde ontem',
        cadastroRapido: true,
        alvoMinutos: 15,
        acimaDoAlvo: true,
      }),
    ).toEqual({
      cor: 'LARANJA',
      sinalDeAtencao: true,
      faltaClassificar: false,
      faltaReavaliar: true,
      queixa: 'vomitando desde ontem',
      acimaDoAlvo: true,
      alvoMinutos: 15,
      cadastroRapido: true,
    })
  })

  it('sem triagem, nada ligado e sem cor', () => {
    expect(triagemDoItem({ id: 'ag2' })).toEqual({
      cor: null,
      sinalDeAtencao: false,
      faltaClassificar: false,
      faltaReavaliar: false,
      queixa: null,
      acimaDoAlvo: false,
      alvoMinutos: null,
      cadastroRapido: false,
    })
  })
})
