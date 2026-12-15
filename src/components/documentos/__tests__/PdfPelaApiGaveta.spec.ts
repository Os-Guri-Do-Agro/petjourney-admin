/**
 * O visualizador do PDF lido pela API (ttl-nao-e-teto, PJ-V7KGUO): um pedido por abertura, o PDF
 * num iframe com object URL (nunca por link), o endereço revogado ao fechar e, no 429 `OCUPADO`, a
 * frase da API com "Tentar de novo", sem repetir sozinho.
 */

import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'

import PdfPelaApiGaveta from '../PdfPelaApiGaveta.vue'

i18n.global.locale.value = 'pt'

let wrapper: VueWrapper | null = null
let contador = 0
const criar = vi.fn<(conteudo: Blob) => string>(() => `blob:pdf-${++contador}`)
const revogar = vi.fn<(endereco: string) => void>()

function pdf() {
  return new Blob(['%PDF-1.4'], { type: 'application/pdf' })
}

function abrir(baixar: () => Promise<Blob>, visible = true) {
  wrapper = mount(PdfPelaApiGaveta, {
    props: {
      visible,
      titulo: 'Atestado de saúde',
      selo: 'Anulado',
      quando: 'em 12 de dezembro de 2026',
      motivo: 'Emitido no paciente errado.',
      baixar,
      'onUpdate:visible': (v: boolean) => wrapper?.setProps({ visible: v }),
    },
    global: {
      plugins: [i18n, PrimeVue],
      stubs: {
        CadastroGaveta: {
          props: ['visible'],
          emits: ['fechou'],
          template: '<div v-if="visible"><slot /><slot name="pe" /></div>',
        },
      },
    },
  })
  return wrapper
}

function botao(w: VueWrapper, texto: string) {
  return w.findAll('button').find((b) => b.text().includes(texto))
}

beforeEach(() => {
  contador = 0
  criar.mockClear()
  revogar.mockClear()
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: criar, revokeObjectURL: revogar }))
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  vi.useRealTimers()
})

describe('PdfPelaApiGaveta', () => {
  it('abre o PDF num iframe pelo object URL, com o selo e o motivo, sem link', async () => {
    const baixar = vi.fn<() => Promise<Blob>>(async () => pdf())
    const w = abrir(baixar)
    await flushPromises()

    expect(baixar).toHaveBeenCalledTimes(1)
    expect(w.find('iframe').attributes('src')).toBe('blob:pdf-1#navpanes=0&view=FitH')
    expect(w.text()).toContain('Anulado')
    expect(w.text()).toContain('em 12 de dezembro de 2026')
    expect(w.text()).toContain('Motivo: Emitido no paciente errado.')
    expect(w.find('a[href]').exists()).toBe(false)
  })

  it('fechada, não pede nada; abrir pede uma vez', async () => {
    const baixar = vi.fn<() => Promise<Blob>>(async () => pdf())
    const w = abrir(baixar, false)
    await flushPromises()
    expect(baixar).not.toHaveBeenCalled()

    await w.setProps({ visible: true })
    await flushPromises()
    expect(baixar).toHaveBeenCalledTimes(1)
  })

  it('revoga o object URL ao fechar', async () => {
    const w = abrir(vi.fn<() => Promise<Blob>>(async () => pdf()))
    await flushPromises()

    await botao(w, 'Fechar')!.trigger('click')
    await flushPromises()

    expect(revogar).toHaveBeenCalledWith('blob:pdf-1')
  })

  it('a resposta que chega depois de fechar não cria endereço', async () => {
    let entregar: (b: Blob) => void = () => {}
    const w = abrir(() => new Promise<Blob>((r) => (entregar = r)))
    await flushPromises()

    await w.setProps({ visible: false })
    entregar(pdf())
    await flushPromises()

    expect(criar).not.toHaveBeenCalled()
  })

  it('429 OCUPADO: a frase da API e "Tentar de novo", sem repetir sozinho', async () => {
    vi.useFakeTimers()
    const baixar = vi
      .fn<() => Promise<Blob>>()
      .mockRejectedValueOnce(
        new ApiError('O servidor está abrindo muitos PDFs.', 429, 'Too Many Requests', 'OCUPADO', {
          codigo: 'PDF_LEITURA_TAXA_EXCEDIDA',
        }),
      )
      .mockResolvedValueOnce(pdf())
    const w = abrir(baixar)
    await flushPromises()

    expect(w.find('[role="alert"]').text()).toContain('O servidor está abrindo muitos PDFs.')
    vi.advanceTimersByTime(60_000)
    await flushPromises()
    expect(baixar).toHaveBeenCalledTimes(1)

    await botao(w, 'Tentar de novo')!.trigger('click')
    await flushPromises()
    expect(baixar).toHaveBeenCalledTimes(2)
    expect(w.find('iframe').exists()).toBe(true)
  })

  it('429 POR_HORA: a frase da API, sem o botão', async () => {
    const w = abrir(
      vi.fn<() => Promise<Blob>>(async () => {
        throw new ApiError('Você abriu 60 PDFs nesta hora.', 429, 'Too Many Requests', 'POR_HORA', {
          codigo: 'PDF_LEITURA_TAXA_EXCEDIDA',
        })
      }),
    )
    await flushPromises()

    expect(w.find('[role="alert"]').text()).toContain('Você abriu 60 PDFs nesta hora.')
    expect(botao(w, 'Tentar de novo')).toBeUndefined()
  })

  it('trocar de documento com a gaveta aberta pede o outro e revoga o de antes', async () => {
    const w = abrir(vi.fn<() => Promise<Blob>>(async () => pdf()))
    await flushPromises()

    const outro = vi.fn<() => Promise<Blob>>(async () => pdf())
    await w.setProps({ baixar: outro })
    await flushPromises()

    expect(outro).toHaveBeenCalledTimes(1)
    expect(revogar).toHaveBeenCalledWith('blob:pdf-1')
    expect(w.find('iframe').attributes('src')).toBe('blob:pdf-2#navpanes=0&view=FitH')
  })
})
