/**
 * A lista de chamados (PJ-B9Z9TK e PJ-8ZNMEC): sem `suporte.gerir` não há "Toda a clínica"; com ela,
 * o filtro lê os da clínica e, se a API recusar (403 `SEM_PERMISSAO`), some e volta aos meus; o
 * status vai como filtro; cada linha abre a conversa; `?novo=1&tela=` abre o formulário e sai da URL.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { ResumoDoChamado } from '@/service/parceiro/suporte-service'

import ChamadosDeSuporte from '../ChamadosDeSuporte.vue'

type Servico = typeof import('@/service/parceiro/suporte-service')

const servico = vi.hoisted(() => ({ listarChamados: vi.fn<Servico['listarChamados']>() }))
const loja = vi.hoisted(() => ({ gerir: false }))

vi.mock('@/service/parceiro/suporte-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/stores/parceiro', () => ({
  useParceiroStore: () => ({
    parceiroId: 'p1',
    statusAuditoria: 'APROVADO',
    temPermissao: (chave: string) => chave === 'suporte.gerir' && loja.gerir,
  }),
}))

i18n.global.locale.value = 'pt'

function item(extra: Partial<ResumoDoChamado> = {}): ResumoDoChamado {
  return {
    id: 'ch1',
    protocolo: 'SUP-2026-000123',
    categoria: 'DUVIDA',
    assunto: 'Como bloquear a agenda?',
    status: 'AGUARDANDO_CLINICA',
    tela: null,
    criadoEm: '2026-12-16T13:00:00.000Z',
    ultimaMensagemEm: '2026-12-16T14:00:00.000Z',
    ultimaMensagemLado: 'SUPORTE',
    autorNome: 'Paulo',
    souAutor: false,
    ...extra,
  }
}

const lista = (itens: ResumoDoChamado[]) => ({ data: itens, meta: { total: itens.length } })

const UiPaginaStub = {
  template: '<div><slot name="acoes" /><slot /><slot name="sempre" /></div>',
}
const GavetaStub = {
  props: ['visible', 'tela'],
  template: '<div class="gaveta-stub" :data-visivel="String(visible)" :data-tela="tela" />',
}

const montados: VueWrapper[] = []

async function montar(caminho = '/suporte/chamados') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:qualquer(.*)*', component: { template: '<div />' } }],
  })
  await router.push(caminho)
  await router.isReady()
  const wrapper = mount(ChamadosDeSuporte, {
    global: {
      plugins: [i18n, PrimeVue, ToastService, router],
      stubs: { UiPagina: UiPaginaStub, NovoChamadoGaveta: GavetaStub },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return { wrapper, router }
}

beforeEach(() => {
  servico.listarChamados.mockReset()
  loja.gerir = false
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
})

describe('ChamadosDeSuporte', () => {
  it('sem suporte.gerir: só os meus, sem "Toda a clínica"; a linha abre a conversa', async () => {
    servico.listarChamados.mockResolvedValue(lista([item({ souAutor: true })]))
    const { wrapper } = await montar()

    expect(wrapper.findComponent(SelectButton).exists()).toBe(false)
    expect(servico.listarChamados.mock.calls[0]![0]).toEqual({
      escopo: undefined,
      status: null,
      limit: 50,
    })
    expect(wrapper.find('a.cds__linha').attributes('href')).toBe('/suporte/chamados/ch1')
    expect(wrapper.find('.ui-selo--atencao').text()).toBe('O suporte espera a sua resposta')
  })

  it('com suporte.gerir: "Toda a clínica" lê os da clínica e mostra quem abriu', async () => {
    loja.gerir = true
    servico.listarChamados.mockResolvedValue(lista([item()]))
    const { wrapper } = await montar()

    wrapper.findComponent(SelectButton).vm.$emit('update:modelValue', 'clinica')
    await flushPromises()

    expect(servico.listarChamados.mock.calls[1]![0]).toMatchObject({ escopo: 'clinica' })
    expect(wrapper.find('.ui-linha__meta').text()).toContain('Paulo')
  })

  it('403 SEM_PERMISSAO: o filtro some e a lista volta aos meus', async () => {
    loja.gerir = true
    servico.listarChamados
      .mockResolvedValueOnce(lista([]))
      .mockRejectedValueOnce(
        new ApiError('Sem permissão.', 403, undefined, undefined, { codigo: 'SEM_PERMISSAO' }),
      )
      .mockResolvedValueOnce(lista([item({ souAutor: true })]))
    const { wrapper } = await montar()

    wrapper.findComponent(SelectButton).vm.$emit('update:modelValue', 'clinica')
    await flushPromises()

    expect(servico.listarChamados).toHaveBeenCalledTimes(3)
    expect(servico.listarChamados.mock.calls[2]![0]).toMatchObject({ escopo: undefined })
    expect(wrapper.findComponent(SelectButton).exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Sem permissão.')
  })

  it('o status vai como filtro, e o vazio do filtro é outro', async () => {
    servico.listarChamados.mockResolvedValueOnce(lista([item()])).mockResolvedValue(lista([]))
    const { wrapper } = await montar()

    wrapper.findComponent(Select).vm.$emit('update:modelValue', 'EM_ANDAMENTO')
    await flushPromises()

    expect(servico.listarChamados.mock.calls[1]![0]).toMatchObject({ status: 'EM_ANDAMENTO' })
    expect(wrapper.text()).toContain('Nenhum chamado neste filtro')
  })

  it('?novo=1&tela= abre o formulário com a tela e tira o pedido da URL', async () => {
    servico.listarChamados.mockResolvedValue(lista([]))
    const { wrapper, router } = await montar('/suporte/chamados?novo=1&tela=clinica.agenda')

    const gaveta = wrapper.find('.gaveta-stub')
    expect(gaveta.attributes('data-visivel')).toBe('true')
    expect(gaveta.attributes('data-tela')).toBe('clinica.agenda')
    expect(router.currentRoute.value.fullPath).toBe('/suporte/chamados')
  })
})
