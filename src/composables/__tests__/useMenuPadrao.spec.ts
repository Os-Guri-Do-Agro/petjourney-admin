/**
 * O menu padrão da equipe (PJ-00PEYS): a gravação manda a `versao` que a leitura (ou a gravação
 * anterior) devolveu, uma de cada vez, e com `MENU_VERSAO_MUDOU` relê antes de repassar o erro.
 */
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { PadraoDoMenuDto, PadraoDoMenuRespostaDto } from '@/service/contrato/openapi'

const servico = vi.hoisted(() => ({
  lerPadraoDoMenu: vi.fn<(params?: unknown) => Promise<PadraoDoMenuRespostaDto>>(),
  salvarPadraoDoMenu:
    vi.fn<(preferencias: PadraoDoMenuDto, params?: unknown) => Promise<PadraoDoMenuRespostaDto>>(),
}))

vi.mock('@/service/parceiro/menu-service', () => servico)

const { ApiError } = await import('@/service/api')
const { useMenuPadrao } = await import('../useMenuPadrao')
const { useParceiroStore } = await import('@/stores/parceiro')

function padraoDaApi(extra: Partial<PadraoDoMenuRespostaDto> = {}): PadraoDoMenuRespostaDto {
  return {
    versaoDoCatalogo: 5,
    superficie: 'PORTAL',
    espacos: [],
    fixados: [],
    foraDasAreas: [],
    ocultos: [],
    precisaDeAtencao: [],
    espacoInicial: null,
    versao: 0,
    padraoDoEstabelecimento: false,
    podeEditar: true,
    ...extra,
  }
}

beforeEach(() => {
  setActivePinia(createPinia())
  useParceiroStore().parceiroId = 'parceiro-1'
  servico.lerPadraoDoMenu.mockReset()
  servico.salvarPadraoDoMenu.mockReset()
})

describe('useMenuPadrao', () => {
  it('lê o padrão do estabelecimento com o parceiro da sessão', async () => {
    servico.lerPadraoDoMenu.mockResolvedValue(padraoDaApi({ versao: 2 }))

    const { padrao, ler } = useMenuPadrao()

    await ler()

    expect(servico.lerPadraoDoMenu).toHaveBeenCalledWith({ parceiroId: 'parceiro-1' })
    expect(padrao.value?.versao).toBe(2)
  })

  it('manda a versão lida e, na gravação seguinte, a que a anterior devolveu', async () => {
    servico.lerPadraoDoMenu.mockResolvedValue(padraoDaApi({ versao: 2 }))
    servico.salvarPadraoDoMenu
      .mockResolvedValueOnce(padraoDaApi({ versao: 3, ocultos: ['clinica.financeiro'] }))
      .mockResolvedValueOnce(
        padraoDaApi({ versao: 4, ocultos: ['clinica.financeiro', 'clinica.notas-fiscais'] }),
      )

    const { padrao, ler, salvar } = useMenuPadrao()

    await ler()

    /* Duas seguidas, sem esperar: a segunda sai depois da primeira, com a versão nova. */
    const primeira = salvar({ ocultos: ['clinica.financeiro'] })
    const segunda = salvar({ ocultos: ['clinica.financeiro', 'clinica.notas-fiscais'] })

    await Promise.all([primeira, segunda])

    expect(servico.salvarPadraoDoMenu.mock.calls.map(([corpo]) => corpo.versao)).toEqual([2, 3])
    expect(padrao.value?.versao).toBe(4)
    expect(padrao.value?.ocultos).toEqual(['clinica.financeiro', 'clinica.notas-fiscais'])
  })

  it('com MENU_VERSAO_MUDOU relê o padrão e repassa o erro', async () => {
    servico.lerPadraoDoMenu
      .mockResolvedValueOnce(padraoDaApi({ versao: 2 }))
      .mockResolvedValueOnce(padraoDaApi({ versao: 5, fixados: ['clinica.agenda'] }))
    servico.salvarPadraoDoMenu.mockRejectedValue(
      new ApiError('Mudou noutro aparelho.', 409, 'Conflict', undefined, {
        codigo: 'MENU_VERSAO_MUDOU',
      }),
    )

    const { padrao, ler, salvar } = useMenuPadrao()

    await ler()
    await expect(salvar({ ocultos: ['clinica.caixa'] })).rejects.toMatchObject({
      codigo: 'MENU_VERSAO_MUDOU',
    })

    expect(servico.lerPadraoDoMenu).toHaveBeenCalledTimes(2)
    expect(padrao.value?.versao).toBe(5)
    expect(padrao.value?.fixados).toEqual(['clinica.agenda'])
  })

  it('com MENU_APENAS_DONO não relê: repassa o erro e o padrão fica como estava', async () => {
    servico.lerPadraoDoMenu.mockResolvedValue(padraoDaApi({ versao: 1, podeEditar: false }))
    servico.salvarPadraoDoMenu.mockRejectedValue(
      new ApiError('Só o dono.', 403, 'Forbidden', undefined, { codigo: 'MENU_APENAS_DONO' }),
    )

    const { padrao, ler, salvar } = useMenuPadrao()

    await ler()
    await expect(salvar({ ocultos: [] })).rejects.toMatchObject({ codigo: 'MENU_APENAS_DONO' })

    expect(servico.lerPadraoDoMenu).toHaveBeenCalledTimes(1)
    expect(padrao.value?.versao).toBe(1)
  })
})
