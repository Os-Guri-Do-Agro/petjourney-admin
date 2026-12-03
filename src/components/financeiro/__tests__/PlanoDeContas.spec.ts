/**
 * Plano de contas (PJ-H2SV2Y): as categorias por grupo do DRE, na ordem do resultado, com as
 * subcategorias embaixo da principal e as do sistema com o cadeado; na gaveta, a do sistema não
 * mostra grupo nem desativar; a nova vai com o grupo e a principal; a usada (`EM_USO`) oferece
 * criar outra no grupo pedido; o motivo de cada `CATEGORIA_INVALIDA` aparece.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { Categoria } from '@/service/parceiro/financeiro-service'

import CategoriaGaveta from '../CategoriaGaveta.vue'
import PlanoDeContas from '../PlanoDeContas.vue'

type Servico = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({
  listarCategorias: vi.fn<Servico['listarCategorias']>(),
  criarCategoria: vi.fn<Servico['criarCategoria']>(),
  editarCategoria: vi.fn<Servico['editarCategoria']>(),
}))

vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))

i18n.global.locale.value = 'pt'

function categoria(id: string, extra: Partial<Categoria> = {}): Categoria {
  return {
    id,
    nome: id,
    grupo: 'DESPESA_VARIAVEL',
    paiId: null,
    chaveSistema: null,
    ativa: true,
    ...extra,
  }
}

const PLANO: Categoria[] = [
  categoria('Taxas de cartão', { chaveSistema: 'TAXA_DE_CARTAO' }),
  categoria('Panos', { paiId: 'Material' }),
  categoria('Material'),
  categoria('Antiga', { ativa: false }),
  categoria('Consultas', { grupo: 'RECEITA', chaveSistema: 'RECEITA_SERVICOS' }),
  categoria('Aluguel', { grupo: 'DESPESA_FIXA', chaveSistema: 'ALUGUEL' }),
]

const global = {
  plugins: [i18n, PrimeVue, ToastService],
  stubs: {
    CadastroGaveta: {
      props: ['titulo'],
      template: '<div><h2>{{ titulo }}</h2><slot /><slot name="pe" /></div>',
    },
  },
}

const montados: VueWrapper[] = []

async function plano(podeGerir = true) {
  const wrapper = mount(PlanoDeContas, {
    props: { podeGerir },
    global: { ...global, stubs: { ...global.stubs, CategoriaGaveta: true } },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

async function gaveta(props: Record<string, unknown>) {
  const wrapper = mount(CategoriaGaveta, {
    props: { visible: false, categorias: PLANO, ...props },
    global,
  })
  montados.push(wrapper)
  await wrapper.setProps({ visible: true })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  for (const f of Object.values(servico)) f.mockReset()
  servico.listarCategorias.mockResolvedValue(PLANO)
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
})

describe('Plano de contas', () => {
  it('mostra os grupos na ordem do DRE, com a subcategoria embaixo da principal', async () => {
    const wrapper = await plano()

    const grupos = wrapper.findAll('[data-grupo]').map((g) => g.attributes('data-grupo'))
    expect(grupos).toEqual([
      'RECEITA',
      'CUSTO',
      'DESPESA_FIXA',
      'DESPESA_VARIAVEL',
      'IMPOSTO',
      'FORA_DO_RESULTADO',
    ])
    const variaveis = wrapper
      .find('[data-grupo="DESPESA_VARIAVEL"]')
      .findAll('[data-categoria]')
      .map((l) => l.attributes('data-categoria'))
    expect(variaveis).toEqual(['Material', 'Panos', 'Taxas de cartão', 'Antiga'])
    expect(wrapper.find('[data-categoria="Panos"]').classes()).toContain('pdc__linha--sub')
    expect(wrapper.find('[data-categoria="Antiga"]').text()).toContain('Desativada')
  })

  it('as do sistema têm o cadeado', async () => {
    const wrapper = await plano()

    expect(wrapper.findAll('[data-cadeado]')).toHaveLength(3)
    expect(wrapper.find('[data-categoria="Material"] [data-cadeado]').exists()).toBe(false)
  })

  it('sem financeiro.gerir, nenhum botão', async () => {
    const wrapper = await plano(false)

    expect(wrapper.find('[data-adicionar]').exists()).toBe(false)
    expect(wrapper.find('[data-editar]').exists()).toBe(false)
  })
})

describe('A categoria', () => {
  it('a do sistema: o grupo fica fixo, com o cadeado, e não há desativar', async () => {
    const wrapper = await gaveta({ categoria: PLANO[0] })

    expect(wrapper.find('[data-grupo-fixo]').text()).toContain('Despesas variáveis')
    expect(wrapper.find('[data-campo-grupo]').exists()).toBe(false)
    expect(wrapper.find('[data-trocar-situacao]').exists()).toBe(false)
  })

  it('a nova vai com o nome, o grupo e a principal', async () => {
    servico.criarCategoria.mockResolvedValue({
      ...categoria('Esponjas'),
      paiId: 'Material',
      ordem: 0,
    })
    const wrapper = await gaveta({ inicio: { grupo: 'DESPESA_VARIAVEL', paiId: 'Material' } })

    expect(wrapper.find('h2').text()).toBe('Nova subcategoria')
    await wrapper.find('#cat-nome').setValue('Esponjas')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(servico.criarCategoria).toHaveBeenCalledWith(
      { nome: 'Esponjas', grupo: 'DESPESA_VARIAVEL', paiId: 'Material' },
      { parceiroId: 'p1' },
    )
    expect(wrapper.emitted('salva')).toHaveLength(1)
  })

  it('sem nome e sem grupo, não manda', async () => {
    const wrapper = await gaveta({})

    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(servico.criarCategoria).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Escreva o nome.')
    expect(wrapper.text()).toContain('Escolha o grupo.')
  })

  it('a usada não troca de grupo: a frase da API e "Criar outra" no grupo pedido', async () => {
    servico.editarCategoria.mockRejectedValue(
      new ApiError(
        'Esta categoria não pode ser usada nem alterada assim.',
        409,
        undefined,
        'EM_USO',
        {
          codigo: 'CATEGORIA_INVALIDA',
        },
      ),
    )
    servico.criarCategoria.mockResolvedValue({
      ...categoria('Panos'),
      grupo: 'DESPESA_FIXA',
      ordem: 0,
    })
    const wrapper = await gaveta({ categoria: PLANO[1] })

    const vm = wrapper.vm as unknown as { grupo: string }
    vm.grupo = 'DESPESA_FIXA'
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(servico.editarCategoria).toHaveBeenCalledWith(
      'Panos',
      { grupo: 'DESPESA_FIXA', paiId: null },
      { parceiroId: 'p1' },
    )
    const emUso = wrapper.find('[data-em-uso]')
    expect(emUso.text()).toContain('Esta categoria não pode ser usada nem alterada assim.')
    expect(emUso.text()).toContain('Criar outra em Despesas fixas')

    await wrapper.find('[data-criar-outra]').trigger('click')
    expect(wrapper.find('h2').text()).toBe('Nova categoria')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(servico.criarCategoria).toHaveBeenCalledWith(
      { nome: 'Panos', grupo: 'DESPESA_FIXA' },
      { parceiroId: 'p1' },
    )
  })

  it('o motivo da recusa aparece junto da frase da API', async () => {
    servico.criarCategoria.mockRejectedValue(
      new ApiError(
        'Esta categoria não pode ser usada nem alterada assim.',
        409,
        undefined,
        'NIVEL',
        {
          codigo: 'CATEGORIA_INVALIDA',
        },
      ),
    )
    const wrapper = await gaveta({ inicio: { grupo: 'DESPESA_VARIAVEL', paiId: 'Material' } })

    await wrapper.find('#cat-nome').setValue('Nível três')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(wrapper.find('[data-motivo]').text()).toContain('Um nível só')
  })

  it('com subcategoria ativa, não desativa e não troca de grupo', async () => {
    const wrapper = await gaveta({ categoria: PLANO[2] })

    expect(wrapper.find('[data-campo-grupo]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Tem subcategorias: o grupo não muda.')
    expect(wrapper.find('[data-trocar-situacao]').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('Desative as subcategorias antes de desativar esta.')
  })

  it('sem mudança, fecha sem pedir', async () => {
    const wrapper = await gaveta({ categoria: PLANO[2] })

    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(servico.editarCategoria).not.toHaveBeenCalled()
    const visivel = wrapper.emitted('update:visible') ?? []
    expect(visivel[visivel.length - 1]).toEqual([false])
  })
})
