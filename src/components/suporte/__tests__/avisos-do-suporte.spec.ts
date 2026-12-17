/**
 * Os avisos do chamado de suporte no sino (PJ-N6I3HU): o "respondeu" e o "resolveu" abrem a
 * conversa do chamado (sem o id, a lista); só o "resolveu" traz o prazo de reabertura; o toque
 * avisa a conversa aberta pelo sinal.
 */
import { describe, expect, it } from 'vitest'

import {
  avisarConversaDoChamado,
  chamadoAvisado,
  prazoDoAvisoDoSuporte,
  rotaDoAvisoDoSuporte,
} from '../avisos-do-suporte'

describe('avisos do chamado de suporte', () => {
  it('abrem a conversa do chamado; sem o id, a lista; outro tipo não é deles', () => {
    expect(
      rotaDoAvisoDoSuporte({
        tipo: 'SUPORTE_CHAMADO_RESPONDIDO',
        dados: { chamadoId: 'ch 1', protocolo: 'SUP-2026-000123' },
      }),
    ).toBe('/suporte/chamados/ch%201')
    expect(
      rotaDoAvisoDoSuporte({ tipo: 'SUPORTE_CHAMADO_RESOLVIDO', dados: { chamadoId: 'ch2' } }),
    ).toBe('/suporte/chamados/ch2')
    expect(rotaDoAvisoDoSuporte({ tipo: 'SUPORTE_CHAMADO_RESPONDIDO', dados: {} })).toBe(
      '/suporte/chamados',
    )
    expect(rotaDoAvisoDoSuporte({ tipo: 'SUPORTE_CHAMADO_RESOLVIDO', dados: null })).toBe(
      '/suporte/chamados',
    )
    expect(rotaDoAvisoDoSuporte({ tipo: 'ORCAMENTO_RESPONDIDO', dados: {} })).toBeNull()
  })

  it('só o resolvido traz o prazo de reabertura, como a API escreveu', () => {
    expect(
      prazoDoAvisoDoSuporte({
        tipo: 'SUPORTE_CHAMADO_RESOLVIDO',
        dados: { chamadoId: 'ch2', prazoLocal: '24/12/2026, 23:59' },
      }),
    ).toBe('24/12/2026, 23:59')
    expect(
      prazoDoAvisoDoSuporte({ tipo: 'SUPORTE_CHAMADO_RESOLVIDO', dados: { prazoLocal: '  ' } }),
    ).toBeNull()
    expect(
      prazoDoAvisoDoSuporte({
        tipo: 'SUPORTE_CHAMADO_RESPONDIDO',
        dados: { prazoLocal: '24/12/2026, 23:59' },
      }),
    ).toBeNull()
  })

  it('o toque avisa a conversa do chamado; aviso de outro assunto não mexe no sinal', () => {
    avisarConversaDoChamado({ tipo: 'SUPORTE_CHAMADO_RESPONDIDO', dados: { chamadoId: 'ch1' } })
    const primeiro = chamadoAvisado.value
    expect(primeiro?.id).toBe('ch1')

    avisarConversaDoChamado({ tipo: 'SUPORTE_CHAMADO_RESOLVIDO', dados: { chamadoId: 'ch1' } })
    expect(chamadoAvisado.value?.id).toBe('ch1')
    expect(chamadoAvisado.value?.vez).toBe((primeiro?.vez ?? 0) + 1)

    avisarConversaDoChamado({ tipo: 'ORCAMENTO_RESPONDIDO', dados: { chamadoId: 'ch9' } })
    avisarConversaDoChamado({ tipo: 'SUPORTE_CHAMADO_RESPONDIDO', dados: {} })
    expect(chamadoAvisado.value?.id).toBe('ch1')
  })
})
