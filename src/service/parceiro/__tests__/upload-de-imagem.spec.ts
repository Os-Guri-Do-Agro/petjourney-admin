/**
 * O teto pelo tipo e a recusa clara de todo envio de imagem do portal (guia de upload de imagem,
 * 01/12).
 */
import { describe, expect, it } from 'vitest'

import { ApiError } from '@/service/api'
import {
  ehImagemGrandeDemais,
  excessoDoArquivo,
  ehJpeg,
  ehPdf,
  emMb,
  passaDoTeto,
  tetoDoArquivo,
  type TetosDoArquivo,
} from '@/service/parceiro/upload-de-imagem'

const MB = 1024 * 1024

/** Um arquivo do tamanho pedido sem alocar os bytes. */
function arquivo(nome: string, tipo: string, bytes = 1): File {
  const f = new File([], nome, { type: tipo })
  Object.defineProperty(f, 'size', { value: bytes })
  return f
}

const TETOS: TetosDoArquivo = { jpeg: 30 * MB, imagem: 8 * MB, pdf: 20 * MB }

describe('ehJpeg e ehPdf', () => {
  it('lê pelo tipo e, sem tipo, pela extensão', () => {
    expect(ehJpeg(arquivo('a.jpg', 'image/jpeg'))).toBe(true)
    expect(ehJpeg(arquivo('FOTO.JPEG', ''))).toBe(true)
    expect(ehJpeg(arquivo('a.png', 'image/png'))).toBe(false)
    /* O tipo manda quando vem: um PNG com nome .jpg é PNG. */
    expect(ehJpeg(arquivo('a.jpg', 'image/png'))).toBe(false)
    expect(ehPdf(arquivo('laudo.pdf', 'application/pdf'))).toBe(true)
    expect(ehPdf(arquivo('LAUDO.PDF', ''))).toBe(true)
  })
})

describe('tetoDoArquivo e passaDoTeto', () => {
  it('o JPEG de 25 MB cabe; o de 30 MB e 1 byte passa', () => {
    expect(passaDoTeto(arquivo('a.jpg', 'image/jpeg', 25 * MB), TETOS)).toBe(false)
    expect(passaDoTeto(arquivo('a.jpg', 'image/jpeg', 30 * MB), TETOS)).toBe(false)
    expect(passaDoTeto(arquivo('a.jpg', 'image/jpeg', 30 * MB + 1), TETOS)).toBe(true)
  })

  it('os outros tipos seguem com o teto deles', () => {
    expect(tetoDoArquivo(arquivo('a.png', 'image/png'), TETOS)).toBe(8 * MB)
    expect(tetoDoArquivo(arquivo('a.heic', 'image/heic'), TETOS)).toBe(8 * MB)
    expect(passaDoTeto(arquivo('a.png', 'image/png', 9 * MB), TETOS)).toBe(true)
    expect(tetoDoArquivo(arquivo('a.pdf', 'application/pdf'), TETOS)).toBe(20 * MB)
  })

  it('sem teto de PDF, o PDF fica com o da imagem', () => {
    expect(
      tetoDoArquivo(arquivo('a.pdf', 'application/pdf'), { jpeg: 30 * MB, imagem: 10 * MB }),
    ).toBe(10 * MB)
  })

  it('emMb dá o número do texto', () => {
    expect(emMb(30 * MB)).toBe(30)
    expect(emMb(8 * MB)).toBe(8)
  })
})

describe('excessoDoArquivo', () => {
  it('o que cabe não tem excesso', () => {
    expect(excessoDoArquivo(arquivo('a.jpg', 'image/jpeg', 25 * MB), TETOS)).toBeNull()
  })

  it('o JPEG que passa diz só o teto dele', () => {
    expect(excessoDoArquivo(arquivo('a.jpg', 'image/jpeg', 31 * MB), TETOS)).toEqual({
      teto: 30,
      jpeg: null,
    })
  })

  it('a imagem fora do JPEG com teto menor sugere o JPEG', () => {
    expect(excessoDoArquivo(arquivo('a.png', 'image/png', 9 * MB), TETOS)).toEqual({
      teto: 8,
      jpeg: 30,
    })
  })

  it('o PDF não sugere o JPEG', () => {
    expect(excessoDoArquivo(arquivo('a.pdf', 'application/pdf', 21 * MB), TETOS)).toEqual({
      teto: 20,
      jpeg: null,
    })
  })

  it('com o mesmo teto para toda imagem, não há o que sugerir', () => {
    const iguais = { jpeg: 30 * MB, imagem: 30 * MB }
    expect(excessoDoArquivo(arquivo('a.png', 'image/png', 31 * MB), iguais)).toEqual({
      teto: 30,
      jpeg: null,
    })
  })
})

describe('os tetos de cada tela', () => {
  it('foto do paciente: JPEG 30 MB; PNG, WEBP e HEIC 8 MB (PJ-ICI674)', async () => {
    const { TETOS_DA_FOTO } = await import('@/service/parceiro/pacientes-service')

    expect(passaDoTeto(arquivo('a.jpg', 'image/jpeg', 25 * MB), TETOS_DA_FOTO)).toBe(false)
    expect(passaDoTeto(arquivo('a.jpg', 'image/jpeg', 31 * MB), TETOS_DA_FOTO)).toBe(true)
    expect(passaDoTeto(arquivo('a.png', 'image/png', 9 * MB), TETOS_DA_FOTO)).toBe(true)
    expect(passaDoTeto(arquivo('a.webp', 'image/webp', 8 * MB), TETOS_DA_FOTO)).toBe(false)
    expect(passaDoTeto(arquivo('a.heic', 'image/heic', 9 * MB), TETOS_DA_FOTO)).toBe(true)
  })

  it('foto do animal da ONG: JPEG 30 MB; PNG e WebP 10 MB (PJ-SD6WYZ)', async () => {
    const { TETOS_DA_FOTO_DO_ANIMAL } = await import('@/service/parceiro/ong-service')

    expect(passaDoTeto(arquivo('a.jpg', 'image/jpeg', 25 * MB), TETOS_DA_FOTO_DO_ANIMAL)).toBe(
      false,
    )
    expect(passaDoTeto(arquivo('a.jpg', 'image/jpeg', 31 * MB), TETOS_DA_FOTO_DO_ANIMAL)).toBe(true)
    expect(passaDoTeto(arquivo('a.png', 'image/png', 10 * MB), TETOS_DA_FOTO_DO_ANIMAL)).toBe(false)
    expect(
      excessoDoArquivo(arquivo('a.png', 'image/png', 11 * MB), TETOS_DA_FOTO_DO_ANIMAL),
    ).toEqual({ teto: 10, jpeg: 30 })
  })
})

describe('ehImagemGrandeDemais', () => {
  it('vale pelo código, nunca pelo texto', () => {
    const grande = new ApiError(
      'Esta imagem é grande demais para enviar.',
      422,
      'Unprocessable',
      undefined,
      {
        codigo: 'IMAGEM_GRANDE_DEMAIS',
        detalhes: { formato: 'png' },
      },
    )
    const outro = new ApiError(
      'Esta imagem é grande demais para enviar.',
      400,
      'Bad Request',
      'PIXELS',
      {
        codigo: 'BOLETIM_FOTO_INVALIDA',
      },
    )

    expect(ehImagemGrandeDemais(grande)).toBe(true)
    expect(ehImagemGrandeDemais(outro)).toBe(false)
    expect(ehImagemGrandeDemais(new Error('IMAGEM_GRANDE_DEMAIS'))).toBe(false)
  })
})
