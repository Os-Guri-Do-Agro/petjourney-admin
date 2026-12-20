/**
 * O QR no padrão da PetJourney, desenhado no navegador (pedido de 20/12/2026: "colocar o QR code
 * padrão da PetJourney" no convite para o app).
 *
 * O padrão é o do WFQR, que a API usa na página pública (`qr-da-pagina.ts`): sálvia sobre branco,
 * módulos com o canto arredondado onde não há vizinho, os três olhos em anel arredondado com um
 * círculo no meio, e a pata no centro, com o espaço dela limpo. O convite não passa pelo WFQR (o
 * link vale 7 dias e não precisa contar leituras), então o desenho é refeito aqui, com a mesma pata
 * (`assets/qr/pata-do-qr.png`, tirada do SVG do WFQR) e a correção de erro alta, que aguenta o
 * centro coberto.
 */
import QRCode from 'qrcode'

import pata from '@/assets/qr/pata-do-qr.png?inline'

const SALVIA = '#84A59D'
/** A borda branca, em módulos: a mesma do WFQR. */
const MARGEM = 2
/** A pata ocupa 28% da largura do QR, como no WFQR (10,36 de 37 módulos). */
const PROPORCAO_DA_PATA = 0.28
/** A folga em volta da pata, em módulos. */
const FOLGA_DA_PATA = 0.3

/** O anel do olho, 7 por 7, com o buraco de 5 por 5 (regra evenodd), igual ao do WFQR. */
function anelDoOlho(x: number, y: number) {
  const p = (dx: number, dy: number) => `${x + dx} ${y + dy}`
  return (
    `M${p(2.5, 0)}H${x + 4.5}A2.5 2.5 0 0 1 ${p(7, 2.5)}V${y + 4.5}A2.5 2.5 0 0 1 ${p(4.5, 7)}` +
    `H${x + 2.5}A2.5 2.5 0 0 1 ${p(0, 4.5)}V${y + 2.5}A2.5 2.5 0 0 1 ${p(2.5, 0)}Z` +
    `M${p(2.8, 1)}H${x + 4.2}A1.8 1.8 0 0 1 ${p(6, 2.8)}V${y + 4.2}A1.8 1.8 0 0 1 ${p(4.2, 6)}` +
    `H${x + 2.8}A1.8 1.8 0 0 1 ${p(1, 4.2)}V${y + 2.8}A1.8 1.8 0 0 1 ${p(2.8, 1)}Z`
  )
}

/** Um módulo de 1 por 1, com cada canto arredondado quando os dois vizinhos daquele canto faltam. */
function modulo(x: number, y: number, tem: (x: number, y: number) => boolean) {
  const sup = !tem(x, y - 1)
  const inf = !tem(x, y + 1)
  const esq = !tem(x - 1, y)
  const dir = !tem(x + 1, y)
  const r = 0.5
  const [se, sd, id, ie] = [sup && esq, sup && dir, inf && dir, inf && esq]

  return (
    `M${x + (se ? r : 0)} ${y}H${x + 1 - (sd ? r : 0)}` +
    (sd ? `A${r} ${r} 0 0 1 ${x + 1} ${y + r}` : '') +
    `V${y + 1 - (id ? r : 0)}` +
    (id ? `A${r} ${r} 0 0 1 ${x + 1 - r} ${y + 1}` : '') +
    `H${x + (ie ? r : 0)}` +
    (ie ? `A${r} ${r} 0 0 1 ${x} ${y + 1 - r}` : '') +
    `V${y + (se ? r : 0)}` +
    (se ? `A${r} ${r} 0 0 1 ${x + r} ${y}` : '') +
    'Z'
  )
}

/** O SVG do QR do `texto` no padrão da marca, em vetor (nítido na tela e na impressão). */
export function svgDoQrDaMarca(texto: string): string {
  const { modules } = QRCode.create(texto, { errorCorrectionLevel: 'H' })
  const n = modules.size
  const lado = n + MARGEM * 2

  const ehOlho = (x: number, y: number) =>
    (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7)

  const tamanhoDaPata = n * PROPORCAO_DA_PATA
  const inicioDaPata = (n - tamanhoDaPata) / 2
  const fimDaPata = inicioDaPata + tamanhoDaPata
  const sobAPata = (x: number, y: number) =>
    x + 1 > inicioDaPata - FOLGA_DA_PATA &&
    x < fimDaPata + FOLGA_DA_PATA &&
    y + 1 > inicioDaPata - FOLGA_DA_PATA &&
    y < fimDaPata + FOLGA_DA_PATA

  const tem = (x: number, y: number) =>
    x >= 0 &&
    y >= 0 &&
    x < n &&
    y < n &&
    Boolean(modules.get(y, x)) &&
    !ehOlho(x, y) &&
    !sobAPata(x, y)

  let caminho = ''
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      if (tem(x, y)) caminho += modulo(x, y, tem)
    }
  }

  const olhos = [
    [0, 0],
    [n - 7, 0],
    [0, n - 7],
  ]
    .map(
      ([x, y]) =>
        `<path fill="${SALVIA}" fill-rule="evenodd" d="${anelDoOlho(x!, y!)}"/>` +
        `<circle fill="${SALVIA}" cx="${x! + 3.5}" cy="${y! + 3.5}" r="1.5"/>`,
    )
    .join('')

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}" shape-rendering="geometricPrecision">` +
    `<rect width="${lado}" height="${lado}" fill="#FFFFFF"/>` +
    `<g transform="translate(${MARGEM} ${MARGEM})">` +
    `<path fill="${SALVIA}" d="${caminho}"/>${olhos}` +
    `<image href="${pata}" x="${inicioDaPata}" y="${inicioDaPata}" width="${tamanhoDaPata}" height="${tamanhoDaPata}" preserveAspectRatio="xMidYMid meet"/>` +
    `</g></svg>`
  )
}

/** O mesmo QR como endereço de imagem, para `<img src>` na tela e na folha de imprimir. */
export function imagemDoQrDaMarca(texto: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgDoQrDaMarca(texto))}`
}
