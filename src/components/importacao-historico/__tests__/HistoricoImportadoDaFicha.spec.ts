/**
 * O histórico importado na ficha (PJ-6O2UMB): sem nada importado, a caixa não aparece; com, a lista
 * com o selo da origem e nenhum botão de editar; o registro abre pelo endereço, com o texto antigo
 * como texto (nunca HTML); sem a URL do anexo, o resto do registro fica.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type {
  RegistroImportado,
  RegistroImportadoDetalhe,
} from '@/service/parceiro/historico-importado-service'

import HistoricoImportadoDaFicha from '../HistoricoImportadoDaFicha.vue'

type Servico = typeof import('@/service/parceiro/historico-importado-service')

const servico = vi.hoisted(() => ({
  listarHistoricoImportado: vi.fn<Servico['listarHistoricoImportado']>(),
  obterRegistroImportado: vi.fn<Servico['obterRegistroImportado']>(),
}))

vi.mock('@/service/parceiro/historico-importado-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))

i18n.global.locale.value = 'pt'

/* A gaveta de verdade é a do cadastro: aqui só mostra o conteúdo quando aberta. */
const GavetaFalsa = defineComponent({
  props: { visible: Boolean, titulo: { type: String, default: '' } },
  setup(props, { slots }) {
    return () =>
      props.visible
        ? h('aside', { class: 'gaveta-falsa' }, [h('h2', props.titulo), slots.default?.()])
        : null
  },
})

function registro(extra: Partial<RegistroImportado> = {}): RegistroImportado {
  return {
    id: 'r1',
    pacienteId: 'pac-1',
    tipo: 'CONSULTA',
    ocorridoEm: '2025-03-12T14:30:00-03:00',
    dataOriginal: '2025-03-12',
    profissionalNome: 'Dra. Ana Antiga',
    titulo: 'Retorno',
    categoria: null,
    pesoKg: null,
    anexo: null,
    origem: 'SIMPLESVET',
    importadoEm: '2026-12-17T11:57:36-03:00',
    somenteLeitura: true,
    ...extra,
  }
}

const ANEXO = registro({
  id: 'r2',
  tipo: 'ANEXO',
  titulo: 'Hemograma',
  categoria: 'EXAME',
  profissionalNome: null,
  anexo: { nome: 'hemograma.pdf', mimetype: 'application/pdf', tamanho: 2048 },
})

const montados: VueWrapper[] = []

async function montar(query: Record<string, string> = {}) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/clinica/ficha/:id', component: { template: '<div />' } }],
  })
  await router.push({ path: '/clinica/ficha/pac-1', query })
  await router.isReady()

  const wrapper = mount(HistoricoImportadoDaFicha, {
    props: { pacienteId: 'pac-1' },
    global: {
      plugins: [i18n, PrimeVue, router],
      stubs: { CadastroGaveta: GavetaFalsa },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return { wrapper, router }
}

beforeEach(() => {
  servico.listarHistoricoImportado.mockReset()
  servico.obterRegistroImportado.mockReset()
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
})

describe('HistoricoImportadoDaFicha', () => {
  it('sem nada importado, a caixa não aparece', async () => {
    servico.listarHistoricoImportado.mockResolvedValue({ itens: [], proximoCursor: null })
    const { wrapper } = await montar()

    expect(servico.listarHistoricoImportado).toHaveBeenCalledWith(
      'pac-1',
      { cursor: null, limite: 5 },
      { parceiroId: 'p1' },
    )
    expect(wrapper.find('[data-historico-importado]').exists()).toBe(false)
  })

  it('lista do mais recente com o selo da origem, sem botão de editar', async () => {
    servico.listarHistoricoImportado.mockResolvedValue({
      itens: [registro(), ANEXO, registro({ id: 'r3', tipo: 'PESO', titulo: null, pesoKg: 12.5 })],
      proximoCursor: null,
    })
    const { wrapper } = await montar()
    const caixa = wrapper.find('[data-historico-importado]')

    expect(caixa.findAll('[data-registro]')).toHaveLength(3)
    expect(caixa.text()).toContain('Importado do SimplesVet')
    expect(caixa.text()).toContain('12,5 kg')
    expect(caixa.findAll('button').map((b) => b.text())).toEqual([])
  })

  it('o registro abre pelo endereço, com o texto antigo como texto e as quebras de linha', async () => {
    servico.listarHistoricoImportado.mockResolvedValue({ itens: [registro()], proximoCursor: null })
    const detalhe: RegistroImportadoDetalhe = {
      ...registro(),
      texto: '<b>Retorno</b><br>Animal bem&nbsp;disposto.\nApetite normal.',
      url: null,
    }
    servico.obterRegistroImportado.mockResolvedValue(detalhe)
    const { wrapper, router } = await montar()

    await router.push({ path: '/clinica/ficha/pac-1', query: { importado: 'r1' } })
    await flushPromises()

    expect(servico.obterRegistroImportado).toHaveBeenCalledWith('r1', { parceiroId: 'p1' })
    const texto = wrapper.find('[data-texto-importado]')
    expect(texto.text()).toContain('<b>Retorno</b><br>Animal bem&nbsp;disposto.')
    expect(texto.element.children).toHaveLength(0)
    expect(texto.element.textContent).toContain('\nApetite normal.')
    expect(wrapper.find('.gaveta-falsa').text()).toContain('Só para leitura')
  })

  it('sem a URL do anexo, o resto do registro fica na tela', async () => {
    servico.listarHistoricoImportado.mockResolvedValue({ itens: [ANEXO], proximoCursor: null })
    servico.obterRegistroImportado.mockRejectedValue(
      new ApiError('Arquivo indisponível.', 503, 'Service Unavailable', undefined, {
        codigo: 'HISTORICO_ARQUIVO_INDISPONIVEL',
      }),
    )
    const { wrapper } = await montar({ importado: 'r2' })
    const gaveta = wrapper.find('.gaveta-falsa')

    expect(gaveta.text()).toContain('Hemograma')
    expect(gaveta.text()).toContain('hemograma.pdf')
    expect(gaveta.text()).toContain('Não conseguimos abrir este arquivo agora')
    expect(gaveta.findAll('button').map((b) => b.text())).toContain('Tentar de novo')
  })
})
