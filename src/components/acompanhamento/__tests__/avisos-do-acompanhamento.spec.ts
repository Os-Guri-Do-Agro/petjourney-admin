/** O aviso de piora (PJ-WRVOH6) abre a lista com o filtro do selo; outro aviso não é dele. */
import { describe, expect, it } from 'vitest'

import {
  ICONE_DOS_AVISOS_DO_ACOMPANHAMENTO,
  rotaDoAvisoDoAcompanhamento,
} from '../avisos-do-acompanhamento'

describe('avisos do acompanhamento', () => {
  it('a piora abre a lista de piora sem contato', () => {
    expect(rotaDoAvisoDoAcompanhamento({ tipo: 'ACOMPANHAMENTO_COM_PIORA' })).toBe(
      '/clinica/acompanhamentos?situacao=PIOR&semContato=true',
    )
    expect(ICONE_DOS_AVISOS_DO_ACOMPANHAMENTO.ACOMPANHAMENTO_COM_PIORA).toBe('ph ph-trend-down')
  })

  it('outro aviso segue para quem cuida dele', () => {
    expect(rotaDoAvisoDoAcompanhamento({ tipo: 'EXAME_CRITICO' })).toBeNull()
  })
})
