/**
 * A conta no cartão da grade (PJ-X9AUVP): o horário que virou atendimento mostra a situação da
 * conta (falta, paga, a definir, cancelada, "–" sem conta); o que não virou não mostra nada; sem
 * as contas, nenhum cartão mostra; o leitor de tela ouve a conta no rótulo do cartão.
 */
import { mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { describe, expect, it } from 'vitest'

import i18n from '@/i18n'
import type { AgendaDoDia, Agendamento } from '@/service/parceiro/agenda-service'
import type { ContaResumo } from '@/service/parceiro/financeiro-integracoes-service'

import GradeDoDia from '../GradeDoDia.vue'

i18n.global.locale.value = 'pt'

const DATA = '2026-12-03'

function agendamento(id: string, hora: string, extra: Partial<Agendamento> = {}): Agendamento {
  return {
    id,
    versao: 1,
    status: 'EM_ATENDIMENTO',
    origem: 'RECEPCAO',
    encaixe: false,
    inicio: `${DATA}T${hora}:00-03:00`,
    fim: `${DATA}T${hora.slice(0, 2)}:30:00-03:00`,
    duracaoMinutos: 30,
    paciente: {
      id: `p-${id}`,
      nome: `Pet ${id}`,
      especie: 'CACHORRO',
      clienteId: 'c',
      clienteNome: 'Marina',
      fotoUrl: null,
    },
    profissionalId: 'ana',
    tipoId: 't',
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
    atendimentoId: `at-${id}`,
    pedidoId: null,
    remarcadoDeId: null,
    faltaEm: null,
    reagendadoComoId: null,
    criadoPorId: null,
    criadoEm: `${DATA}T08:00:00-03:00`,
    atualizadoEm: `${DATA}T08:00:00-03:00`,
    conflitos: [],
    ...extra,
  }
}

function conta(extra: Partial<ContaResumo> = {}): ContaResumo {
  return {
    id: 'c1',
    numero: 84,
    status: 'ABERTA',
    origem: 'ATENDIMENTO',
    totalCentavos: 16000,
    recebidoCentavos: 0,
    saldoCentavos: 16000,
    itensSemPreco: 0,
    ...extra,
  }
}

const DIA: AgendaDoDia = {
  data: DATA,
  fuso: 'America/Sao_Paulo',
  agrupar: 'PROFISSIONAL',
  clinicaFechada: false,
  feriado: null,
  expediente: { inicio: '08:00', fim: '18:00' },
  almoco: null,
  colunas: [{ tipo: 'PROFISSIONAL', id: 'ana', nome: 'Ana' }],
  profissionais: [
    {
      id: 'ana',
      nome: 'Ana',
      corIndice: 0,
      salaPadraoId: null,
      ativo: true,
      trabalhaNoDia: true,
      origemDoExpediente: 'ESTABELECIMENTO',
      faixas: [{ inicio: '08:00', fim: '18:00' }],
    },
  ],
  salas: [],
  agendamentos: [
    agendamento('falta', '09:00'),
    agendamento('paga', '10:00'),
    agendamento('sem', '11:00'),
    agendamento('definir', '12:00'),
    agendamento('cancelada', '13:00'),
    agendamento('marcado', '14:00', { status: 'AGENDADO', atendimentoId: null }),
  ],
  bloqueios: [],
  reservas: [],
}

const CONTAS: Record<string, ContaResumo | null> = {
  'at-falta': conta(),
  'at-paga': conta({ numero: 85, recebidoCentavos: 16000, saldoCentavos: 0 }),
  'at-sem': null,
  'at-definir': conta({ numero: 86, totalCentavos: 0, saldoCentavos: 0, itensSemPreco: 1 }),
  'at-cancelada': conta({ numero: 87, status: 'CANCELADA' }),
}

function montar(contas: Record<string, ContaResumo | null> | null) {
  return mount(GradeDoDia, {
    props: {
      dia: DIA,
      passo: 15,
      podeEscrever: false,
      ocultarRiscados: false,
      agora: null,
      nomeDoTipo: () => 'Consulta',
      contas,
    },
    global: { plugins: [i18n, PrimeVue], stubs: { PetAvatar: true } },
  })
}

function cartao(wrapper: ReturnType<typeof montar>, nome: string) {
  return wrapper.findAll('.gd__cartao').find((c) => c.text().includes(`Pet ${nome}`))!
}

function selo(wrapper: ReturnType<typeof montar>, nome: string) {
  const achado = cartao(wrapper, nome).find('[data-conta-na-linha]')
  return achado.exists() ? achado.text().replace(/\s+/g, ' ') : null
}

describe('a conta na grade do dia', () => {
  it('mostra a situação de cada atendimento', () => {
    const wrapper = montar(CONTAS)

    expect(selo(wrapper, 'falta')).toMatch(/^Falta R\$\s160,00$/)
    expect(selo(wrapper, 'paga')).toBe('Paga')
    expect(selo(wrapper, 'sem')).toBe('–')
    expect(selo(wrapper, 'definir')).toBe('Valor a definir')
    expect(selo(wrapper, 'cancelada')).toBe('Cancelada')
    expect(selo(wrapper, 'marcado')).toBeNull()
  })

  it('o rótulo do cartão diz a conta para o leitor de tela', () => {
    const wrapper = montar(CONTAS)

    expect(cartao(wrapper, 'falta').attributes('aria-label')).toMatch(
      /Conta nº 84: Falta R\$\s160,00$/,
    )
    expect(cartao(wrapper, 'sem').attributes('aria-label')).toMatch(/Sem conta$/)
  })

  it('sem as contas, nenhum cartão mostra a conta', () => {
    const wrapper = montar(null)

    expect(wrapper.find('[data-conta-na-linha]').exists()).toBe(false)
    expect(cartao(wrapper, 'falta').attributes('aria-label')).not.toContain('Conta')
  })
})
