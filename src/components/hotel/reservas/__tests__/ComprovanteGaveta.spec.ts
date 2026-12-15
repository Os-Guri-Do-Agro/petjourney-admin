/**
 * O documento do comprovante que a API não consegue abrir (422 `IMAGEM_GRANDE_DEMAIS`, guia de
 * upload de imagem, 01/12): a frase da API vai para o campo do arquivo, e a data, a referência e a
 * observação ficam (PJ-0KQGJK).
 */

import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import DatePicker from 'primevue/datepicker'
import FileUpload from 'primevue/fileupload'
import { afterEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { ItemDaAdmissao } from '@/service/parceiro/hotel-reservas-service'

import ComprovanteGaveta from '../ComprovanteGaveta.vue'

type Servico = typeof import('@/service/parceiro/hotel-reservas-service')

const servico = vi.hoisted(() => ({
  registrarComprovante: vi.fn<Servico['registrarComprovante']>(),
  registrarComprovanteComDocumento: vi.fn<Servico['registrarComprovanteComDocumento']>(),
}))

vi.mock('@/service/parceiro/hotel-reservas-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))

i18n.global.locale.value = 'pt'

const MENSAGEM =
  'Esta imagem é grande demais para enviar. Use uma foto com resolução menor ou em JPEG.'
const ITEM = { kind: 'VACINA_V10', bloqueia: true } as unknown as ItemDaAdmissao

let wrapper: VueWrapper | null = null

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  vi.clearAllMocks()
})

describe('ComprovanteGaveta: a imagem grande demais (PJ-0KQGJK)', () => {
  it('a frase da API fica no campo do arquivo; a data e a referência ficam', async () => {
    servico.registrarComprovanteComDocumento.mockRejectedValueOnce(
      new ApiError(MENSAGEM, 422, 'Unprocessable Entity', undefined, {
        codigo: 'IMAGEM_GRANDE_DEMAIS',
        detalhes: { formato: 'png' },
      }),
    )
    wrapper = mount(ComprovanteGaveta, {
      props: { reservaId: 'r1', pacienteId: 'pa1', animal: 'Bolota', item: ITEM, visible: false },
      global: {
        plugins: [i18n, PrimeVue],
        stubs: { CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' } },
      },
    })
    await wrapper.setProps({ visible: true })

    wrapper.findComponent(DatePicker).vm.$emit('update:modelValue', new Date(2026, 11, 10))
    wrapper
      .findComponent(FileUpload)
      .vm.$emit('select', { files: [new File(['png'], 'carteira.png', { type: 'image/png' })] })
    await wrapper.find('#cp-ref').setValue('Lote 4471')
    await wrapper.find('form#comprovante-da-reserva').trigger('submit')
    await flushPromises()

    const campo = wrapper
      .findAll('section.eg__secao')
      .find((secao) => secao.findComponent(FileUpload).exists())!
    expect(campo.find('.eg__invalido').text()).toBe(MENSAGEM)
    expect((wrapper.find('#cp-ref').element as HTMLInputElement).value).toBe('Lote 4471')
    expect(wrapper.find('.eg__erro').exists()).toBe(false)
    expect(servico.registrarComprovanteComDocumento).toHaveBeenCalledOnce()
  })
})
