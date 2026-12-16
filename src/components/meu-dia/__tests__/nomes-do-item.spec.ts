/**
 * Os nomes de um horário do `meu-dia` (PJ-ME2D4S): vêm no item; apagado vira o genérico, nunca o id.
 */
import { describe, expect, it } from 'vitest'

import { nomesDoItem } from '../nomes-do-item'

const t = (chave: string) => `«${chave}»`

describe('nomesDoItem', () => {
  it('usa o tipoNome e o profissionalNome do item', () => {
    expect(
      nomesDoItem(
        { tipoId: 't1', tipoNome: 'Consulta', profissionalId: 'p1', profissionalNome: 'Dra. Ana' },
        t,
      ),
    ).toEqual({ tipo: 'Consulta', profissional: 'Dra. Ana' })
  })

  it('com o id e sem o nome (apagado), o genérico; nunca o id', () => {
    expect(nomesDoItem({ tipoId: 't1', profissionalId: 'p1' }, t)).toEqual({
      tipo: '«diaDaClinica.semNome.tipo»',
      profissional: '«diaDaClinica.semNome.profissional»',
    })
  })

  it('sem o id, nada a nomear', () => {
    expect(nomesDoItem({}, t)).toEqual({ tipo: '', profissional: '' })
  })
})
