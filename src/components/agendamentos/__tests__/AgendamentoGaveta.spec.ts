/**
 * A gaveta do horário depois da chegada e do desfazer (pedido do Luís, 20/12/2026: "quando marco
 * chegada, o modal deveria atualizar sozinho, fazer novamente a busca das informações"): ela lê o
 * horário e a triagem de novo e mostra a sala sem fechar e reabrir; a releitura do dia que volta
 * atrasada não a leva de volta ao estado de antes; e o desfazer da faixa da agenda faz o caminho
 * contrário.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import type { Agendamento, Mutacao } from '@/service/parceiro/agenda-service'
import type { Triagem } from '@/service/parceiro/triagem-service'

import AgendamentoGaveta from '../AgendamentoGaveta.vue'

type Agenda = typeof import('@/service/parceiro/agenda-service')
type ServicoDaTriagem = typeof import('@/service/parceiro/triagem-service')

const agenda = vi.hoisted(() => ({
  obterAgendamento: vi.fn<Agenda['obterAgendamento']>(),
  listarAvisosDoAgendamento: vi.fn<Agenda['listarAvisosDoAgendamento']>(),
}))

const triagemApi = vi.hoisted(() => ({
  lerTriagem: vi.fn<ServicoDaTriagem['lerTriagem']>(),
  chegarComTriagem: vi.fn<ServicoDaTriagem['chegarComTriagem']>(),
  lerEscala: vi.fn<ServicoDaTriagem['lerEscala']>(() => new Promise(() => {})),
}))

vi.mock('@/service/parceiro/agenda-service', async (importOriginal) => ({
  ...(await importOriginal<Agenda>()),
  ...agenda,
}))
vi.mock('@/service/parceiro/triagem-service', async (importOriginal) => ({
  ...(await importOriginal<ServicoDaTriagem>()),
  ...triagemApi,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    store: {
      parceiroNome: 'Clínica Demo',
      modulo: () => ({ podeLer: true }),
      temPermissao: () => true,
    },
    parceiroQuery: () => ({ parceiroId: 'p1' }),
  }),
}))
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRouter: () => ({ push: vi.fn<(destino: string) => void>() }),
}))

i18n.global.locale.value = 'pt'

const FUSO = 'America/Sao_Paulo'

function horario(extra: Partial<Agendamento> = {}): Agendamento {
  return {
    id: 'ag1',
    versao: 2,
    status: 'AGENDADO',
    origem: 'RECEPCAO',
    encaixe: false,
    inicio: '2026-12-18T10:00:00-03:00',
    fim: '2026-12-18T11:00:00-03:00',
    duracaoMinutos: 60,
    paciente: {
      id: 'p1',
      nome: 'Fubá',
      especie: 'CACHORRO',
      clienteId: 'c1',
      clienteNome: 'Bruna Castro',
      fotoUrl: null,
    },
    profissionalId: 'pro1',
    tipoId: 'tipo1',
    salaIds: [],
    grupoId: null,
    observacao: null,
    confirmadoEm: null,
    confirmadoPor: null,
    chegadaEm: null,
    iniciadoEm: null,
    finalizadoEm: null,
    canceladoEm: null,
    motivoCancelamento: null,
    canceladoPor: null,
    atendimentoId: null,
    pedidoId: null,
    remarcadoDeId: null,
    faltaEm: null,
    reagendadoComoId: null,
    criadoPorId: null,
    criadoEm: '2026-12-16T19:27:00-03:00',
    atualizadoEm: '2026-12-16T19:27:00-03:00',
    conflitos: [],
    ...extra,
  }
}

const NA_SALA = horario({
  versao: 3,
  status: 'AGUARDANDO',
  chegadaEm: '2026-12-18T10:02:00-03:00',
})

function triagem(extra: Partial<Triagem> = {}): Triagem {
  return {
    id: 'ag1',
    agendamentoId: 'ag1',
    existe: false,
    cor: null,
    nivel: null,
    nivelEfetivo: 4,
    queixa: null,
    sinalDeAtencao: false,
    faltaClassificar: false,
    faltaReavaliar: false,
    sinalEm: null,
    proximaChamadaEm: null,
    cadastroRapido: false,
    clienteRepetidoId: null,
    origem: null,
    registradaEm: null,
    classificadaEm: null,
    classificadaPorProfissionalId: null,
    classificadaPorProfissionalNome: null,
    versao: 0,
    status: 'AGENDADO',
    chegadaEm: null,
    esperaMinutos: null,
    alvoMinutos: null,
    acimaDoAlvo: false,
    ...extra,
  }
}

const TRIAGEM_NA_SALA = triagem({
  existe: true,
  versao: 1,
  status: 'AGUARDANDO',
  queixa: 'vomitando desde ontem',
  sinalDeAtencao: true,
  faltaClassificar: true,
  sinalEm: '2026-12-18T10:02:00-03:00',
  proximaChamadaEm: '2026-12-18T10:12:00-03:00',
  chegadaEm: '2026-12-18T10:02:00-03:00',
})

function chegada(): Mutacao {
  return {
    id: 'ag1',
    agendamentos: [NA_SALA],
    desfazerToken: 'tok',
    desfazerAte: '2026-12-18T13:02:15.000Z',
    removidos: [],
  }
}

const montados: VueWrapper[] = []

async function montar(agendamento: Agendamento) {
  const wrapper = mount(AgendamentoGaveta, {
    props: {
      agendamento,
      visible: true,
      fuso: FUSO,
      profissionais: [{ id: 'pro1', nome: 'Portal Demo' }],
      salas: [],
      tipos: [
        {
          id: 'tipo1',
          nome: 'Cirurgia',
          kind: 'CIRURGIA',
          ativo: true,
          duracaoMinutos: 60,
        } as never,
      ],
      podeEscrever: true,
      podeObito: false,
      hoje: '2026-12-18',
      relogio: new Date('2026-12-18T09:50:00-03:00'),
    },
    global: {
      plugins: [i18n, PrimeVue],
      stubs: {
        Drawer: {
          template:
            '<div class="gaveta"><slot name="header" /><slot /><slot name="footer" /></div>',
        },
        RouterLink: { props: ['to'], template: '<a :data-to="String(to)"><slot /></a>' },
        LigarAoAppGaveta: true,
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

const situacao = (wrapper: VueWrapper) => wrapper.find('[data-situacao]').text()

function botao(wrapper: VueWrapper, rotulo: string) {
  const achado = wrapper.findAll('button').find((item) => item.text().includes(rotulo))
  if (!achado) throw new Error(`sem o botão "${rotulo}"`)
  return achado
}

beforeEach(() => {
  agenda.obterAgendamento.mockReset()
  agenda.listarAvisosDoAgendamento.mockReset()
  agenda.listarAvisosDoAgendamento.mockResolvedValue({
    itens: [],
    proximoCursor: null,
    fuso: FUSO,
    semCanalNoApp: false,
  } as never)
  triagemApi.lerTriagem.mockReset()
  triagemApi.chegarComTriagem.mockReset()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-18T10:02:30-03:00'))
})

afterEach(() => {
  vi.useRealTimers()
  while (montados.length) montados.pop()?.unmount()
})

describe('AgendamentoGaveta', () => {
  it('depois da chegada, lê o horário e a triagem de novo e mostra a sala sem reabrir', async () => {
    triagemApi.lerTriagem.mockResolvedValueOnce(triagem()).mockResolvedValueOnce(TRIAGEM_NA_SALA)
    triagemApi.chegarComTriagem.mockResolvedValue(chegada())
    agenda.obterAgendamento.mockResolvedValue(NA_SALA)

    const wrapper = await montar(horario())
    expect(situacao(wrapper)).toBe('Agendado')
    expect(wrapper.text()).toContain('Triagem na chegada')

    await botao(wrapper, 'Marcar chegada').trigger('click')
    await flushPromises()

    expect(triagemApi.chegarComTriagem).toHaveBeenCalledWith('ag1', 2, null, expect.any(String), {
      parceiroId: 'p1',
    })
    expect(wrapper.emitted('mudou')?.[0]?.[0]).toEqual(chegada())
    /* A página ainda não aplicou: a gaveta já mostra a sala, com o horário e a triagem relidos. */
    expect(agenda.obterAgendamento).toHaveBeenCalledTimes(1)
    expect(agenda.obterAgendamento).toHaveBeenCalledWith('ag1', { parceiroId: 'p1' })
    expect(triagemApi.lerTriagem).toHaveBeenCalledTimes(2)
    expect(situacao(wrapper)).toBe('Aguardando')
    expect(wrapper.text()).toContain('Falta triar')
    expect(wrapper.text()).toContain('Equipe chamada às 10:02')
    expect(botao(wrapper, 'Iniciar atendimento').exists()).toBe(true)
  })

  it('a releitura do dia que volta atrasada não leva a gaveta ao estado de antes', async () => {
    triagemApi.lerTriagem.mockResolvedValueOnce(triagem()).mockResolvedValue(TRIAGEM_NA_SALA)
    triagemApi.chegarComTriagem.mockResolvedValue(chegada())
    agenda.obterAgendamento.mockResolvedValue(NA_SALA)

    const wrapper = await montar(horario())
    await botao(wrapper, 'Marcar chegada').trigger('click')
    await flushPromises()

    /* A página aplica a chegada e, logo depois, recebe o dia lido antes dela. */
    await wrapper.setProps({ agendamento: NA_SALA })
    await wrapper.setProps({ agendamento: horario() })
    await flushPromises()

    expect(situacao(wrapper)).toBe('Aguardando')
    expect(wrapper.text()).not.toContain('Marcar chegada')
  })

  it('o desfazer da faixa da agenda: a situação volta e a gaveta relê o horário e a triagem', async () => {
    const desfeito = horario({ versao: 4 })
    triagemApi.lerTriagem.mockResolvedValueOnce(TRIAGEM_NA_SALA).mockResolvedValueOnce(triagem())
    agenda.obterAgendamento.mockResolvedValue(desfeito)

    const wrapper = await montar(NA_SALA)
    expect(situacao(wrapper)).toBe('Aguardando')
    expect(agenda.obterAgendamento).not.toHaveBeenCalled()

    await wrapper.setProps({ agendamento: desfeito })
    await flushPromises()

    expect(agenda.obterAgendamento).toHaveBeenCalledTimes(1)
    expect(triagemApi.lerTriagem).toHaveBeenCalledTimes(2)
    expect(situacao(wrapper)).toBe('Agendado')
    expect(wrapper.text()).toContain('Triagem na chegada')
    expect(botao(wrapper, 'Marcar chegada').exists()).toBe(true)
  })

  it('enquanto a triagem não volta, o esqueleto no lugar da queixa', async () => {
    triagemApi.lerTriagem.mockReturnValue(new Promise(() => {}))
    const wrapper = await montar(horario())
    expect(wrapper.find('[data-triagem-carregando]').exists()).toBe(true)
    expect(wrapper.find('textarea').exists()).toBe(false)
  })
})
