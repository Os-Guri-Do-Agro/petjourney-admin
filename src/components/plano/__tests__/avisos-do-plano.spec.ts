/** O passo vencido (PJ-BHCK89) abre o plano; outro aviso não é dele. */
import { describe, expect, it } from 'vitest'

import { ICONE_DOS_AVISOS_DO_PLANO, rotaDoAvisoDoPlano } from '../avisos-do-plano'

describe('avisos do plano', () => {
  it('o passo vencido abre o plano do aviso', () => {
    expect(
      rotaDoAvisoDoPlano({
        tipo: 'PLANO_PASSO_VENCIDO',
        dados: { planoId: 'pl1', passoId: 'ps1', pacienteId: 'p1', pacienteNome: 'Fubá' },
      }),
    ).toBe('/clinica/planos/pl1')
    expect(ICONE_DOS_AVISOS_DO_PLANO.PLANO_PASSO_VENCIDO).toBe('ph ph-calendar-x')
  })

  it('sem o plano, a ficha do paciente; sem nada, as atividades', () => {
    expect(rotaDoAvisoDoPlano({ tipo: 'PLANO_PASSO_VENCIDO', dados: { pacienteId: 'p1' } })).toBe(
      '/clinica/ficha/p1',
    )
    expect(rotaDoAvisoDoPlano({ tipo: 'PLANO_PASSO_VENCIDO', dados: {} })).toBe(
      '/clinica/atividades',
    )
  })

  it('outro aviso segue para quem cuida dele', () => {
    expect(
      rotaDoAvisoDoPlano({ tipo: 'PLANO_PASSO_PROXIMO', dados: { planoId: 'pl1' } }),
    ).toBeNull()
  })
})
