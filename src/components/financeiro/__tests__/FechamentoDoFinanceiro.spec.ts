/**
 * Financeiro › Configuração › Fechamento (PJ-8P3WFE, "fechar o mês para o contador"). O estado
 * compartilhado (`usePeriodoFechado`): lido uma vez por parceiro, só por quem lê o financeiro, e
 * atualizado por fechar e reabrir. A aba: o vazio que ensina, o estado com quem mexeu e o histórico
 * com o motivo. Fechar: abre no fim do mês passado, só até ontem e só para frente, e as recusas
 * `FUTURO` e `PARA_TRAS` vão para o dia. Reabrir: até um dia antes ou tudo, com o motivo de 10
 * letras, e `NAO_VOLTA` no dia. O aviso do topo: só com algo fechado, fora da própria aba.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import DatePicker from 'primevue/datepicker'
import SelectButton from 'primevue/selectbutton'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'

import {
  esquecerPeriodosFechados,
  lerPeriodoFechado,
  usePeriodoFechado,
} from '@/composables/usePeriodoFechado'
import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { PeriodoFechado } from '@/service/parceiro/financeiro-tesouraria-service'

import AvisoDoPeriodoFechado from '../AvisoDoPeriodoFechado.vue'
import FechamentoDoFinanceiro from '../FechamentoDoFinanceiro.vue'
import FecharPeriodoGaveta from '../FecharPeriodoGaveta.vue'
import ReabrirPeriodoGaveta from '../ReabrirPeriodoGaveta.vue'

type Tesouraria = typeof import('@/service/parceiro/financeiro-tesouraria-service')

const tesouraria = vi.hoisted(() => ({
  obterPeriodoFechado: vi.fn<Tesouraria['obterPeriodoFechado']>(),
  fecharPeriodo: vi.fn<Tesouraria['fecharPeriodo']>(),
  reabrirPeriodo: vi.fn<Tesouraria['reabrirPeriodo']>(),
}))
type Equipe = typeof import('@/service/parceiro/equipe-service')
const equipe = vi.hoisted(() => ({ listarEquipe: vi.fn<Equipe['listarEquipe']>() }))
const rota = vi.hoisted(() => ({
  path: '/clinica/financeiro/caixa-e-banco',
  query: {} as Record<string, string>,
}))
const loja = vi.hoisted(() => ({
  parceiroId: 'p1' as string | null,
  ler: true,
  gerir: true,
  temPermissao(chave: string) {
    return chave === 'financeiro.gerir' ? this.gerir : chave === 'financeiro.ler' ? this.ler : false
  },
}))

vi.mock('@/service/parceiro/financeiro-tesouraria-service', async (importOriginal) => ({
  ...(await importOriginal<Tesouraria>()),
  ...tesouraria,
}))
vi.mock('@/service/parceiro/equipe-service', () => equipe)
vi.mock('@/stores/parceiro', () => ({ useParceiroStore: () => lojaReativa }))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }), store: lojaReativa }),
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})
vi.mock('vue-router', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    useRoute: () => rota,
    RouterLink: defineComponent({
      props: { to: { type: [String, Object], required: true } },
      setup:
        (props, { slots }) =>
        () =>
          h('a', { 'data-to': JSON.stringify(props.to) }, slots.default?.()),
    }),
  }
})

/* A loja do parceiro, reativa como a do Pinia (trocar de parceiro ou de papel relê). */
const lojaReativa = reactive(loja)

i18n.global.locale.value = 'pt'

function periodo(extra: Partial<PeriodoFechado> = {}): PeriodoFechado {
  return { fechadoAte: null, hoje: '2026-12-03', historico: [], ...extra }
}

const FECHADO = periodo({
  fechadoAte: '2026-11-30',
  historico: [
    {
      id: 'e2',
      acao: 'FECHAR',
      antes: '2026-10-31',
      depois: '2026-11-30',
      motivo: null,
      usuarioId: 'u1',
      em: '2026-12-03T13:12:00Z',
    },
    {
      id: 'e1',
      acao: 'REABRIR',
      antes: '2026-11-30',
      depois: '2026-10-31',
      motivo: 'Nota de novembro com o valor errado',
      usuarioId: 'u9',
      em: '2026-12-02T12:00:00Z',
    },
  ],
})

function texto(w: { element: Node }) {
  const partes: string[] = []
  const andar = document.createTreeWalker(w.element, NodeFilter.SHOW_TEXT)
  while (andar.nextNode()) partes.push(andar.currentNode.textContent ?? '')
  return partes.join(' ').replace(/\s+/g, ' ').trim()
}

const gaveta = {
  props: ['titulo', 'visible'],
  emits: ['update:visible'],
  template: '<div v-if="visible"><h2>{{ titulo }}</h2><slot /><slot name="pe" /></div>',
}

const montados: VueWrapper[] = []
const global = {
  plugins: [i18n, PrimeVue, ToastService],
  stubs: { CadastroGaveta: gaveta },
}

function montar<T>(componente: T, props: Record<string, unknown> = {}) {
  const w = mount(componente as never, { props: props as never, global, attachTo: document.body })
  montados.push(w)
  return w
}

const erro = (codigo: string, status: number, reason: string, detalhes: Record<string, unknown>) =>
  new ApiError('A data do fechamento não vale.', status, undefined, reason, { codigo, detalhes })

beforeEach(() => {
  vi.clearAllMocks()
  esquecerPeriodosFechados()
  Object.assign(lojaReativa, { parceiroId: 'p1', ler: true, gerir: true })
  rota.path = '/clinica/financeiro/caixa-e-banco'
  rota.query = {}
  equipe.listarEquipe.mockResolvedValue({
    membros: [{ usuarioId: 'u1', nome: 'Ana Souza' }],
  } as never)
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
})

describe('o estado compartilhado', () => {
  it('lê uma vez por parceiro e de novo só quando pedido', async () => {
    tesouraria.obterPeriodoFechado.mockResolvedValue(FECHADO)
    await lerPeriodoFechado('p1')
    await lerPeriodoFechado('p1')
    expect(tesouraria.obterPeriodoFechado).toHaveBeenCalledTimes(1)
    await lerPeriodoFechado('p1', true)
    expect(tesouraria.obterPeriodoFechado).toHaveBeenCalledTimes(2)
    expect(tesouraria.obterPeriodoFechado).toHaveBeenLastCalledWith({ parceiroId: 'p1' })
  })

  it('a falha não fica guardada', async () => {
    tesouraria.obterPeriodoFechado.mockRejectedValueOnce(new Error('rede'))
    await expect(lerPeriodoFechado('p1')).rejects.toThrow('rede')
    tesouraria.obterPeriodoFechado.mockResolvedValue(FECHADO)
    await expect(lerPeriodoFechado('p1')).resolves.toEqual(FECHADO)
  })

  it('quem não lê o financeiro não pede (a API daria 403)', async () => {
    lojaReativa.ler = false
    const w = montar({ setup: () => usePeriodoFechado(), template: '<i />' })
    await flushPromises()
    expect(tesouraria.obterPeriodoFechado).not.toHaveBeenCalled()
    expect((w.vm as unknown as { fechadoAte: string | null }).fechadoAte).toBeNull()
  })
})

describe('o aviso do topo', () => {
  it('aparece com algo fechado e leva até o fechamento', async () => {
    tesouraria.obterPeriodoFechado.mockResolvedValue(FECHADO)
    const w = montar(AvisoDoPeriodoFechado)
    await flushPromises()
    const aviso = w.find('[data-aviso-periodo-fechado]')
    expect(texto(aviso)).toContain('Fechado até 30/11/2026')
    expect(texto(aviso)).toContain('Nada com data até esse dia entra, muda ou sai.')
    expect(w.find('[data-ver-fechamento]').attributes('data-to')).toBe(
      JSON.stringify({ path: '/clinica/financeiro/configuracao', query: { aba: 'fechamento' } }),
    )
  })

  it('some sem nada fechado e na própria aba do fechamento', async () => {
    tesouraria.obterPeriodoFechado.mockResolvedValue(periodo())
    const aberto = montar(AvisoDoPeriodoFechado)
    await flushPromises()
    expect(aberto.find('[data-aviso-periodo-fechado]').exists()).toBe(false)

    esquecerPeriodosFechados()
    tesouraria.obterPeriodoFechado.mockResolvedValue(FECHADO)
    rota.path = '/clinica/financeiro/configuracao'
    rota.query = { aba: 'fechamento' }
    const naAba = montar(AvisoDoPeriodoFechado)
    await flushPromises()
    expect(naAba.find('[data-aviso-periodo-fechado]').exists()).toBe(false)
  })
})

describe('a aba Fechamento', () => {
  it('nada fechado e nada no histórico: o vazio ensina, com o botão de fechar', async () => {
    tesouraria.obterPeriodoFechado.mockResolvedValue(periodo())
    const w = montar(FechamentoDoFinanceiro, { podeGerir: true })
    await flushPromises()
    const vazio = texto(w.find('[data-vazio]'))
    expect(vazio).toContain('Nada fechado ainda')
    expect(vazio).toContain('O contador confere o mês')
    expect(vazio).toContain('Para corrigir, reabra')
    expect(w.find('[data-vazio] button').text()).toContain('Fechar o mês')
  })

  it('lê de novo ao abrir e mostra o estado, quem mexeu e o histórico com o motivo', async () => {
    tesouraria.obterPeriodoFechado.mockResolvedValue(FECHADO)
    await lerPeriodoFechado('p1')
    const w = montar(FechamentoDoFinanceiro, { podeGerir: true })
    await flushPromises()
    expect(tesouraria.obterPeriodoFechado).toHaveBeenCalledTimes(2)

    const estado = texto(w.find('[data-estado]'))
    expect(estado).toContain('Fechado até 30/11/2026')
    expect(estado).toMatch(/Fechado em 03\/12 às \d\d:12, por Ana Souza\./)
    expect(w.find('[data-reabrir]').exists()).toBe(true)

    const eventos = w.findAll('[data-historico] [data-evento]')
    expect(eventos).toHaveLength(2)
    expect(texto(eventos[0]!)).toContain('Fechou até 30/11/2026')
    expect(texto(eventos[0]!)).toContain('Antes: fechado até 31/10/2026')
    expect(texto(eventos[1]!)).toContain('Reabriu: ficou fechado até 31/10/2026')
    /* Quem saiu da equipe aparece como "alguém". */
    expect(texto(eventos[1]!)).toContain('por alguém da equipe')
    expect(texto(eventos[1]!)).toContain('Motivo: Nota de novembro com o valor errado')
  })

  it('quem só lê vê o estado, sem reabrir', async () => {
    tesouraria.obterPeriodoFechado.mockResolvedValue(FECHADO)
    const w = montar(FechamentoDoFinanceiro, { podeGerir: false })
    await flushPromises()
    expect(w.find('[data-reabrir]').exists()).toBe(false)
    expect(texto(w.find('[data-estado]'))).toContain('Só quem gere o financeiro fecha e reabre.')
  })

  it('fechado até ontem: diz que o próximo dia fecha amanhã e não oferece fechar', async () => {
    tesouraria.obterPeriodoFechado.mockResolvedValue(periodo({ fechadoAte: '2026-12-02' }))
    const w = montar(FechamentoDoFinanceiro, { podeGerir: true })
    await flushPromises()
    expect(w.find('[data-fechado-ate-ontem]').exists()).toBe(true)
    expect((w.vm as unknown as { podeFechar: boolean }).podeFechar).toBe(false)
  })
})

describe('fechar o mês', () => {
  it('abre no último dia do mês passado, só até ontem, e manda o PUT', async () => {
    const depois = periodo({ fechadoAte: '2026-11-30' })
    tesouraria.fecharPeriodo.mockResolvedValue(depois)
    const w = montar(FecharPeriodoGaveta, { periodo: periodo(), visible: true })
    await flushPromises()
    const calendario = w.findComponent(DatePicker)
    expect(calendario.props('maxDate')?.toDateString()).toBe(new Date(2026, 11, 2).toDateString())
    expect(calendario.props('minDate')).toBeUndefined()
    expect(texto(w.find('[data-antes-e-depois]'))).toBe('Nada fechado Fechado até 30/11/2026')
    expect(w.find('[data-confirmar-fechamento]').text()).toContain('Fechar até 30/11/2026')

    await w.find('form').trigger('submit')
    await flushPromises()
    expect(tesouraria.fecharPeriodo).toHaveBeenCalledWith(
      { fechadoAte: '2026-11-30' },
      { parceiroId: 'p1' },
    )
    expect(w.emitted('fechado')?.[0]).toEqual([depois])
  })

  it('com um fechamento, só para frente: começa no dia seguinte e abre em ontem', async () => {
    const w = montar(FecharPeriodoGaveta, { periodo: FECHADO, visible: true })
    await flushPromises()
    const calendario = w.findComponent(DatePicker)
    expect(calendario.props('minDate')?.toDateString()).toBe(new Date(2026, 11, 1).toDateString())
    expect(texto(w.find('[data-antes-e-depois]'))).toBe('Fechado até 30/11/2026 02/12/2026')
  })

  it('já fechado até ontem: não há dia para fechar', async () => {
    const w = montar(FecharPeriodoGaveta, {
      periodo: periodo({ fechadoAte: '2026-12-02' }),
      visible: true,
    })
    await flushPromises()
    expect(texto(w.find('[data-nada-para-fechar]'))).toContain(
      'Já está fechado até ontem (02/12/2026)',
    )
    expect(w.find('[data-confirmar-fechamento]').attributes('disabled')).toBeDefined()
  })

  it.each([
    [
      'FUTURO',
      400,
      { hoje: '2026-12-03', fechadoAte: null },
      'Só dá para fechar até ontem (02/12/2026).',
    ],
    [
      'PARA_TRAS',
      409,
      { fechadoAte: '2026-12-01' },
      'Já está fechado até 01/12/2026. Para voltar, use "Reabrir".',
    ],
  ])('%s vai para o dia, com a explicação', async (reason, status, detalhes, explicacao) => {
    tesouraria.fecharPeriodo.mockRejectedValue(
      erro('PERIODO_FECHADO_INVALIDO', status, reason, detalhes),
    )
    const w = montar(FecharPeriodoGaveta, { periodo: periodo(), visible: true })
    await flushPromises()
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(w.find('[data-erro-dia]').text()).toBe('A data do fechamento não vale.')
    expect(w.find('[data-explicacao]').text()).toBe(explicacao)
    expect(w.emitted('fechado')).toBeUndefined()
  })
})

describe('reabrir', () => {
  it('abre no fim do mês anterior ao fechamento e pede o motivo de 10 letras', async () => {
    const depois = periodo({ fechadoAte: '2026-10-31' })
    tesouraria.reabrirPeriodo.mockResolvedValue(depois)
    const w = montar(ReabrirPeriodoGaveta, { periodo: FECHADO, visible: true })
    await flushPromises()
    expect(w.findComponent(DatePicker).props('maxDate')?.toDateString()).toBe(
      new Date(2026, 10, 29).toDateString(),
    )
    expect(texto(w.find('[data-antes-e-depois]'))).toBe('Fechado até 30/11/2026 31/10/2026')

    await w.find('[data-campo-motivo]').setValue('curto')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(tesouraria.reabrirPeriodo).not.toHaveBeenCalled()
    expect(texto(w.find('form'))).toContain('Escreva o motivo com pelo menos 10 letras.')

    await w.find('[data-campo-motivo]').setValue('  Nota de novembro com o valor errado  ')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(tesouraria.reabrirPeriodo).toHaveBeenCalledWith(
      { fechadoAte: '2026-10-31', motivo: 'Nota de novembro com o valor errado' },
      { parceiroId: 'p1' },
    )
    expect(w.emitted('reaberto')?.[0]).toEqual([depois])
  })

  it('"Abrir tudo" manda fechadoAte null', async () => {
    tesouraria.reabrirPeriodo.mockResolvedValue(periodo())
    const w = montar(ReabrirPeriodoGaveta, { periodo: FECHADO, visible: true })
    await flushPromises()
    w.findComponent(SelectButton).vm.$emit('update:modelValue', 'TUDO')
    await nextTick()
    expect(w.findComponent(DatePicker).exists()).toBe(false)
    expect(texto(w.find('[data-antes-e-depois]'))).toBe('Fechado até 30/11/2026 nada fechado')
    await w.find('[data-campo-motivo]').setValue('Contador pediu para abrir tudo')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(tesouraria.reabrirPeriodo).toHaveBeenCalledWith(
      { fechadoAte: null, motivo: 'Contador pediu para abrir tudo' },
      { parceiroId: 'p1' },
    )
  })

  it('NAO_VOLTA vai para o dia, com o fechamento que a API mandou', async () => {
    tesouraria.reabrirPeriodo.mockRejectedValue(
      erro('PERIODO_FECHADO_INVALIDO', 409, 'NAO_VOLTA', { fechadoAte: '2026-09-30' }),
    )
    const w = montar(ReabrirPeriodoGaveta, { periodo: FECHADO, visible: true })
    await flushPromises()
    await w.find('[data-campo-motivo]').setValue('Nota de novembro com o valor errado')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(w.find('[data-erro-dia]').exists()).toBe(true)
    expect(w.find('[data-explicacao]').text()).toBe(
      'Hoje está fechado até 30/09/2026: o dia novo precisa ser antes dele.',
    )
  })
})
