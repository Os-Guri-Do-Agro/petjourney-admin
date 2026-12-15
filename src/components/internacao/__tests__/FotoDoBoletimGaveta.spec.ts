/**
 * A foto do boletim da internação com o teto de hoje (guia de upload de imagem, 01/12): JPEG, PNG
 * e WebP até 30 MB, conferido na escolha (PJ-EOUNUT).
 */

import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import FileUpload from 'primevue/fileupload'
import { afterEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import type { Boletim } from '@/service/parceiro/boletins-da-internacao-service'

import FotoDoBoletimGaveta from '../FotoDoBoletimGaveta.vue'

type Servico = typeof import('@/service/parceiro/boletins-da-internacao-service')

const servico = vi.hoisted(() => ({
  enviarFotoDoBoletim: vi.fn<Servico['enviarFotoDoBoletim']>(),
  lerFotoDoBoletim: vi.fn<Servico['lerFotoDoBoletim']>(),
  tirarFotoDoBoletim: vi.fn<Servico['tirarFotoDoBoletim']>(),
}))

vi.mock('@/service/parceiro/boletins-da-internacao-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))

i18n.global.locale.value = 'pt'

const MB = 1024 * 1024
const BOLETIM = { id: 'b1', temFoto: false, fotoLegenda: null } as unknown as Boletim

function arquivo(nome: string, tipo: string, bytes: number): File {
  const f = new File([], nome, { type: tipo })
  Object.defineProperty(f, 'size', { value: bytes })
  return f
}

let wrapper: VueWrapper | null = null

async function montar() {
  wrapper = mount(FotoDoBoletimGaveta, {
    props: { boletim: BOLETIM, visible: false },
    global: {
      plugins: [i18n, PrimeVue],
      stubs: { CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' } },
    },
  })
  /* A gaveta zera o formulário ao abrir. */
  await wrapper.setProps({ visible: true })
  await flushPromises()
  return wrapper
}

async function escolher(w: VueWrapper, f: File) {
  w.findComponent(FileUpload).vm.$emit('uploader', { files: [f] })
  await flushPromises()
}

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  vi.clearAllMocks()
})

describe('FotoDoBoletimGaveta: o teto de 30 MB (PJ-EOUNUT)', () => {
  it('a dica diz o teto novo', async () => {
    const w = await montar()

    expect(w.text()).toContain('JPG, PNG ou WEBP, até 30 MB.')
  })

  it('a foto JPEG de 25 MB fica escolhida e vai para a API', async () => {
    servico.enviarFotoDoBoletim.mockResolvedValueOnce(BOLETIM)
    const w = await montar()

    await escolher(w, arquivo('boletim.jpg', 'image/jpeg', 25 * MB))
    await w.find('form#foto-boletim').trigger('submit')
    await flushPromises()

    expect(w.text()).not.toContain('passa de 30 MB')
    expect(servico.enviarFotoDoBoletim).toHaveBeenCalledOnce()
  })

  it('a foto acima de 30 MB não fica escolhida e o campo diz o teto', async () => {
    const w = await montar()

    await escolher(w, arquivo('boletim.png', 'image/png', 31 * MB))
    await w.find('form#foto-boletim').trigger('submit')
    await flushPromises()

    expect(w.text()).toContain('A foto passa de 30 MB. Escolha uma menor.')
    expect(servico.enviarFotoDoBoletim).not.toHaveBeenCalled()
  })
})
