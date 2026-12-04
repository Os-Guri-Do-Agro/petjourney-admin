/**
 * O teto do documento do comprovante do hotel (PJ-SXOYOH): a foto vai até 30 MB, porque a API a
 * reduz; o PDF segue com 8 MB. Conferido antes de mandar.
 */
import { describe, expect, it } from 'vitest'

import { tetoQueODocumentoPassa } from '@/service/parceiro/hotel-reservas-service'

const MB = 1024 * 1024

/** Um arquivo do tamanho pedido sem alocar os bytes. */
function arquivo(nome: string, tipo: string, bytes: number): File {
  const f = new File([], nome, { type: tipo })
  Object.defineProperty(f, 'size', { value: bytes })
  return f
}

describe('tetoQueODocumentoPassa', () => {
  it('a foto JPEG de 25 MB cabe', () => {
    expect(tetoQueODocumentoPassa(arquivo('foto.jpg', 'image/jpeg', 25 * MB))).toBeNull()
  })

  it('PNG e WebP também vão até 30 MB', () => {
    expect(tetoQueODocumentoPassa(arquivo('a.png', 'image/png', 30 * MB))).toBeNull()
    expect(tetoQueODocumentoPassa(arquivo('a.webp', 'image/webp', 30 * MB))).toBeNull()
  })

  it('a foto acima de 30 MB passa do teto da foto', () => {
    expect(tetoQueODocumentoPassa(arquivo('foto.jpg', 'image/jpeg', 30 * MB + 1))).toBe('FOTO')
  })

  it('o PDF segue com 8 MB', () => {
    expect(tetoQueODocumentoPassa(arquivo('doc.pdf', 'application/pdf', 8 * MB))).toBeNull()
    expect(tetoQueODocumentoPassa(arquivo('doc.pdf', 'application/pdf', 9 * MB))).toBe('PDF')
  })

  it('o PDF sem tipo no navegador vale pela extensão', () => {
    expect(tetoQueODocumentoPassa(arquivo('DOC.PDF', '', 9 * MB))).toBe('PDF')
  })
})
