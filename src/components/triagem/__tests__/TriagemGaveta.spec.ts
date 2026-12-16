/**
 * A gaveta da triagem do Meu dia (PJ-3KJADS): a recepção não dá cor; o profissional dá, com a versão
 * e a Idempotency-Key; baixar a prioridade pede o motivo; o dono sem ficha vê o recado de cadastrar a
 * ficha (e o 403 `TRIAGEM_SO_DO_PROFISSIONAL` leva a ele); o 409 relê; o histórico mostra o motivo.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { Triagem } from '@/service/parceiro/triagem-service'

import TriagemGaveta from '../TriagemGaveta.vue'
import { esquecerEscalas } from '../useEscalaDaTriagem'

type Servico = typeof import('@/service/parceiro/triagem-service')

const servico = vi.hoisted(() => ({
  lerTriagem: vi.fn<Servico['lerTriagem']>(),
  registrarTriagem: vi.fn<Servico['registrarTriagem']>(),
  classificarTriagem: vi.fn<Servico['classificarTriagem']>(),
  lerHistorico: vi.fn<Servico['lerHistorico']>(),
  lerEscala: vi.fn<Servico['lerEscala']>(),
}))

const loja = vi.hoisted(() => ({
  permissoes: new Set<string>(),
  eu: { profissional: { ativo: true } as { ativo: boolean } | null },
  temPermissao(permissao: string) {
    return this.permissoes.has(permissao)
  },
}))

vi.mock('@/service/parceiro/triagem-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))
vi.mock('@/stores/parceiro', () => ({ useParceiroStore: () => loja }))

i18n.global.locale.value = 'pt'

const ESCALA = {
  niveis: (['VERMELHO', 'LARANJA', 'AMARELO', 'VERDE', 'AZUL'] as const).map((cor, i) => ({
    nivel: i + 1,
    cor,
    nomes: { 'pt-BR': ['Imediato', 'Muito urgente', 'Urgente', 'Padrão', 'Não urgente'][i]! },
    nomesDaCor: { 'pt-BR': ['Vermelho', 'Laranja', 'Amarelo', 'Verde', 'Azul'][i]! },
    metaMinutos: [0, 15, 30, 120, 240][i]!,
    metaAConfirmar: cor === 'AZUL',
  })),
  revisada: false,
  fonte: 'teste',
  nivelComSinal: 2,
  nivelSemTriagem: 4,
}

function triagem(extra: Partial<Triagem> = {}): Triagem {
  return {
    id: 'ag1',
    agendamentoId: 'ag1',
    existe: true,
    cor: null,
    nivel: null,
    nivelEfetivo: 2,
    queixa: 'vomitando desde ontem',
    sinalDeAtencao: true,
    faltaClassificar: true,
    faltaReavaliar: false,
    sinalEm: '2026-12-16T10:00:00-03:00',
    proximaChamadaEm: '2026-12-16T10:10:00-03:00',
    cadastroRapido: false,
    clienteRepetidoId: null,
    origem: 'CHEGADA',
    registradaEm: '2026-12-16T10:00:00-03:00',
    classificadaEm: null,
    classificadaPorProfissionalId: null,
    classificadaPorProfissionalNome: null,
    versao: 1,
    status: 'AGUARDANDO',
    chegadaEm: '2026-12-16T10:00:00-03:00',
    esperaMinutos: 15,
    alvoMinutos: null,
    acimaDoAlvo: false,
    ...extra,
  }
}

const montados: VueWrapper[] = []

async function montar(extra: Record<string, unknown> = {}) {
  const wrapper = mount(TriagemGaveta, {
    props: {
      agendamentoId: 'ag1',
      nome: 'Fubá',
      fuso: 'America/Sao_Paulo',
      visible: true,
      ...extra,
    },
    global: {
      plugins: [i18n, PrimeVue],
      stubs: {
        CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' },
        RouterLink: { props: ['to'], template: '<a :data-to="JSON.stringify(to)"><slot /></a>' },
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

async function escolher(wrapper: VueWrapper, cor: string) {
  await wrapper.find(`[data-cor="${cor}"] input`).trigger('change')
  await flushPromises()
}

async function classificar(wrapper: VueWrapper) {
  await wrapper.find('[data-classificar]').trigger('click')
  await flushPromises()
}

beforeEach(() => {
  esquecerEscalas()
  for (const fn of Object.values(servico)) fn.mockReset()
  servico.lerEscala.mockResolvedValue(ESCALA as never)
  servico.lerHistorico.mockResolvedValue({ agendamentoId: 'ag1', reavaliacoes: [] })
  servico.lerTriagem.mockResolvedValue(triagem())
  loja.permissoes = new Set([
    'agenda.ler',
    'agenda.escrever',
    'triagem.classificar',
    'prontuario.ler',
  ])
  loja.eu = { profissional: { ativo: true } }
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-16T10:15:00-03:00'))
})

afterEach(() => {
  vi.useRealTimers()
  while (montados.length) montados.pop()?.unmount()
})

describe('TriagemGaveta', () => {
  it('a recepção não vê as cores: só a queixa e o sinal', async () => {
    loja.permissoes = new Set(['agenda.ler', 'agenda.escrever'])
    const wrapper = await montar()
    expect(wrapper.find('[data-dar-a-cor]').exists()).toBe(false)
    expect(wrapper.find('[data-classificar]').exists()).toBe(false)
    expect(wrapper.find('[data-triagem-do-horario] textarea').exists()).toBe(true)
    expect(servico.lerHistorico).not.toHaveBeenCalled()
  })

  it('o profissional dá a primeira cor com a versão lida e a chave', async () => {
    servico.classificarTriagem.mockResolvedValue(triagem({ cor: 'VERMELHO', nivel: 1, versao: 2 }))
    const wrapper = await montar()
    expect(wrapper.findAll('[data-cor]').map((o) => o.attributes('data-cor'))).toEqual([
      'VERMELHO',
      'LARANJA',
      'AMARELO',
      'VERDE',
      'AZUL',
    ])
    expect(wrapper.text()).toContain('Meta: atender na hora')
    expect(wrapper.text()).toContain('Meta: até 240 min, a confirmar')
    /* Quem dá a cor escreve a queixa junto com ela: a seção de cima não repete o campo. */
    expect(wrapper.find('[data-triagem-do-horario] textarea').exists()).toBe(false)

    await escolher(wrapper, 'VERMELHO')
    await classificar(wrapper)

    expect(servico.classificarTriagem).toHaveBeenCalledWith(
      'ag1',
      { cor: 'VERMELHO', versao: 1 },
      expect.any(String),
      { parceiroId: 'p1' },
    )
    expect(wrapper.emitted('mudou')).toHaveLength(1)
    expect(wrapper.text()).toContain('Cor gravada: Vermelho.')
  })

  it('baixar a prioridade pede o motivo antes de mandar', async () => {
    servico.lerTriagem.mockResolvedValue(
      triagem({ cor: 'VERMELHO', nivel: 1, faltaClassificar: false, versao: 3 }),
    )
    servico.classificarTriagem.mockResolvedValue(triagem({ cor: 'VERDE', nivel: 4, versao: 4 }))
    const wrapper = await montar()
    expect(wrapper.find('[data-motivo]').exists()).toBe(false)

    await escolher(wrapper, 'VERDE')
    expect(wrapper.find('[data-motivo]').exists()).toBe(true)
    await classificar(wrapper)
    expect(servico.classificarTriagem).not.toHaveBeenCalled()
    expect(wrapper.find('[data-motivo]').text()).toContain('Escreva o motivo')

    await wrapper.find('[data-motivo] textarea').setValue('Parou de vomitar e comeu')
    await classificar(wrapper)
    expect(servico.classificarTriagem).toHaveBeenCalledWith(
      'ag1',
      { cor: 'VERDE', versao: 3, motivo: 'Parou de vomitar e comeu' },
      expect.any(String),
      { parceiroId: 'p1' },
    )
  })

  it('o dono sem ficha de profissional vê o recado de cadastrar a ficha', async () => {
    loja.eu = { profissional: null }
    const wrapper = await montar()
    expect(wrapper.find('[data-dar-a-cor]').exists()).toBe(false)
    expect(wrapper.find('[data-pede-ficha]').text()).toContain(
      'cadastre sua ficha de profissional na equipe',
    )
  })

  it('o 403 TRIAGEM_SO_DO_PROFISSIONAL sem ficha troca as cores pelo recado', async () => {
    servico.classificarTriagem.mockRejectedValue(
      new ApiError('A cor é dada por um profissional.', 403, 'Forbidden', 'SEM_PROFISSIONAL', {
        codigo: 'TRIAGEM_SO_DO_PROFISSIONAL',
      }),
    )
    const wrapper = await montar()
    await escolher(wrapper, 'LARANJA')
    await classificar(wrapper)
    expect(wrapper.find('[data-dar-a-cor]').exists()).toBe(false)
    expect(wrapper.find('[data-pede-ficha]').exists()).toBe(true)
  })

  it('o 409 TRIAGEM_ALTERADA relê a triagem e avisa', async () => {
    servico.classificarTriagem.mockRejectedValue(
      new ApiError('A triagem mudou.', 409, 'Conflict', undefined, {
        codigo: 'TRIAGEM_ALTERADA',
        detalhes: { versaoAtual: 2 },
      }),
    )
    const wrapper = await montar()
    expect(servico.lerTriagem).toHaveBeenCalledTimes(1)
    servico.lerTriagem.mockResolvedValue(triagem({ cor: 'AMARELO', nivel: 3, versao: 2 }))
    await escolher(wrapper, 'LARANJA')
    await classificar(wrapper)
    expect(servico.lerTriagem).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('Outra pessoa mudou a triagem agora')
    expect(wrapper.emitted('mudou')).toHaveLength(1)
  })

  it('o histórico mostra quem deu cada cor, o motivo de baixar e a queixa da hora', async () => {
    servico.lerHistorico.mockResolvedValue({
      agendamentoId: 'ag1',
      reavaliacoes: [
        {
          id: 'r1',
          de: null,
          para: 'VERMELHO',
          desceu: false,
          motivo: null,
          queixa: 'convulsionou',
          porProfissionalId: 'pr1',
          porProfissionalNome: 'Dra. Helena',
          porUsuarioId: 'u1',
          em: '2026-12-16T10:05:00-03:00',
        },
        {
          id: 'r2',
          de: 'VERMELHO',
          para: 'VERDE',
          desceu: true,
          motivo: 'Estabilizou',
          queixa: 'convulsionou',
          porProfissionalId: 'pr1',
          porProfissionalNome: 'Dra. Helena',
          porUsuarioId: 'u1',
          em: '2026-12-16T10:12:00-03:00',
        },
      ],
    })
    const wrapper = await montar()
    const historico = wrapper.find('[data-historico]').text()
    expect(historico).toContain('Dra. Helena, às 10:05')
    expect(historico).toContain('Baixou')
    expect(historico).toContain('Motivo: Estabilizou')
    expect(historico).toContain('Queixa: convulsionou')
  })

  it('a emergência recém-aberta mostra o recado e o cadastro rápido leva à ficha', async () => {
    loja.permissoes.add('paciente.escrever')
    servico.lerTriagem.mockResolvedValue(
      triagem({ origem: 'EMERGENCIA_AVULSA', cadastroRapido: true, clienteRepetidoId: null }),
    )
    const wrapper = await montar({
      pacienteId: 'pac9',
      recado: 'Emergência na sala de espera. A equipe clínica foi avisada.',
    })
    expect(wrapper.find('[data-recado]').text()).toContain('A equipe clínica foi avisada')
    const rapido = wrapper.find('[data-cadastro-rapido]')
    expect(rapido.text()).toContain('Completar o cadastro')
    expect(rapido.find('[data-completar]').attributes('data-to')).toContain('/clinica/ficha/pac9')
    expect(rapido.find('[data-mesclar]').exists()).toBe(false)
  })

  it('com o telefone de um cliente da casa, oferece mesclar com ele', async () => {
    loja.permissoes.add('paciente.escrever')
    servico.lerTriagem.mockResolvedValue(
      triagem({ origem: 'EMERGENCIA_AVULSA', cadastroRapido: true, clienteRepetidoId: 'cli7' }),
    )
    const wrapper = await montar({ pacienteId: 'pac9' })
    const mesclar = wrapper.find('[data-mesclar]')
    expect(mesclar.text()).toContain('Mesclar com este cliente')
    expect(JSON.parse(mesclar.attributes('data-to')!)).toEqual({
      path: '/clinica/ficha/pac9',
      query: { mesclar: 'cli7' },
    })
  })

  it('sem paciente.escrever, o cadastro rápido não mostra os atalhos', async () => {
    servico.lerTriagem.mockResolvedValue(
      triagem({ cadastroRapido: true, clienteRepetidoId: 'cli7' }),
    )
    const wrapper = await montar({ pacienteId: 'pac9' })
    expect(wrapper.find('[data-cadastro-rapido]').exists()).toBe(false)
  })
})
