/**
 * O menu da pessoa vindo da API (PJ-1DOHZZ): lido uma vez com o contexto pronto, guardado para o
 * primeiro desenho, o formato do menu seguindo a conta, e a gravação que conhece a `versao`.
 */
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'

import type { MenuDoParceiroDto, PreferenciasDoMenuDto } from '@/service/contrato/openapi'

const servico = vi.hoisted(() => ({
  lerMenu: vi.fn<(params?: unknown) => Promise<MenuDoParceiroDto>>(),
  salvarPreferenciasDoMenu:
    vi.fn<(preferencias: PreferenciasDoMenuDto, params?: unknown) => Promise<MenuDoParceiroDto>>(),
  restaurarMenu: vi.fn<(params?: unknown) => Promise<MenuDoParceiroDto>>(),
}))

vi.mock('@/service/parceiro/menu-service', () => servico)
vi.mock('@/service/auth/auth-session', () => ({
  authSessionVersion: ref(0),
  getAuthUser: () => ({ userId: 'usuario-1' }),
}))

const { ApiError } = await import('@/service/api')
const { layoutFormat, navigatorDensity, navigatorLayout, navigatorStyle, navigatorWidth } =
  await import('@/composables/useLayoutPreferences')
const { limparMenuDoParceiro, useMenuDoParceiro } = await import('../useMenuDoParceiro')
const { useParceiroStore } = await import('@/stores/parceiro')

function menuDaApi(extra: Partial<MenuDoParceiroDto> = {}): MenuDoParceiroDto {
  return {
    versaoDoCatalogo: 5,
    superficie: 'PORTAL',
    espacos: [],
    fixados: [],
    foraDasAreas: [],
    ocultos: [],
    precisaDeAtencao: [],
    espacoInicial: null,
    versao: 3,
    padraoDoEstabelecimento: true,
    layout: null,
    personalizado: false,
    ...extra,
  }
}

let parceiros = 0

/** Um parceiro novo por teste: o menu do módulo troca de dono e lê de novo. */
async function abrirParceiro() {
  const store = useParceiroStore()

  parceiros += 1
  store.parceiroId = `parceiro-${parceiros}`
  store.loadState = 'ready'
  await nextTick()
  await vi.runOnlyPendingTimersAsync()

  return store.parceiroId
}

beforeAll(() => {
  setActivePinia(createPinia())
})

beforeEach(() => {
  vi.useFakeTimers()
  window.localStorage.clear()
  limparMenuDoParceiro()
  servico.lerMenu.mockReset()
  servico.salvarPreferenciasDoMenu.mockReset()
  servico.restaurarMenu.mockReset()
  navigatorLayout.value = 'lateral'
  navigatorDensity.value = 'confortavel'
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useMenuDoParceiro', () => {
  it('lê o menu com o contexto pronto e guarda para o primeiro desenho', async () => {
    servico.lerMenu.mockResolvedValue(menuDaApi({ ocultos: ['clinica.caixa'] }))
    const { menu } = useMenuDoParceiro()

    const parceiroId = await abrirParceiro()

    expect(servico.lerMenu).toHaveBeenCalledWith({ parceiroId })
    expect(menu.value?.ocultos).toEqual(['clinica.caixa'])
    expect(
      JSON.parse(window.localStorage.getItem(`petjourney-menu:usuario-1:${parceiroId}`) ?? 'null')
        ?.ocultos,
    ).toEqual(['clinica.caixa'])
  })

  it('o dono mudou as áreas no assistente: o menu relê (a API lista outros destinos)', async () => {
    servico.lerMenu.mockResolvedValue(menuDaApi())
    useMenuDoParceiro()
    const store = useParceiroStore()
    const comAreas = (areas: string[]) =>
      ({
        onboarding: {
          estado: 'CONCLUIDO',
          concluido: true,
          passoAtual: null,
          pendentes: [],
          areas,
          podeGerir: true,
        },
      }) as unknown as typeof store.eu

    store.eu = comAreas([])
    await abrirParceiro()
    expect(servico.lerMenu).toHaveBeenCalledTimes(1)

    /* O /eu relido depois de salvar as áreas. */
    store.eu = comAreas(['AGENDA', 'FINANCEIRO'])
    await nextTick()
    await vi.runOnlyPendingTimersAsync()
    expect(servico.lerMenu).toHaveBeenCalledTimes(2)

    /* O mesmo /eu de novo (outra leitura do contexto) não relê. */
    store.eu = comAreas(['AGENDA', 'FINANCEIRO'])
    await nextTick()
    await vi.runOnlyPendingTimersAsync()
    expect(servico.lerMenu).toHaveBeenCalledTimes(2)
  })

  it('sem resposta da API, fica o menu de sempre, sem erro', async () => {
    servico.lerMenu.mockRejectedValue(new TypeError('Failed to fetch'))
    const { menu, lidoAgora } = useMenuDoParceiro()

    await abrirParceiro()

    expect(menu.value).toBeNull()
    expect(lidoAgora.value).toBe(false)
  })

  it('o formato que vem da API vale na tela, e trocar grava só o layout', async () => {
    servico.lerMenu.mockResolvedValue(
      menuDaApi({ layout: { formato: 'topo', densidade: 'compacta' } }),
    )
    servico.salvarPreferenciasDoMenu.mockImplementation(async (preferencias) =>
      menuDaApi({ versao: 4, layout: preferencias.layout }),
    )
    useMenuDoParceiro()

    await abrirParceiro()

    expect(navigatorLayout.value).toBe('topo')
    expect(navigatorDensity.value).toBe('compacta')
    expect(servico.salvarPreferenciasDoMenu).not.toHaveBeenCalled()

    navigatorDensity.value = 'confortavel'
    await nextTick()
    await vi.advanceTimersByTimeAsync(900)

    expect(servico.salvarPreferenciasDoMenu).toHaveBeenCalledTimes(1)

    const [preferencias] = servico.salvarPreferenciasDoMenu.mock.calls[0]!

    expect(preferencias).toEqual({
      versao: 3,
      layout: expect.objectContaining({ formato: 'topo', densidade: 'confortavel' }),
    })
    /* Só o layout: nada de ocultos, ordem, fixados ou espaço inicial (não personaliza o menu). */
    expect(Object.keys(preferencias).sort()).toEqual(['layout', 'versao'])
  })

  it('com o layout nulo na API, o formato deste navegador fica e nada é gravado', async () => {
    navigatorDensity.value = 'compacta'
    servico.lerMenu.mockResolvedValue(menuDaApi({ layout: null }))
    useMenuDoParceiro()

    await abrirParceiro()
    await vi.advanceTimersByTimeAsync(900)

    expect(navigatorDensity.value).toBe('compacta')
    expect(servico.salvarPreferenciasDoMenu).not.toHaveBeenCalled()
  })

  /* Ladrilhos e "Só ícones" saíram da escolha em 16/12/2026; quem os escolheu antes ainda os tem. */
  it('a conta com Ladrilhos guardado abre na barra lateral, sem gravar nada', async () => {
    navigatorLayout.value = 'topo'
    servico.lerMenu.mockResolvedValue(
      menuDaApi({ layout: { formato: 'ladrilhos', estilo: 'ladrilhos', largura: 'auto' } }),
    )
    useMenuDoParceiro()

    await abrirParceiro()
    await vi.advanceTimersByTimeAsync(900)

    expect(navigatorLayout.value).toBe('lateral')
    expect(navigatorStyle.value).toBe('secoes')
    expect(layoutFormat.value).toBe('secoes')
    expect(servico.salvarPreferenciasDoMenu).not.toHaveBeenCalled()
  })

  it('a conta com "Só ícones" guardado continua com a barra estreita, na lateral', async () => {
    navigatorLayout.value = 'topo'
    servico.lerMenu.mockResolvedValue(
      menuDaApi({ layout: { formato: 'icones', largura: 'icones' } }),
    )
    useMenuDoParceiro()

    await abrirParceiro()
    await vi.advanceTimersByTimeAsync(900)

    expect(navigatorLayout.value).toBe('lateral')
    expect(navigatorWidth.value).toBe('icones')
    expect(layoutFormat.value).toBe('secoes')
    expect(servico.salvarPreferenciasDoMenu).not.toHaveBeenCalled()
  })

  it('salvar manda a versão lida; com MENU_VERSAO_MUDOU relê e repassa o erro', async () => {
    servico.lerMenu
      .mockResolvedValueOnce(menuDaApi({ versao: 3 }))
      .mockResolvedValueOnce(menuDaApi({ versao: 7, ocultos: ['clinica.agenda'] }))
    servico.salvarPreferenciasDoMenu.mockRejectedValue(
      new ApiError('O seu menu mudou em outro aparelho.', 409, 'Conflict', undefined, {
        codigo: 'MENU_VERSAO_MUDOU',
      }),
    )
    const { menu, salvarPreferencias } = useMenuDoParceiro()

    await abrirParceiro()

    await expect(salvarPreferencias({ ocultos: ['clinica.hoje'] })).rejects.toMatchObject({
      codigo: 'MENU_VERSAO_MUDOU',
    })
    expect(servico.salvarPreferenciasDoMenu.mock.calls[0]![0]).toMatchObject({
      versao: 3,
      ocultos: ['clinica.hoje'],
    })
    expect(menu.value?.versao).toBe(7)
    expect(menu.value?.ocultos).toEqual(['clinica.agenda'])
  })
})
