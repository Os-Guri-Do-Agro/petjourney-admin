/**
 * O laudo anexado ao atendimento com os tetos de hoje (guia de upload de imagem, 01/12): a foto
 * JPEG até 30 MB; PDF, PNG e WebP até 20 MB; o envio inteiro até 40 MB, conferidos antes de mandar
 * (PJ-V8KZN0). A imagem que a API não consegue abrir (422 `IMAGEM_GRANDE_DEMAIS`) mostra a frase da
 * API no campo dos arquivos, sem limpar o exame nem a lista (PJ-0KQGJK).
 */

import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import FileUpload from 'primevue/fileupload'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'

import LaudosDoAtendimento from '../LaudosDoAtendimento.vue'

type Servico = typeof import('@/service/parceiro/documentos-service')

const servico = vi.hoisted(() => ({
  listarLaudos: vi.fn<Servico['listarLaudos']>(),
  anexarLaudos: vi.fn<Servico['anexarLaudos']>(),
}))
const toast = vi.hoisted(() => ({ add: vi.fn() }))

vi.mock('@/service/parceiro/documentos-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    store: { modulo: () => ({ podeEscrever: true }), temPermissao: () => true },
    parceiroQuery: () => ({ parceiroId: 'p1' }),
  }),
}))
vi.mock('primevue/usetoast', () => ({ useToast: () => toast }))

i18n.global.locale.value = 'pt'

const MB = 1024 * 1024

function arquivo(nome: string, tipo: string, bytes: number): File {
  const f = new File([], nome, { type: tipo })
  Object.defineProperty(f, 'size', { value: bytes })
  return f
}

let wrapper: VueWrapper | null = null

async function abrirOAnexo() {
  wrapper = mount(LaudosDoAtendimento, {
    props: { atendimentoId: 'at1', anulado: false },
    global: {
      plugins: [i18n, PrimeVue],
      stubs: {
        CadastroGaveta: {
          props: ['visible'],
          template: '<div v-if="visible"><slot /><slot name="pe" /></div>',
        },
      },
    },
  })
  await flushPromises()
  const botao = wrapper.findAll('button').find((b) => b.text().includes('Anexar laudo'))!
  await botao.trigger('click')
  await flushPromises()
  return wrapper
}

async function escolher(w: VueWrapper, ...arquivos: File[]) {
  w.findComponent(FileUpload).vm.$emit('uploader', { files: arquivos })
  await flushPromises()
}

/** Os nomes da lista do que vai no envio. */
function escolhidos(w: VueWrapper) {
  return w.findAll('.lc__arquivos li').map((li) => li.text())
}

beforeEach(() => {
  servico.listarLaudos.mockResolvedValue({ itens: [] } as unknown as Awaited<
    ReturnType<Servico['listarLaudos']>
  >)
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  vi.clearAllMocks()
})

describe('LaudosDoAtendimento: os tetos do anexo (PJ-V8KZN0)', () => {
  it('a dica diz os tetos novos', async () => {
    const w = await abrirOAnexo()

    expect(w.text()).toContain('foto JPEG até 30 MB')
    expect(w.text()).toContain('40 MB somados')
  })

  it('a foto JPEG de 25 MB entra na lista', async () => {
    const w = await abrirOAnexo()

    await escolher(w, arquivo('hemograma.jpg', 'image/jpeg', 25 * MB))

    expect(escolhidos(w)).toEqual(['hemograma.jpg'])
    expect(w.find('.eg__invalido').exists()).toBe(false)
  })

  it('a foto JPEG acima de 30 MB fica de fora, com o teto novo', async () => {
    const w = await abrirOAnexo()

    await escolher(w, arquivo('grande.jpg', 'image/jpeg', 31 * MB))

    expect(escolhidos(w)).toEqual([])
    expect(w.text()).toContain('grande.jpg passa de 30 MB.')
  })

  it('o PNG e o PDF seguem com 20 MB', async () => {
    const w = await abrirOAnexo()

    await escolher(
      w,
      arquivo('raio-x.png', 'image/png', 21 * MB),
      arquivo('laudo.pdf', 'application/pdf', 21 * MB),
    )

    expect(escolhidos(w)).toEqual([])
    expect(w.text()).toContain('raio-x.png passa de 20 MB.')
    expect(w.text()).toContain('a foto em JPEG, que vai até 30 MB')
    expect(w.text()).toContain('laudo.pdf passa de 20 MB. Escolha um arquivo menor.')
  })

  it('dois laudos de 25 MB: o segundo fica de fora pelo teto do envio', async () => {
    const w = await abrirOAnexo()

    await escolher(
      w,
      arquivo('primeiro.jpg', 'image/jpeg', 25 * MB),
      arquivo('segundo.jpg', 'image/jpeg', 25 * MB),
    )

    expect(escolhidos(w)).toEqual(['primeiro.jpg'])
    expect(w.text()).toContain('segundo.jpg ficou de fora: o envio vai até 40 MB somados.')
  })

  it('o teto do envio vale também para o que entra depois', async () => {
    const w = await abrirOAnexo()

    await escolher(w, arquivo('primeiro.pdf', 'application/pdf', 20 * MB))
    await escolher(w, arquivo('segundo.pdf', 'application/pdf', 20 * MB))
    await escolher(w, arquivo('terceiro.pdf', 'application/pdf', 1 * MB))

    expect(escolhidos(w)).toEqual(['primeiro.pdf', 'segundo.pdf'])
    expect(w.text()).toContain('terceiro.pdf ficou de fora')
  })
})

describe('LaudosDoAtendimento: a imagem grande demais (PJ-0KQGJK)', () => {
  it('a frase da API fica no campo dos arquivos; o exame e a lista ficam', async () => {
    const mensagem =
      'Esta imagem é grande demais para enviar. Use uma foto com resolução menor ou em JPEG.'
    servico.anexarLaudos.mockRejectedValueOnce(
      new ApiError(mensagem, 422, 'Unprocessable Entity', undefined, {
        codigo: 'IMAGEM_GRANDE_DEMAIS',
        detalhes: { formato: 'png' },
      }),
    )
    const w = await abrirOAnexo()

    await escolher(
      w,
      arquivo('raio-x.png', 'image/png', 2 * MB),
      arquivo('laudo.pdf', 'application/pdf', 1 * MB),
    )
    await w.find('#laudo-exame').setValue('Raio-x de tórax')
    await w.find('form#anexar-laudo').trigger('submit')
    await flushPromises()

    expect(w.find('.eg__invalido').text()).toBe(mensagem)
    expect(escolhidos(w)).toEqual(['raio-x.png', 'laudo.pdf'])
    expect((w.find('#laudo-exame').element as HTMLInputElement).value).toBe('Raio-x de tórax')
    expect(w.find('.eg__erro').exists()).toBe(false)
  })
})
