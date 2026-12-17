/**
 * O artigo de ajuda (PJ-4QWZV3): cada bloco no componente certo, o texto sempre como texto (um
 * `<b>` colado aparece com as tags), os três tipos de link, o "Isso ajudou?" com o `meuVoto` e o
 * artigo indisponível com a frase da API e a busca. Nenhum `v-html` nesta feature.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { ArtigoDaAjuda as Artigo } from '@/service/parceiro/ajuda-service'

import ArtigoDaAjuda from '../ArtigoDaAjuda.vue'

const ler = vi.hoisted(() => vi.fn<(...args: unknown[]) => Promise<unknown>>())
const votar = vi.hoisted(() => vi.fn<(...args: unknown[]) => Promise<unknown>>())

vi.mock('@/service/parceiro/ajuda-service', async (original) => ({
  ...(await original<typeof import('@/service/parceiro/ajuda-service')>()),
  lerArtigoDaAjuda: ler,
  votarNoArtigoDaAjuda: votar,
}))

i18n.global.locale.value = 'pt'

function artigo(extra: Partial<Artigo> = {}): Artigo {
  return {
    id: 'a1',
    slug: 'como-marcar',
    titulo: 'Como marcar',
    resumo: 'Pela agenda.',
    telas: ['clinica.agenda'],
    atualizadoEm: '2026-12-16T12:00:00.000Z',
    meuVoto: null,
    blocos: [
      { tipo: 'titulo', nivel: 2, trechos: [{ texto: 'Passo a passo' }] },
      { tipo: 'titulo', nivel: 3, trechos: [{ texto: 'Antes' }] },
      {
        tipo: 'paragrafo',
        trechos: [
          { texto: 'Clique em ' },
          { texto: 'Novo horário', negrito: true },
          { texto: ' e ' },
          { texto: 'confirme', italico: true, codigo: true },
          { texto: '<b>oi</b>' },
        ],
      },
      { tipo: 'lista', ordenada: true, itens: [[{ texto: 'um' }], [{ texto: 'dois' }]] },
      { tipo: 'lista', ordenada: false, itens: [[{ texto: 'solto' }]] },
      { tipo: 'destaque', trechos: [{ texto: 'Dica boa' }] },
      { tipo: 'imagem', imagemId: 'i1', alt: 'A agenda', url: 'https://cdn.exemplo/agenda.png' },
      {
        tipo: 'paragrafo',
        trechos: [
          { texto: 'site', link: { tipo: 'externo', url: 'https://petjourney.health' } },
          { texto: 'inseguro', link: { tipo: 'externo', url: 'http://inseguro.exemplo' } },
          { texto: 'pedidos', link: { tipo: 'portal', caminho: '/clinica/pedidos' } },
          { texto: 'outro', link: { tipo: 'ajuda', slug: 'buscar-paciente' } },
        ],
      },
    ],
    ...extra,
  }
}

async function montar() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:qualquer(.*)*', component: { template: '<div />' } }],
  })
  await router.push('/clinica/agenda')
  const wrapper = mount(ArtigoDaAjuda, {
    props: { slug: 'como-marcar', telaDeOrigem: 'clinica.agenda' },
    slots: { busca: '<input class="busca-de-teste" />' },
    global: { plugins: [i18n, PrimeVue, router] },
  })
  await flushPromises()
  return { wrapper, router }
}

beforeEach(() => {
  setActivePinia(createPinia())
  ler.mockReset()
  votar.mockReset()
})

describe('ArtigoDaAjuda', () => {
  it('desenha cada bloco no componente certo', async () => {
    ler.mockResolvedValue(artigo())
    const { wrapper } = await montar()

    expect(wrapper.find('h2.artigo-ajuda__h2').text()).toBe('Passo a passo')
    expect(wrapper.find('h3.artigo-ajuda__h3').text()).toBe('Antes')
    expect(wrapper.find('ol').findAll('li')).toHaveLength(2)
    expect(wrapper.find('ul').findAll('li')).toHaveLength(1)
    expect(wrapper.find('aside.artigo-ajuda__destaque').text()).toContain('Dica boa')
    expect(wrapper.find('aside .ph-lightbulb').exists()).toBe(true)
    const img = wrapper.find('img')
    expect(img.attributes('src')).toBe('https://cdn.exemplo/agenda.png')
    expect(img.attributes('alt')).toBe('A agenda')
    expect(wrapper.find('strong').text()).toBe('Novo horário')
    expect(wrapper.find('strong em code').exists()).toBe(false)
    expect(wrapper.find('em code').text()).toBe('confirme')
  })

  it('o texto é sempre texto: um <b> colado aparece com as tags', async () => {
    ler.mockResolvedValue(artigo())
    const { wrapper } = await montar()

    expect(wrapper.text()).toContain('<b>oi</b>')
    expect(wrapper.find('b').exists()).toBe(false)
  })

  it('os três tipos de link, e o http vira texto comum', async () => {
    ler.mockResolvedValue(artigo())
    const { wrapper } = await montar()

    const externo = wrapper.find('a[href="https://petjourney.health"]')
    expect(externo.attributes('target')).toBe('_blank')
    expect(externo.attributes('rel')).toBe('noopener noreferrer')
    expect(wrapper.find('a[href="http://inseguro.exemplo"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('inseguro')
    expect(wrapper.find('a[href="/clinica/pedidos"]').exists()).toBe(true)

    await wrapper.find('a[href="/ajuda/buscar-paciente"]').trigger('click')
    expect(wrapper.emitted('abrirArtigo')).toEqual([['buscar-paciente']])
  })

  it('o meuVoto marca o botão ao abrir', async () => {
    ler.mockResolvedValue(artigo({ meuVoto: true }))
    const { wrapper } = await montar()

    const [sim, nao] = wrapper.findAll('.artigo-ajuda__botoes button')
    expect(sim!.attributes('aria-pressed')).toBe('true')
    expect(nao!.attributes('aria-pressed')).toBe('false')
  })

  it('votar "não" grava, marca o botão e oferece o suporte com a tela', async () => {
    ler.mockResolvedValue(artigo())
    votar.mockResolvedValue({ util: false })
    const { wrapper, router } = await montar()

    const nao = wrapper.findAll('.artigo-ajuda__botoes button')[1]!
    await nao.trigger('click')
    await flushPromises()

    expect(votar).toHaveBeenCalledWith('como-marcar', false, undefined)
    expect(nao.attributes('aria-pressed')).toBe('true')
    const suporte = wrapper.findAll('button').find((b) => b.text().includes('Falar com o suporte'))!
    await suporte.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/suporte/chamados')
    expect(router.currentRoute.value.query).toEqual({ novo: '1', tela: 'clinica.agenda' })
  })

  it('artigo indisponível: a frase da API e a busca', async () => {
    ler.mockRejectedValue(
      new ApiError('Este artigo não está mais disponível.', 404, 'Not Found', undefined, {
        codigo: 'AJUDA_ARTIGO_INDISPONIVEL',
      }),
    )
    const { wrapper } = await montar()

    expect(wrapper.text()).toContain('Este artigo não está mais disponível.')
    expect(wrapper.find('.busca-de-teste').exists()).toBe(true)
    expect(wrapper.emitted('indisponivel')).toHaveLength(1)
  })

  it('nenhum v-html nesta feature', () => {
    const pasta = join(__dirname, '..')
    const fontes = readdirSync(pasta).filter((nome) => /\.(vue|ts)$/.test(nome))

    const comHtml = fontes.filter((nome) =>
      /v-html|innerHTML/.test(readFileSync(join(pasta, nome), 'utf8')),
    )

    expect(fontes.length).toBeGreaterThan(3)
    expect(comHtml).toEqual([])
  })
})
