import { describe, expect, it, vi } from 'vitest'

import {
  criarRenovacaoDasFotos,
  ENTRE_RENOVACOES_MS,
  FOTO_VALE_AO_MENOS_MS,
} from '../renovacao-das-fotos'

function relogio() {
  let agora = 1_000_000
  return {
    agora: () => agora,
    andar: (ms: number) => {
      agora += ms
    },
  }
}

describe('renovação das fotos (PJ-WCNJ09)', () => {
  it('ao voltar antes de 5 minutos, nada; depois, lê de novo', () => {
    const tempo = relogio()
    const renovar = vi.fn<() => void>()
    const fotos = criarRenovacaoDasFotos(renovar, tempo.agora)

    tempo.andar(FOTO_VALE_AO_MENOS_MS - 1)
    fotos.aoVoltar()
    expect(renovar).not.toHaveBeenCalled()

    tempo.andar(1)
    fotos.aoVoltar()
    expect(renovar).toHaveBeenCalledTimes(1)
  })

  it('a leitura nova recomeça a conta', () => {
    const tempo = relogio()
    const renovar = vi.fn<() => void>()
    const fotos = criarRenovacaoDasFotos(renovar, tempo.agora)

    tempo.andar(16 * 60_000)
    fotos.lida()
    fotos.aoVoltar()
    expect(renovar).not.toHaveBeenCalled()
  })

  it('foto que falha logo depois da leitura não pede de novo (a URL é nova)', () => {
    const tempo = relogio()
    const renovar = vi.fn<() => void>()
    const fotos = criarRenovacaoDasFotos(renovar, tempo.agora)

    tempo.andar(ENTRE_RENOVACOES_MS - 1)
    fotos.aoFalhar()
    expect(renovar).not.toHaveBeenCalled()
  })

  it('várias fotos falhando juntas pedem uma leitura só', () => {
    const tempo = relogio()
    const renovar = vi.fn<() => void>()
    const fotos = criarRenovacaoDasFotos(renovar, tempo.agora)

    tempo.andar(16 * 60_000)
    for (let i = 0; i < 10; i++) fotos.aoFalhar()
    expect(renovar).toHaveBeenCalledTimes(1)
  })

  it('a foto que falha de verdade pede no máximo uma leitura por minuto', () => {
    const tempo = relogio()
    const renovar = vi.fn<() => void>()
    const fotos = criarRenovacaoDasFotos(renovar, tempo.agora)

    tempo.andar(ENTRE_RENOVACOES_MS)
    fotos.aoFalhar()
    tempo.andar(30_000)
    fotos.aoFalhar()
    expect(renovar).toHaveBeenCalledTimes(1)

    tempo.andar(30_000)
    fotos.aoFalhar()
    expect(renovar).toHaveBeenCalledTimes(2)
  })

  it('a volta logo depois de uma renovação por falha não pede outra', () => {
    const tempo = relogio()
    const renovar = vi.fn<() => void>()
    const fotos = criarRenovacaoDasFotos(renovar, tempo.agora)

    tempo.andar(16 * 60_000)
    fotos.aoFalhar()
    fotos.aoVoltar()
    expect(renovar).toHaveBeenCalledTimes(1)
  })
})
