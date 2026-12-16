/** O aviso da sala de espera (PJ-0S45CJ): o toque abre o Meu dia com o horário em foco. */
import { describe, expect, it } from 'vitest'

import { rotaDoAvisoDaTriagem } from '../avisos-da-triagem'

describe('o aviso da triagem', () => {
  it('abre o Meu dia com a triagem do agendamento', () => {
    expect(
      rotaDoAvisoDaTriagem({
        tipo: 'TRIAGEM_EMERGENCIA_NA_SALA',
        dados: { agendamentoId: 'ag 9', pacienteNome: 'Mia', motivo: 'EMERGENCIA', cor: null },
      }),
    ).toBe('/clinica/meu-dia?triagem=ag%209')
  })

  it('sem o agendamento, abre só o Meu dia; outro tipo não é dela', () => {
    expect(rotaDoAvisoDaTriagem({ tipo: 'TRIAGEM_EMERGENCIA_NA_SALA', dados: {} })).toBe(
      '/clinica/meu-dia',
    )
    expect(rotaDoAvisoDaTriagem({ tipo: 'ADESAO_EM_QUEDA', dados: {} })).toBeNull()
  })
})
