/**
 * O QR no padrão da PetJourney (pedido de 20/12/2026): sálvia sobre branco, três olhos em anel com
 * círculo, a pata no centro com o espaço limpo, e a correção de erro alta que aguenta a pata.
 */
import QRCode from 'qrcode'
import { describe, expect, it } from 'vitest'

import { imagemDoQrDaMarca, svgDoQrDaMarca } from '../qr-da-marca'

const LINK = 'https://petjourney.health/clinica/vinculo/0123456789abcdef0123456789abcdef'

/** Quantos módulos o SVG desenhou: cada módulo é um subcaminho que começa em `M` dentro do `d`. */
function modulosDesenhados(svg: string) {
  const d = /<path fill="#84A59D" d="([^"]*)"/.exec(svg)?.[1] ?? ''

  return d.split('M').length - 1
}

describe('qr-da-marca', () => {
  it('desenha o QR em sálvia sobre branco, com a borda de 2 módulos', () => {
    const svg = svgDoQrDaMarca(LINK)
    const { modules } = QRCode.create(LINK, { errorCorrectionLevel: 'H' })
    const lado = modules.size + 4

    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true)
    expect(svg).toContain(`viewBox="0 0 ${lado} ${lado}"`)
    expect(svg).toContain(`<rect width="${lado}" height="${lado}" fill="#FFFFFF"/>`)
    expect(svg).toContain('fill="#84A59D"')
  })

  it('os três olhos são anel com círculo, e a pata fica no centro', () => {
    const svg = svgDoQrDaMarca(LINK)

    expect(svg.match(/fill-rule="evenodd"/g)).toHaveLength(3)
    expect(svg.match(/<circle /g)).toHaveLength(3)
    expect(svg).toMatch(/<image href="data:image\/png;base64,/)
  })

  it('tira os módulos dos olhos e de baixo da pata, e só eles', () => {
    const svg = svgDoQrDaMarca(LINK)
    const { modules } = QRCode.create(LINK, { errorCorrectionLevel: 'H' })
    const n = modules.size
    let pretos = 0
    let nosOlhos = 0
    for (let y = 0; y < n; y += 1) {
      for (let x = 0; x < n; x += 1) {
        if (!modules.get(y, x)) continue
        pretos += 1
        if ((x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7)) nosOlhos += 1
      }
    }
    const desenhados = modulosDesenhados(svg)
    const sobAPata = pretos - nosOlhos - desenhados

    expect(sobAPata).toBeGreaterThan(0)
    /* A pata cobre 28% da largura: bem menos que os 30% que a correção H recupera. */
    expect(sobAPata / pretos).toBeLessThan(0.15)
  })

  it('a imagem vai como endereço de SVG, pronta para <img src>', () => {
    const imagem = imagemDoQrDaMarca(LINK)

    expect(imagem.startsWith('data:image/svg+xml;charset=utf-8,%3Csvg')).toBe(true)
    expect(decodeURIComponent(imagem.split(',')[1]!)).toBe(svgDoQrDaMarca(LINK))
  })
})
