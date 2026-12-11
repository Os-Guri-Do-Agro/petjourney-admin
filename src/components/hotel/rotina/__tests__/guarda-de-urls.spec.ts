import { describe, expect, it } from 'vitest'

import {
  criarGuardaDeUrls,
  FOLGA_ANTES_DE_EXPIRAR_MS,
  VALIDADE_DA_URL_MS,
  valeAte,
} from '../guarda-de-urls'

const AGORA = Date.UTC(2026, 11, 10, 13, 0)
const emMinutos = (minutos: number) => new Date(AGORA + minutos * 60_000).toISOString()

describe('até quando a URL assinada vale na tela', () => {
  it('no máximo 4 minutos, mesmo que a API dê mais', () => {
    expect(valeAte(emMinutos(10), AGORA)).toBe(AGORA + VALIDADE_DA_URL_MS)
  })

  it('30 segundos antes de expirar, quando a API dá menos', () => {
    expect(valeAte(emMinutos(2), AGORA)).toBe(AGORA + 2 * 60_000 - FOLGA_ANTES_DE_EXPIRAR_MS)
  })

  it('sem o expiraEm (ou ilegível), os 4 minutos', () => {
    expect(valeAte(null, AGORA)).toBe(AGORA + VALIDADE_DA_URL_MS)
    expect(valeAte('lixo', AGORA)).toBe(AGORA + VALIDADE_DA_URL_MS)
  })
})

describe('a guarda das URLs', () => {
  function montar() {
    let relogio = AGORA
    const pedidos: string[] = []
    const guarda = criarGuardaDeUrls(
      async (chave) => {
        pedidos.push(chave)
        return { url: `https://arquivo/${chave}?v=${pedidos.length}`, expiraEm: emMinutos(5) }
      },
      () => relogio,
    )
    return { guarda, pedidos, andar: (minutos: number) => (relogio += minutos * 60_000) }
  }

  it('a segunda leitura dentro do prazo não vai à API', async () => {
    const { guarda, pedidos, andar } = montar()
    const primeira = await guarda.ler('r1')
    andar(3)
    expect(await guarda.ler('r1')).toBe(primeira)
    expect(pedidos).toEqual(['r1'])
  })

  it('dois pedidos ao mesmo tempo viram um só', async () => {
    const { guarda, pedidos } = montar()
    const [a, b] = await Promise.all([guarda.ler('r1'), guarda.ler('r1')])
    expect(a).toBe(b)
    expect(pedidos).toEqual(['r1'])
  })

  it('passado o prazo, pede de novo', async () => {
    const { guarda, pedidos, andar } = montar()
    await guarda.ler('r1')
    andar(4.5)
    const nova = await guarda.ler('r1')
    expect(pedidos).toEqual(['r1', 'r1'])
    expect(nova.url).toContain('v=2')
  })

  it('a imagem falhou: esquecer faz a próxima leitura ir à API', async () => {
    const { guarda, pedidos } = montar()
    await guarda.ler('r1')
    guarda.esquecer('r1')
    await guarda.ler('r1')
    expect(pedidos).toEqual(['r1', 'r1'])
  })

  it('o pedido que falha não fica guardado', async () => {
    let vezes = 0
    const guarda = criarGuardaDeUrls(async () => {
      vezes += 1
      if (vezes === 1) throw new Error('rede')
      return { url: 'https://arquivo/ok', expiraEm: null }
    })
    await expect(guarda.ler('r1')).rejects.toThrow('rede')
    expect((await guarda.ler('r1')).url).toBe('https://arquivo/ok')
  })
})
