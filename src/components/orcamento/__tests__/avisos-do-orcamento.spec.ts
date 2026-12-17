/** O sino abre o orçamento respondido pelo responsável (PJ-6S5B1U). */
import { describe, expect, it } from 'vitest'

import { rotaDoAvisoDoOrcamento } from '../avisos-do-orcamento'

describe('aviso do orçamento respondido', () => {
  it('abre o orçamento; sem o id, a lista; outro tipo não é dele', () => {
    expect(
      rotaDoAvisoDoOrcamento({ tipo: 'ORCAMENTO_RESPONDIDO', dados: { orcamentoId: 'orc 1' } }),
    ).toBe('/clinica/orcamentos/orc%201')
    expect(rotaDoAvisoDoOrcamento({ tipo: 'ORCAMENTO_RESPONDIDO', dados: {} })).toBe(
      '/clinica/orcamentos',
    )
    expect(rotaDoAvisoDoOrcamento({ tipo: 'ORCAMENTO_PARA_APROVAR', dados: {} })).toBeNull()
  })
})
