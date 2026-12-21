/**
 * O menu da pessoa vindo da API (PJ-1DOHZZ): lido uma vez com o contexto pronto, guardado para o
 * primeiro desenho, o formato do menu seguindo a conta, e a gravação que conhece a `versao`.
 */
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'

import type {
  AreaDoPortal,
  ChaveDoMenu,
  MenuDoParceiroDto,
  PreferenciasDoMenuDto,
} from '@/service/contrato/openapi'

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
      JSON.parse(
        window.localStorage.getItem(`petjourney-menu-v2:usuario-1:${parceiroId}`) ?? 'null',
      )?.ocultos,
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

/*
 * PJ-YI5IA3 (21/12/2026): a conta escolheu Agenda e Financeiro. O primeiro GET depois do login veio
 * sem o recorte das áreas (o prazo das pendências estourou na API); o mesmo GET, logo depois, veio
 * recortado, com Vacinas em "Mais áreas" (o estoque tem dado).
 */
describe('useMenuDoParceiro com as áreas do dono', () => {
  type Item = [ChaveDoMenu, AreaDoPortal[]]

  function comDestinos(itens: Item[], extra: Partial<MenuDoParceiroDto> = {}) {
    const destinos = itens.map(([chave, areas]) => ({
      chave,
      areas,
      fixado: false,
      oculto: false,
      precisaDeAtencao: false,
    }))

    return menuDaApi({
      espacos: [{ espaco: 'clinica', secoes: [{ secao: 'dia', destinos }] }],
      ...extra,
    })
  }

  const SEM_RECORTE: Item[] = [
    ['clinica.agenda', ['AGENDA']],
    ['clinica.prontuarios', ['PRONTUARIO']],
    ['clinica.internacao', ['INTERNACAO']],
    ['clinica.vacinas', ['VACINACAO', 'ESTOQUE']],
    ['clinica.caixa', ['FINANCEIRO']],
  ]
  const semRecorte = () => comDestinos(SEM_RECORTE)
  const recortado = () =>
    comDestinos(
      [
        ['clinica.agenda', ['AGENDA']],
        ['clinica.vacinas', ['VACINACAO', 'ESTOQUE']],
        ['clinica.caixa', ['FINANCEIRO']],
      ],
      { foraDasAreas: ['clinica.prontuarios', 'clinica.internacao'] },
    )
  const chaves = (menu: MenuDoParceiroDto | null) =>
    menu?.espacos.flatMap((e) => e.secoes.flatMap((s) => s.destinos.map((d) => d.chave))) ?? null
  const guardado = (parceiroId: string | null) =>
    JSON.parse(window.localStorage.getItem(`petjourney-menu-v2:usuario-1:${parceiroId}`) ?? 'null')

  function comAreas(areas: string[]) {
    useParceiroStore().eu = {
      onboarding: {
        estado: 'EM_ANDAMENTO',
        concluido: false,
        passoAtual: 'AREAS',
        pendentes: [],
        areas,
        podeGerir: true,
      },
    } as unknown as ReturnType<typeof useParceiroStore>['eu']
  }

  /** Abre o parceiro sem correr os relógios: os testes andam o tempo à mão. */
  async function abrirSemRelogio() {
    const store = useParceiroStore()

    parceiros += 1
    store.parceiroId = `parceiro-${parceiros}`
    store.loadState = 'ready'
    await nextTick()
    await vi.advanceTimersByTimeAsync(0)

    return store.parceiroId
  }

  it('a resposta sem o recorte: o portal recorta, não guarda e relê', async () => {
    comAreas(['AGENDA', 'FINANCEIRO'])
    servico.lerMenu.mockResolvedValueOnce(semRecorte()).mockResolvedValueOnce(recortado())
    const { menu } = useMenuDoParceiro()

    const parceiroId = await abrirSemRelogio()

    /* Nunca Prontuários nem Internação; Vacinas também espera a releitura (nada guardado). */
    expect(chaves(menu.value)).toEqual(['clinica.agenda', 'clinica.caixa'])
    expect(guardado(parceiroId)).toBeNull()

    await vi.advanceTimersByTimeAsync(1500)

    expect(servico.lerMenu).toHaveBeenCalledTimes(2)
    expect(chaves(menu.value)).toEqual(['clinica.agenda', 'clinica.vacinas', 'clinica.caixa'])
    expect(guardado(parceiroId)?.foraDasAreas).toEqual([
      'clinica.prontuarios',
      'clinica.internacao',
    ])
  })

  it('com um menu recortado guardado, o que ele tinha em "Mais áreas" não pisca', async () => {
    comAreas(['AGENDA', 'FINANCEIRO'])
    const parceiroId = `parceiro-${parceiros + 1}`

    window.localStorage.setItem(
      `petjourney-menu-v2:usuario-1:${parceiroId}`,
      JSON.stringify(recortado()),
    )
    servico.lerMenu.mockResolvedValueOnce(semRecorte()).mockResolvedValueOnce(recortado())
    const { menu } = useMenuDoParceiro()

    await abrirSemRelogio()

    expect(chaves(menu.value)).toEqual(['clinica.agenda', 'clinica.vacinas', 'clinica.caixa'])
  })

  it('a conta com dado em tudo: depois das releituras, a resposta vale e fica guardada', async () => {
    comAreas(['AGENDA', 'FINANCEIRO'])
    servico.lerMenu.mockResolvedValue(semRecorte())
    const { menu } = useMenuDoParceiro()

    const parceiroId = await abrirSemRelogio()

    await vi.advanceTimersByTimeAsync(1500)
    await vi.advanceTimersByTimeAsync(1500)
    await vi.advanceTimersByTimeAsync(1500)

    expect(servico.lerMenu).toHaveBeenCalledTimes(3)
    expect(chaves(menu.value)).toEqual(SEM_RECORTE.map(([chave]) => chave))
    expect(guardado(parceiroId)).not.toBeNull()
  })

  it('com áreas e nada guardado, a barra espera a primeira resposta, até o teto', async () => {
    comAreas(['AGENDA', 'FINANCEIRO'])
    let responder: (menu: MenuDoParceiroDto) => void = () => {}

    servico.lerMenu.mockReturnValueOnce(new Promise((resolver) => (responder = resolver)))
    servico.lerMenu.mockReturnValueOnce(new Promise(() => {}))
    const { esperandoORecorte } = useMenuDoParceiro()

    await abrirSemRelogio()
    expect(esperandoORecorte.value).toBe(true)

    responder(recortado())
    await vi.advanceTimersByTimeAsync(0)
    expect(esperandoORecorte.value).toBe(false)

    /* A API que não responde: passado o teto, o menu de sempre. */
    limparMenuDoParceiro()
    useMenuDoParceiro()
    await abrirSemRelogio()
    expect(esperandoORecorte.value).toBe(true)
    await vi.advanceTimersByTimeAsync(5000)
    expect(esperandoORecorte.value).toBe(false)
  })

  it('sem área escolhida, a barra não espera', async () => {
    comAreas([])
    servico.lerMenu.mockReturnValue(new Promise(() => {}))
    const { esperandoORecorte } = useMenuDoParceiro()

    await abrirSemRelogio()

    expect(esperandoORecorte.value).toBe(false)
  })

  it('o guardado de antes do recorte conferido é ignorado e apagado', async () => {
    comAreas(['AGENDA', 'FINANCEIRO'])
    const parceiroId = `parceiro-${parceiros + 1}`

    window.localStorage.setItem(
      `petjourney-menu:usuario-1:${parceiroId}`,
      JSON.stringify(semRecorte()),
    )
    servico.lerMenu.mockReturnValue(new Promise(() => {}))
    const { menu } = useMenuDoParceiro()

    await abrirSemRelogio()

    expect(menu.value).toBeNull()
    expect(window.localStorage.getItem(`petjourney-menu:usuario-1:${parceiroId}`)).toBeNull()
  })

  it('sair não pede o menu sem parceiro (o /eu zerado chega antes da troca de dono)', async () => {
    comAreas(['AGENDA', 'FINANCEIRO'])
    servico.lerMenu.mockResolvedValue(recortado())
    useMenuDoParceiro()

    await abrirSemRelogio()
    expect(servico.lerMenu).toHaveBeenCalledTimes(1)

    /* A ordem do `reset()` do store: o /eu primeiro, o parceiro depois. */
    const store = useParceiroStore()

    store.eu = null
    store.loadState = 'idle'
    store.parceiroId = null
    await nextTick()
    await vi.advanceTimersByTimeAsync(0)

    expect(servico.lerMenu).toHaveBeenCalledTimes(1)
  })

  it('trocar de estabelecimento no meio da leitura lê o menu do novo', async () => {
    comAreas([])
    servico.lerMenu
      .mockReturnValueOnce(new Promise(() => {}))
      .mockResolvedValueOnce(menuDaApi({ versao: 9 }))
    const { menu } = useMenuDoParceiro()

    await abrirSemRelogio()
    const novo = await abrirSemRelogio()

    expect(servico.lerMenu).toHaveBeenCalledTimes(2)
    expect(servico.lerMenu).toHaveBeenLastCalledWith({ parceiroId: novo })
    expect(menu.value?.versao).toBe(9)
  })
})
