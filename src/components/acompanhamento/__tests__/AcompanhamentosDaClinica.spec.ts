/**
 * A lista dos acompanhamentos (PJ-WRVOH6): os filtros vêm da URL (o selo e o aviso de piora abrem
 * `?situacao=PIOR&semContato=true`), a recepção lê sem o botão "Registrar contato", o contato tira a
 * linha da lista de piora sem contato e mostra quem registrou na lista completa.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

import i18n from '@/i18n'
import type { Acompanhamento } from '@/service/parceiro/acompanhamento-service'

import AcompanhamentosDaClinica from '../AcompanhamentosDaClinica.vue'

type Servico = typeof import('@/service/parceiro/acompanhamento-service')

const servico = vi.hoisted(() => ({
  listarAcompanhamentos: vi.fn<Servico['listarAcompanhamentos']>(),
}))
const portal = vi.hoisted(() => ({ permissoes: new Set<string>(), escreve: true }))
const pendencias = vi.hoisted(() => ({ invalidar: vi.fn<() => void>() }))
const toast = vi.hoisted(() => ({ add: vi.fn<(mensagem: unknown) => void>() }))

vi.mock('@/service/parceiro/acompanhamento-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    parceiroQuery: () => ({ parceiroId: 'p1' }),
    store: {
      temPermissao: (permissao: string) => portal.permissoes.has(permissao),
      modulo: () => ({ podeEscrever: portal.escreve }),
    },
  }),
}))
vi.mock('@/composables/usePendenciasDoPortal', () => ({
  invalidarPendenciasDoPortal: pendencias.invalidar,
}))
vi.mock('primevue/usetoast', () => ({ useToast: () => toast }))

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
      evacuacao: 'MOLE',
      miccao: null,
      comentario: 'Não quis a ração.',
      respondidoEm: '2026-12-15T10:35:00-03:00',
    },
    contato: null,
    semCanalNoApp: false,
    ...extra,
  }
}

const COM_CONTATO = {
  registradoEm: '2026-12-15T11:00:00-03:00',
  porNome: 'Marina Albuquerque',
  nota: 'Vem amanhã às 9 h.',
}

/* A gaveta de verdade tem o próprio teste: aqui ela só devolve o item salvo. */
const GavetaFalsa = defineComponent({
  props: { item: { type: Object, default: null }, visible: Boolean },
  emits: ['registrou', 'jaRegistrado', 'update:visible'],
  setup(props, { emit }) {
    return () =>
      h('button', {
        class: 'gaveta-falsa',
        onClick: () =>
          emit('registrou', { ...(props.item as Acompanhamento), contato: COM_CONTATO }),
      })
  },
})

const montados: VueWrapper[] = []

async function montar(query: Record<string, string> = {}) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/clinica/acompanhamentos', component: { template: '<div />' } },
      { path: '/clinica/ficha/:id', component: { template: '<div />' } },
      { path: '/clinica/configuracao', component: { template: '<div />' } },
    ],
  })
  await router.push({ path: '/clinica/acompanhamentos', query })
  await router.isReady()

  const wrapper = mount(AcompanhamentosDaClinica, {
    global: {
      plugins: [i18n, PrimeVue, router],
      stubs: {
        UiPagina: { template: '<main><slot /></main>' },
        ContatoDoAcompanhamentoGaveta: GavetaFalsa,
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return { wrapper, router }
}

function botoesDeContato(wrapper: VueWrapper) {
  return wrapper.findAll('button').filter((b) => b.text() === 'Registrar contato')
}

beforeEach(() => {
  servico.listarAcompanhamentos.mockReset()
  pendencias.invalidar.mockReset()
  toast.add.mockReset()
  portal.permissoes = new Set(['agenda.ler', 'prontuario.ler', 'prontuario.escrever'])
  portal.escreve = true
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
})

describe('AcompanhamentosDaClinica', () => {
  it('abre com os filtros do selo de piora e mostra o relato do responsável', async () => {
    servico.listarAcompanhamentos.mockResolvedValue({
      fuso: 'America/Sao_Paulo',
      itens: [acompanhamento()],
      proximoCursor: null,
    })
    const { wrapper } = await montar({ situacao: 'PIOR', semContato: 'true' })

    expect(servico.listarAcompanhamentos).toHaveBeenCalledWith(
      { situacao: 'PIOR', semContato: true, pacienteId: null, cursor: null },
      { parceiroId: 'p1' },
    )
    const texto = wrapper.text()
    expect(texto).toContain('Thor')
    expect(texto).toContain('Relato do responsável')
    expect(texto).toContain('Apetite: Pouco')
    expect(texto).toContain('Não quis a ração.')
    expect(wrapper.find('.ac__icone--piora').exists()).toBe(true)
    expect(botoesDeContato(wrapper)).toHaveLength(1)
  })

  it('a recepção lê a lista, mas sem o botão de registrar contato', async () => {
    portal.permissoes = new Set(['agenda.ler'])
    servico.listarAcompanhamentos.mockResolvedValue({
      fuso: 'America/Sao_Paulo',
      itens: [acompanhamento()],
      proximoCursor: null,
    })
    const { wrapper } = await montar({ situacao: 'PIOR', semContato: 'true' })

    expect(wrapper.text()).toContain('Thor')
    expect(botoesDeContato(wrapper)).toHaveLength(0)
    expect(wrapper.find('.gaveta-falsa').exists()).toBe(false)
  })

  it('com a Clínica só para ler, o veterinário também não registra', async () => {
    portal.escreve = false
    servico.listarAcompanhamentos.mockResolvedValue({
      fuso: 'America/Sao_Paulo',
      itens: [acompanhamento()],
      proximoCursor: null,
    })
    const { wrapper } = await montar()
    expect(botoesDeContato(wrapper)).toHaveLength(0)
  })

  it('o contato tira a linha da piora sem contato e atualiza o selo', async () => {
    servico.listarAcompanhamentos.mockResolvedValue({
      fuso: 'America/Sao_Paulo',
      itens: [acompanhamento()],
      proximoCursor: null,
    })
    const { wrapper } = await montar({ situacao: 'PIOR', semContato: 'true' })
    await botoesDeContato(wrapper)[0]!.trigger('click')
    await wrapper.find('.gaveta-falsa').trigger('click')
    await flushPromises()

    expect(wrapper.text()).not.toContain('Thor')
    expect(wrapper.text()).toContain('Nenhuma piora esperando contato.')
    expect(pendencias.invalidar).toHaveBeenCalled()
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'success', summary: 'Contato registrado: Thor' }),
    )
  })

  it('na lista completa, a linha fica com quem registrou e a nota interna', async () => {
    servico.listarAcompanhamentos.mockResolvedValue({
      fuso: 'America/Sao_Paulo',
      itens: [acompanhamento()],
      proximoCursor: null,
    })
    const { wrapper } = await montar()
    await botoesDeContato(wrapper)[0]!.trigger('click')
    await wrapper.find('.gaveta-falsa').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('Thor')
    expect(wrapper.text()).toContain('Marina Albuquerque')
    expect(wrapper.text()).toContain('Vem amanhã às 9 h.')
    expect(botoesDeContato(wrapper)).toHaveLength(0)
  })

  it('o filtro de situação vai para a URL e relê a lista', async () => {
    servico.listarAcompanhamentos.mockResolvedValue({
      fuso: 'America/Sao_Paulo',
      itens: [acompanhamento({ resposta: null, status: 'ENVIADO' })],
      proximoCursor: null,
    })
    const { wrapper, router } = await montar()
    const melhor = wrapper.findAll('button').find((b) => b.text() === 'Melhor')
    await melhor!.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.query).toEqual({ situacao: 'MELHOR' })
    expect(servico.listarAcompanhamentos).toHaveBeenLastCalledWith(
      expect.objectContaining({ situacao: 'MELHOR' }),
      { parceiroId: 'p1' },
    )
  })

  it('sem nada ainda, o vazio ensina como funciona', async () => {
    servico.listarAcompanhamentos.mockResolvedValue({
      fuso: 'America/Sao_Paulo',
      itens: [],
      proximoCursor: null,
    })
    const { wrapper } = await montar()
    expect(wrapper.text()).toContain('Nenhum acompanhamento ainda')
    expect(wrapper.text()).toContain('A clínica escolhe quando perguntar')
  })

  it('"Ver mais" segue o cursor e junta as linhas', async () => {
    servico.listarAcompanhamentos
      .mockResolvedValueOnce({
        fuso: 'America/Sao_Paulo',
        itens: [acompanhamento()],
        proximoCursor: 'c2',
      })
      .mockResolvedValueOnce({
        fuso: 'America/Sao_Paulo',
        itens: [acompanhamento({ id: 'ac-2', paciente: { id: 'pac-2', nome: 'Mel' } })],
        proximoCursor: null,
      })
    const { wrapper } = await montar()
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Ver mais')!
      .trigger('click')
    await flushPromises()

    expect(servico.listarAcompanhamentos).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: 'c2' }),
      { parceiroId: 'p1' },
    )
    expect(wrapper.text()).toContain('Thor')
    expect(wrapper.text()).toContain('Mel')
  })
})
