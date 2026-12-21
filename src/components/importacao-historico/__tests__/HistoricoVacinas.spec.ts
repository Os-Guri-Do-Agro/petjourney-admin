/**
 * O seletor de vacina do passo Vacinas da importação do histórico (21/12/2026, teste do Luís:
 * "raiv" não achava a Antirrábica). A lista procura também nos nomes populares e nas marcas que a
 * busca de vacinas da API devolve: as mais comuns ao abrir o passo, e o que cada termo digitado
 * achar (erro de digitação inclusive). Enquanto a API procura, "Nenhum resultado" ainda não vale.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PrimeVue from 'primevue/config'
import Select from 'primevue/select'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import type { Vacina, VacinaDaBusca } from '@/service/parceiro/catalogos-service'
import type { ImportacaoDeHistorico } from '@/service/parceiro/importacao-historico-service'
import { useImportacaoDoHistoricoStore } from '@/stores/importacao-do-historico'

import HistoricoVacinas from '../HistoricoVacinas.vue'

type Catalogos = typeof import('@/service/parceiro/catalogos-service')
type Servico = typeof import('@/service/parceiro/importacao-historico-service')

const catalogos = vi.hoisted(() => ({
  lerPacote: vi.fn<Catalogos['lerPacote']>(),
  buscarVacinas: vi.fn<Catalogos['buscarVacinas']>(),
}))
const servico = vi.hoisted(() => ({
  listarVacinasDoHistorico: vi.fn<Servico['listarVacinasDoHistorico']>(),
}))

vi.mock('@/service/parceiro/catalogos-service', async (importOriginal) => ({
  ...(await importOriginal<Catalogos>()),
  ...catalogos,
}))
vi.mock('@/service/parceiro/importacao-historico-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/stores/parceiro', () => ({
  useParceiroStore: () => ({ parceiroId: null, temPermissao: () => true }),
}))

i18n.global.locale.value = 'pt'

function vacina(id: string, nome: string): Vacina {
  return { id, nome, fabricante: null } as Vacina
}

function achada(id: string, nome: string, sinonimos: string[] = []): VacinaDaBusca {
  return { id, nome, sinonimos, nomesComerciais: [], marcaQueCasou: null }
}

const montados: VueWrapper[] = []

async function montar() {
  const store = useImportacaoDoHistoricoStore()
  store.importacao = { id: 'imp-1', status: 'COM_DUVIDAS' } as ImportacaoDeHistorico
  const wrapper = mount(HistoricoVacinas, {
    attachTo: document.body,
    global: { plugins: [PrimeVue, ToastService, i18n] },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

type Opcao = { valor: string; rotulo: string; termos: string }
type Grupo = { rotulo: string; itens: Opcao[] }

function opcoesDoCatalogo(seletor: VueWrapper) {
  const grupos = (seletor.props() as unknown as { options: Grupo[] }).options
  return grupos.find((grupo) => grupo.rotulo === 'Catálogo')?.itens ?? []
}

beforeEach(() => {
  setActivePinia(createPinia())
  catalogos.lerPacote.mockResolvedValue({
    faixas: [],
    exames: [],
    classes: [],
    vacinas: [vacina('vac-raiva', 'Antirrábica'), vacina('vac-v10', 'V10 (múltipla canina)')],
  })
  catalogos.buscarVacinas.mockResolvedValue([
    achada('vac-raiva', 'Antirrábica', ['raiva', 'vacina da raiva']),
  ])
  servico.listarVacinasDoHistorico.mockResolvedValue({
    itens: [{ nome: 'Raiva guia', linhas: 2, situacao: 'PENDENTE', vacinaId: null, sugestoes: [] }],
    proximoCursor: null,
    pendentes: 1,
    total: 1,
  })
})

afterEach(() => {
  montados.splice(0).forEach((wrapper) => wrapper.unmount())
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('o seletor de vacina da importação do histórico', () => {
  it('procura também nos nomes populares: as mais comuns já chegam ao abrir o passo', async () => {
    const wrapper = await montar()
    const seletor = wrapper.findComponent(Select)

    expect(catalogos.buscarVacinas).toHaveBeenCalledWith({ limite: 50 }, undefined)
    expect(seletor.props('filterFields')).toEqual(['rotulo', 'termos'])
    const raiva = opcoesDoCatalogo(seletor).find((opcao) => opcao.valor === 'vac-raiva')
    expect(raiva?.termos).toContain('raiva')
  })

  it('cada termo digitado pergunta à API, e o que ela achar passa a casar com o termo', async () => {
    const wrapper = await montar()
    vi.useFakeTimers()
    catalogos.buscarVacinas.mockResolvedValue([achada('vac-raiva', 'Antirrábica')])
    const seletor = wrapper.findComponent(Select)

    seletor.vm.$emit('filter', { originalEvent: new Event('input'), value: 'antirabica' })
    expect(catalogos.buscarVacinas).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()

    expect(catalogos.buscarVacinas).toHaveBeenLastCalledWith(
      { q: 'antirabica', limite: 50 },
      undefined,
    )
    const raiva = opcoesDoCatalogo(wrapper.findComponent(Select)).find(
      (opcao) => opcao.valor === 'vac-raiva',
    )
    expect(raiva?.termos).toContain('antirabica')
  })

  it('enquanto a API procura, a lista vazia diz "Procurando no catálogo…"', async () => {
    const wrapper = await montar()
    let responder: (achadas: VacinaDaBusca[]) => void = () => {}
    catalogos.buscarVacinas.mockReturnValue(new Promise((resolve) => (responder = resolve)))
    const seletor = wrapper.findComponent(Select)
    const vm = seletor.vm as unknown as { show: () => void; filterValue: string | null }

    vm.show()
    vm.filterValue = 'zzzz'
    seletor.vm.$emit('filter', { value: 'zzzz' })
    await flushPromises()
    expect(document.body.textContent).toContain('Procurando no catálogo…')

    await new Promise((resolve) => setTimeout(resolve, 320))
    responder([])
    await flushPromises()
    expect(document.body.textContent).toContain('Nenhum resultado')
    expect(document.body.textContent).not.toContain('Procurando no catálogo…')
  })

  it('termo curto não vai à API: a lista local já basta', async () => {
    const wrapper = await montar()
    vi.useFakeTimers()

    wrapper.findComponent(Select).vm.$emit('filter', { value: 'ra' })
    await vi.advanceTimersByTimeAsync(400)

    expect(catalogos.buscarVacinas).toHaveBeenCalledTimes(1)
  })

  it('sem a busca da API (fora do ar, 429), a lista continua pelo nome', async () => {
    catalogos.buscarVacinas.mockRejectedValue(new Error('429'))
    const wrapper = await montar()
    const seletor = wrapper.findComponent(Select)

    expect(wrapper.text()).toContain('Raiva guia')
    expect(opcoesDoCatalogo(seletor).map((opcao) => opcao.rotulo)).toEqual([
      'Antirrábica',
      'V10 (múltipla canina)',
    ])
  })
})
