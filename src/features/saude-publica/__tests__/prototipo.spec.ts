import { describe, expect, it } from 'vitest'

import { noPrototipoDeSaudePublica, saudePublicaFechada, saudePublicaNoMenu } from '../prototipo'

describe('Saúde pública só fora da produção (14/12/2026)', () => {
  it('fora da produção, fica no menu e as telas abrem', () => {
    expect(saudePublicaNoMenu(true)).toBe(true)
    expect(saudePublicaFechada('/saude-publica', true)).toBe(false)
    expect(saudePublicaFechada('/saude-publica/piloto', true)).toBe(false)
  })

  it('em produção, nem no menu nem pelo endereço', () => {
    expect(saudePublicaNoMenu(false)).toBe(false)
    expect(saudePublicaFechada('/saude-publica', false)).toBe(true)
    expect(saudePublicaFechada('/saude-publica/piloto', false)).toBe(true)
  })

  it('em produção, as outras telas seguem abrindo', () => {
    expect(saudePublicaFechada('/inicio', false)).toBe(false)
    expect(saudePublicaFechada('/saude-publica-x', false)).toBe(false)
  })

  it('reconhece só as telas do protótipo', () => {
    expect(noPrototipoDeSaudePublica('/saude-publica-x')).toBe(false)
    expect(noPrototipoDeSaudePublica('/saude-publica/relatorio')).toBe(true)
  })
})
