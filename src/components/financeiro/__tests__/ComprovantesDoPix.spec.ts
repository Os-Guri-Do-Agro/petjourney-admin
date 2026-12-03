/**
 * Comprovantes do Pix (PJ-KHXYOS): a lista com o número de cada um, a data e o tamanho; anexar manda
 * o arquivo e o põe na lista; a recusa da API aparece com a frase dela; com 5, o botão de anexar
 * some; "Abrir" pede o link na hora e abre a aba sem o `download` (a imagem aparece, não baixa).
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import FileUpload from 'primevue/fileupload'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { ComprovanteDePix } from '@/service/parceiro/financeiro-pix-service'

import ComprovantesDoPix from '../ComprovantesDoPix.vue'

type Pix = typeof import('@/service/parceiro/financeiro-pix-service')

const pix = vi.hoisted(() => ({
  listarComprovantesPix: vi.fn<Pix['listarComprovantesPix']>(),
  anexarComprovantePix: vi.fn<Pix['anexarComprovantePix']>(),
  urlDoComprovantePix: vi.fn<Pix['urlDoComprovantePix']>(),
}))

vi.mock('@/service/parceiro/financeiro-pix-service', async (importOriginal) => ({
  ...(await importOriginal<Pix>()),
  ...pix,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})

i18n.global.locale.value = 'pt'

function comprovante(n: number, extra: Partial<ComprovanteDePix> = {}): ComprovanteDePix {
  return {
    id: `cv${n}`,
    mime: 'image/jpeg',
    bytes: 75_000,
    enviadoEm: '2026-12-03T03:49:00.000Z',
    ...extra,
  }
}

const montados: VueWrapper[] = []

async function montar() {
  const wrapper = mount(ComprovantesDoPix, {
    props: { cobrancaId: 'cp1' },
    global: { plugins: [i18n, PrimeVue] },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

function texto(wrapper: VueWrapper) {
  return wrapper.text().replace(/\s+/g, ' ')
}

async function escolher(wrapper: VueWrapper, arquivo: File) {
  wrapper.findComponent(FileUpload).vm.$emit('uploader', { files: [arquivo] })
  await flushPromises()
}

beforeEach(() => {
  pix.listarComprovantesPix.mockResolvedValue({ itens: [] })
})

afterEach(() => {
  montados.splice(0).forEach((w) => w.unmount())
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

describe('ComprovantesDoPix', () => {
  it('lista os comprovantes com o número, o tipo e o tamanho', async () => {
    pix.listarComprovantesPix.mockResolvedValue({
      itens: [comprovante(1), comprovante(2, { mime: 'application/pdf', bytes: 2_200_000 })],
    })
    const wrapper = await montar()

    expect(pix.listarComprovantesPix).toHaveBeenCalledWith('cp1', { parceiroId: 'p1' })
    const t = texto(wrapper)
    expect(t).toContain('Comprovantes (2 de 5)')
    expect(t).toContain('Comprovante 1')
    expect(t).toContain('73 KB')
    expect(t).toContain('2,1 MB')
    const itens = wrapper.findAll('[data-comprovante]')
    expect(itens).toHaveLength(2)
    expect(itens[0]?.find('.ph-image').exists()).toBe(true)
    expect(itens[1]?.find('.ph-file-pdf').exists()).toBe(true)
    expect(t).toContain('Anexar comprovante')
  })

  it('anexar manda o arquivo e põe o novo na lista', async () => {
    pix.anexarComprovantePix.mockResolvedValue(comprovante(1))
    const wrapper = await montar()
    const arquivo = new File(['x'], 'print.png', { type: 'image/png' })

    await escolher(wrapper, arquivo)

    expect(pix.anexarComprovantePix).toHaveBeenCalledWith('cp1', arquivo, { parceiroId: 'p1' })
    expect(texto(wrapper)).toContain('Comprovantes (1 de 5)')
    expect(wrapper.findAll('[data-comprovante]')).toHaveLength(1)
  })

  it('a recusa da API aparece com a frase dela', async () => {
    pix.anexarComprovantePix.mockRejectedValue(
      new ApiError('O arquivo precisa ser uma imagem ou um PDF.', 400, undefined, 'TIPO', {
        codigo: 'ANEXO_FINANCEIRO_INVALIDO',
      }),
    )
    const wrapper = await montar()

    await escolher(wrapper, new File(['texto'], 'falso.png', { type: 'image/png' }))

    expect(wrapper.find('[data-erro-comprovante]').text()).toContain(
      'O arquivo precisa ser uma imagem ou um PDF.',
    )
    expect(wrapper.findAll('[data-comprovante]')).toHaveLength(0)
  })

  it('com 5 comprovantes, o botão de anexar some e a tela diz por quê', async () => {
    pix.listarComprovantesPix.mockResolvedValue({
      itens: [1, 2, 3, 4, 5].map((n) => comprovante(n)),
    })
    const wrapper = await montar()

    expect(wrapper.findComponent(FileUpload).exists()).toBe(false)
    expect(wrapper.find('[data-limite]').text()).toContain('já tem os 5 comprovantes')
  })

  it('"Abrir" pede o link na hora e abre a aba sem o download', async () => {
    pix.listarComprovantesPix.mockResolvedValue({ itens: [comprovante(1)] })
    pix.urlDoComprovantePix.mockResolvedValue({
      url: 'https://armazenamento.exemplo/arquivo.jpg?token=abc&download=',
      expiraEm: '2026-12-03T04:05:00.000Z',
    })
    const aba = { location: { href: '' }, close: vi.fn<() => void>() }
    const abrirAba = vi.spyOn(window, 'open').mockReturnValue(aba as unknown as Window)
    const wrapper = await montar()

    await wrapper.find('[data-abrir-comprovante]').trigger('click')
    await flushPromises()

    expect(abrirAba).toHaveBeenCalledWith('', '_blank')
    expect(pix.urlDoComprovantePix).toHaveBeenCalledWith('cp1', 'cv1', { parceiroId: 'p1' })
    expect(aba.location.href).toBe('https://armazenamento.exemplo/arquivo.jpg?token=abc')
    expect(wrapper.html()).not.toContain('armazenamento.exemplo')
  })

  it('se o link não vem, a aba vazia fecha e a tela avisa', async () => {
    pix.listarComprovantesPix.mockResolvedValue({ itens: [comprovante(1)] })
    pix.urlDoComprovantePix.mockRejectedValue(new Error('rede'))
    const aba = { location: { href: '' }, close: vi.fn<() => void>() }
    vi.spyOn(window, 'open').mockReturnValue(aba as unknown as Window)
    const wrapper = await montar()

    await wrapper.find('[data-abrir-comprovante]').trigger('click')
    await flushPromises()

    expect(aba.close).toHaveBeenCalled()
    expect(wrapper.find('[data-erro-comprovante]').text()).toContain(
      'Não deu para abrir o comprovante.',
    )
  })
})
