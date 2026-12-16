/**
 * "Registrar contato" de um acompanhamento (PJ-WRVOH6): mostra o relato do responsável, manda a nota
 * só quando há, repete a mesma chave quando o mesmo pedido falha e avisa a lista quando outra pessoa
 * já registrou (409), com a frase da API.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { Acompanhamento } from '@/service/parceiro/acompanhamento-service'

import ContatoDoAcompanhamentoGaveta from '../ContatoDoAcompanhamentoGaveta.vue'

type Servico = typeof import('@/service/parceiro/acompanhamento-service')

const servico = vi.hoisted(() => ({
  registrarContatoDoAcompanhamento: vi.fn<Servico['registrarContatoDoAcompanhamento']>(),
}))

vi.mock('@/service/parceiro/acompanhamento-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))

i18n.global.locale.value = 'pt'

function acompanhamento(extra: Partial<Acompanhamento> = {}): Acompanhamento {
  return {
    id: 'ac-1',
    atendimentoId: 'atd-1',
    paciente: { id: 'pac-1', nome: 'Thor' },
    tipo: 'CIRURGIA',
    diasApos: 1,
    disparoEm: '2026-12-15T10:00:00-03:00',
    status: 'RESPONDIDO',
    motivoCancelamento: null,
    enviadoEm: '2026-12-15T10:00:00-03:00',
    respondivelAte: '2026-12-17T10:00:00-03:00',
    procedencia: 'RELATO_DO_RESPONSAVEL',
    resposta: {
      situacao: 'PIOR',
      apetite: 'POUCO',
      evacuacao: null,
      miccao: null,
      comentario: 'Não quis a ração.',
      respondidoEm: '2026-12-15T10:35:00-03:00',
    },
    contato: null,
    semCanalNoApp: false,
    ...extra,
  }
}

const montados: VueWrapper[] = []

async function montar(item = acompanhamento()) {
  const wrapper = mount(ContatoDoAcompanhamentoGaveta, {
    props: { item, visible: true },
    global: {
      plugins: [i18n, PrimeVue],
      stubs: { CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' } },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

async function registrar(wrapper: VueWrapper) {
  await wrapper.find('form').trigger('submit')
  await flushPromises()
}

beforeEach(() => {
  servico.registrarContatoDoAcompanhamento.mockReset()
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
})

describe('ContatoDoAcompanhamentoGaveta', () => {
  it('mostra o relato como do responsável, com a situação e o apetite', async () => {
    const wrapper = await montar()
    const texto = wrapper.text()
    expect(texto).toContain('Thor')
    expect(texto).toContain('Pior')
    expect(texto).toContain('Relato do responsável')
    expect(texto).toContain('Apetite: Pouco')
    expect(texto).toContain('Não quis a ração.')
    expect(texto).toContain('Fica só na clínica: nunca vai ao app.')
  })

  it('registra sem nota e devolve o item à lista', async () => {
    const salvo = acompanhamento({
      contato: { registradoEm: '2026-12-15T11:00:00-03:00', porNome: 'Marina', nota: null },
    })
    servico.registrarContatoDoAcompanhamento.mockResolvedValue(salvo)
    const wrapper = await montar()
    await registrar(wrapper)

    const [id, nota, chave, params] = servico.registrarContatoDoAcompanhamento.mock.calls[0]!
    expect([id, nota, params]).toEqual(['ac-1', '', { parceiroId: 'p1' }])
    expect(chave).toEqual(expect.any(String))
    expect(wrapper.emitted('registrou')).toEqual([[salvo]])
    expect(wrapper.emitted('update:visible')).toEqual([[false]])
  })

  it('manda a nota escrita e repete a chave quando o mesmo pedido falha', async () => {
    servico.registrarContatoDoAcompanhamento
      .mockRejectedValueOnce(new ApiError('Falha de rede', 503))
      .mockResolvedValueOnce(acompanhamento())
    const wrapper = await montar()
    await wrapper.find('#cg-nota').setValue('Vem amanhã às 9 h.')
    await registrar(wrapper)
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    await registrar(wrapper)

    const chamadas = servico.registrarContatoDoAcompanhamento.mock.calls
    expect(chamadas[0]![1]).toBe('Vem amanhã às 9 h.')
    expect(chamadas[1]![2]).toBe(chamadas[0]![2])
  })

  it('no 409 mostra a frase da API e avisa a lista para reler', async () => {
    servico.registrarContatoDoAcompanhamento.mockRejectedValue(
      new ApiError('O contato deste acompanhamento já foi registrado.', 409, undefined, undefined, {
        codigo: 'ACOMPANHAMENTO_CONTATO_JA_REGISTRADO',
      }),
    )
    const wrapper = await montar()
    await registrar(wrapper)

    expect(wrapper.find('[role="alert"]').text()).toContain(
      'O contato deste acompanhamento já foi registrado.',
    )
    expect(wrapper.emitted('jaRegistrado')).toHaveLength(1)
    expect(wrapper.emitted('registrou')).toBeUndefined()
  })
})
