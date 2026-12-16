import { describe, expect, it } from 'vitest'

import type { ConvitePendenteDto } from '@/service/contrato/openapi'

import { convitesDeEntrada, promocaoDoMembro } from '../promocao-a-dono'

function convite(id: string, promocaoDe: string | null): ConvitePendenteDto {
  return {
    id,
    email: `${id}@exemplo.com`,
    papel: promocaoDe ? 'DONO' : 'OPERADOR',
    criadoEm: '2026-12-15T12:00:00.000Z',
    expiraEm: '2026-12-29T12:00:00.000Z',
    promocaoDe,
  }
}

const CONVITES = [convite('entrada', null), convite('promocao', 'usuario-2')]

describe('promoção a DONO (PJ-67NL9J)', () => {
  it('acha o convite de dono do membro pelo promocaoDe', () => {
    expect(promocaoDoMembro(CONVITES, 'usuario-2')?.id).toBe('promocao')
    expect(promocaoDoMembro(CONVITES, 'usuario-3')).toBeNull()
    expect(promocaoDoMembro(undefined, 'usuario-2')).toBeNull()
  })

  it('a lista de convites fica só com quem ainda vai entrar', () => {
    expect(convitesDeEntrada(CONVITES).map((item) => item.id)).toEqual(['entrada'])
    expect(convitesDeEntrada(undefined)).toEqual([])
  })
})
