import { describe, expect, it } from 'vitest'

import { diaEHoraDaClinica, linhaAnonimizada, versaoNaoRegistrada } from '../useRotulosDaLgpd'

describe('rótulos da LGPD (PJ-KLSP99)', () => {
  it('o dia e a hora saem do texto da API, no fuso da clínica', () => {
    /* 23h em São Paulo: em outro fuso, o Date mostraria o dia seguinte. */
    expect(diaEHoraDaClinica('2026-12-09T23:28:55-03:00')).toEqual({
      dia: '2026-12-09',
      hora: '23:28',
    })
  })

  it('"não registrada" só nos dois tipos do app; nos outros, sem versão fica vazio', () => {
    expect(versaoNaoRegistrada({ tipo: 'VINCULO_COM_O_APP', versao: null })).toBe(true)
    expect(versaoNaoRegistrada({ tipo: 'LEITURA_DO_APP', versao: null })).toBe(true)
    expect(versaoNaoRegistrada({ tipo: 'LEITURA_DO_APP', versao: 'v2' })).toBe(false)
    expect(versaoNaoRegistrada({ tipo: 'AUTORIZACAO_DO_HOTEL', versao: null })).toBe(false)
    expect(versaoNaoRegistrada({ tipo: 'TERMO_CLINICO', versao: 'sha256:abc' })).toBe(false)
  })

  it('reconhece a linha do cliente que pediu a exclusão', () => {
    expect(linhaAnonimizada({ clienteNome: 'Anonimizado' })).toBe(true)
    expect(linhaAnonimizada({ clienteNome: 'Ana Souza' })).toBe(false)
    expect(linhaAnonimizada({ clienteNome: null })).toBe(false)
  })
})
