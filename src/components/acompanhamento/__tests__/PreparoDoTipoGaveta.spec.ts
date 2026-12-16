/**
 * O preparo de um tipo de atendimento (PJ-4ROLYN): a gaveta lê o preparo guardado, mostra as horas
 * só nos dois jejuns, manda a lista inteira na ordem da tela, apaga com a lista vazia, para no teto
 * de 8 itens e marca o item que a API recusou.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { ItemDoPreparoDto } from '@/service/contrato/openapi'
import type { PreparoDoTipo } from '@/service/parceiro/acompanhamento-service'

import PreparoDoTipoGaveta from '../PreparoDoTipoGaveta.vue'

type Servico = typeof import('@/service/parceiro/acompanhamento-service')

const servico = vi.hoisted(() => ({
  obterPreparo: vi.fn<Servico['obterPreparo']>(),
  salvarPreparo: vi.fn<Servico['salvarPreparo']>(),
}))
const toast = vi.hoisted(() => ({ add: vi.fn<(mensagem: unknown) => void>() }))

vi.mock('@/service/parceiro/acompanhamento-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))
vi.mock('primevue/usetoast', () => ({ useToast: () => toast }))

i18n.global.locale.value = 'pt'

const LIMITES = { maxItens: 8, horasMin: 1, horasMax: 48, textoMax: 300 }

function preparo(itens: ItemDoPreparoDto[]): PreparoDoTipo {
  return {
    tipoId: 'tipo-cirurgia',
    itens,
    limites: LIMITES,
    atualizadoEm: itens.length ? '2026-12-15T10:00:00-03:00' : null,
  }
}

const CIRURGIA: ItemDoPreparoDto[] = [
  { kind: 'JEJUM_ALIMENTO', horas: 8, texto: null },
  { kind: 'JEJUM_AGUA', horas: 2, texto: null },
  { kind: 'TRANSPORTE', horas: null, texto: null },
]

const montados: VueWrapper[] = []

async function montar() {
  const wrapper = mount(PreparoDoTipoGaveta, {
    props: { tipo: { id: 'tipo-cirurgia', nome: 'Cirurgia' }, visible: true },
    global: {
      plugins: [i18n, PrimeVue],
      stubs: { CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' } },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

function botao(wrapper: VueWrapper, rotulo: string) {
  const achado = wrapper
    .findAll('button')
    .find((b) => b.text() === rotulo || b.attributes('aria-label') === rotulo)
  if (!achado) throw new Error(`sem o botão "${rotulo}"`)
  return achado
}

async function salvar(wrapper: VueWrapper) {
  await wrapper.find('form').trigger('submit')
  await flushPromises()
}

beforeEach(() => {
  for (const fn of Object.values(servico)) fn.mockReset()
  toast.add.mockReset()
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
})

describe('PreparoDoTipoGaveta', () => {
  it('mostra o preparo guardado na ordem, com as horas só nos jejuns', async () => {
    servico.obterPreparo.mockResolvedValue(preparo(CIRURGIA))
    const wrapper = await montar()

    expect(servico.obterPreparo).toHaveBeenCalledWith('tipo-cirurgia', { parceiroId: 'p1' })
    const nomes = wrapper.findAll('.pp__nome').map((n) => n.text())
    expect(nomes).toEqual(['Jejum de alimento', 'Jejum de água', 'Caixa de transporte'])
    expect(wrapper.findAll('input[id^="pp-horas-"]')).toHaveLength(2)
    /* O que já está na lista não aparece de novo para adicionar; a orientação livre sim. */
    const opcoes = wrapper.findAll('.pp__opcoes button').map((b) => b.text())
    expect(opcoes).not.toContain('Jejum de alimento')
    expect(opcoes).toContain('Orientação livre')
  })

  it('manda a lista inteira na ordem da tela e mostra o resumo salvo', async () => {
    servico.obterPreparo.mockResolvedValue(preparo(CIRURGIA))
    const nova = [CIRURGIA[1]!, CIRURGIA[0]!, CIRURGIA[2]!]
    servico.salvarPreparo.mockResolvedValue(preparo(nova))
    const wrapper = await montar()

    await botao(wrapper, 'Descer Jejum de alimento').trigger('click')
    await salvar(wrapper)

    expect(servico.salvarPreparo).toHaveBeenCalledWith(
      'tipo-cirurgia',
      {
        itens: [
          { kind: 'JEJUM_AGUA', horas: 2 },
          { kind: 'JEJUM_ALIMENTO', horas: 8 },
          { kind: 'TRANSPORTE' },
        ],
      },
      { parceiroId: 'p1' },
    )
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({
        summary: 'Preparo de Cirurgia salvo',
        detail: 'Jejum de água de 2 h · Jejum de alimento de 8 h · Caixa de transporte',
      }),
    )
    expect(wrapper.emitted('salvou')).toHaveLength(1)
    expect(wrapper.emitted('update:visible')).toContainEqual([false])
  })

  it('sem nenhum item, salvar apaga o preparo', async () => {
    servico.obterPreparo.mockResolvedValue(preparo([CIRURGIA[2]!]))
    servico.salvarPreparo.mockResolvedValue(preparo([]))
    const wrapper = await montar()

    await botao(wrapper, 'Tirar Caixa de transporte').trigger('click')
    expect(wrapper.text()).toContain('Sem itens, salvar apaga o preparo deste tipo.')
    await salvar(wrapper)

    expect(servico.salvarPreparo).toHaveBeenCalledWith(
      'tipo-cirurgia',
      { itens: [] },
      { parceiroId: 'p1' },
    )
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ summary: 'Preparo de Cirurgia apagado' }),
    )
  })

  it('para no teto de 8 itens', async () => {
    servico.obterPreparo.mockResolvedValue(
      preparo([
        ...CIRURGIA,
        { kind: 'TRAZER_EXAMES', horas: null, texto: null },
        { kind: 'TRAZER_AMOSTRA', horas: null, texto: null },
        { kind: 'SUSPENDER_MEDICACAO', horas: null, texto: 'o anti-inflamatório' },
        { kind: 'OUTRO', horas: null, texto: 'Trazer a carteira de vacinas' },
        { kind: 'OUTRO', horas: null, texto: 'Chegar 15 minutos antes' },
      ]),
    )
    const wrapper = await montar()

    expect(wrapper.text()).toContain('Chegou ao máximo de 8 itens. Tire um para pôr outro.')
    expect(botao(wrapper, 'Orientação livre').attributes('disabled')).toBeDefined()
  })

  it('pede o texto da orientação livre antes de salvar', async () => {
    servico.obterPreparo.mockResolvedValue(preparo([]))
    const wrapper = await montar()

    expect(wrapper.text()).toContain('Sem preparo.')
    await botao(wrapper, 'Orientação livre').trigger('click')
    await salvar(wrapper)

    expect(servico.salvarPreparo).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Escreva a orientação.')
  })

  it('marca o item que a API recusou, com a frase dela', async () => {
    servico.obterPreparo.mockResolvedValue(preparo(CIRURGIA))
    servico.salvarPreparo.mockRejectedValue(
      new ApiError('Um item do preparo está incompleto.', 400, 'Bad Request', undefined, {
        codigo: 'PREPARO_ITEM_INVALIDO',
        detalhes: { reason: 'ITEM_REPETIDO', indice: 1 },
      }),
    )
    const wrapper = await montar()

    await salvar(wrapper)

    const itens = wrapper.findAll('.pp__item')
    expect(itens[1]!.classes()).toContain('pp__item--erro')
    expect(itens[1]!.text()).toContain('Um item do preparo está incompleto.')
    expect(wrapper.emitted('update:visible')).toBeUndefined()
  })
})
