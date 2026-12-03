/**
 * Financeiro › Relatórios › Sem cobrar (PJ-XD55WI). As regras: o período padrão de 30 dias, o teto
 * de 92 e o nome do item tirado. A tela: as abas (reservas só com o hotel), o período (as falhas
 * sem ele), cada linha com o paciente, o dia, a conta e o selo, "Ver a conta" no caixa e "Abrir
 * conta" na gaveta do atendimento, a frase de quem tirou o quê, as falhas com o código, a paginação
 * até o cursor vir nulo (e o recomeço no cursor vencido), o vazio, o período longo demais e a
 * ajuda.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import DatePicker from 'primevue/datepicker'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type {
  PaginaDePendencias,
  PendenciaDoRelatorio,
} from '@/service/parceiro/financeiro-integracoes-service'

import { itemTirado, passaDoTeto, periodoPadrao } from '../sem-cobrar'
import SemCobrarDoFinanceiro from '../SemCobrarDoFinanceiro.vue'

type Integracoes = typeof import('@/service/parceiro/financeiro-integracoes-service')

const servico = vi.hoisted(() => ({ listarPendencias: vi.fn<Integracoes['listarPendencias']>() }))
const conta = vi.hoisted(() => ({
  hotel: true,
  caixa: true,
  push: vi.fn<(destino: unknown) => void>(),
}))

vi.mock('@/service/parceiro/financeiro-integracoes-service', async (importOriginal) => ({
  ...(await importOriginal<Integracoes>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    parceiroQuery: () => ({ parceiroId: 'p1' }),
    store: {
      modulo: (m: string) => (m === 'HOTEL' && conta.hotel ? { podeLer: true } : null),
      temPermissao: (p: string) => p !== 'caixa.operar' || conta.caixa,
    },
  }),
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})
vi.mock('vue-router', () => ({ useRouter: () => ({ push: conta.push }) }))

i18n.global.locale.value = 'pt'

function texto(w: { element: Node }) {
  const partes: string[] = []
  const andar = document.createTreeWalker(w.element, NodeFilter.SHOW_TEXT)
  while (andar.nextNode()) partes.push(andar.currentNode.textContent ?? '')
  return partes.join(' ').replace(/\s+/g, ' ').trim()
}

const resumo = (extra: Partial<NonNullable<PendenciaDoRelatorio['conta']>> = {}) => ({
  id: 'c1',
  numero: 1234,
  status: 'ABERTA' as const,
  origem: 'ATENDIMENTO' as const,
  totalCentavos: 24000,
  recebidoCentavos: 0,
  saldoCentavos: 24000,
  itensSemPreco: 0,
  ...extra,
})

const pagina = (itens: PendenciaDoRelatorio[], proximoCursor: string | null = null) =>
  ({ itens, proximoCursor }) as PaginaDePendencias

const gaveta = {
  props: ['titulo', 'visible'],
  emits: ['update:visible'],
  template: '<div v-if="visible"><h2>{{ titulo }}</h2><slot /><slot name="pe" /></div>',
}
const ContaDoAtendimentoGaveta = {
  props: ['atendimentoId', 'visible'],
  template: '<div v-if="visible" class="gaveta-da-conta">{{ atendimentoId }}</div>',
}

const montados: VueWrapper[] = []

async function tela() {
  const wrapper = mount(SemCobrarDoFinanceiro, {
    global: {
      plugins: [i18n, PrimeVue],
      stubs: {
        CadastroGaveta: gaveta,
        ContaDoAtendimentoGaveta,
        UiVazioIlustrado: {
          props: ['titulo', 'texto'],
          template: '<p class="vazio">{{ titulo }} {{ texto }}</p>',
        },
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

async function aba(wrapper: VueWrapper, rotulo: string) {
  const botao = wrapper
    .findAll('[data-aba-sem-cobrar] button')
    .find((b) => b.text().includes(rotulo))
  await botao!.trigger('click')
  await flushPromises()
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-03T15:00:00-03:00'))
  servico.listarPendencias.mockReset()
  conta.push.mockReset()
  conta.hotel = true
  conta.caixa = true
})

afterEach(() => {
  while (montados.length) montados.pop()!.unmount()
  vi.useRealTimers()
})

describe('as regras do que ficou sem cobrar', () => {
  it('o período padrão são os 30 dias até hoje; o teto é de 92', () => {
    const [de, ate] = periodoPadrao('2026-12-03')
    expect(de.toDateString()).toBe(new Date(2026, 10, 3).toDateString())
    expect(ate.toDateString()).toBe(new Date(2026, 11, 3).toDateString())
    expect(passaDoTeto(new Date(2026, 8, 2), new Date(2026, 11, 3))).toBe(false)
    expect(passaDoTeto(new Date(2026, 8, 1), new Date(2026, 11, 3))).toBe(true)
  })

  it('o item tirado pelo que a integração lançou; o desconhecido vira "um item"', () => {
    expect(itemTirado('perna-do-atendimento')).toBe('consulta')
    expect(itemTirado('atendimento')).toBe('consulta')
    expect(itemTirado('ato-clinico')).toBe('procedimento')
    expect(itemTirado('aplicacao-de-vacina')).toBe('vacina')
    expect(itemTirado('diaria-da-hospedagem')).toBe('diaria')
    expect(itemTirado('qualquer-outro')).toBe('item')
    expect(itemTirado(undefined)).toBe('item')
  })
})

describe('Relatórios › Sem cobrar', () => {
  it('abre nos atendimentos dos últimos 30 dias, com o paciente, o dia, a conta e o selo', async () => {
    servico.listarPendencias.mockResolvedValue(
      pagina([
        {
          tipo: 'ATENDIMENTOS',
          origemId: 'a1',
          dia: '2026-12-01',
          pacienteNome: 'Thor',
          situacao: 'CONTA_ABERTA',
          conta: resumo({ itensSemPreco: 1 }),
        },
      ]),
    )
    const wrapper = await tela()

    expect(servico.listarPendencias).toHaveBeenCalledWith(
      { tipo: 'ATENDIMENTOS', de: '2026-11-03', ate: '2026-12-03', cursor: null },
      { parceiroId: 'p1' },
    )
    expect(texto(wrapper.find('[data-descricao]'))).toBe(
      'Finalizados de 03/11/2026 a 03/12/2026, com a conta ainda aberta, cancelada ou sem conta.',
    )
    const linha = texto(wrapper.find('[data-pendencia="ATENDIMENTOS"]'))
    expect(linha).toContain('Thor')
    expect(linha).toMatch(/Finalizado em 01\/12\/2026 · Conta nº 1234: falta receber R\$\s240,00/)
    expect(linha).toContain('1 item sem preço: confira o valor antes de cobrar.')
    expect(wrapper.find('[data-situacao]').text()).toBe('Conta aberta')

    await wrapper.find('[data-ver-conta]').trigger('click')
    expect(conta.push).toHaveBeenCalledWith('/clinica/caixa/conta/c1')
  })

  it('sem conta: "Abrir conta" abre a gaveta da conta do atendimento, e a aba se lê de novo ao fechar', async () => {
    servico.listarPendencias.mockResolvedValue(
      pagina([
        {
          tipo: 'ATENDIMENTOS',
          origemId: 'a2',
          dia: '2026-12-02',
          pacienteNome: 'Mel',
          situacao: 'SEM_CONTA',
          conta: null,
        },
        {
          tipo: 'ATENDIMENTOS',
          origemId: 'a3',
          dia: '2026-12-02',
          pacienteNome: 'Bob',
          situacao: 'CONTA_CANCELADA',
          conta: resumo({ id: 'c9', numero: 9, status: 'CANCELADA' }),
        },
      ]),
    )
    const wrapper = await tela()

    const [mel, bob] = wrapper.findAll('[data-pendencia]')
    expect(texto(mel!)).toContain('Sem conta')
    expect(mel!.find('[data-ver-conta]').exists()).toBe(false)
    expect(bob!.find('[data-abrir-conta]').text()).toBe('Abrir nova conta')
    expect(texto(bob!)).toContain('Conta nº 9 cancelada')

    await mel!.find('[data-abrir-conta]').trigger('click')
    await flushPromises()
    expect(wrapper.find('.gaveta-da-conta').text()).toBe('a2')

    servico.listarPendencias.mockClear()
    wrapper.findComponent(ContaDoAtendimentoGaveta).vm.$emit('update:visible', false)
    await flushPromises()
    expect(servico.listarPendencias).toHaveBeenCalledTimes(1)
  })

  it('itens tirados: quem tirou o quê, de que conta e quando', async () => {
    servico.listarPendencias.mockResolvedValue(pagina([]))
    const wrapper = await tela()
    servico.listarPendencias.mockResolvedValue(
      pagina([
        {
          tipo: 'ITENS_TIRADOS',
          origemId: 'a1',
          fonte: 'ATENDIMENTO',
          dia: '2026-12-01',
          referenciaTipo: 'perna-do-atendimento',
          removidoEm: '2026-12-01T13:32:00.000Z',
          removidoPorId: 'u1',
          removidoPorNome: 'Ana Souza',
          conta: resumo({ status: 'FECHADA', saldoCentavos: 0 }),
        },
        {
          tipo: 'ITENS_TIRADOS',
          origemId: 'a2',
          fonte: 'ATENDIMENTO',
          dia: '2026-12-02',
          referenciaTipo: 'ato-clinico',
          removidoEm: '2026-12-02T12:05:00.000Z',
          removidoPorId: null,
          removidoPorNome: null,
          conta: resumo({ id: 'c2', numero: 77, saldoCentavos: 0 }),
        },
      ]),
    )
    await aba(wrapper, 'Itens tirados')

    expect(servico.listarPendencias).toHaveBeenLastCalledWith(
      { tipo: 'ITENS_TIRADOS', de: '2026-11-03', ate: '2026-12-03', cursor: null },
      { parceiroId: 'p1' },
    )
    const frases = wrapper.findAll('[data-frase]').map((f) => f.text())
    expect(frases).toEqual([
      'Ana Souza tirou a consulta da conta nº 1234 em 01/12 às 10:32.',
      'Alguém da equipe tirou um procedimento da conta nº 77 em 02/12 às 09:05.',
    ])
    expect(texto(wrapper.findAll('[data-pendencia]')[0]!)).toContain('Conta nº 1234 fechada')
    expect(texto(wrapper.findAll('[data-pendencia]')[1]!)).toContain('Conta nº 77 aberta')
    expect(wrapper.findAll('[data-ver-conta]')).toHaveLength(2)
  })

  it('falhas: sem período, com o porquê, o código e as tentativas', async () => {
    servico.listarPendencias.mockResolvedValue(pagina([]))
    const wrapper = await tela()
    servico.listarPendencias.mockResolvedValue(
      pagina([
        {
          tipo: 'FALHAS',
          origemId: 'a5',
          fonte: 'ATENDIMENTO',
          falha: {
            codigo: 'FINANCEIRO_CLIENTE_INDISPONIVEL',
            tentativas: 3,
            proximaTentativaEm: '2026-12-03T21:00:00.000Z',
          },
        },
        {
          tipo: 'FALHAS',
          origemId: 'v1',
          fonte: 'APLICACAO_DE_VACINA',
          falha: {
            codigo: 'COMANDA_ABAIXO_DO_RECEBIDO',
            tentativas: 4,
            proximaTentativaEm: '2026-12-03T21:30:00.000Z',
          },
        },
      ]),
    )
    await aba(wrapper, 'Falhas')

    expect(servico.listarPendencias).toHaveBeenLastCalledWith(
      expect.objectContaining({ tipo: 'FALHAS', cursor: null }),
      { parceiroId: 'p1' },
    )
    expect(wrapper.find('[data-periodo-sem-cobrar]').exists()).toBe(false)
    const [atendimento, vacina] = wrapper.findAll('[data-pendencia="FALHAS"]')
    expect(texto(atendimento!)).toContain('A conta do atendimento não foi atualizada')
    expect(texto(atendimento!)).toContain(
      'O cliente está inativo, anonimizado ou mesclado: corrija o cadastro.',
    )
    expect(atendimento!.find('[data-codigo]').text()).toBe('FINANCEIRO_CLIENTE_INDISPONIVEL')
    expect(texto(atendimento!)).toContain('3 tentativas; a próxima em 03/12 às 18:00.')
    expect(atendimento!.find('[data-abrir-conta]').text()).toBe('Ver a conta')
    expect(texto(vacina!)).toContain('A vacina aplicada não entrou na conta')
    expect(texto(vacina!)).toContain('O financeiro não conseguiu acertar a conta.')
    expect(vacina!.find('[data-codigo]').text()).toBe('COMANDA_ABAIXO_DO_RECEBIDO')
    expect(vacina!.find('button').exists()).toBe(false)
  })

  it('pagina até o cursor vir nulo; o cursor vencido recomeça da primeira página', async () => {
    const item = (id: string): PendenciaDoRelatorio => ({
      tipo: 'ATENDIMENTOS',
      origemId: id,
      dia: '2026-12-01',
      pacienteNome: id,
      situacao: 'SEM_CONTA',
      conta: null,
    })
    servico.listarPendencias.mockResolvedValueOnce(pagina([item('p1')], 'k1'))
    const wrapper = await tela()

    servico.listarPendencias.mockResolvedValueOnce(pagina([item('p2')], 'k2'))
    await wrapper.find('[data-carregar-mais] button, button[data-carregar-mais]').trigger('click')
    await flushPromises()
    expect(servico.listarPendencias).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: 'k1' }),
      { parceiroId: 'p1' },
    )
    expect(wrapper.findAll('[data-pendencia]')).toHaveLength(2)

    servico.listarPendencias.mockRejectedValueOnce(
      new ApiError('Cursor inválido', 400, undefined, undefined, { codigo: 'CURSOR_INVALIDO' }),
    )
    servico.listarPendencias.mockResolvedValueOnce(pagina([item('p1'), item('p2'), item('p3')]))
    await wrapper.find('button[data-carregar-mais]').trigger('click')
    await flushPromises()
    expect(servico.listarPendencias).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: null }),
      { parceiroId: 'p1' },
    )
    expect(wrapper.findAll('[data-pendencia]')).toHaveLength(3)
    expect(wrapper.find('button[data-carregar-mais]').exists()).toBe(false)
  })

  it('vazio: "Nada ficou sem cobrar neste período."', async () => {
    servico.listarPendencias.mockResolvedValue(pagina([]))
    const wrapper = await tela()

    expect(texto(wrapper.find('.vazio'))).toBe(
      'Nada ficou sem cobrar neste período. O atendimento finalizado aparece aqui enquanto a conta dele não fecha.',
    )
  })

  it('período longo demais: avisa antes e não pede; a recusa da API também se explica', async () => {
    servico.listarPendencias.mockResolvedValue(pagina([]))
    const wrapper = await tela()
    servico.listarPendencias.mockClear()

    wrapper
      .findComponent(DatePicker)
      .vm.$emit('update:modelValue', [new Date(2026, 7, 1), new Date(2026, 11, 3)])
    await flushPromises()
    expect(servico.listarPendencias).not.toHaveBeenCalled()
    expect(wrapper.find('[data-longo-demais]').text()).toBe(
      'O período vai até 92 dias: escolha um período menor.',
    )

    servico.listarPendencias.mockRejectedValue(
      new ApiError('Período inválido', 400, undefined, 'LONGO_DEMAIS', {
        codigo: 'FINANCEIRO_PERIODO_INVALIDO',
      }),
    )
    wrapper
      .findComponent(DatePicker)
      .vm.$emit('update:modelValue', [new Date(2026, 9, 1), new Date(2026, 11, 3)])
    await flushPromises()
    expect(wrapper.find('[data-erro]').text()).toBe(
      'O período vai até 92 dias: escolha um período menor.',
    )
  })

  it('reservas só com o hotel; sem caixa.operar, sem os botões da conta', async () => {
    servico.listarPendencias.mockResolvedValue(
      pagina([
        {
          tipo: 'ATENDIMENTOS',
          origemId: 'a1',
          dia: '2026-12-01',
          pacienteNome: 'Thor',
          situacao: 'CONTA_ABERTA',
          conta: resumo(),
        },
      ]),
    )
    let wrapper = await tela()
    expect(wrapper.find('[data-aba-sem-cobrar]').text()).toContain('Reservas')
    wrapper.unmount()
    montados.pop()

    conta.hotel = false
    conta.caixa = false
    wrapper = await tela()
    expect(wrapper.find('[data-aba-sem-cobrar]').text()).not.toContain('Reservas')
    expect(wrapper.find('[data-ver-conta]').exists()).toBe(false)
    expect(wrapper.find('[data-abrir-conta]').exists()).toBe(false)
  })

  it('a ajuda explica cada aba e o período', async () => {
    servico.listarPendencias.mockResolvedValue(pagina([]))
    const wrapper = await tela()
    ;(wrapper.vm as unknown as { abrirAjuda: () => void }).abrirAjuda()
    await flushPromises()

    const ajuda = texto(wrapper.find('[data-ajuda-sem-cobrar]'))
    expect(ajuda).toContain('Itens tirados')
    expect(ajuda).toContain('Começa nos últimos 30 dias até hoje e vai até 92 dias.')
  })
})
