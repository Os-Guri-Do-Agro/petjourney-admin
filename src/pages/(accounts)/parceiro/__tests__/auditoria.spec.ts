/**
 * A auditoria com o cadastro do pet no app (PJ-6FF6S8, guia 1.2 e "O que mudou na 0.5"): o
 * `DADOS_DO_APP` sai como "App do responsável atualizou o cadastro: ..." com o antes e o depois de
 * cada campo; o peso que o responsável retirou vira "valor retirado pelo responsável"; sem
 * `mudancas`, só os nomes. Aberta pela ficha (`?paciente=`), a tela lê a trilha daquele paciente.
 * As respostas seguem o `EventoTrilhaDto` do contrato.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import type { EventoDaTrilha } from '@/service/parceiro/auditoria-service'

import AuditoriaPage from '../auditoria.vue'

type Trilha = typeof import('@/service/parceiro/auditoria-service')
type Pacientes = typeof import('@/service/parceiro/pacientes-service')

const trilha = vi.hoisted(() => ({
  listarTrilha: vi.fn<Trilha['listarTrilha']>(),
  listarTrilhaDoPaciente: vi.fn<Trilha['listarTrilhaDoPaciente']>(),
}))
const pacientes = vi.hoisted(() => ({ obterPaciente: vi.fn<Pacientes['obterPaciente']>() }))
const rota = vi.hoisted(() => ({ query: {} as Record<string, string> }))

vi.mock('@/service/parceiro/auditoria-service', async (importOriginal) => ({
  ...(await importOriginal<Trilha>()),
  ...trilha,
}))
vi.mock('@/service/parceiro/pacientes-service', async (importOriginal) => ({
  ...(await importOriginal<Pacientes>()),
  ...pacientes,
}))
vi.mock('@/service/parceiro/equipe-service', () => ({
  listarEquipe: () => Promise.resolve({ membros: [] }),
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    store: { loadState: 'ready', semAcessoParceiro: false, dashboard: {}, errorMessage: '' },
    bootstrapping: false,
    ensureContext: () => Promise.resolve(),
    parceiroQuery: () => ({ parceiroId: 'p1' }),
  }),
}))
vi.mock('@/composables/useAcessoAosModulos', () => ({
  useAcessoAosModulos: () => ({ podeAbrir: () => true }),
}))
vi.mock('vue-router', () => ({
  useRoute: () => rota,
  useRouter: () => ({ replace: vi.fn<(destino: unknown) => Promise<void>>() }),
}))

i18n.global.locale.value = 'pt'

function evento(extra: Partial<EventoDaTrilha>): EventoDaTrilha {
  return {
    id: 'e',
    em: '2026-11-28T14:00:00.000Z',
    ator: 'APP_DO_RESPONSAVEL',
    acao: 'DADOS_DO_APP',
    recursoTipo: 'dados-do-app',
    recursoId: 'pre1',
    pacienteId: 'thor',
    campos: [],
    mudancas: null,
    protocolo: null,
    usuario: null,
    profissional: null,
    ...extra,
  }
}

const EVENTOS: EventoDaTrilha[] = [
  evento({
    id: 'e1',
    campos: ['castrado', 'porte'],
    mudancas: [
      { campo: 'castrado', antes: null, depois: true, retirado: false },
      { campo: 'porte', antes: 'MEDIO', depois: 'GRANDE', retirado: false },
    ],
  }),
  /* 0.5: o responsável desligou a chave `peso`. */
  evento({
    id: 'e2',
    campos: ['pesoKg'],
    mudancas: [{ campo: 'pesoKg', antes: null, depois: null, retirado: true }],
  }),
  /* Depois da anonimização: o evento fica, só com os nomes. */
  evento({ id: 'e3', campos: ['castrado', 'porte'], mudancas: null }),
  evento({
    id: 'e4',
    ator: 'EQUIPE',
    acao: 'ALTERAR',
    recursoTipo: 'paciente-do-parceiro',
    campos: ['castrado'],
    usuario: { id: 'u1', nome: 'Ana Recepção' },
  }),
]

const montados: VueWrapper[] = []

async function montar() {
  const wrapper = mount(AuditoriaPage, {
    global: {
      plugins: [i18n, PrimeVue],
      stubs: {
        UiPagina: { template: '<div><slot /></div>' },
        UiVazioIlustrado: true,
        Select: true,
        DatePicker: true,
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()

  return wrapper
}

function linhas(wrapper: VueWrapper) {
  return wrapper.findAll('.evento').map((li) => ({
    frase: li.get('.evento__frase').text().replace(/\s+/g, ' '),
    detalhe: li.find('.evento__detalhe').exists() ? li.get('.evento__detalhe').text() : '',
    selo: li.find('.evento__ator').exists() ? li.get('.evento__ator').text() : '',
  }))
}

afterEach(() => {
  montados.splice(0).forEach((w) => w.unmount())
  rota.query = {}
  vi.clearAllMocks()
})

describe('auditoria: o cadastro do pet no app', () => {
  it('"App do responsável" com o antes e o depois, o retirado e só os nomes sem o detalhe', async () => {
    trilha.listarTrilha.mockResolvedValue({ eventos: EVENTOS, proximoCursor: null })

    const [mudou, retirado, anonimizado, daEquipe] = linhas(await montar())

    expect(mudou).toEqual({
      frase:
        'App do responsável atualizou o cadastro: castrado (não informado para sim), porte (médio para grande)',
      detalhe: '',
      selo: 'Do app',
    })
    expect(retirado?.frase).toBe(
      'App do responsável atualizou o cadastro: peso (valor retirado pelo responsável)',
    )
    expect(anonimizado?.frase).toBe('App do responsável atualizou o cadastro: castrado, porte')
    /* O evento da equipe segue como antes. */
    expect(daEquipe).toMatchObject({ detalhe: 'campos: castrado', selo: '' })
    expect(daEquipe?.frase.startsWith('Ana Recepção alterou')).toBe(true)
  })

  it('en-GB: "Owner\'s app" e "value removed by the owner"', async () => {
    i18n.global.locale.value = 'en-GB'
    try {
      trilha.listarTrilha.mockResolvedValue({ eventos: EVENTOS.slice(0, 2), proximoCursor: null })

      const [mudou, retirado] = linhas(await montar())

      expect(mudou?.frase).toBe(
        "Owner's app updated the record: neutered (from not provided to yes), size (from medium to large)",
      )
      expect(retirado?.frase).toBe(
        "Owner's app updated the record: weight (value removed by the owner)",
      )
    } finally {
      i18n.global.locale.value = 'pt'
    }
  })

  it('aberta pela ficha, lê a trilha do paciente e mostra o nome dele no filtro', async () => {
    rota.query = { paciente: 'thor' }
    trilha.listarTrilhaDoPaciente.mockResolvedValue({ eventos: EVENTOS, proximoCursor: null })
    pacientes.obterPaciente.mockResolvedValue({ id: 'thor', nome: 'Thor' } as never)

    const wrapper = await montar()

    expect(trilha.listarTrilha).not.toHaveBeenCalled()
    expect(trilha.listarTrilhaDoPaciente).toHaveBeenCalledWith(
      'thor',
      expect.objectContaining({ cursor: null, limit: 50 }),
      { parceiroId: 'p1' },
    )
    expect(wrapper.get('.filtro__paciente').text()).toBe('Thor')
    expect(linhas(wrapper)).toHaveLength(4)
  })
})
