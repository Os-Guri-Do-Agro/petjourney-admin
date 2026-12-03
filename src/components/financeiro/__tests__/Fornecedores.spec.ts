/**
 * Fornecedores (PJ-687N09): a lista com o documento pontuado e a busca que vai à API (com
 * "Carregar mais" pelo cursor); o vazio que chama; o cadastro manda só o que foi preenchido; o
 * duplicado oferece abrir o existente; o documento inválido marca o campo; o "Apagar" recusado
 * (`FORNECEDOR_EM_USO`) oferece desativar; a edição manda só o que mudou.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { Fornecedor } from '@/service/parceiro/financeiro-service'

import FornecedorGaveta from '../FornecedorGaveta.vue'
import FornecedoresDoFinanceiro from '../FornecedoresDoFinanceiro.vue'
import { documentoNaTela, telefoneDoFornecedorNaTela } from '../fornecedores'

type Servico = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({
  listarFornecedores: vi.fn<Servico['listarFornecedores']>(),
  listarCategorias: vi.fn<Servico['listarCategorias']>(),
  obterFornecedor: vi.fn<Servico['obterFornecedor']>(),
  criarFornecedor: vi.fn<Servico['criarFornecedor']>(),
  editarFornecedor: vi.fn<Servico['editarFornecedor']>(),
  apagarFornecedor: vi.fn<Servico['apagarFornecedor']>(),
}))
const papel = vi.hoisted(() => ({ gerir: true }))

vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    parceiroQuery: () => ({ parceiroId: 'p1' }),
    store: { temPermissao: () => papel.gerir },
  }),
}))

i18n.global.locale.value = 'pt'

function fornecedor(extra: Partial<Fornecedor> = {}): Fornecedor {
  return {
    id: 'f1',
    nome: 'Distribuidora Vet Sul',
    documento: '11222333000181',
    tipoDocumento: 'CNPJ',
    email: null,
    telefone: '1133334444',
    observacao: null,
    categoriaPadraoId: 'cat1',
    ativo: true,
    criadoEm: '2026-12-03T01:00:00.000Z',
    atualizadoEm: '2026-12-03T01:00:00.000Z',
    ...extra,
  }
}

const UiPaginaFalsa = {
  props: ['carregando', 'erro', 'resumo'],
  template: '<div><slot name="acoes" /><slot /></div>',
}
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

async function tela() {
  const wrapper = mount(FornecedoresDoFinanceiro, {
    global: {
      ...global,
      stubs: {
        UiPagina: UiPaginaFalsa,
        UiVazioIlustrado: {
          props: ['titulo', 'texto'],
          template: '<p class="vazio">{{ titulo }} {{ texto }}<slot name="acao" /></p>',
        },
        FornecedorGaveta: true,
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

async function gaveta(props: Record<string, unknown> = {}) {
  const wrapper = mount(FornecedorGaveta, {
    props: {
      visible: false,
      categorias: [
        {
          id: 'cat1',
          nome: 'Material de limpeza',
          grupo: 'DESPESA_VARIAVEL',
          paiId: null,
          chaveSistema: null,
          ativa: true,
        },
      ],
      ...props,
    },
    global,
  })
  montados.push(wrapper)
  await wrapper.setProps({ visible: true })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  for (const f of Object.values(servico)) f.mockReset()
  papel.gerir = true
  servico.listarCategorias.mockResolvedValue([
    {
      id: 'cat1',
      nome: 'Material de limpeza',
      grupo: 'DESPESA_VARIAVEL',
      paiId: null,
      chaveSistema: null,
      ativa: true,
    },
  ])
  servico.listarFornecedores.mockResolvedValue({ itens: [fornecedor()], proximoCursor: null })
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
  vi.useRealTimers()
})

describe('como o fornecedor aparece', () => {
  it('põe a pontuação de volta no documento e no telefone', () => {
    expect(documentoNaTela('11222333000181')).toBe('11.222.333/0001-81')
    expect(documentoNaTela('12ABC34501DE35')).toBe('12.ABC.345/01DE-35')
    expect(documentoNaTela('12345678909')).toBe('123.456.789-09')
    expect(telefoneDoFornecedorNaTela('1133334444')).toBe('(11) 3333-4444')
    expect(telefoneDoFornecedorNaTela('11987654321')).toBe('(11) 98765-4321')
    expect(documentoNaTela(null)).toBe('')
  })
})

describe('Fornecedores', () => {
  it('lista os ativos com o documento, o telefone e a categoria sugerida', async () => {
    const wrapper = await tela()

    expect(servico.listarFornecedores).toHaveBeenCalledWith(
      { busca: '', situacao: 'ATIVOS', cursor: null },
      { parceiroId: 'p1' },
    )
    expect(wrapper.find('[data-fornecedor="Distribuidora Vet Sul"] [data-meta]').text()).toBe(
      '11.222.333/0001-81 · (11) 3333-4444 · Material de limpeza',
    )
  })

  it('a busca vai à API quando a pessoa para de digitar', async () => {
    vi.useFakeTimers()
    const wrapper = await tela()

    await wrapper.find('[data-busca]').setValue('11222333')
    vi.advanceTimersByTime(400)
    await flushPromises()

    expect(servico.listarFornecedores).toHaveBeenLastCalledWith(
      { busca: '11222333', situacao: 'ATIVOS', cursor: null },
      { parceiroId: 'p1' },
    )
  })

  it('"Carregar mais" pede a página seguinte pelo cursor, com a mesma busca', async () => {
    servico.listarFornecedores
      .mockResolvedValueOnce({ itens: [fornecedor()], proximoCursor: 'c2' })
      .mockResolvedValueOnce({
        itens: [fornecedor({ id: 'f2', nome: 'Laboratório Alfa' })],
        proximoCursor: null,
      })
    const wrapper = await tela()

    await wrapper.find('[data-carregar-mais]').trigger('click')
    await flushPromises()

    expect(servico.listarFornecedores).toHaveBeenLastCalledWith(
      { busca: '', situacao: 'ATIVOS', cursor: 'c2' },
      { parceiroId: 'p1' },
    )
    expect(wrapper.findAll('[data-fornecedor]')).toHaveLength(2)
  })

  it('sem fornecedor: o vazio que chama a cadastrar', async () => {
    servico.listarFornecedores.mockResolvedValue({ itens: [], proximoCursor: null })
    const wrapper = await tela()

    expect(wrapper.find('.vazio').text()).toContain(
      'Cadastre quem você paga; o CPF ou CNPJ é opcional.',
    )
    expect(wrapper.find('.vazio').text()).toContain('Novo fornecedor')
  })

  it('sem financeiro.gerir, sem botões', async () => {
    papel.gerir = false
    const wrapper = await tela()

    expect(wrapper.find('[data-novo-fornecedor]').exists()).toBe(false)
    expect(wrapper.find('[data-editar]').exists()).toBe(false)
  })
})

describe('O fornecedor', () => {
  it('o cadastro manda só o que foi preenchido', async () => {
    servico.criarFornecedor.mockResolvedValue(fornecedor())
    const wrapper = await gaveta()

    await wrapper.find('#forn-nome').setValue('Distribuidora Vet Sul')
    await wrapper.find('#forn-documento').setValue('11.222.333/0001-81')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(servico.criarFornecedor).toHaveBeenCalledWith(
      { nome: 'Distribuidora Vet Sul', documento: '11.222.333/0001-81' },
      { parceiroId: 'p1' },
    )
    expect(wrapper.emitted('salvo')).toHaveLength(1)
  })

  it('o documento repetido oferece abrir o que existe', async () => {
    servico.criarFornecedor.mockRejectedValue(
      new ApiError('Já existe um fornecedor com este CPF ou CNPJ.', 409, undefined, undefined, {
        codigo: 'FORNECEDOR_DUPLICADO',
        detalhes: { fornecedorId: 'f1' },
      }),
    )
    const wrapper = await gaveta()

    await wrapper.find('#forn-nome').setValue('Outra')
    await wrapper.find('#forn-documento').setValue('11222333000181')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('Já existe um fornecedor com este CPF ou CNPJ.')
    await wrapper.find('[data-abrir-existente]').trigger('click')
    expect(wrapper.emitted('abrir-existente')?.[0]).toEqual(['f1'])
  })

  it('o dígito errado marca o documento', async () => {
    servico.criarFornecedor.mockRejectedValue(
      new ApiError('O CPF ou CNPJ não confere.', 400, undefined, undefined, {
        codigo: 'FORNECEDOR_DOCUMENTO_INVALIDO',
      }),
    )
    const wrapper = await gaveta()

    await wrapper.find('#forn-nome').setValue('Outra')
    await wrapper.find('#forn-documento').setValue('11222333000100')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(wrapper.find('#forn-documento').classes()).toContain('p-invalid')
    expect(wrapper.text()).toContain('O CPF ou CNPJ não confere.')
  })

  it('"Apagar" com conta ligada: a frase da API e "Desativar"', async () => {
    servico.apagarFornecedor.mockRejectedValue(
      new ApiError('Este fornecedor tem contas ligadas a ele.', 409, undefined, undefined, {
        codigo: 'FORNECEDOR_EM_USO',
      }),
    )
    servico.editarFornecedor.mockResolvedValue(fornecedor({ ativo: false }))
    const wrapper = await gaveta({ fornecedor: fornecedor() })

    await wrapper.find('[data-apagar]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-em-uso]').text()).toContain(
      'Este fornecedor tem contas ligadas a ele.',
    )
    expect(wrapper.find('[data-apagar]').exists()).toBe(false)
    await wrapper.find('[data-trocar-situacao]').trigger('click')
    await flushPromises()

    expect(servico.editarFornecedor).toHaveBeenCalledWith(
      'f1',
      { ativo: false },
      { parceiroId: 'p1' },
    )
  })

  it('a edição manda só o que mudou (e o campo vazio limpa)', async () => {
    servico.editarFornecedor.mockResolvedValue(fornecedor())
    const wrapper = await gaveta({ fornecedor: fornecedor() })

    expect((wrapper.find('#forn-documento').element as HTMLInputElement).value).toBe(
      '11.222.333/0001-81',
    )
    await wrapper.find('#forn-telefone').setValue('')
    await wrapper.find('#forn-email').setValue('compras@vetsul.com.br')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(servico.editarFornecedor).toHaveBeenCalledWith(
      'f1',
      { telefone: null, email: 'compras@vetsul.com.br' },
      { parceiroId: 'p1' },
    )
  })
})
