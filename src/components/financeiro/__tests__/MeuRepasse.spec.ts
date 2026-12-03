/**
 * Repasses › Meu repasse (PJ-OO96QR): o pedido nunca leva `profissionalId`; o período padrão é de 90
 * dias (`?dias=` muda); o resumo usa "Em conferência (pode mudar)" e "Conferido, a receber"; as
 * linhas vêm agrupadas pelo fechamento, a negativa como "Estorno de pagamento do cliente", e
 * "carregar mais" segue o cursor com o mesmo período. Login sem ficha de profissional vê só o aviso
 * (com "Abrir a equipe" para quem gere a equipe).
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import SelectButton from 'primevue/selectbutton'
import ToastService from 'primevue/toastservice'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type {
  LinhaDoMeuRepasse,
  MeuRepasse as MeuRepasseDados,
} from '@/service/parceiro/financeiro-repasse-service'

import MeuRepasse from '../MeuRepasse.vue'

type Repasse = typeof import('@/service/parceiro/financeiro-repasse-service')

const repasse = vi.hoisted(() => ({
  meuRepasse: vi.fn<Repasse['meuRepasse']>(),
}))
const rota = vi.hoisted(() => ({
  query: {} as Record<string, string>,
  replace: vi.fn<(destino: unknown) => void>(),
}))
const papel = vi.hoisted(() => ({ equipe: false }))

vi.mock('@/service/parceiro/financeiro-repasse-service', async (importOriginal) => ({
  ...(await importOriginal<Repasse>()),
  ...repasse,
}))
vi.mock('vue-router', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    useRoute: () => rota,
    useRouter: () => ({ replace: rota.replace }),
    RouterLink: defineComponent({
      props: { to: { type: [String, Object], required: true } },
      setup:
        (props, { slots }) =>
        () =>
          h('a', { 'data-to': JSON.stringify(props.to) }, slots.default?.()),
    }),
  }
})
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({
    parceiroQuery: () => ({ parceiroId: 'p1' }),
    store: { temPermissao: (chave: string) => chave !== 'equipe.gerir' || papel.equipe },
  }),
}))
vi.mock('@/composables/useFusoDaClinica', async () => {
  const { ref } = await import('vue')
  return { useFusoDaClinica: () => ref('America/Sao_Paulo') }
})

i18n.global.locale.value = 'pt'

const EM_CONFERENCIA = { inicio: '2026-12-01', fim: '2026-12-03', status: 'ABERTO' as const }
const PAGO = { inicio: '2026-11-06', fim: '2026-11-16', status: 'PAGO' as const }

function linha(extra: Partial<LinhaDoMeuRepasse> = {}): LinhaDoMeuRepasse {
  return {
    id: 'l1',
    comandaNumero: 91,
    dia: '2026-12-03',
    descricao: 'Consulta clínica',
    quantidade: 1,
    recebidoCentavos: 16000,
    participacaoCentavos: 4800,
    regra: { modo: 'PERCENTUAL', percentualBp: 3000, valorFixoCentavos: null },
    fechamento: EM_CONFERENCIA,
    ...extra,
  }
}

function resposta(extra: Partial<MeuRepasseDados> = {}): MeuRepasseDados {
  return {
    profissional: { id: 'prof1', nome: 'Dra. Helena Duarte' },
    motivo: null,
    de: '2026-09-05',
    ate: '2026-12-03',
    resumo: {
      aPagarCentavos: 6750,
      pagoNoAnoCentavos: 13500,
      emAberto: { ...EM_CONFERENCIA, participacaoCentavos: 4800, pagoEm: null },
      ultimoPago: { ...PAGO, participacaoCentavos: 6750, pagoEm: '2026-12-01T13:00:00.000Z' },
    },
    linhas: [linha()],
    proximoCursor: null,
    ...extra,
  }
}

const montados: VueWrapper[] = []
/** O texto como se lê na tela: cada pedaço separado por espaço (o `text()` cola elementos vizinhos). */
function texto(w: { element: Node }) {
  const partes: string[] = []
  const andar = document.createTreeWalker(w.element, NodeFilter.SHOW_TEXT)
  while (andar.nextNode()) partes.push(andar.currentNode.textContent ?? '')
  return partes.join(' ').replace(/\s+/g, ' ').trim()
}

async function tela() {
  const wrapper = mount(MeuRepasse, {
    global: {
      plugins: [i18n, PrimeVue, ToastService],
      stubs: {
        UiPagina: {
          props: ['carregando', 'erro', 'resumo'],
          template: '<div><p class="erro-da-pagina">{{ erro }}</p><slot /></div>',
        },
        UiVazioIlustrado: {
          props: ['titulo', 'texto'],
          template: '<div class="vazio">{{ titulo }} {{ texto }}<slot name="acao" /></div>',
        },
      },
    },
  })
  montados.push(wrapper)
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 3, 10, 0))
  rota.query = {}
  papel.equipe = false
  repasse.meuRepasse.mockResolvedValue(resposta())
})

afterEach(() => {
  montados.splice(0).forEach((w) => w.unmount())
  vi.clearAllMocks()
  vi.useRealTimers()
})

describe('MeuRepasse', () => {
  it('pede os últimos 90 dias sem profissionalId e mostra o resumo com os textos do guia', async () => {
    const w = await tela()

    expect(repasse.meuRepasse).toHaveBeenCalledWith(
      { de: '2026-09-05', ate: '2026-12-03', cursor: null },
      { parceiroId: 'p1' },
    )
    expect(JSON.stringify(repasse.meuRepasse.mock.calls[0])).not.toContain('profissionalId')
    expect(texto(w.find('[data-em-aberto]'))).toBe(
      'Em conferência (pode mudar) R$ 48,00 de 01/12/2026 a 03/12/2026',
    )
    expect(texto(w.find('[data-a-pagar]'))).toBe('Conferido, a receber R$ 67,50')
    expect(texto(w.find('[data-ultimo-pago]'))).toBe('Último pago R$ 67,50 pago em 01/12 às 10:00')
    expect(texto(w.find('[data-pago-no-ano]'))).toBe('Pago no ano R$ 135,00')
    expect(texto(w)).not.toMatch(/comiss/i)
  })

  it('a linha traz conta, dia, regra, participação e o recebido, sem cliente nem paciente', async () => {
    const w = await tela()

    const l = texto(w.find('[data-linha="l1"]'))
    expect(l).toContain('Consulta clínica')
    expect(l).toContain('Conta nº 91 · 03/12/2026 · 30% do recebido')
    expect(texto(w.find('[data-linha="l1"] [data-participacao]'))).toBe('R$ 48,00')
    expect(l).toContain('sobre R$ 160,00 recebidos')
    const grupo = w.find('[data-grupo="2026-12-01|2026-12-03|ABERTO"]')
    expect(texto(grupo.find('[data-selo]'))).toBe('Em conferência (pode mudar)')
  })

  it('agrupa pelo fechamento; o estorno vem marcado e em vermelho', async () => {
    repasse.meuRepasse.mockResolvedValue(
      resposta({
        linhas: [
          linha(),
          linha({
            id: 'l2',
            comandaNumero: 1234,
            descricao: 'Vacina V10',
            quantidade: 2,
            recebidoCentavos: 15000,
            participacaoCentavos: 3000,
            regra: { modo: 'VALOR_FIXO', percentualBp: null, valorFixoCentavos: 1500 },
            fechamento: PAGO,
          }),
          linha({
            id: 'l3',
            comandaNumero: 1201,
            recebidoCentavos: -7500,
            participacaoCentavos: -2250,
            fechamento: PAGO,
          }),
        ],
      }),
    )
    const w = await tela()

    const grupos = w.findAll('[data-grupo]')
    expect(grupos).toHaveLength(2)
    expect(texto(grupos[1]!.find('h3'))).toContain('de 06/11/2026 a 16/11/2026')
    expect(texto(grupos[1]!.find('[data-selo]'))).toBe('Pago')
    expect(texto(w.find('[data-linha="l2"]'))).toContain('Vacina V10 × 2')
    expect(texto(w.find('[data-linha="l2"]'))).toContain('R$ 15,00 por unidade')
    const estorno = w.find('[data-linha="l3"]')
    expect(estorno.classes()).toContain('mr__linha--estorno')
    expect(texto(estorno.find('[data-estorno]'))).toBe('Estorno de pagamento do cliente')
    expect(estorno.find('[data-participacao]').classes()).toContain('mr__negativo')
    expect(texto(estorno)).toContain('-R$ 22,50 sobre -R$ 75,00 recebidos')
    expect(w.find('[data-linha="l1"] [data-estorno]').exists()).toBe(false)
  })

  it('o período vem do link e muda pelo filtro, com o link junto', async () => {
    rota.query = { dias: '30' }
    const w = await tela()
    expect(repasse.meuRepasse).toHaveBeenLastCalledWith(
      { de: '2026-11-04', ate: '2026-12-03', cursor: null },
      { parceiroId: 'p1' },
    )

    w.findComponent(SelectButton).vm.$emit('update:modelValue', 180)
    await flushPromises()

    expect(repasse.meuRepasse).toHaveBeenLastCalledWith(
      { de: '2026-06-07', ate: '2026-12-03', cursor: null },
      { parceiroId: 'p1' },
    )
    expect(rota.replace).toHaveBeenCalledWith({ query: { dias: '180' } })
  })

  it('"carregar mais" segue o cursor com o mesmo período e junta as linhas', async () => {
    repasse.meuRepasse
      .mockResolvedValueOnce(resposta({ proximoCursor: 'c2' }))
      .mockResolvedValueOnce(
        resposta({ linhas: [linha({ id: 'l9', fechamento: PAGO })], proximoCursor: null }),
      )
    const w = await tela()

    await w.find('[data-carregar-mais]').trigger('click')
    await flushPromises()

    expect(repasse.meuRepasse).toHaveBeenLastCalledWith(
      { de: '2026-09-05', ate: '2026-12-03', cursor: 'c2' },
      { parceiroId: 'p1' },
    )
    expect(w.findAll('[data-linha]')).toHaveLength(2)
    expect(w.find('[data-carregar-mais]').exists()).toBe(false)
  })

  it('cursor vencido: começa de novo do início', async () => {
    repasse.meuRepasse
      .mockResolvedValueOnce(resposta({ proximoCursor: 'c2' }))
      .mockRejectedValueOnce(
        new ApiError('Cursor inválido', 400, undefined, undefined, { codigo: 'CURSOR_INVALIDO' }),
      )
      .mockResolvedValueOnce(resposta())
    const w = await tela()

    await w.find('[data-carregar-mais]').trigger('click')
    await flushPromises()

    expect(repasse.meuRepasse).toHaveBeenCalledTimes(3)
    expect(repasse.meuRepasse).toHaveBeenLastCalledWith(
      { de: '2026-09-05', ate: '2026-12-03', cursor: null },
      { parceiroId: 'p1' },
    )
  })

  it('sem linhas no período, explica de onde elas vêm', async () => {
    repasse.meuRepasse.mockResolvedValue(resposta({ linhas: [] }))
    const w = await tela()

    expect(texto(w.find('[data-sem-linhas]'))).toContain('Nenhuma participação neste período')
    expect(texto(w.find('[data-sem-linhas]'))).toContain('Tente um período maior.')
  })

  it('login sem ficha de profissional: só o aviso, sem filtro nem resumo', async () => {
    repasse.meuRepasse.mockResolvedValue(
      resposta({
        profissional: null,
        motivo: 'SEM_CADASTRO_DE_PROFISSIONAL',
        resumo: null,
        linhas: [],
      }),
    )
    const w = await tela()

    expect(texto(w.find('[data-sem-cadastro]'))).toContain(
      'Seu login não está ligado a um profissional desta clínica Peça ao gestor para ligar o seu cadastro.',
    )
    expect(w.find('[data-filtro-periodo]').exists()).toBe(false)
    expect(w.find('[data-resumo]').exists()).toBe(false)
    expect(w.find('[data-abrir-equipe]').exists()).toBe(false)
  })

  it('quem gere a equipe ganha o atalho para ligar o cadastro', async () => {
    papel.equipe = true
    repasse.meuRepasse.mockResolvedValue(
      resposta({
        profissional: null,
        motivo: 'SEM_CADASTRO_DE_PROFISSIONAL',
        resumo: null,
        linhas: [],
      }),
    )
    const w = await tela()

    expect(texto(w.find('[data-abrir-equipe]'))).toBe('Abrir a equipe')
    expect(w.find('[data-abrir-equipe]').attributes('data-to')).toBe('"/parceiro/equipe"')
  })

  it('a recusa da API aparece na página', async () => {
    repasse.meuRepasse.mockRejectedValue(
      new ApiError('Sem permissão', 403, undefined, undefined, { codigo: 'SEM_PERMISSAO' }),
    )
    const w = await tela()

    expect(texto(w.find('.erro-da-pagina'))).not.toBe('')
    expect(w.find('[data-linhas]').exists()).toBe(false)
  })
})
