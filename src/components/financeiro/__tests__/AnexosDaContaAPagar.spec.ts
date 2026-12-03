/**
 * O boleto e a nota da conta a pagar (PJ-KVI0J5): a lista com o nome, a data e o tamanho; anexar
 * manda o arquivo e o põe na lista; o arquivo de mais de 10 MB nem sobe; a recusa da API aparece
 * com o motivo; "Abrir" pede o link na hora e abre na aba sem o download; "Remover" tira; com 5, o
 * anexar some; sem poder mexer, só a lista.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import FileUpload from 'primevue/fileupload'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { AnexoDaContaAPagar } from '@/service/parceiro/financeiro-a-pagar-service'

import AnexosDaContaAPagar from '../AnexosDaContaAPagar.vue'

type APagar = typeof import('@/service/parceiro/financeiro-a-pagar-service')

const servico = vi.hoisted(() => ({
  anexarNaContaAPagar: vi.fn<APagar['anexarNaContaAPagar']>(),
  urlDoAnexoDaContaAPagar: vi.fn<APagar['urlDoAnexoDaContaAPagar']>(),
  removerAnexoDaContaAPagar: vi.fn<APagar['removerAnexoDaContaAPagar']>(),
}))

vi.mock('@/service/parceiro/financeiro-a-pagar-service', async (importOriginal) => ({
  ...(await importOriginal<APagar>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})

i18n.global.locale.value = 'pt'

function anexo(n: number, extra: Partial<AnexoDaContaAPagar> = {}): AnexoDaContaAPagar {
  return {
    id: `a${n}`,
    nomeArquivo: `boleto-${n}.pdf`,
    mime: 'application/pdf',
    tamanhoBytes: 93_000,
    enviadoEm: '2026-12-03T06:12:00.000Z',
    enviadoPorId: 'u1',
    ...extra,
  }
}

const montados: VueWrapper[] = []

async function montar(anexos: AnexoDaContaAPagar[] = [], podeMexer = true) {
  const wrapper = mount(AnexosDaContaAPagar, {
    props: { contaId: 'c1', anexos, podeMexer },
    global: { plugins: [i18n, PrimeVue, ToastService] },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

async function escolher(wrapper: VueWrapper, arquivo: File) {
  wrapper.findComponent(FileUpload).vm.$emit('uploader', { files: [arquivo] })
  await flushPromises()
}

beforeEach(() => {
  for (const f of Object.values(servico)) f.mockReset()
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
  vi.restoreAllMocks()
})

describe('Boleto e nota', () => {
  it('lista com o nome, a data e o tamanho; o vazio explica', async () => {
    expect((await montar()).text()).toContain('Nenhum arquivo ainda')

    const wrapper = await montar([anexo(1, { mime: 'image/png', nomeArquivo: 'nota.png' })])
    const item = wrapper.find('[data-anexo="nota.png"]')
    expect(item.text()).toContain('91 KB')
    expect(item.find('.ph-image').exists()).toBe(true)
  })

  it('anexar manda o arquivo e o põe na lista', async () => {
    servico.anexarNaContaAPagar.mockResolvedValue(anexo(1))
    const wrapper = await montar()
    const arquivo = new File(['%PDF-1.4'], 'boleto-1.pdf', { type: 'application/pdf' })

    await escolher(wrapper, arquivo)

    expect(servico.anexarNaContaAPagar).toHaveBeenCalledWith('c1', arquivo, { parceiroId: 'p1' })
    expect(wrapper.find('[data-anexo="boleto-1.pdf"]').exists()).toBe(true)
    expect(wrapper.emitted('mudou')?.[0]?.[0]).toHaveLength(1)
  })

  it('mais de 10 MB nem sobe', async () => {
    const wrapper = await montar()
    const grande = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'grande.pdf', {
      type: 'application/pdf',
    })

    await escolher(wrapper, grande)

    expect(servico.anexarNaContaAPagar).not.toHaveBeenCalled()
    expect(wrapper.find('[data-erro-anexo]').text()).toContain('grande.pdf passa de 10 MB.')
  })

  it('a recusa da API aparece com o motivo', async () => {
    servico.anexarNaContaAPagar.mockRejectedValue(
      new ApiError('O arquivo não foi aceito.', 400, undefined, 'TIPO', {
        codigo: 'ANEXO_FINANCEIRO_INVALIDO',
      }),
    )
    const wrapper = await montar()

    await escolher(wrapper, new File(['MZ'], 'nota.pdf', { type: 'application/pdf' }))

    const erro = wrapper.find('[data-erro-anexo]').text()
    expect(erro).toContain('O arquivo não foi aceito.')
    expect(erro).toContain('o nome do arquivo não basta')
  })

  it('a imagem grande demais pede outra resolução', async () => {
    servico.anexarNaContaAPagar.mockRejectedValue(
      new ApiError('Esta imagem é grande demais para enviar.', 422, undefined, undefined, {
        codigo: 'IMAGEM_GRANDE_DEMAIS',
      }),
    )
    const wrapper = await montar()

    await escolher(wrapper, new File(['png'], 'foto.png', { type: 'image/png' }))

    expect(wrapper.find('[data-motivo]').text()).toContain('reduza a resolução')
  })

  it('"Abrir" pede o link na hora e abre na aba, sem o download', async () => {
    servico.urlDoAnexoDaContaAPagar.mockResolvedValue({
      url: 'https://armazenamento.exemplo/boleto.pdf?token=abc&download=',
      expiraEmSegundos: 900,
    })
    const aba = { location: { href: '' }, close: vi.fn<() => void>() }
    vi.spyOn(window, 'open').mockReturnValue(aba as unknown as Window)
    const wrapper = await montar([anexo(1)])

    await wrapper.find('[data-abrir-anexo]').trigger('click')
    await flushPromises()

    expect(servico.urlDoAnexoDaContaAPagar).toHaveBeenCalledWith('c1', 'a1', { parceiroId: 'p1' })
    expect(aba.location.href).toBe('https://armazenamento.exemplo/boleto.pdf?token=abc')
  })

  it('"Remover" tira da lista', async () => {
    servico.removerAnexoDaContaAPagar.mockResolvedValue()
    const wrapper = await montar([anexo(1), anexo(2)])

    await wrapper.find('[data-anexo="boleto-1.pdf"] [data-remover-anexo]').trigger('click')
    await flushPromises()

    expect(servico.removerAnexoDaContaAPagar).toHaveBeenCalledWith('c1', 'a1', { parceiroId: 'p1' })
    expect(wrapper.findAll('[data-anexo]')).toHaveLength(1)
  })

  it('com 5, o anexar some e a tela diz por quê', async () => {
    const wrapper = await montar([1, 2, 3, 4, 5].map((n) => anexo(n)))

    expect(wrapper.findComponent(FileUpload).exists()).toBe(false)
    expect(wrapper.find('[data-limite]').text()).toContain('já tem os 5 arquivos')
  })

  it('sem poder mexer (conta cancelada ou sem financeiro.gerir), só a lista', async () => {
    const wrapper = await montar([anexo(1)], false)

    expect(wrapper.findComponent(FileUpload).exists()).toBe(false)
    expect(wrapper.find('[data-remover-anexo]').exists()).toBe(false)
    expect(wrapper.find('[data-abrir-anexo]').exists()).toBe(true)
  })
})
