/**
 * A triagem do horário (PJ-D9JIC4): banho sem triagem; antes da chegada, a queixa e o sinal vão com
 * a chegada (e o sinal gravado não tem como desligar); na sala, "Chamar de novo" desligado até
 * `proximaChamadaEm` e o 429 com a hora; com cor, a queixa é só leitura para a recepção.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { Triagem } from '@/service/parceiro/triagem-service'

import TriagemDoHorario from '../TriagemDoHorario.vue'

type Servico = typeof import('@/service/parceiro/triagem-service')

const servico = vi.hoisted(() => ({
  lerTriagem: vi.fn<Servico['lerTriagem']>(),
  registrarTriagem: vi.fn<Servico['registrarTriagem']>(),
  /* A cor mostra o nome da escala (PJ-3KJADS); aqui, a escala não chega e fica só o ponto. */
  lerEscala: vi.fn<Servico['lerEscala']>(() => new Promise(() => {})),
}))

vi.mock('@/service/parceiro/triagem-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))

i18n.global.locale.value = 'pt'

const FUSO = 'America/Sao_Paulo'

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

const montados: VueWrapper[] = []

async function montar(props: { status: string; banho?: boolean; podeEscrever?: boolean }) {
  const wrapper = mount(TriagemDoHorario, {
    props: { agendamentoId: 'ag1', fuso: FUSO, podeEscrever: true, ...props },
    global: { plugins: [i18n, PrimeVue] },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

type Exposto = { paraAChegada: () => unknown }

beforeEach(() => {
  servico.lerTriagem.mockReset()
  servico.registrarTriagem.mockReset()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-16T10:15:00-03:00'))
})

afterEach(() => {
  vi.useRealTimers()
  while (montados.length) montados.pop()?.unmount()
})

describe('TriagemDoHorario', () => {
  it('banho e tosa não mostra a triagem nem a lê', async () => {
    const wrapper = await montar({ status: 'AGENDADO', banho: true })
    expect(wrapper.find('[data-triagem-do-horario]').exists()).toBe(false)
    expect(servico.lerTriagem).not.toHaveBeenCalled()
  })

  it('antes da chegada, a queixa e o sinal vão com a chegada', async () => {
    servico.lerTriagem.mockResolvedValue(triagem())
    const wrapper = await montar({ status: 'CONFIRMADO' })
    const vm = wrapper.vm as unknown as Exposto
    expect(vm.paraAChegada()).toBeNull()

    await wrapper.find('textarea').setValue('vomitando desde ontem')
    await wrapper.find('input[role="switch"]').setValue(true)
    expect(vm.paraAChegada()).toEqual({ queixa: 'vomitando desde ontem', sinalDeAtencao: true })
  })

  it('o sinal gravado antes da chegada não tem como desligar', async () => {
    servico.lerTriagem.mockResolvedValue(
      triagem({
        existe: true,
        versao: 1,
        sinalDeAtencao: true,
        sinalEm: '2026-12-16T10:00:00-03:00',
      }),
    )
    const wrapper = await montar({ status: 'AGENDADO' })
    expect(wrapper.find('input[role="switch"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('A equipe será chamada quando o animal chegar.')
    /* Nada mudou: a chegada simples chama a equipe pelo sinal de antes. */
    expect((wrapper.vm as unknown as Exposto).paraAChegada()).toBeNull()
  })

  it('a queixa longa demais segura a chegada', async () => {
    servico.lerTriagem.mockResolvedValue(triagem())
    const wrapper = await montar({ status: 'AGENDADO' })
    await wrapper.find('textarea').setValue('a'.repeat(201))
    expect((wrapper.vm as unknown as Exposto).paraAChegada()).toBe(false)
  })

  it('na sala, "Chamar de novo" fica desligado até a próxima chamada', async () => {
    servico.lerTriagem.mockResolvedValue(
      triagem({
        existe: true,
        versao: 2,
        status: 'AGUARDANDO',
        sinalDeAtencao: true,
        sinalEm: '2026-12-16T10:12:00-03:00',
        proximaChamadaEm: '2026-12-16T10:22:00-03:00',
      }),
    )
    const wrapper = await montar({ status: 'AGUARDANDO' })
    const botao = wrapper.find('[data-chamar-de-novo]')
    expect(botao.attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('Equipe chamada às 10:12')
    expect(wrapper.text()).toContain('Dá para chamar de novo às 10:22.')
  })

  it('chama de novo com a versão lida e mostra a hora do 429', async () => {
    servico.lerTriagem.mockResolvedValue(
      triagem({
        existe: true,
        versao: 2,
        status: 'AGUARDANDO',
        sinalDeAtencao: true,
        sinalEm: '2026-12-16T10:00:00-03:00',
        proximaChamadaEm: '2026-12-16T10:10:00-03:00',
      }),
    )
    servico.registrarTriagem.mockRejectedValue(
      new ApiError('A equipe já foi chamada.', 429, undefined, undefined, {
        codigo: 'TRIAGEM_CHAMADA_RECENTE',
        detalhes: { proximaChamadaEm: '2026-12-16T13:24:00.000Z' },
      }),
    )
    const wrapper = await montar({ status: 'AGUARDANDO' })
    await wrapper.find('[data-chamar-de-novo]').trigger('click')
    await flushPromises()
    expect(servico.registrarTriagem).toHaveBeenCalledWith(
      'ag1',
      { chamarDeNovo: true, versao: 2 },
      expect.any(String),
      { parceiroId: 'p1' },
    )
    expect(wrapper.text()).toContain('A equipe já foi chamada; dá para chamar de novo às 10:24.')
    expect(wrapper.find('[data-chamar-de-novo]').attributes('disabled')).toBeDefined()
  })

  it('com cor, a queixa é só leitura para a recepção', async () => {
    servico.lerTriagem.mockResolvedValue(
      triagem({
        existe: true,
        versao: 3,
        status: 'AGUARDANDO',
        cor: 'AMARELO',
        queixa: 'mancando',
      }),
    )
    const wrapper = await montar({ status: 'AGUARDANDO' })
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(wrapper.text()).toContain('mancando')
    expect(wrapper.text()).toContain('a queixa só muda com o profissional')
  })

  it('enquanto a triagem não volta, o esqueleto fica no lugar da queixa', async () => {
    let entregar: (lida: Triagem) => void = () => {}
    servico.lerTriagem.mockReturnValue(new Promise((resolve) => (entregar = resolve)))
    const wrapper = await montar({ status: 'AGENDADO' })

    expect(wrapper.find('[data-triagem-carregando]').exists()).toBe(true)
    expect(wrapper.find('textarea').exists()).toBe(false)
    /* Sem a triagem lida, a chegada vai simples: nada do rascunho vazio vai junto. */
    expect((wrapper.vm as unknown as Exposto).paraAChegada()).toBeNull()

    entregar(triagem({ existe: true, versao: 1, queixa: 'mancando' }))
    await flushPromises()
    expect(wrapper.find('[data-triagem-carregando]').exists()).toBe(false)
    expect((wrapper.find('textarea').element as HTMLTextAreaElement).value).toBe('mancando')
  })

  it('na situação nova, relê com o esqueleto, e a leitura de antes que volta por último não vale', async () => {
    let entregarAntes: (lida: Triagem) => void = () => {}
    let entregarNaSala: (lida: Triagem) => void = () => {}
    servico.lerTriagem
      .mockReturnValueOnce(new Promise((resolve) => (entregarAntes = resolve)))
      .mockReturnValueOnce(new Promise((resolve) => (entregarNaSala = resolve)))
    const wrapper = await montar({ status: 'AGENDADO' })

    /* A chegada mudou a situação com a primeira leitura ainda no ar. */
    await wrapper.setProps({ status: 'AGUARDANDO' })
    await flushPromises()
    expect(servico.lerTriagem).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[data-triagem-carregando]').exists()).toBe(true)

    entregarNaSala(
      triagem({
        existe: true,
        versao: 1,
        status: 'AGUARDANDO',
        sinalDeAtencao: true,
        faltaClassificar: true,
        sinalEm: '2026-12-16T10:12:00-03:00',
        proximaChamadaEm: '2026-12-16T10:22:00-03:00',
      }),
    )
    await flushPromises()
    expect(wrapper.text()).toContain('Equipe chamada às 10:12')
    expect(wrapper.text()).toContain('Falta triar')

    entregarAntes(triagem())
    await flushPromises()
    expect(wrapper.text()).toContain('Equipe chamada às 10:12')
    expect(wrapper.find('[data-chamar-de-novo]').exists()).toBe(true)
  })

  it('o 409 de outra pessoa relê e avisa', async () => {
    servico.lerTriagem.mockResolvedValue(triagem({ status: 'AGUARDANDO' }))
    servico.registrarTriagem.mockRejectedValue(
      new ApiError('mudou', 409, undefined, undefined, {
        codigo: 'TRIAGEM_ALTERADA',
        detalhes: { versaoAtual: 1 },
      }),
    )
    const wrapper = await montar({ status: 'AGUARDANDO' })
    await wrapper.find('[data-chamar-agora]').trigger('click')
    await flushPromises()
    expect(servico.lerTriagem).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('Outra pessoa mudou a triagem agora.')
  })
})
