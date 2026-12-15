/**
 * A foto do diário que a API não consegue abrir (422 `IMAGEM_GRANDE_DEMAIS`, guia de upload de
 * imagem, 01/12): o texto já foi gravado; a frase da API vai para o campo do anexo, e salvar de
 * novo com outra foto manda só a foto (PJ-0KQGJK).
 */

import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import FileUpload from 'primevue/fileupload'
import { afterEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { RegistroDoDiario } from '@/service/parceiro/hotel-ocorrencias-service'

import DiarioGaveta from '../DiarioGaveta.vue'

type Servico = typeof import('@/service/parceiro/hotel-ocorrencias-service')

const servico = vi.hoisted(() => ({
  escreverNoDiario: vi.fn<Servico['escreverNoDiario']>(),
  enviarFotoDoDiario: vi.fn<Servico['enviarFotoDoDiario']>(),
}))

vi.mock('@/service/parceiro/hotel-ocorrencias-service', async (importOriginal) => ({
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

describe('DiarioGaveta: a imagem grande demais (PJ-0KQGJK)', () => {
  it('o texto fica gravado, a frase vai para o anexo, e a foto nova vai sozinha', async () => {
    servico.escreverNoDiario.mockResolvedValueOnce({ id: 'reg1' } as RegistroDoDiario)
    servico.enviarFotoDoDiario
      .mockRejectedValueOnce(
        new ApiError(MENSAGEM, 422, 'Unprocessable Entity', undefined, {
          codigo: 'IMAGEM_GRANDE_DEMAIS',
          detalhes: { formato: 'png' },
        }),
      )
      .mockResolvedValueOnce(undefined as never)
    wrapper = mount(DiarioGaveta, {
      props: { hospedagemId: 'h1', visible: false },
      global: {
        plugins: [i18n, PrimeVue],
        stubs: { CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' } },
      },
    })
    await wrapper.setProps({ visible: true })

    await wrapper.find('#dg-texto').setValue('Comeu tudo e dormiu cedo.')
    wrapper
      .findComponent(FileUpload)
      .vm.$emit('select', { files: [new File(['png'], 'pesado.png', { type: 'image/png' })] })
    await flushPromises()
    await wrapper.find('form#diario-hotel').trigger('submit')
    await flushPromises()

    const campo = wrapper
      .findAll('section.eg__secao')
      .find((secao) => secao.findComponent(FileUpload).exists())!
    expect(campo.find('.eg__invalido').text()).toBe(MENSAGEM)
    expect(wrapper.find('.eg__erro').text()).toContain('O texto foi gravado.')
    expect(wrapper.emitted('escrito')?.[0]).toEqual([false])

    wrapper
      .findComponent(FileUpload)
      .vm.$emit('select', { files: [new File(['jpg'], 'leve.jpg', { type: 'image/jpeg' })] })
    await flushPromises()
    await wrapper.find('form#diario-hotel').trigger('submit')
    await flushPromises()

    /* O texto não vai de novo: só a foto, no registro que já existe. */
    expect(servico.escreverNoDiario).toHaveBeenCalledOnce()
    expect(servico.enviarFotoDoDiario).toHaveBeenCalledTimes(2)
    expect(servico.enviarFotoDoDiario.mock.calls[1]?.[1]).toBe('reg1')
    const escritos = wrapper.emitted('escrito') ?? []
    expect(escritos[escritos.length - 1]).toEqual([true])
  })
})
