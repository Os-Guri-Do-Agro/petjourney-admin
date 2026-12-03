/**
 * Caixa › Preços do atendimento (PJ-HLUNUW): cada tipo de atendimento e cada vacina com o item que
 * cobra; "sem preço: entra a R$ 0" em destaque; o seletor do tipo não oferece vacina nem produto e
 * o da vacina só oferece vacina; escolher liga na hora, "Soltar" solta; o item que já cobra outro
 * alvo volta com a frase "Este item já cobra X. Solte lá primeiro." e o seletor volta ao que era.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import Select from 'primevue/select'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type {
  PrecosDasIntegracoes,
  TipoComPreco,
  VacinaComPreco,
} from '@/service/parceiro/financeiro-integracoes-service'
import type { ItemDePreco, TipoDeItem } from '@/service/parceiro/financeiro-service'

import PrecosDoAtendimento from '../PrecosDoAtendimento.vue'

type Servico = typeof import('@/service/parceiro/financeiro-integracoes-service')

const servico = vi.hoisted(() => ({
  obterPrecosDasIntegracoes: vi.fn<Servico['obterPrecosDasIntegracoes']>(),
  ligarPrecoDoTipo: vi.fn<Servico['ligarPrecoDoTipo']>(),
  ligarPrecoDaVacina: vi.fn<Servico['ligarPrecoDaVacina']>(),
  listarItensParaLigar: vi.fn<Servico['listarItensParaLigar']>(),
}))

vi.mock('@/service/parceiro/financeiro-integracoes-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }), store: {} }),
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn<(rota: string) => void>() }) }))

i18n.global.locale.value = 'pt'

function itemDaTabela(id: string, nome: string, tipo: TipoDeItem, precoCentavos: number) {
  return {
    id,
    tipo,
    nome,
    codigo: null,
    unidade: 'UN',
    precoCentavos,
    precoLivre: false,
    categoriaId: null,
    codigoServicoFiscal: null,
    itemListaServico: null,
    ncm: null,
    ativo: true,
  } satisfies ItemDePreco as ItemDePreco
}

const CONSULTA_CLINICA = itemDaTabela('i-consulta', 'Consulta clínica', 'SERVICO', 16000)
const CIRURGIA = itemDaTabela('i-cirurgia', 'Cirurgia grande', 'PROCEDIMENTO', 1000000)
const VACINA_V10 = itemDaTabela('i-v10', 'Vacina V10', 'VACINA', 9000)

function tipo(extra: Partial<TipoComPreco> = {}): TipoComPreco {
  return { id: 't1', nome: 'Consulta', kind: 'CONSULTA', ativo: true, semPreco: true, ...extra }
}

function vacina(extra: Partial<VacinaComPreco> = {}): VacinaComPreco {
  return { id: 'v1', nome: 'V10 (múltipla canina)', semPreco: true, ...extra }
}

function ligadoA(item: ItemDePreco) {
  return {
    item: {
      id: item.id,
      nome: item.nome,
      tipo: item.tipo,
      precoCentavos: item.precoCentavos,
      precoLivre: item.precoLivre,
    },
    semPreco: false,
  }
}

function mapa(extra: Partial<PrecosDasIntegracoes> = {}): PrecosDasIntegracoes {
  return {
    tiposDeAtendimento: [tipo(), tipo({ id: 't2', nome: 'Retorno', kind: 'RETORNO' })],
    vacinas: [vacina()],
    ...extra,
  }
}

const UiPaginaFalsa = {
  props: ['carregando', 'erro', 'resumo'],
  template: '<div><slot name="acoes" /><slot /></div>',
}

const montados: VueWrapper[] = []

async function montar() {
  const wrapper = mount(PrecosDoAtendimento, {
    global: {
      plugins: [i18n, PrimeVue, ToastService],
      stubs: {
        UiPagina: UiPaginaFalsa,
        UiVazioIlustrado: { props: ['titulo'], template: '<p class="vazio">{{ titulo }}</p>' },
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()

  return wrapper
}

function linha(wrapper: VueWrapper, nome: string) {
  return wrapper.find(`li[data-linha="${nome}"]`)
}

function seletor(wrapper: VueWrapper, nome: string) {
  return linha(wrapper, nome).findComponent(Select)
}

type Opcao = { valor: string; nome: string; jaCobra: string | null }

beforeEach(() => {
  vi.clearAllMocks()
  servico.obterPrecosDasIntegracoes.mockResolvedValue(mapa())
  servico.listarItensParaLigar.mockImplementation(async (tipos) =>
    [CONSULTA_CLINICA, CIRURGIA, VACINA_V10].filter((item) => tipos.includes(item.tipo)),
  )
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
})

describe('Preços do atendimento e das vacinas', () => {
  it('lista os tipos e as vacinas, com "sem preço" em destaque e a contagem na caixa', async () => {
    const wrapper = await montar()

    expect(linha(wrapper, 'Consulta').text()).toContain('Sem preço: entra a R$ 0')
    expect(linha(wrapper, 'V10 (múltipla canina)').text()).toContain('Sem preço: entra a R$ 0')
    expect(wrapper.find('[data-caixa="tipo"]').text()).toContain('2 sem preço')
    expect(wrapper.find('[data-caixa="vacina"]').text()).toContain('1 sem preço')
  })

  it('o seletor do tipo não tem vacina; o da vacina só tem vacina', async () => {
    const wrapper = await montar()

    expect(servico.listarItensParaLigar).toHaveBeenCalledWith(
      ['SERVICO', 'PROCEDIMENTO', 'OUTRO'],
      {
        parceiroId: 'p1',
      },
    )
    expect(servico.listarItensParaLigar).toHaveBeenCalledWith(['VACINA'], { parceiroId: 'p1' })

    const doTipo = seletor(wrapper, 'Consulta').props('options') as Opcao[]
    const daVacina = seletor(wrapper, 'V10 (múltipla canina)').props('options') as Opcao[]

    expect(doTipo.map((o) => o.nome)).toEqual(['Consulta clínica', 'Cirurgia grande'])
    expect(daVacina.map((o) => o.nome)).toEqual(['Vacina V10'])
  })

  it('escolher o item liga na hora e a linha mostra o preço; o outro tipo vê "já cobra"', async () => {
    servico.ligarPrecoDoTipo.mockResolvedValue(tipo(ligadoA(CONSULTA_CLINICA)))
    const wrapper = await montar()

    seletor(wrapper, 'Consulta').vm.$emit('update:modelValue', 'i-consulta')
    await flushPromises()

    expect(servico.ligarPrecoDoTipo).toHaveBeenCalledWith('t1', 'i-consulta', { parceiroId: 'p1' })
    expect(linha(wrapper, 'Consulta').text()).toMatch(/Entra na conta a R\$\s160,00/)
    expect(linha(wrapper, 'Consulta').text()).toContain('Soltar')

    const doRetorno = seletor(wrapper, 'Retorno').props('options') as Opcao[]
    expect(doRetorno.find((o) => o.valor === 'i-consulta')?.jaCobra).toBe('Consulta')
  })

  it('o item que já cobra outro tipo volta com a frase e o seletor volta ao que era', async () => {
    servico.obterPrecosDasIntegracoes.mockResolvedValue(
      mapa({
        tiposDeAtendimento: [
          tipo(ligadoA(CONSULTA_CLINICA)),
          tipo({ id: 't2', nome: 'Retorno', kind: 'RETORNO' }),
        ],
      }),
    )
    servico.ligarPrecoDoTipo.mockRejectedValue(
      new ApiError('Este item não serve.', 409, undefined, 'ITEM_JA_VINCULADO', {
        codigo: 'PRECO_VINCULO_INVALIDO',
        detalhes: { tipoDeAtendimentoId: 't1' },
      }),
    )
    const wrapper = await montar()

    seletor(wrapper, 'Retorno').vm.$emit('update:modelValue', 'i-consulta')
    await flushPromises()

    expect(linha(wrapper, 'Retorno').text()).toContain(
      'Este item já cobra Consulta. Solte lá primeiro.',
    )
    expect(seletor(wrapper, 'Retorno').props('modelValue')).toBeNull()
    expect(linha(wrapper, 'Retorno').text()).toContain('Sem preço')
  })

  it('o item de outro tipo ganha a frase do que serve', async () => {
    servico.ligarPrecoDaVacina.mockRejectedValue(
      new ApiError('Este item não serve.', 409, undefined, 'TIPO_DO_ITEM', {
        codigo: 'PRECO_VINCULO_INVALIDO',
        detalhes: { tiposAceitos: ['VACINA'] },
      }),
    )
    const wrapper = await montar()

    seletor(wrapper, 'V10 (múltipla canina)').vm.$emit('update:modelValue', 'i-consulta')
    await flushPromises()

    expect(linha(wrapper, 'V10 (múltipla canina)').text()).toContain(
      'Este item não serve para vacina',
    )
  })

  it('"Soltar" tira o vínculo e a linha volta a "sem preço"', async () => {
    servico.obterPrecosDasIntegracoes.mockResolvedValue(
      mapa({ vacinas: [vacina(ligadoA(VACINA_V10))] }),
    )
    servico.ligarPrecoDaVacina.mockResolvedValue(vacina())
    const wrapper = await montar()

    expect(linha(wrapper, 'V10 (múltipla canina)').text()).toMatch(/R\$\s90,00/)

    const soltar = linha(wrapper, 'V10 (múltipla canina)')
      .findAll('button')
      .find((botao) => botao.text().includes('Soltar'))!
    await soltar.trigger('click')
    await flushPromises()

    expect(servico.ligarPrecoDaVacina).toHaveBeenCalledWith('v1', null, { parceiroId: 'p1' })
    expect(linha(wrapper, 'V10 (múltipla canina)').text()).toContain('Sem preço: entra a R$ 0')
  })

  it('duas telas ao mesmo tempo (ALVO_JA_VINCULADO) pedem para recarregar', async () => {
    servico.ligarPrecoDoTipo.mockRejectedValue(
      new ApiError('Este item não serve.', 409, undefined, 'ALVO_JA_VINCULADO', {
        codigo: 'PRECO_VINCULO_INVALIDO',
      }),
    )
    const wrapper = await montar()

    seletor(wrapper, 'Consulta').vm.$emit('update:modelValue', 'i-cirurgia')
    await flushPromises()

    const recarregar = linha(wrapper, 'Consulta')
      .findAll('button')
      .find((botao) => botao.text().includes('Recarregar'))
    expect(recarregar).toBeDefined()

    await recarregar!.trigger('click')
    await flushPromises()

    expect(servico.obterPrecosDasIntegracoes).toHaveBeenCalledTimes(2)
  })
})
