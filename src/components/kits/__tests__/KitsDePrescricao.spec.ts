/**
 * A biblioteca de kits (PJ-4F5HPF): arrastar uma linha manda a ordem inteira, as setas também, e o
 * menu da linha copia o kit da clínica para os seus. Sem permissão de mexer, nenhum botão.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import Menu from 'primevue/menu'
import type { MenuItem } from 'primevue/menuitem'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'

import i18n from '@/i18n'
import type { ListaDeKits, ResumoDoKit } from '@/service/parceiro/protocolos-service'

import KitsDePrescricao from '../KitsDePrescricao.vue'

type Servico = typeof import('@/service/parceiro/protocolos-service')

const servico = vi.hoisted(() => ({
  listarKits: vi.fn<Servico['listarKits']>(),
  ordenarKits: vi.fn<Servico['ordenarKits']>(),
  duplicarKit: vi.fn<Servico['duplicarKit']>(),
  arquivarKit: vi.fn<Servico['arquivarKit']>(),
  desarquivarKit: vi.fn<Servico['desarquivarKit']>(),
}))
const permissoes = vi.hoisted(() => ({ lista: new Set<string>() }))
const toast = vi.hoisted(() => ({ add: vi.fn<(mensagem: unknown) => void>() }))

vi.mock('@/service/parceiro/protocolos-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    parceiroQuery: () => ({ parceiroId: 'p1' }),
    store: {
      modulo: () => ({ podeEscrever: true }),
      temPermissao: (p: string) => permissoes.lista.has(p),
      aguardaCrmv: () => false,
    },
  }),
}))
vi.mock('primevue/usetoast', () => ({ useToast: () => toast }))
const rota = reactive({ query: {} as Record<string, string> })
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRoute: () => rota,
  useRouter: () => ({ replace: vi.fn<() => Promise<void>>() }),
}))

i18n.global.locale.value = 'pt'

function resumo(id: string, nome: string, ordem: number): ResumoDoKit {
  return {
    id,
    escopo: 'CLINICA',
    nome,
    indicacao: null,
    especies: ['CACHORRO'],
    ordem,
    versao: 1,
    totalDeItens: 3,
    medicamentos: 2,
    exames: 1,
    orientacoes: 0,
    arquivadoEm: null,
    atualizadoEm: '2026-12-17T10:00:00-03:00',
  }
}

function lista(...itens: ResumoDoKit[]): ListaDeKits {
  return { itens, limites: { ativos: itens.length, maximoDeAtivos: 200 } }
}

const TRES = lista(
  resumo('k1', 'Gastroenterite', 1),
  resumo('k2', 'Otite', 2),
  resumo('k3', 'Dermatite', 3),
)

const montados: VueWrapper[] = []

async function montar() {
  const wrapper = mount(KitsDePrescricao, {
    props: { escopo: 'CLINICA' },
    global: {
      plugins: [i18n, PrimeVue],
      stubs: {
        UiPagina: { template: '<div><slot name="acoes" /><slot /><slot name="sempre" /></div>' },
        /* A pílula "Da clínica | Meus" lê o mapa da moldura, que o teste não monta. */
        UiVariantesDaAba: true,
        KitGaveta: true,
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  for (const fn of Object.values(servico)) fn.mockReset()
  toast.add.mockReset()
  permissoes.lista = new Set(['catalogo.gerir', 'prontuario.escrever'])
  servico.listarKits.mockResolvedValue(TRES)
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
})

describe('KitsDePrescricao', () => {
  it('mostra cada kit com o que ele tem e as espécies', async () => {
    const wrapper = await montar()

    expect(servico.listarKits).toHaveBeenCalledWith(
      'CLINICA',
      { arquivados: false },
      { parceiroId: 'p1' },
    )
    const linhas = wrapper.findAll('[data-kit]')
    expect(linhas).toHaveLength(3)
    expect(linhas[0]!.text()).toContain('Gastroenterite')
    expect(linhas[0]!.text()).toContain('2 remédios · 1 exame · Cachorro')
  })

  it('arrastar a terceira linha para o topo manda a ordem inteira', async () => {
    servico.ordenarKits.mockImplementation(async (_e, ids) =>
      lista(...ids.map((id, i) => ({ ...TRES.itens.find((k) => k.id === id)!, ordem: i + 1 }))),
    )
    const wrapper = await montar()
    const linhas = wrapper.findAll('[data-kit]')

    expect(linhas[2]!.attributes('draggable')).toBe('true')
    await linhas[2]!.trigger('dragstart')
    await linhas[0]!.trigger('dragover')
    expect(linhas[0]!.classes()).toContain('kl__item--alvo')
    await linhas[0]!.trigger('drop')
    await flushPromises()

    expect(servico.ordenarKits).toHaveBeenCalledWith('CLINICA', ['k3', 'k1', 'k2'], {
      parceiroId: 'p1',
    })
    expect(wrapper.findAll('[data-kit]').map((l) => l.attributes('data-kit'))).toEqual([
      'k3',
      'k1',
      'k2',
    ])
  })

  it('a seta de descer troca com o de baixo', async () => {
    servico.ordenarKits.mockResolvedValue(TRES)
    const wrapper = await montar()

    await wrapper.find('button[aria-label="Descer Gastroenterite"]').trigger('click')
    await flushPromises()

    expect(servico.ordenarKits).toHaveBeenCalledWith('CLINICA', ['k2', 'k1', 'k3'], {
      parceiroId: 'p1',
    })
  })

  it('"Copiar para os meus" duplica pela rota dos pessoais', async () => {
    servico.duplicarKit.mockResolvedValue({ ...resumo('k9', 'Gastroenterite', 1), itens: [] })
    const wrapper = await montar()

    await wrapper.find('button[aria-label="Mais ações de Gastroenterite"]').trigger('click')
    const itens = wrapper.findComponent(Menu).props('model') as MenuItem[]
    const copiar = itens.find((item) => item.label === 'Copiar para os meus')
    expect(copiar).toBeDefined()
    copiar!.command!({ originalEvent: new Event('click'), item: copiar! })
    await flushPromises()

    expect(servico.duplicarKit).toHaveBeenCalledWith('PESSOAL', 'k1', expect.any(String), {
      parceiroId: 'p1',
    })
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ summary: 'Copiado para os seus kits: Gastroenterite.' }),
    )
  })

  it('sem gerir o catálogo, a lista é só leitura: nem botão nem arraste', async () => {
    permissoes.lista = new Set()
    const wrapper = await montar()

    expect(wrapper.findAll('[data-kit]')).toHaveLength(3)
    expect(wrapper.find('button[aria-label="Editar Gastroenterite"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Novo kit')
    expect(wrapper.find('[data-kit]').attributes('draggable')).toBe('false')
  })
})
