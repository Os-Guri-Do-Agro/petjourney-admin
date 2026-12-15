/**
 * O envio da identidade com os arquivos do tamanho de hoje (guia de upload de imagem, 01/12):
 *
 * - o teto conferido antes de mandar vai pelo tipo: a foto até 30 MB, o PDF até 8 MB (PJ-TXWDWH);
 * - o 422 `IMAGEM_GRANDE_DEMAIS` traz o `campo`, e a frase da API vai só para o arquivo que precisa
 *   ser trocado, como já ia a do `IDENTIDADE_ARQUIVO_INVALIDO` (PJ-SFSS3M).
 */

import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { IdentidadeDaPessoa } from '@/service/parceiro/identidade-service'

import IdentidadeGaveta from '../IdentidadeGaveta.vue'

type Servico = typeof import('@/service/parceiro/identidade-service')

const servico = vi.hoisted(() => ({
  enviarIdentidade: vi.fn<Servico['enviarIdentidade']>(),
  obterAvisoDaIdentidade: vi.fn<Servico['obterAvisoDaIdentidade']>(),
  cancelarIdentidade: vi.fn<Servico['cancelarIdentidade']>(),
}))

/* Só as idas à rede viram dublê; os tipos e os tetos continuam os de verdade. */
vi.mock('@/service/parceiro/identidade-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))

i18n.global.locale.value = 'pt'

const MB = 1024 * 1024

const IDENTIDADE = {
  verificacao: null,
  exigencias: [],
  consentimentoVersaoAtual: '2026-10-31',
} as unknown as IdentidadeDaPessoa

/** Um arquivo do tamanho pedido sem alocar os bytes. */
function arquivo(nome: string, tipo: string, bytes = 200 * 1024): File {
  const f = new File([], nome, { type: tipo })
  Object.defineProperty(f, 'size', { value: bytes })
  return f
}

let wrapper: VueWrapper | null = null

function montar() {
  wrapper = mount(IdentidadeGaveta, {
    props: {
      visible: true,
      identidade: IDENTIDADE,
      nomeSugerido: 'Marina Prado',
      cpfSugerido: '529.982.247-25',
    },
    global: {
      plugins: [i18n, PrimeVue],
      stubs: {
        /* Sem o portal da gaveta: o conteúdo fica no próprio wrapper. */
        Drawer: { template: '<div><slot name="header" /><slot /><slot name="footer" /></div>' },
        IdentidadeAviso: true,
      },
    },
  })
  return wrapper
}

/** Escolhe o arquivo pelo campo nativo escondido, como o botão "Escolher arquivo" faz. */
async function escolher(w: VueWrapper, indice: number, f: File) {
  const entrada = w.findAll('input[type="file"]')[indice]!
  Object.defineProperty(entrada.element, 'files', { value: [f], configurable: true })
  await entrada.trigger('change')
}

/** O texto de cada campo de arquivo, na ordem: documento, verso e selfie. */
function textosDosArquivos(w: VueWrapper) {
  return w
    .findAll('section.eg__secao')
    .filter((secao) => secao.find('input[type="file"]').exists())
    .map((secao) => secao.text())
}

beforeEach(() => {
  servico.obterAvisoDaIdentidade.mockResolvedValue({
    versao: '2026-10-31',
    titulo: 'Aviso',
    texto: 'Texto do aviso.',
    botao: 'Li e entendi, enviar',
  } as Awaited<ReturnType<Servico['obterAvisoDaIdentidade']>>)
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  vi.clearAllMocks()
})

describe('IdentidadeGaveta: o teto pelo tipo (PJ-TXWDWH)', () => {
  it('a foto JPEG de 25 MB fica escolhida', async () => {
    const w = montar()
    await flushPromises()

    await escolher(w, 0, arquivo('documento.jpg', 'image/jpeg', 25 * MB))

    expect(textosDosArquivos(w)[0]).toContain('documento.jpg')
    expect(w.text()).not.toContain('O arquivo passa de')
  })

  it('a foto acima de 30 MB é recusada com o teto novo', async () => {
    const w = montar()
    await flushPromises()

    await escolher(w, 2, arquivo('selfie.jpg', 'image/jpeg', 31 * MB))

    expect(textosDosArquivos(w)[2]).toContain('O arquivo passa de 30 MB.')
  })

  it('o PDF segue com 8 MB', async () => {
    const w = montar()
    await flushPromises()

    await escolher(w, 0, arquivo('cnh.pdf', 'application/pdf', 9 * MB))

    expect(textosDosArquivos(w)[0]).toContain('O arquivo passa de 8 MB.')
  })

  it('a dica dos formatos fala nos tetos novos', async () => {
    const w = montar()
    await flushPromises()

    const [documento, , selfie] = textosDosArquivos(w)
    expect(documento).toContain('JPG, PNG ou WEBP até 30 MB; PDF até 8 MB.')
    expect(selfie).toContain('JPG, PNG ou WEBP, até 30 MB.')
  })
})

describe('IdentidadeGaveta: a imagem grande demais no arquivo certo (PJ-SFSS3M)', () => {
  const MENSAGEM =
    'Esta imagem é grande demais para enviar. Use uma foto com resolução menor ou em JPEG.'

  function recusa(campo: string) {
    return new ApiError(MENSAGEM, 422, 'Unprocessable Entity', undefined, {
      codigo: 'IMAGEM_GRANDE_DEMAIS',
      detalhes: { formato: 'png', campo },
    })
  }

  async function enviarCom(w: VueWrapper) {
    await escolher(w, 0, arquivo('documento.jpg', 'image/jpeg'))
    await escolher(w, 1, arquivo('verso.jpg', 'image/jpeg'))
    await escolher(w, 2, arquivo('selfie.png', 'image/png'))
    await w.find('form#identidade-envio').trigger('submit')
    await flushPromises()
  }

  it('a frase da API aparece só no campo da selfie, sem limpar os outros arquivos', async () => {
    servico.enviarIdentidade.mockRejectedValueOnce(recusa('selfie'))
    const w = montar()
    await flushPromises()

    await enviarCom(w)

    const [documento, verso, selfie] = textosDosArquivos(w)
    expect(selfie).toContain(MENSAGEM)
    expect(documento).not.toContain(MENSAGEM)
    expect(verso).not.toContain(MENSAGEM)
    expect(documento).toContain('documento.jpg')
    expect(verso).toContain('verso.jpg')
    /* Nada no pé da gaveta: a frase é do arquivo. */
    expect(w.findAll('.eg__erro').filter((p) => p.text().includes(MENSAGEM))).toHaveLength(0)
  })

  it('com o verso pesado, a frase vai só para o verso', async () => {
    servico.enviarIdentidade.mockRejectedValueOnce(recusa('documentoVerso'))
    const w = montar()
    await flushPromises()

    await enviarCom(w)

    const [documento, verso, selfie] = textosDosArquivos(w)
    expect(verso).toContain(MENSAGEM)
    expect(documento).not.toContain(MENSAGEM)
    expect(selfie).not.toContain(MENSAGEM)
  })

  it('trocar o arquivo tira a frase dele', async () => {
    servico.enviarIdentidade.mockRejectedValueOnce(recusa('selfie'))
    const w = montar()
    await flushPromises()
    await enviarCom(w)

    await escolher(w, 2, arquivo('selfie-nova.jpg', 'image/jpeg'))

    expect(textosDosArquivos(w)[2]).not.toContain(MENSAGEM)
  })
})
