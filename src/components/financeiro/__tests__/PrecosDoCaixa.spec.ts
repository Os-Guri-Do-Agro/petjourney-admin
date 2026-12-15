/**
 * Caixa › Preços (PJ-XDDWZM): a recepção vê a tabela sem custo e sem editar; quem gere preços vê o
 * custo, cria e edita; os serviços do hotel ficam só para leitura; "Carregar mais" pede a página
 * seguinte; o código repetido marca o campo do código, com a frase da API.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { ItemDePreco, PaginaDePrecos } from '@/service/parceiro/financeiro-service'

import PrecoGaveta from '../PrecoGaveta.vue'
import PrecosDoCaixa from '../PrecosDoCaixa.vue'

type Servico = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({
  listarPrecos: vi.fn<Servico['listarPrecos']>(),
  criarItemDePreco: vi.fn<Servico['criarItemDePreco']>(),
  editarItemDePreco: vi.fn<Servico['editarItemDePreco']>(),
}))

const permissoes = vi.hoisted(() => ({ lista: new Set<string>() }))

vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    parceiroQuery: () => ({ parceiroId: 'p1' }),
    store: { temPermissao: (p: string) => permissoes.lista.has(p) },
  }),
}))

i18n.global.locale.value = 'pt'

function item(extra: Partial<ItemDePreco> = {}): ItemDePreco {
  return {
    id: 'i1',
    tipo: 'SERVICO',
    nome: 'Consulta clínica',
    codigo: 'CONS',
    unidade: 'UN',
    precoCentavos: 15000,
    precoLivre: false,
    categoriaId: null,
    codigoServicoFiscal: null,
    itemListaServico: null,
    ncm: null,
    ativo: true,
    ...extra,
  }
}

function pagina(itens: ItemDePreco[], extra: Partial<PaginaDePrecos> = {}): PaginaDePrecos {
  return { itens, temMais: false, doHotel: [], ...extra }
}

const UiPaginaFalsa = {
  props: ['carregando', 'erro', 'resumo'],
  template: '<div><slot name="acoes" /><slot /></div>',
}

const montados: VueWrapper[] = []

async function montar() {
  const wrapper = mount(PrecosDoCaixa, {
    global: {
      plugins: [i18n, PrimeVue, ToastService],
      stubs: {
        UiPagina: UiPaginaFalsa,
        UiVazioIlustrado: { props: ['titulo'], template: '<p class="vazio">{{ titulo }}</p>' },
        PrecoGaveta: true,
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()

  return wrapper
}

function textoDosBotoes(wrapper: VueWrapper) {
  return wrapper.findAll('button').map((b) => b.text())
}

beforeEach(() => {
  for (const funcao of Object.values(servico)) funcao.mockReset()
  permissoes.lista = new Set(['caixa.operar'])
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('rede desligada no teste'))),
  )
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
  vi.unstubAllGlobals()
})

describe('tabela de preços', () => {
  it('a recepção vê o preço, sem a coluna de custo e sem criar nem editar', async () => {
    servico.listarPrecos.mockResolvedValue(pagina([item()]))

    const tela = await montar()

    expect(tela.text()).toContain('Consulta clínica')
    expect(tela.text()).toMatch(/R\$\s150,00/)
    expect(tela.text()).not.toContain('Custo')
    expect(textoDosBotoes(tela)).not.toContain('Novo item')
    expect(textoDosBotoes(tela)).not.toContain('Editar')
  })

  it('quem gere preços vê o custo e os botões de criar e editar', async () => {
    permissoes.lista = new Set(['caixa.operar', 'precos.gerir'])
    servico.listarPrecos.mockResolvedValue(pagina([item({ custoCentavos: 2000 })]))

    const tela = await montar()

    expect(tela.text()).toContain('Custo')
    expect(tela.text()).toMatch(/R\$\s20,00/)
    expect(textoDosBotoes(tela)).toContain('Novo item')
    expect(textoDosBotoes(tela)).toContain('Editar')
  })

  it('os serviços do hotel aparecem à parte, só para leitura', async () => {
    permissoes.lista = new Set(['caixa.operar', 'precos.gerir'])
    servico.listarPrecos.mockResolvedValue(
      pagina([item()], {
        doHotel: [
          {
            id: 'h1',
            kind: 'BANHO',
            nome: null,
            precoCentavos: 6000,
            porDiaria: false,
            ativo: true,
          },
        ],
      }),
    )

    const tela = await montar()
    const hotel = tela.find('.pr-hotel')

    expect(hotel.exists()).toBe(true)
    expect(hotel.text()).toContain('Serviços do hotel')
    expect(hotel.text()).toContain('Só leitura')
    expect(hotel.findAll('button')).toHaveLength(0)
  })

  it('"Carregar mais" pede a página seguinte e soma os itens', async () => {
    servico.listarPrecos
      .mockResolvedValueOnce(pagina([item()], { temMais: true }))
      .mockResolvedValueOnce(pagina([item({ id: 'i2', nome: 'Vacina V10', tipo: 'VACINA' })]))

    const tela = await montar()
    const mais = tela.findAll('button').find((b) => b.text().includes('Carregar mais'))
    await mais!.trigger('click')
    await flushPromises()

    expect(servico.listarPrecos).toHaveBeenLastCalledWith(expect.objectContaining({ pagina: 2 }), {
      parceiroId: 'p1',
    })
    expect(tela.text()).toContain('Vacina V10')
    expect(tela.text()).not.toContain('Carregar mais')
  })

  it('"Mostrar desativados" pede os inativos à API', async () => {
    servico.listarPrecos.mockResolvedValue(pagina([item()]))

    const tela = await montar()
    await tela.find('#pr-inativos').setValue(true)
    await flushPromises()

    expect(servico.listarPrecos).toHaveBeenLastCalledWith(
      expect.objectContaining({ incluirInativos: true }),
      { parceiroId: 'p1' },
    )
  })
})

describe('gaveta do item', () => {
  async function gaveta(props: { item?: ItemDePreco | null } = {}) {
    const wrapper = mount(PrecoGaveta, {
      props: { visible: false, ...props },
      global: {
        plugins: [i18n, PrimeVue, ToastService],
        stubs: { CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' } },
      },
    })
    montados.push(wrapper)
    await wrapper.setProps({ visible: true })
    await flushPromises()

    return wrapper
  }

  it('o código repetido marca o campo do código com a frase da API', async () => {
    servico.criarItemDePreco.mockRejectedValue(
      new ApiError('Já existe um item com este código.', 409, undefined, undefined, {
        codigo: 'PRECO_CODIGO_DUPLICADO',
      }),
    )

    const g = await gaveta()
    await g.find('#pg-nome').setValue('Consulta clínica')
    await g.find('#pg-codigo').setValue('CONS')
    const preco = g.find('#pg-preco')
    await preco.setValue('150')
    await preco.trigger('blur')
    await g.find('form').trigger('submit')
    await flushPromises()

    expect(g.find('#pg-codigo-erro').text()).toContain('Já existe um item com este código.')
    expect(g.find('#pg-codigo').classes()).toContain('p-invalid')
  })

  it('desativar manda só ativo: false', async () => {
    servico.editarItemDePreco.mockResolvedValue(item({ ativo: false }))

    const g = await gaveta({ item: item() })
    const desativar = g.findAll('button').find((b) => b.text().includes('Desativar item'))
    await desativar!.trigger('click')
    await flushPromises()

    expect(servico.editarItemDePreco).toHaveBeenCalledWith(
      'i1',
      { ativo: false },
      { parceiroId: 'p1' },
    )
    expect(g.emitted('salvo')?.[0]?.[0]).toMatchObject({ ativo: false })
  })

  it('editar o preço manda só o preço em centavos', async () => {
    servico.editarItemDePreco.mockResolvedValue(item({ precoCentavos: 16000 }))

    const g = await gaveta({ item: item({ custoCentavos: 2000 }) })
    const preco = g.find('#pg-preco')
    await preco.setValue('160')
    await preco.trigger('blur')
    await g.find('form').trigger('submit')
    await flushPromises()

    expect(servico.editarItemDePreco).toHaveBeenCalledWith(
      'i1',
      { precoCentavos: 16000 },
      { parceiroId: 'p1' },
    )
  })
})
