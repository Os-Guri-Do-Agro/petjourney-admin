/**
 * Os exames do paciente na ficha (PJ-SIA2RA): o histórico do mais recente, "Ver mais" pelo cursor, e
 * a evolução que só abre quando a pessoa escolhe o parâmetro, um gráfico por parâmetro.
 */
import { flushPromises, mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import MultiSelect from 'primevue/multiselect'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import type {
  ItemDoHistorico,
  SerieDeExames,
  SerieDoParametro,
} from '@/service/parceiro/exames-service'

import ExamesDoPaciente from '../ExamesDoPaciente.vue'
import GraficoDoParametro from '../GraficoDoParametro.vue'

type Servico = typeof import('@/service/parceiro/exames-service')

const servico = vi.hoisted(() => ({
  historicoDeExames: vi.fn<Servico['historicoDeExames']>(),
  serieDeExames: vi.fn<Servico['serieDeExames']>(),
}))

vi.mock('@/service/parceiro/exames-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))

i18n.global.locale.value = 'pt'

function item(id: string, extra: Partial<ItemDoHistorico> = {}): ItemDoHistorico {
  return {
    id,
    pedidoId: `ped-${id}`,
    exameNome: 'Perfil bioquímico',
    grupo: 'LABORATORIO',
    dataDaColeta: '2026-12-10',
    dataDoResultado: '2026-12-10',
    valores: 2,
    foraDaFaixa: 0,
    temCritico: false,
    contatoRegistrado: false,
    liberado: false,
    retificacao: false,
    atendimentoAnulado: false,
    ...extra,
  }
}

function serie(codigo: string, nome: string, extra: Partial<SerieDoParametro> = {}) {
  return {
    codigo,
    nome,
    unidade: 'mg/dL',
    casas: 1,
    truncado: false,
    pontos: [
      {
        data: '2026-12-03',
        valor: 1.6,
        faixaMin: 0.8,
        faixaMax: 1.8,
        flag: 'DENTRO',
        resultadoId: 'r1',
      },
      {
        data: '2026-12-10',
        valor: 2.4,
        faixaMin: 0.8,
        faixaMax: 1.8,
        flag: 'ACIMA',
        resultadoId: 'r2',
      },
    ],
    ...extra,
  } as SerieDoParametro
}

const SERIE: SerieDeExames = {
  parametros: [serie('CREATININA', 'Creatinina'), serie('UREIA', 'Ureia', { truncado: true })],
  parametrosOmitidos: 0,
}

const montados: VueWrapper[] = []

async function montar() {
  const wrapper = mount(ExamesDoPaciente, {
    props: { pacienteId: 'pac-1' },
    global: { plugins: [i18n, PrimeVue], stubs: { RouterLink: RouterLinkStub } },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  servico.historicoDeExames.mockReset()
  servico.serieDeExames.mockReset()
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
})

describe('ExamesDoPaciente', () => {
  it('lista do mais recente, com o crítico sem contato, e "Ver mais" segue o cursor', async () => {
    servico.historicoDeExames
      .mockResolvedValueOnce({
        itens: [
          item('r2', { temCritico: true, foraDaFaixa: 1 }),
          item('r1', { liberado: true, retificacao: true }),
        ],
        proximoCursor: 'c2',
      })
      .mockResolvedValueOnce({ itens: [item('r0')], proximoCursor: null })
    servico.serieDeExames.mockResolvedValue(SERIE)
    const wrapper = await montar()

    expect(servico.historicoDeExames).toHaveBeenCalledWith(
      'pac-1',
      { cursor: null, limit: 5 },
      { parceiroId: 'p1' },
    )
    const linhas = wrapper.findAll('[data-resultado]')
    expect(linhas.map((l) => l.attributes('data-resultado'))).toEqual(['r2', 'r1'])
    expect(linhas[0]!.text()).toContain('Crítico sem contato')
    expect(linhas[0]!.text()).toContain('1 fora da faixa')
    expect(linhas[1]!.text()).toContain('no app · retificado')
    expect(wrapper.findAllComponents(RouterLinkStub)[0]!.props('to')).toBe('/clinica/resultados/r2')

    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Ver mais')!
      .trigger('click')
    await flushPromises()
    expect(servico.historicoDeExames).toHaveBeenLastCalledWith(
      'pac-1',
      { cursor: 'c2', limit: 5 },
      { parceiroId: 'p1' },
    )
    expect(wrapper.findAll('[data-resultado]')).toHaveLength(3)
  })

  it('a evolução abre só com o parâmetro escolhido, um gráfico para cada', async () => {
    servico.historicoDeExames.mockResolvedValue({ itens: [item('r2')], proximoCursor: null })
    servico.serieDeExames.mockResolvedValue(SERIE)
    const wrapper = await montar()

    expect(servico.serieDeExames).toHaveBeenCalledWith('pac-1', [], { parceiroId: 'p1' })
    expect(wrapper.findAllComponents(GraficoDoParametro)).toHaveLength(0)

    wrapper.findComponent(MultiSelect).vm.$emit('update:modelValue', ['CREATININA'])
    await flushPromises()
    const graficos = wrapper.findAllComponents(GraficoDoParametro)
    expect(graficos).toHaveLength(1)
    expect(graficos[0]!.findAll('[data-ponto]')).toHaveLength(2)
    expect(graficos[0]!.find('[data-faixa]').exists()).toBe(true)
    /* O detalhe abre no mais recente. */
    expect(graficos[0]!.find('[data-detalhe]').text()).toContain('2,4')
    expect(graficos[0]!.find('[data-detalhe]').text()).toContain('Acima')

    await graficos[0]!.findAll('[data-ponto]')[0]!.trigger('click')
    expect(graficos[0]!.find('[data-detalhe]').text()).toContain('1,6')

    wrapper.findComponent(MultiSelect).vm.$emit('update:modelValue', ['CREATININA', 'UREIA'])
    await flushPromises()
    const dois = wrapper.findAllComponents(GraficoDoParametro)
    expect(dois.map((g) => g.attributes('data-parametro'))).toEqual(['CREATININA', 'UREIA'])
    expect(dois[1]!.text()).toContain('O gráfico mostra os 2 resultados mais recentes; havia mais.')
  })

  it('sem resultado, o vazio e nenhuma leitura da série', async () => {
    servico.historicoDeExames.mockResolvedValue({ itens: [], proximoCursor: null })
    const wrapper = await montar()

    expect(wrapper.text()).toContain('Nenhum resultado de exame finalizado')
    expect(servico.serieDeExames).not.toHaveBeenCalled()
    expect(wrapper.find('[data-evolucao]').exists()).toBe(false)
  })
})
