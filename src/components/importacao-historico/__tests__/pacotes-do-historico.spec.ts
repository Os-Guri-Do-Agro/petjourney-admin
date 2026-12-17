// @vitest-environment node
import { describe, expect, it } from 'vitest'

import {
  ZipQueNaoAbre,
  dividirEntradas,
  lerDiretorioDoZip,
  nomeDaParte,
  pacotesDoZip,
  type LimitesDoPacote,
} from '@/components/importacao-historico/pacotes-do-historico'

/* Um zip "guardado" (sem compressão), como o Windows grava: o bastante para ler e dividir. */

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
  }
  return (crc ^ 0xffffffff) >>> 0
}

function zip(arquivos: { nome: string; conteudo: string }[]) {
  const texto = new TextEncoder()
  const locais: number[] = []
  const centrais: number[] = []
  const u16 = (alvo: number[], v: number) => alvo.push(v & 0xff, (v >>> 8) & 0xff)
  const u32 = (alvo: number[], v: number) =>
    alvo.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff)

  for (const arquivo of arquivos) {
    const nome = texto.encode(arquivo.nome)
    const dados = texto.encode(arquivo.conteudo)
    const crc = crc32(dados)
    const inicio = locais.length

    u32(locais, 0x04034b50)
    u16(locais, 20)
    u16(locais, 0x0800)
    u16(locais, 0)
    u32(locais, 0)
    u32(locais, crc)
    u32(locais, dados.length)
    u32(locais, dados.length)
    u16(locais, nome.length)
    u16(locais, 0)
    locais.push(...nome, ...dados)

    u32(centrais, 0x02014b50)
    u16(centrais, 20)
    u16(centrais, 20)
    u16(centrais, 0x0800)
    u16(centrais, 0)
    u32(centrais, 0)
    u32(centrais, crc)
    u32(centrais, dados.length)
    u32(centrais, dados.length)
    u16(centrais, nome.length)
    u16(centrais, 0)
    u16(centrais, 0)
    u16(centrais, 0)
    u16(centrais, 0)
    u32(centrais, 0)
    u32(centrais, inicio)
    centrais.push(...nome)
  }

  const fim: number[] = []
  u32(fim, 0x06054b50)
  u16(fim, 0)
  u16(fim, 0)
  u16(fim, arquivos.length)
  u16(fim, arquivos.length)
  u32(fim, centrais.length)
  u32(fim, locais.length)
  u16(fim, 0)

  return new Uint8Array([...locais, ...centrais, ...fim])
}

/** O conteúdo de cada entrada, lido do pacote pelo registro local (como o servidor faz). */
async function conteudos(pacote: Blob) {
  const bytes = new Uint8Array(await pacote.arrayBuffer())
  const dv = new DataView(bytes.buffer)
  const saida: Record<string, string> = {}
  for (const entrada of await lerDiretorioDoZip(pacote)) {
    expect(dv.getUint32(entrada.inicio, true)).toBe(0x04034b50)
    const tamanho = dv.getUint32(entrada.inicio + 22, true)
    const nome = dv.getUint16(entrada.inicio + 26, true)
    const extra = dv.getUint16(entrada.inicio + 28, true)
    const comeco = entrada.inicio + 30 + nome + extra
    saida[entrada.nome] = new TextDecoder().decode(bytes.subarray(comeco, comeco + tamanho))
  }
  return saida
}

const ARQUIVOS = [
  { nome: 'exames/hemograma-pingo.pdf', conteudo: '%PDF-1.4 hemograma '.repeat(20) },
  { nome: 'exames/', conteudo: '' },
  { nome: 'raio-x Mimi.pdf', conteudo: '%PDF-1.4 raio-x '.repeat(40) },
  { nome: 'laudo ção.pdf', conteudo: '%PDF-1.4 laudo '.repeat(15) },
]

describe('o zip dos anexos em pacotes', () => {
  it('lê o diretório central pelo fim do arquivo, com o nome em UTF-8', async () => {
    const entradas = await lerDiretorioDoZip(new File([zip(ARQUIVOS)], 'anexos.zip'))

    expect(entradas.map((e) => e.nome)).toEqual([
      'exames/hemograma-pingo.pdf',
      'exames/',
      'raio-x Mimi.pdf',
      'laudo ção.pdf',
    ])
    expect(entradas[0]!.descompactado).toBe(ARQUIVOS[0]!.conteudo.length)
    expect(entradas[0]!.fim).toBe(entradas[1]!.inicio)
  })

  it('o zip que cabe vai como está, sem montar outro', async () => {
    const arquivo = new File([zip(ARQUIVOS)], 'anexos.zip')
    const divisao = await pacotesDoZip(arquivo)

    expect(divisao.pacotes).toHaveLength(1)
    expect(divisao.pacotes[0]!.arquivo).toBe(arquivo)
    expect(divisao.pacotes[0]!.nome).toBe('anexos.zip')
  })

  it('o maior é dividido em pacotes que abrem, com os mesmos bytes, sem a pasta', async () => {
    const original = zip(ARQUIVOS)
    const limites: LimitesDoPacote = { bytes: 800, entradas: 1000, descompactados: 10_000 }
    const divisao = await pacotesDoZip(new File([original], 'exames.zip'), limites)

    expect(divisao.pacotes.length).toBeGreaterThan(1)
    expect(divisao.pacotes.map((p) => p.nome)).toEqual(
      divisao.pacotes.map((_, i) => `exames-${i + 1}.zip`),
    )

    const juntos: Record<string, string> = {}
    for (const pacote of divisao.pacotes) {
      expect(pacote.arquivo.size).toBeLessThanOrEqual(limites.bytes)
      Object.assign(juntos, await conteudos(pacote.arquivo))
    }
    expect(juntos).toEqual({
      'exames/hemograma-pingo.pdf': ARQUIVOS[0]!.conteudo,
      'raio-x Mimi.pdf': ARQUIVOS[2]!.conteudo,
      'laudo ção.pdf': ARQUIVOS[3]!.conteudo,
    })
  })

  it('fecha o pacote pelo número de entradas e pelo tamanho descompactado', async () => {
    const entradas = await lerDiretorioDoZip(new File([zip(ARQUIVOS)], 'a.zip'))

    const porEntradas = dividirEntradas(entradas, {
      bytes: 1e9,
      entradas: 1,
      descompactados: 1e9,
    })
    expect(porEntradas.grupos.map((g) => g.length)).toEqual([1, 1, 1])

    const porTamanho = dividirEntradas(entradas, {
      bytes: 1e9,
      entradas: 1000,
      descompactados: ARQUIVOS[0]!.conteudo.length + ARQUIVOS[2]!.conteudo.length,
    })
    expect(porTamanho.grupos.map((g) => g.map((e) => e.nome))).toEqual([
      ['exames/hemograma-pingo.pdf', 'raio-x Mimi.pdf'],
      ['laudo ção.pdf'],
    ])
  })

  it('o arquivo que sozinho passa do pacote fica de fora e é listado', async () => {
    const entradas = await lerDiretorioDoZip(new File([zip(ARQUIVOS)], 'a.zip'))
    const { grupos, grandesDemais } = dividirEntradas(entradas, {
      bytes: 600,
      entradas: 1000,
      descompactados: 1e9,
    })

    expect(grandesDemais).toEqual(['raio-x Mimi.pdf'])
    expect(grupos.flat().map((e) => e.nome)).not.toContain('raio-x Mimi.pdf')
  })

  it('o que não é zip e passa do pacote não sai; o que cabe vai para o servidor responder', async () => {
    const texto = new TextEncoder().encode('nome;data\n'.repeat(100))
    const pequeno = await pacotesDoZip(new File([texto], 'planilha.csv'))
    expect(pequeno.pacotes).toHaveLength(1)

    const limites: LimitesDoPacote = { bytes: 100, entradas: 1000, descompactados: 1e9 }
    await expect(pacotesDoZip(new File([texto], 'planilha.csv'), limites)).rejects.toMatchObject({
      name: 'ZipQueNaoAbre',
      motivo: 'nao-e-zip',
      arquivo: 'planilha.csv',
    })
  })

  it('ZIP64 é recusado antes de dividir', async () => {
    const bytes = zip(ARQUIVOS)
    const dv = new DataView(bytes.buffer)
    dv.setUint32(bytes.length - 6, 0xffffffff, true)

    await expect(lerDiretorioDoZip(new File([bytes], 'a.zip'))).rejects.toBeInstanceOf(
      ZipQueNaoAbre,
    )
    await expect(lerDiretorioDoZip(new File([bytes], 'a.zip'))).rejects.toMatchObject({
      motivo: 'zip64',
    })
  })

  it('o nome de cada parte', () => {
    expect(nomeDaParte('exames.zip', 2)).toBe('exames-2.zip')
    expect(nomeDaParte('EXAMES.ZIP', 1)).toBe('EXAMES-1.zip')
    expect(nomeDaParte('anexos', 1)).toBe('anexos-1.zip')
  })
})
