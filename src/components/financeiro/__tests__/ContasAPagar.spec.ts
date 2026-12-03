/**
 * Contas a pagar (PJ-9RZ3XY): a divisão com o centavo na última e os vencimentos mensais (o mês
 * curto no último dia); o aviso do fim de semana sem mudar a data; o lançamento à vista, parcelado
 * e boleto a boleto (com a chave de idempotência e o erro de volta ao passo do campo); a lista com
 * a situação, os totais e o aviso; a conta que edita só o que mudou e cancela com motivo.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { ContaAPagar, ParcelaNaLista } from '@/service/parceiro/financeiro-a-pagar-service'
import type { Categoria } from '@/service/parceiro/financeiro-service'

import ContaAPagarGaveta from '../ContaAPagarGaveta.vue'
import ContasAPagar from '../ContasAPagar.vue'
import LancarContaAPagarGaveta from '../LancarContaAPagarGaveta.vue'
import { dividirEmParcelas, vencimentosMensais } from '../a-pagar'

type APagar = typeof import('@/service/parceiro/financeiro-a-pagar-service')
type Nucleo = typeof import('@/service/parceiro/financeiro-service')

const servico = vi.hoisted(() => ({
  listarContasAPagar: vi.fn<APagar['listarContasAPagar']>(),
  obterContaAPagar: vi.fn<APagar['obterContaAPagar']>(),
  lancarContaAPagar: vi.fn<APagar['lancarContaAPagar']>(),
  editarContaAPagar: vi.fn<APagar['editarContaAPagar']>(),
  editarParcelaAPagar: vi.fn<APagar['editarParcelaAPagar']>(),
  cancelarContaAPagar: vi.fn<APagar['cancelarContaAPagar']>(),
}))
const nucleo = vi.hoisted(() => ({
  listarCategorias: vi.fn<Nucleo['listarCategorias']>(),
  listarFornecedores: vi.fn<Nucleo['listarFornecedores']>(),
}))
const rota = vi.hoisted(() => ({
  query: {} as Record<string, string>,
  replace: vi.fn<(destino: unknown) => void>(),
}))

vi.mock('@/service/parceiro/financeiro-a-pagar-service', async (importOriginal) => ({
  ...(await importOriginal<APagar>()),
  ...servico,
}))
vi.mock('@/service/parceiro/financeiro-service', async (importOriginal) => ({
  ...(await importOriginal<Nucleo>()),
  ...nucleo,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    parceiroQuery: () => ({ parceiroId: 'p1' }),
    store: { temPermissao: () => true },
  }),
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})
vi.mock('vue-router', () => ({
  RouterLink: { props: ['to', 'replace'], template: '<a><slot /></a>' },
  useRoute: () => rota,
  useRouter: () => ({ replace: rota.replace }),
}))

i18n.global.locale.value = 'pt'

const CATEGORIAS: Categoria[] = [
  {
    id: 'cat1',
    nome: 'Material de limpeza',
    grupo: 'DESPESA_VARIAVEL',
    paiId: null,
    chaveSistema: null,
    ativa: true,
  },
  {
    id: 'rec1',
    nome: 'Consultas e serviços',
    grupo: 'RECEITA',
    paiId: null,
    chaveSistema: 'RECEITA_SERVICOS',
    ativa: true,
  },
]

function parcelaNaLista(extra: Partial<ParcelaNaLista> = {}): ParcelaNaLista {
  return {
    id: 'pa1',
    contaId: 'c1',
    numero: 1,
    deTotal: 2,
    valorCentavos: 15000,
    vencimento: '2026-12-12',
    status: 'ABERTA',
    situacao: 'ABERTA',
    diasDeAtraso: 0,
    venceEmDiaUtil: false,
    proximoDiaUtil: '2026-12-14',
    linhaDigitavel: null,
    pixCopiaECola: null,
    pagamento: null,
    motivoCancelamento: null,
    versao: 0,
    descricao: 'Exames terceirizados',
    competencia: '2026-12-01',
    numeroDocumento: 'NF 9',
    fornecedor: { id: 'f1', nome: 'Laboratório Alfa' },
    categoria: { id: 'cat1', nome: 'Material de limpeza', grupo: 'DESPESA_VARIAVEL' },
    temAnexo: false,
    ...extra,
  }
}

function conta(extra: Partial<ContaAPagar> = {}): ContaAPagar {
  return {
    id: 'c1',
    descricao: 'Exames terceirizados',
    competencia: '2026-12-01',
    valorTotalCentavos: 30000,
    pagoCentavos: 0,
    emAbertoCentavos: 30000,
    situacao: 'ABERTA',
    numeroDocumento: null,
    observacao: null,
    fornecedor: null,
    categoria: { id: 'cat1', nome: 'Material de limpeza', grupo: 'DESPESA_VARIAVEL' },
    recorrenciaId: null,
    canceladaEm: null,
    canceladaPorId: null,
    motivoCancelamento: null,
    parcelas: [
      {
        id: 'pa1',
        contaId: 'c1',
        numero: 1,
        deTotal: 1,
        valorCentavos: 30000,
        vencimento: '2026-12-12',
        status: 'ABERTA',
        situacao: 'ABERTA',
        diasDeAtraso: 0,
        venceEmDiaUtil: false,
        proximoDiaUtil: '2026-12-14',
        linhaDigitavel: null,
        pixCopiaECola: '000201abc',
        pagamento: null,
        motivoCancelamento: null,
        versao: 0,
      },
    ],
    anexos: [],
    criadoPorId: 'u1',
    criadoEm: '2026-12-03T05:00:00.000Z',
    versao: 3,
    ...extra,
  }
}

const Gaveta = {
  props: ['titulo'],
  template: '<div><h2>{{ titulo }}</h2><slot /><slot name="pe" /></div>',
}
const global = { plugins: [i18n, PrimeVue, ToastService], stubs: { CadastroGaveta: Gaveta } }
const montados: VueWrapper[] = []

beforeEach(() => {
  for (const f of [...Object.values(servico), ...Object.values(nucleo)]) f.mockReset()
  rota.query = {}
  rota.replace.mockReset()
  nucleo.listarCategorias.mockResolvedValue(CATEGORIAS)
  nucleo.listarFornecedores.mockResolvedValue({ itens: [], proximoCursor: null })
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
})

describe('as contas da prévia', () => {
  it('divide com o centavo que sobra na última', () => {
    expect(dividirEmParcelas(100000, 3)).toEqual([33333, 33333, 33334])
    expect(dividirEmParcelas(100, 1)).toEqual([100])
  })

  it('vence no mesmo dia dos meses seguintes, e no último dia do mês curto', () => {
    expect(vencimentosMensais('2026-12-10', 3)).toEqual(['2026-12-10', '2027-01-10', '2027-02-10'])
    expect(vencimentosMensais('2027-01-31', 3)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31'])
  })
})

describe('Lançar conta a pagar', () => {
  async function gaveta() {
    const wrapper = mount(LancarContaAPagarGaveta, {
      props: { visible: false, categorias: CATEGORIAS, hoje: '2026-12-03' },
      global,
    })
    montados.push(wrapper)
    await wrapper.setProps({ visible: true })
    await flushPromises()
    return wrapper
  }

  type Interno = {
    descricao: string
    categoria: string | null
    valor: number | null
    jeito: string
    vencimento: Date | null
    codigo: string
    quantidade: number
    primeiroVencimento: Date | null
    boletos: { vencimento: Date | null; valor: number | null; codigo: string }[]
    passo: number
  }

  async function ateConferir(wrapper: VueWrapper, preencher: (vm: Interno) => void) {
    const vm = wrapper.vm as unknown as Interno
    vm.descricao = 'Material cirúrgico'
    vm.categoria = 'cat1'
    await wrapper.find('form').trigger('submit')
    preencher(vm)
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    return vm
  }

  it('a categoria só oferece as de saída', async () => {
    const wrapper = await gaveta()
    const vm = wrapper.vm as unknown as { opcoesDeCategoria: { itens: { valor: string }[] }[] }

    const ids = vm.opcoesDeCategoria.flatMap((g) => g.itens.map((i) => i.valor))
    expect(ids).toEqual(['cat1'])
  })

  it('parcelado: manda o parcelamento, com a chave de idempotência', async () => {
    servico.lancarContaAPagar.mockResolvedValue(conta())
    const wrapper = await gaveta()
    const vm = await ateConferir(wrapper, (vm) => {
      vm.valor = 1000
      vm.jeito = 'parcelado'
      vm.quantidade = 3
      vm.primeiroVencimento = new Date(2026, 11, 10)
    })

    expect(vm.passo).toBe(2)
    expect(wrapper.find('[data-previa]').text().replace(/\s+/g, ' ')).toMatch(
      /333,33.*333,33.*333,34/,
    )
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    const [corpo, chave] = servico.lancarContaAPagar.mock.calls[0]!
    expect(corpo).toMatchObject({
      descricao: 'Material cirúrgico',
      categoriaId: 'cat1',
      competencia: '2026-12-01',
      valorTotalCentavos: 100000,
      parcelamento: { quantidade: 3, primeiroVencimento: '2026-12-10' },
    })
    expect(chave).toMatch(/^[0-9a-f-]{36}$/)
    expect(wrapper.emitted('lancada')).toHaveLength(1)
  })

  it('boleto a boleto: cada parcela com o valor e o código da forma', async () => {
    servico.lancarContaAPagar.mockResolvedValue(conta())
    const wrapper = await gaveta()
    await ateConferir(wrapper, (vm) => {
      vm.valor = 300
      vm.jeito = 'boletos'
      vm.boletos[0]!.vencimento = new Date(2026, 11, 12)
      vm.boletos[0]!.valor = 150
      vm.boletos[0]!.codigo = '23793.38128 60000.000003'
      vm.boletos[1]!.vencimento = new Date(2026, 11, 22)
      vm.boletos[1]!.valor = 150
      vm.boletos[1]!.codigo = '000201abc'
    })

    expect(wrapper.find('[data-previa]').text()).toContain(
      'Vence no sábado; o banco costuma aceitar até segunda',
    )
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(servico.lancarContaAPagar.mock.calls[0]![0].parcelas).toEqual([
      {
        vencimento: '2026-12-12',
        valorCentavos: 15000,
        linhaDigitavel: '23793.38128 60000.000003',
      },
      { vencimento: '2026-12-22', valorCentavos: 15000, pixCopiaECola: '000201abc' },
    ])
  })

  it('boleto a boleto com a soma diferente do total não avança', async () => {
    const wrapper = await gaveta()
    const vm = await ateConferir(wrapper, (vm) => {
      vm.valor = 300
      vm.jeito = 'boletos'
      vm.boletos[0]!.vencimento = new Date(2026, 11, 12)
      vm.boletos[0]!.valor = 100
      vm.boletos[1]!.vencimento = new Date(2026, 11, 22)
      vm.boletos[1]!.valor = 150
    })

    expect(vm.passo).toBe(1)
    expect(wrapper.text()).toContain('A soma das parcelas precisa dar o valor total.')
  })

  it('a categoria recusada volta ao primeiro passo, com o motivo', async () => {
    servico.lancarContaAPagar.mockRejectedValue(
      new ApiError(
        'Esta categoria não pode ser usada nem alterada assim.',
        409,
        undefined,
        'GRUPO_ERRADO',
        {
          codigo: 'CATEGORIA_INVALIDA',
        },
      ),
    )
    const wrapper = await gaveta()
    const vm = await ateConferir(wrapper, (vm) => {
      vm.valor = 50
      vm.vencimento = new Date(2026, 11, 18)
    })
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(vm.passo).toBe(0)
    expect(wrapper.find('[data-motivo]').text()).toBe(
      'A conta a pagar usa uma categoria de saída, não de receita.',
    )
  })

  it('a tentativa repetida do mesmo lançamento usa a mesma chave', async () => {
    servico.lancarContaAPagar
      .mockRejectedValueOnce(new Error('rede'))
      .mockResolvedValueOnce(conta())
    const wrapper = await gaveta()
    await ateConferir(wrapper, (vm) => {
      vm.valor = 80
      vm.vencimento = new Date(2026, 11, 21)
    })
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    const chaves = servico.lancarContaAPagar.mock.calls.map((c) => c[1])
    expect(chaves).toHaveLength(2)
    expect(chaves[0]).toBe(chaves[1])
  })
})

describe('A pagar', () => {
  async function tela() {
    const wrapper = mount(ContasAPagar, {
      global: {
        ...global,
        stubs: {
          ...global.stubs,
          UiPagina: {
            props: ['resumo', 'carregando', 'erro'],
            template: '<div><slot name="acoes" /><slot /></div>',
          },
          UiVazioIlustrado: {
            props: ['titulo', 'texto'],
            template: '<p class="vazio">{{ titulo }} {{ texto }}</p>',
          },
          LancarContaAPagarGaveta: true,
          ContaAPagarGaveta: true,
        },
      },
    })
    montados.push(wrapper)
    await flushPromises()
    return wrapper
  }

  it('lista as abertas por parcela, com os totais e o aviso do sábado', async () => {
    servico.listarContasAPagar.mockResolvedValue({
      itens: [parcelaNaLista()],
      proximoCursor: null,
      totais: { quantidade: 1, emAbertoCentavos: 15000, vencidoCentavos: 0, pagoCentavos: 0 },
      hoje: '2026-12-03',
    })
    const wrapper = await tela()

    expect(servico.listarContasAPagar).toHaveBeenCalledWith(
      { situacao: 'ABERTAS', busca: '', de: null, ate: null, cursor: null },
      { parceiroId: 'p1' },
    )
    const linha = wrapper.find('[data-parcela-a-pagar]').text().replace(/\s+/g, ' ')
    expect(linha).toContain('Exames terceirizados (1 de 2)')
    expect(linha).toContain('Laboratório Alfa · Material de limpeza · NF 9')
    expect(linha).toContain('Vence no sábado; o banco costuma aceitar até segunda (14/12).')
    expect(wrapper.find('[data-totais]').text().replace(/\s+/g, ' ')).toMatch(
      /1 parcela\s*R\$\s150,00 em aberto/,
    )
  })

  it('a vencida mostra os dias de atraso', async () => {
    servico.listarContasAPagar.mockResolvedValue({
      itens: [
        parcelaNaLista({
          situacao: 'VENCIDA',
          diasDeAtraso: 3,
          venceEmDiaUtil: true,
          vencimento: '2026-11-30',
        }),
      ],
      proximoCursor: null,
      totais: { quantidade: 1, emAbertoCentavos: 15000, vencidoCentavos: 15000, pagoCentavos: 0 },
      hoje: '2026-12-03',
    })
    const wrapper = await tela()

    expect(wrapper.find('[data-parcela-a-pagar]').text()).toContain('3 dias de atraso')
  })

  it('o link do aviso abre no filtro dele, uma vez, e o parâmetro sai do endereço', async () => {
    rota.query = { situacao: 'VENCIDAS', conta: 'c1' }
    servico.listarContasAPagar.mockResolvedValue({
      itens: [],
      proximoCursor: null,
      totais: { quantidade: 0, emAbertoCentavos: 0, vencidoCentavos: 0, pagoCentavos: 0 },
      hoje: '2026-12-03',
    })
    await tela()

    expect(servico.listarContasAPagar).toHaveBeenCalledTimes(1)
    expect(servico.listarContasAPagar).toHaveBeenCalledWith(
      { situacao: 'VENCIDAS', busca: '', de: null, ate: null, cursor: null },
      { parceiroId: 'p1' },
    )
    expect(rota.replace).toHaveBeenCalledWith({ query: { conta: 'c1' } })
  })

  it('um filtro que não existe no link fica nas abertas', async () => {
    rota.query = { situacao: 'QUALQUER' }
    servico.listarContasAPagar.mockResolvedValue({
      itens: [],
      proximoCursor: null,
      totais: { quantidade: 0, emAbertoCentavos: 0, vencidoCentavos: 0, pagoCentavos: 0 },
      hoje: '2026-12-03',
    })
    await tela()

    expect(servico.listarContasAPagar).toHaveBeenCalledWith(
      expect.objectContaining({ situacao: 'ABERTAS' }),
      { parceiroId: 'p1' },
    )
    expect(rota.replace).toHaveBeenCalledWith({ query: {} })
  })

  it('sem conta em aberto: o vazio que ensina', async () => {
    servico.listarContasAPagar.mockResolvedValue({
      itens: [],
      proximoCursor: null,
      totais: { quantidade: 0, emAbertoCentavos: 0, vencidoCentavos: 0, pagoCentavos: 0 },
      hoje: '2026-12-03',
    })
    const wrapper = await tela()

    expect(wrapper.find('.vazio').text()).toContain('Nenhuma conta em aberto')
    expect(wrapper.find('.vazio').text()).toContain('Lance a primeira ou crie uma conta recorrente')
  })
})

describe('A conta a pagar', () => {
  async function gaveta() {
    servico.obterContaAPagar.mockResolvedValue(conta())
    const wrapper = mount(ContaAPagarGaveta, {
      props: {
        visible: false,
        contaId: 'c1',
        categorias: CATEGORIAS,
        podeGerir: true,
        hoje: '2026-12-03',
      },
      global,
    })
    montados.push(wrapper)
    await wrapper.setProps({ visible: true })
    await flushPromises()
    return wrapper
  }

  it('mostra as parcelas com o aviso e o código para copiar', async () => {
    const wrapper = await gaveta()

    const parcela = wrapper.find('[data-parcela="1"]').text().replace(/\s+/g, ' ')
    expect(parcela).toContain('Vence no sábado')
    expect(parcela).toContain('Pix copia e cola')
    expect(parcela).toContain('Copiar')
  })

  it('editar manda só o que mudou, com a versão', async () => {
    servico.editarContaAPagar.mockResolvedValue(conta({ descricao: 'Exames do mês' }))
    const wrapper = await gaveta()

    await wrapper.find('[data-editar-conta]').trigger('click')
    await wrapper.find('#cap-descricao').setValue('Exames do mês')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(servico.editarContaAPagar).toHaveBeenCalledWith(
      'c1',
      { versao: 3, descricao: 'Exames do mês' },
      { parceiroId: 'p1' },
    )
  })

  it('outra pessoa mexeu antes: a frase e "Recarregar a conta"', async () => {
    servico.editarContaAPagar.mockRejectedValue(
      new ApiError('Outra pessoa alterou esta conta.', 409, undefined, undefined, {
        codigo: 'FINANCEIRO_ALTERADO',
      }),
    )
    const wrapper = await gaveta()

    await wrapper.find('[data-editar-conta]').trigger('click')
    await wrapper.find('#cap-descricao').setValue('Outra')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(wrapper.find('[data-erro-conta]').text()).toContain('Outra pessoa alterou esta conta.')
    expect(wrapper.find('[data-erro-conta]').text()).toContain('Recarregar a conta')
  })

  it('cancelar pede o motivo', async () => {
    servico.cancelarContaAPagar.mockResolvedValue(
      conta({ situacao: 'CANCELADA', motivoCancelamento: 'Lançada em dobro' }),
    )
    const wrapper = await gaveta()

    await wrapper.find('[data-cancelar]').trigger('click')
    await wrapper.find('[data-confirmar-cancelamento]').trigger('click')
    await flushPromises()
    expect(servico.cancelarContaAPagar).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Escreva o motivo')

    await wrapper.find('#cap-motivo').setValue('Lançada em dobro')
    await wrapper.find('[data-confirmar-cancelamento]').trigger('click')
    await flushPromises()

    expect(servico.cancelarContaAPagar).toHaveBeenCalledWith('c1', 'Lançada em dobro', {
      parceiroId: 'p1',
    })
    expect(wrapper.text()).toContain('Cancelada: Lançada em dobro')
    expect(wrapper.find('[data-cancelar]').exists()).toBe(false)
  })
})
