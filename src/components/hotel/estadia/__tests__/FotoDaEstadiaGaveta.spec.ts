/**
 * A foto da estadia que a API não consegue abrir (422 `IMAGEM_GRANDE_DEMAIS`, guia de upload de
 * imagem, 01/12): a frase da API vai para o campo do arquivo, e o momento e a legenda ficam
 * (PJ-0KQGJK).
 */

import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import FileUpload from 'primevue/fileupload'
import { afterEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'

import FotoDaEstadiaGaveta from '../FotoDaEstadiaGaveta.vue'

type Servico = typeof import('@/service/parceiro/hotel-estadia-service')

const servico = vi.hoisted(() => ({ enviarFoto: vi.fn<Servico['enviarFoto']>() }))

vi.mock('@/service/parceiro/hotel-estadia-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))

i18n.global.locale.value = 'pt'

const MENSAGEM =
  'Esta imagem é grande demais para enviar. Use uma foto com resolução menor ou em JPEG.'

let wrapper: VueWrapper | null = null

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  vi.clearAllMocks()
})

describe('FotoDaEstadiaGaveta: a imagem grande demais (PJ-0KQGJK)', () => {
  it('a frase da API fica no campo do arquivo e a legenda continua preenchida', async () => {
    servico.enviarFoto.mockRejectedValueOnce(
      new ApiError(MENSAGEM, 422, 'Unprocessable Entity', undefined, {
        codigo: 'IMAGEM_GRANDE_DEMAIS',
        detalhes: { formato: 'png' },
      }),
    )
    wrapper = mount(FotoDaEstadiaGaveta, {
      props: { hospedagemId: 'h1', visible: false },
      global: {
        plugins: [i18n, PrimeVue],
        stubs: { CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' } },
      },
    })
    await wrapper.setProps({ visible: true })

    wrapper
      .findComponent(FileUpload)
      .vm.$emit('select', { files: [new File(['png'], 'pesado.png', { type: 'image/png' })] })
    await wrapper.find('#fo-legenda').setValue('Brincando no pátio')
    await wrapper.find('form#foto-da-estadia').trigger('submit')
    await flushPromises()

    const campo = wrapper
      .findAll('section.eg__secao')
      .find((secao) => secao.findComponent(FileUpload).exists())!
    expect(campo.find('.eg__invalido').text()).toBe(MENSAGEM)
    expect((wrapper.find('#fo-legenda').element as HTMLInputElement).value).toBe(
      'Brincando no pátio',
    )
    /* Nada no pé do formulário: a frase é do arquivo. */
    expect(wrapper.find('.eg__erro').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('inesperado')
  })
})
