/**
 * A gaveta do menu aberta no padrão da equipe (PJ-00PEYS):
 *
 * - o dono esconde uma tela e o `PUT /menu/padrao` sai com a `versao` lida, sem mexer no menu dele
 *   (nem "Restaurar o padrão", que é do menu da pessoa);
 * - sem `podeEditar`, a tela mostra o padrão sem oferecer a ação;
 * - com `MENU_APENAS_DONO`, mostra a frase da API e deixa de oferecer a ação.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import i18n from '@/i18n'
import type { Destino, Espaco } from '@/navegacao/espacos'
import type {
  ChaveDoMenu,
  MenuDoParceiroDto,
  PadraoDoMenuDto,
  PadraoDoMenuRespostaDto,
  PreferenciasDoMenuDto,
} from '@/service/contrato/openapi'

const servico = vi.hoisted(() => ({
  lerMenu: vi.fn<(params?: unknown) => Promise<MenuDoParceiroDto>>(),
  salvarPreferenciasDoMenu:
    vi.fn<(preferencias: PreferenciasDoMenuDto, params?: unknown) => Promise<MenuDoParceiroDto>>(),
  restaurarMenu: vi.fn<(params?: unknown) => Promise<MenuDoParceiroDto>>(),
  lerPadraoDoMenu: vi.fn<(params?: unknown) => Promise<PadraoDoMenuRespostaDto>>(),
  salvarPadraoDoMenu:
    vi.fn<(preferencias: PadraoDoMenuDto, params?: unknown) => Promise<PadraoDoMenuRespostaDto>>(),
}))

vi.mock('@/service/parceiro/menu-service', () => servico)
vi.mock('@/service/auth/auth-session', () => ({
  authSessionVersion: ref(0),
  getAuthUser: () => ({ userId: 'usuario-1' }),
}))

const { ApiError } = await import('@/service/api')
const { useGavetaDoMenu } = await import('@/composables/useGavetaDoMenu')
const { limparMenuDoParceiro } = await import('@/composables/useMenuDoParceiro')
const { useParceiroStore } = await import('@/stores/parceiro')
const { default: MenuPersonalizarGaveta } = await import('../MenuPersonalizarGaveta.vue')

i18n.global.locale.value = 'pt'

function destino(id: string, rotulo: string): Destino {
  return { id, rotulo, icone: 'ph ph-circle', to: `/${id}`, abas: [], prefixos: [] }
}

/** O mapa da dona: a Clínica com o dia e o Financeiro com a gestão. */
const ESPACOS: Espaco[] = [
  {
    id: 'clinica',
    rotulo: 'Clínica',
    icone: 'ph ph-stethoscope',
    lugar: 'clinica',
    to: '/clinica/hoje',
    destinos: [destino('hoje', 'Hoje'), destino('agenda', 'Agenda')],
    secoes: [
      {
        id: 'dia',
        rotulo: 'Dia',
        destinos: [destino('hoje', 'Hoje'), destino('agenda', 'Agenda')],
      },
    ],
  },
  {
    id: 'financeiro',
    rotulo: 'Financeiro',
    icone: 'ph ph-wallet',
    lugar: 'clinica',
    to: '/financeiro',
    destinos: [destino('financeiro', 'Visão geral'), destino('notas-fiscais', 'Notas fiscais')],
    secoes: [
      {
        id: 'gestao',
        rotulo: 'Gestão',
        destinos: [destino('financeiro', 'Visão geral'), destino('notas-fiscais', 'Notas fiscais')],
      },
    ],
  },
]

function padraoDaApi(extra: Partial<PadraoDoMenuRespostaDto> = {}): PadraoDoMenuRespostaDto {
  const ocultos = new Set<ChaveDoMenu>(extra.ocultos ?? [])
  const linha = (chave: ChaveDoMenu) => ({
    chave,
    fixado: false,
    oculto: ocultos.has(chave),
    areas: [],
    precisaDeAtencao: false,
  })

  return {
    versaoDoCatalogo: 5,
    superficie: 'PORTAL',
    espacos: [
      /* Na API, as telas do Financeiro são da Clínica (seção de gestão). */
      {
        espaco: 'clinica',
        secoes: [
          { secao: 'dia', destinos: [linha('clinica.hoje'), linha('clinica.agenda')] },
          {
            secao: 'gestao',
            destinos: [linha('clinica.financeiro'), linha('clinica.notas-fiscais')],
          },
        ],
      },
    ],
    fixados: [],
    foraDasAreas: [],
    ocultos: [],
    precisaDeAtencao: [],
    espacoInicial: null,
    versao: 2,
    padraoDoEstabelecimento: true,
    podeEditar: true,
    ...extra,
  }
}

let wrapper: VueWrapper | null = null

async function abrirOPadrao() {
  wrapper = mount(MenuPersonalizarGaveta, {
    props: { espacos: ESPACOS },
    global: {
      plugins: [i18n, PrimeVue],
      stubs: {
        Drawer: {
          props: ['visible'],
          template:
            '<div v-if="visible"><slot name="header" /><slot /><slot name="footer" /></div>',
        },
        ConfirmActionDialog: true,
      },
    },
  })

  useGavetaDoMenu().abrir('padrao')
  await flushPromises()

  return wrapper
}

/** O botão do olho de uma tela, pelo rótulo acessível ("Esconder Notas fiscais do menu"). */
const olho = (w: VueWrapper, nome: string) =>
  w.find(`button[aria-label="Esconder ${nome} do menu"]`)

beforeEach(() => {
  vi.useFakeTimers()
  setActivePinia(createPinia())
  limparMenuDoParceiro()

  const store = useParceiroStore()

  store.parceiroId = 'parceiro-1'

  for (const funcao of Object.values(servico)) funcao.mockReset()

  servico.lerMenu.mockResolvedValue({
    ...padraoDaApi(),
    versao: 7,
    layout: null,
    personalizado: false,
  } as unknown as MenuDoParceiroDto)
})

afterEach(() => {
  useGavetaDoMenu().fechar()
  wrapper?.unmount()
  wrapper = null
  vi.useRealTimers()
})

describe('MenuPersonalizarGaveta no padrão da equipe', () => {
  it('o dono esconde uma tela e o padrão é salvo com a versão lida, sem tocar no menu dele', async () => {
    servico.lerPadraoDoMenu.mockResolvedValue(padraoDaApi())
    servico.salvarPadraoDoMenu.mockImplementation(async (corpo) =>
      padraoDaApi({ versao: 3, ocultos: (corpo.ocultos ?? []) as ChaveDoMenu[] }),
    )

    const w = await abrirOPadrao()

    expect(w.text()).toContain('Menu padrão da equipe')
    expect(w.text()).not.toContain('Restaurar o padrão')

    await olho(w, 'Notas fiscais').trigger('click')
    await vi.advanceTimersByTimeAsync(700)
    await flushPromises()

    expect(servico.salvarPadraoDoMenu).toHaveBeenCalledTimes(1)
    expect(servico.salvarPadraoDoMenu.mock.calls[0]![0]).toMatchObject({
      versao: 2,
      ocultos: ['clinica.notas-fiscais'],
    })
    expect(servico.salvarPreferenciasDoMenu).not.toHaveBeenCalled()
    expect(w.text()).toContain('Salvo como padrão da equipe')
  })

  it('sem podeEditar, mostra o padrão sem oferecer a ação', async () => {
    servico.lerPadraoDoMenu.mockResolvedValue(padraoDaApi({ podeEditar: false }))

    const w = await abrirOPadrao()

    expect(w.text()).toContain('Notas fiscais')
    expect(w.text()).toContain('Só o dono do estabelecimento muda o menu padrão da equipe.')
    expect(olho(w, 'Notas fiscais').exists()).toBe(false)
  })

  it('com MENU_APENAS_DONO, mostra a frase da API e deixa de oferecer a ação', async () => {
    servico.lerPadraoDoMenu.mockResolvedValue(padraoDaApi())
    servico.salvarPadraoDoMenu.mockRejectedValue(
      new ApiError(
        'Só o dono do estabelecimento define o menu padrão da equipe.',
        403,
        'Forbidden',
        undefined,
        { codigo: 'MENU_APENAS_DONO' },
      ),
    )

    const w = await abrirOPadrao()

    await olho(w, 'Notas fiscais').trigger('click')
    await vi.advanceTimersByTimeAsync(700)
    await flushPromises()

    expect(w.text()).toContain('Só o dono do estabelecimento define o menu padrão da equipe.')
    expect(olho(w, 'Notas fiscais').exists()).toBe(false)
  })
})
