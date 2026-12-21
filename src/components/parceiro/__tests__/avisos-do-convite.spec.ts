/**
 * O aviso do convite para a equipe no sino (PJ-67NL9J; teste do guia dos Revisados de 21/12/2026,
 * item 39): o toque abre os convites desta conta, onde a promoção a dono aceita e recusa. Antes o
 * tipo não tinha rota e o toque só marcava como lido.
 */
import { describe, expect, it } from 'vitest'

import { ROTA_DO_CONVITE } from '@/router/convite-da-equipe'

import {
  AVISO_DO_CONVITE,
  ICONE_DOS_AVISOS_DO_CONVITE,
  rotaDoAvisoDoConvite,
} from '../avisos-do-convite'

describe('aviso do convite para a equipe', () => {
  it('abre os convites desta conta, com ou sem os dados do convite', () => {
    /* Os dados como a API de dev mandou para a qa-vacina-enfermagem (sem token: aviso, nunca porta). */
    const aviso = {
      tipo: 'PARCEIRO_CONVITE_EQUIPE',
      dados: {
        url: '/screens/notifications',
        papel: 'DONO',
        expiraEm: '2027-01-04T01:43:00.525Z',
        conviteId: 'cmxwm1sxa003m0pp7juj0tgij',
        parceiroId: '1103a825-df04-4da9-89d9-4944af348bb3',
        parceiroNome: 'Clínica e Hotel Demo',
      },
    }

    expect(rotaDoAvisoDoConvite(aviso)).toBe('/parceiro/convite')
    expect(rotaDoAvisoDoConvite({ tipo: AVISO_DO_CONVITE })).toBe(ROTA_DO_CONVITE)
  })

  it('o app manda a própria rota em dados.url: o portal não navega por ela', () => {
    expect(
      rotaDoAvisoDoConvite({ tipo: 'PARCEIRO_CONVITE_EQUIPE', dados: { url: '/screens/x' } } as {
        tipo: string
      }),
    ).not.toContain('/screens')
  })

  it('outro tipo não é dele, e o ícone segue o envelope', () => {
    expect(rotaDoAvisoDoConvite({ tipo: 'SUPORTE_CHAMADO_RESPONDIDO' })).toBeNull()
    expect(ICONE_DOS_AVISOS_DO_CONVITE.PARCEIRO_CONVITE_EQUIPE).toBe('ph ph-envelope-simple')
  })
})
