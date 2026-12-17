/**
 * Acompanhar, pausar e desfazer a importação do histórico (PJ-856FB6): a barra e o pausar enquanto
 * grava, o acompanhamento que para quando acaba, o desfazer só para quem tem a permissão dos tipos
 * gravados (o GESTOR não desfaz vacina), a recusa com o lote no ar e o relatório filtrado.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type {
  ImportacaoDeHistorico,
  LinhaDoRelatorioDoHistorico,
  ResumoDoHistorico,
  StatusDoHistorico,
} from '@/service/parceiro/importacao-historico-service'
import { useImportacaoDoHistoricoStore } from '@/stores/importacao-do-historico'

import HistoricoAndamento from '../HistoricoAndamento.vue'
import HistoricoRelatorio from '../HistoricoRelatorio.vue'

type Servico = typeof import('@/service/parceiro/importacao-historico-service')

const servico = vi.hoisted(() => ({
  obterImportacaoDeHistorico: vi.fn<Servico['obterImportacaoDeHistorico']>(),
  lerResumoDoHistorico: vi.fn<Servico['lerResumoDoHistorico']>(),
  pausarImportacaoDeHistorico: vi.fn<Servico['pausarImportacaoDeHistorico']>(),
  continuarImportacaoDeHistorico: vi.fn<Servico['continuarImportacaoDeHistorico']>(),
  desfazerImportacaoDeHistorico: vi.fn<Servico['desfazerImportacaoDeHistorico']>(),
  listarLinhasDoHistorico: vi.fn<Servico['listarLinhasDoHistorico']>(),
}))

/* O dono tem todas; o GESTOR, só as do cadastro (peso e alergia). */
const conta = vi.hoisted(() => ({ permissoes: new Set<string>() }))

/* O acompanhamento relê a cada 20 ms aqui (2 s na tela): o teste espera de verdade, sem relógio falso. */
vi.mock('@/service/parceiro/importacao-historico-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
  INTERVALO_DO_ACOMPANHAMENTO_MS: 20,
}))
vi.mock('@/stores/parceiro', () => ({
  useParceiroStore: () => ({
    parceiroId: null,
    temPermissao: (permissao: string) => conta.permissoes.has(permissao),
  }),
}))

i18n.global.locale.value = 'pt'

const DONO = ['vacina.aplicar', 'prontuario.escrever', 'paciente.escrever', 'importacao.executar']
const GESTOR = ['paciente.escrever', 'importacao.executar']

function importacao(status: StatusDoHistorico, extra: Partial<ImportacaoDeHistorico> = {}) {
  return {
    id: 'imp-1',
    arquivoNome: 'vacinas QA.csv',
    profissionalId: 'vet-1',
    status,
    totalLinhas: 400,
    recebidas: 400,
    aGravar: 400,
    processadas: 200,
    criados: 198,
    duplicados: 2,
    foraCount: 3,
    anexosRecebidos: 0,
    bytesDeAnexos: 0,
    ultimoErro: null,
    criadaEm: '2026-12-17T09:00:00-03:00',
    confirmadaEm: '2026-12-17T10:00:00-03:00',
    desfazer: null,
    ...extra,
  } as ImportacaoDeHistorico
}

function resumo(tipos: Array<{ tipo: 'VACINA' | 'PESO'; entram: number; naoEntram?: number }>) {
  return {
    status: 'CONCLUIDA',
    porTipo: tipos.map((item) => ({
      tipo: item.tipo,
      linhas: item.entram + (item.naoEntram ?? 0),
      entram: item.entram,
      duplicados: 0,
      naoEntram: item.naoEntram ?? 0,
      emDuvida: 0,
    })),
    emBranco: 0,
    duvidasAbertas: 0,
    foraPorMotivo: [
      { motivo: 'PACIENTE_NAO_ENCONTRADO', linhas: 2 },
      { motivo: 'DATA_FUTURA', linhas: 1 },
    ],
    duplicadosPorMotivo: [],
    ajustesPorMotivo: [],
    anexosEsperados: 0,
    anexosRecebidos: 0,
    bytesDeAnexos: 0,
    pacientes: 1,
  } as ResumoDoHistorico
}

function linha(extra: Partial<LinhaDoRelatorioDoHistorico> = {}): LinhaDoRelatorioDoHistorico {
  return {
    tipo: 'VACINA',
    numeroLinha: 4,
    destino: 'FORA',
    motivos: ['PACIENTE_NAO_ENCONTRADO'],
    pacienteId: null,
    dia: '2024-03-10',
    registroId: null,
    gravadaEm: null,
    desfecho: null,
    codigoAnimal: 'A-77',
    resumo: 'V10',
    ...extra,
  }
}

const montados: VueWrapper[] = []

async function montar(componente: typeof HistoricoAndamento | typeof HistoricoRelatorio) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:qualquer(.*)*', component: { template: '<div />' } }],
  })
  await router.push('/clinica/importar-historico')
  await router.isReady()

  const wrapper = mount(componente, {
    global: { plugins: [i18n, PrimeVue, router], stubs: { teleport: true } },
    attachTo: document.body,
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

function botao(wrapper: VueWrapper, rotulo: string) {
  return wrapper.findAll('button').find((item) => item.text().includes(rotulo))
}

beforeEach(() => {
  setActivePinia(createPinia())
  for (const fn of Object.values(servico)) fn.mockReset()
  conta.permissoes = new Set(DONO)
  servico.listarLinhasDoHistorico.mockResolvedValue({ itens: [], proximoCursor: null })
})

afterEach(() => {
  vi.useRealTimers()
  while (montados.length) montados.pop()?.unmount()
})

describe('HistoricoAndamento', () => {
  it('gravando: a barra com as linhas gravadas e o pausar', async () => {
    servico.lerResumoDoHistorico.mockResolvedValue(resumo([{ tipo: 'VACINA', entram: 400 }]))
    servico.pausarImportacaoDeHistorico.mockResolvedValue(importacao('PAUSADA'))
    useImportacaoDoHistoricoStore().importacao = importacao('PROCESSANDO')
    const wrapper = await montar(HistoricoAndamento)

    expect(wrapper.text()).toContain('200 de 400 linhas gravadas')
    expect(botao(wrapper, 'Desfazer')).toBeUndefined()

    await botao(wrapper, 'Pausar')!.trigger('click')
    await flushPromises()
    expect(servico.pausarImportacaoDeHistorico).toHaveBeenCalledWith('imp-1', undefined)
    expect(wrapper.text()).toContain('Importação pausada')
    expect(botao(wrapper, 'Continuar')).toBeTruthy()
    expect(botao(wrapper, 'Desfazer')).toBeTruthy()
  })

  it('relê o status enquanto grava e para de perguntar quando acaba', async () => {
    servico.lerResumoDoHistorico.mockResolvedValue(resumo([{ tipo: 'PESO', entram: 400 }]))
    let leituras = 0
    servico.obterImportacaoDeHistorico.mockImplementation(async () => {
      leituras += 1
      return leituras === 1
        ? importacao('PROCESSANDO', { processadas: 300 })
        : importacao('CONCLUIDA', { processadas: 400 })
    })
    useImportacaoDoHistoricoStore().importacao = importacao('PROCESSANDO')
    const wrapper = await montar(HistoricoAndamento)

    await vi.waitFor(() => expect(wrapper.text()).toContain('Importação concluída'))
    expect(leituras).toBe(2)

    await new Promise((pronto) => setTimeout(pronto, 120))
    expect(leituras).toBe(2)
  })

  it('o GESTOR não vê o desfazer de uma importação com vacina; o dono vê', async () => {
    conta.permissoes = new Set(GESTOR)
    servico.lerResumoDoHistorico.mockResolvedValue(
      resumo([
        { tipo: 'VACINA', entram: 5 },
        { tipo: 'PESO', entram: 3 },
      ]),
    )
    useImportacaoDoHistoricoStore().importacao = importacao('CONCLUIDA', { processadas: 400 })
    const gestor = await montar(HistoricoAndamento)
    expect(botao(gestor, 'Desfazer')).toBeUndefined()
    expect(gestor.text()).toContain('Desfazer tira registros do prontuário')
    gestor.unmount()
    montados.pop()

    setActivePinia(createPinia())
    conta.permissoes = new Set(DONO)
    useImportacaoDoHistoricoStore().importacao = importacao('CONCLUIDA', { processadas: 400 })
    const dono = await montar(HistoricoAndamento)
    expect(botao(dono, 'Desfazer')).toBeTruthy()
  })

  it('o GESTOR desfaz a importação só de pesos', async () => {
    conta.permissoes = new Set(GESTOR)
    servico.lerResumoDoHistorico.mockResolvedValue(resumo([{ tipo: 'PESO', entram: 3 }]))
    useImportacaoDoHistoricoStore().importacao = importacao('CONCLUIDA', { processadas: 400 })
    const wrapper = await montar(HistoricoAndamento)
    expect(botao(wrapper, 'Desfazer')).toBeTruthy()
  })

  it('desfazer com um lote no ar mostra o aviso e relê o status', async () => {
    servico.lerResumoDoHistorico.mockResolvedValue(resumo([{ tipo: 'VACINA', entram: 400 }]))
    servico.desfazerImportacaoDeHistorico.mockRejectedValue(
      new ApiError('Importação ocupada.', 409, 'Conflict', undefined, {
        codigo: 'HISTORICO_OCUPADA',
      }),
    )
    servico.obterImportacaoDeHistorico.mockResolvedValue(importacao('PAUSADA'))
    useImportacaoDoHistoricoStore().importacao = importacao('PAUSADA')
    const wrapper = await montar(HistoricoAndamento)

    await botao(wrapper, 'Desfazer')!.trigger('click')
    await flushPromises()
    const confirmar = [...document.querySelectorAll<HTMLButtonElement>('.p-dialog button')].find(
      (item) => item.textContent?.includes('Desfazer'),
    )
    confirmar!.click()
    await flushPromises()

    expect(servico.desfazerImportacaoDeHistorico).toHaveBeenCalledWith('imp-1', undefined)
    expect(wrapper.find('[role="alert"]').text()).toContain('Um lote ainda está sendo gravado')
    expect(servico.obterImportacaoDeHistorico).toHaveBeenCalled()
  })

  it('desfeita: o que saiu e o que ficou', async () => {
    servico.lerResumoDoHistorico.mockResolvedValue(resumo([{ tipo: 'VACINA', entram: 5 }]))
    useImportacaoDoHistoricoStore().importacao = importacao('DESFEITA', {
      desfazer: { fase: 'FIM', removidos: 4, ficaram: 1 },
    })
    const wrapper = await montar(HistoricoAndamento)
    expect(wrapper.text()).toContain('Importação desfeita')
    expect(wrapper.text()).toContain('4 registros saíram')
    expect(wrapper.text()).toContain('1 registro ficou')
    expect(botao(wrapper, 'Desfazer de novo')).toBeTruthy()
  })
})

describe('HistoricoRelatorio', () => {
  it('filtra pelo destino e mostra o motivo de cada linha', async () => {
    const store = useImportacaoDoHistoricoStore()
    store.importacao = importacao('CONCLUIDA', { processadas: 400 })
    store.resumo = resumo([{ tipo: 'VACINA', entram: 5, naoEntram: 3 }])
    servico.listarLinhasDoHistorico.mockResolvedValue({ itens: [linha()], proximoCursor: null })
    const wrapper = await montar(HistoricoRelatorio)

    expect(servico.listarLinhasDoHistorico).toHaveBeenLastCalledWith(
      'imp-1',
      expect.objectContaining({ destino: undefined, limite: 50, cursor: null }),
      undefined,
    )
    expect(wrapper.text()).toContain('Vacinas · Linha 4')
    expect(wrapper.text()).toContain('Nenhum animal cadastrado aqui confere com a linha.')
    expect(wrapper.text()).toContain('Código A-77')

    const vm = wrapper.vm as unknown as { mostrar: string }
    vm.mostrar = 'd:FORA'
    await flushPromises()
    expect(servico.listarLinhasDoHistorico).toHaveBeenLastCalledWith(
      'imp-1',
      expect.objectContaining({ destino: 'FORA', motivo: undefined }),
      undefined,
    )
  })

  it('depois do desfazer, o desfecho de cada linha', async () => {
    const store = useImportacaoDoHistoricoStore()
    store.importacao = importacao('DESFEITA', {
      desfazer: { fase: 'FIM', removidos: 0, ficaram: 1 },
    })
    servico.listarLinhasDoHistorico.mockResolvedValue({
      itens: [
        linha({
          destino: 'ENTRA',
          motivos: [],
          pacienteId: 'pac-1',
          registroId: 'vac-1',
          desfecho: 'FICOU_EDITADO',
        }),
      ],
      proximoCursor: null,
    })
    const wrapper = await montar(HistoricoRelatorio)
    expect(wrapper.text()).toContain('Ficou: a equipe mexeu')
    expect(wrapper.find('a[href="/clinica/ficha/pac-1"]').exists()).toBe(true)
  })
})
