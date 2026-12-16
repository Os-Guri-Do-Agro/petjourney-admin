/**
 * As ações do assistente de configuração (PJ-JIZWGB): as áreas vão com a `versao` lida (a lista
 * vazia também, "só o portal comercial"); `ONBOARDING_VERSAO_MUDOU` relê o estado;
 * `ONBOARDING_PASSOS_OBRIGATORIOS` devolve o `faltando`; o que muda o menu relê o `/eu`.
 */
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { EuNoParceiro } from '@/service/parceiro/acesso-service'
import type {
  ChaveDoPasso,
  EstadoDoOnboarding,
  PacoteInicial,
} from '@/service/parceiro/onboarding-service'

type Escrita = (...args: unknown[]) => Promise<EstadoDoOnboarding>

const servico = vi.hoisted(() => ({
  lerOnboarding: vi.fn<Escrita>(),
  definirAreas: vi.fn<Escrita>(),
  pularPasso: vi.fn<(passo: ChaveDoPasso, params?: unknown) => Promise<EstadoDoOnboarding>>(),
  confirmarPasso: vi.fn<(passo: ChaveDoPasso, params?: unknown) => Promise<EstadoDoOnboarding>>(),
  concluirOnboarding: vi.fn<Escrita>(),
  reabrirOnboarding: vi.fn<Escrita>(),
  criarPacoteInicial: vi.fn<(params?: unknown) => Promise<PacoteInicial>>(),
}))

const acesso = vi.hoisted(() => ({
  obterEuNoParceiro: vi.fn<(params?: unknown) => Promise<EuNoParceiro>>(),
}))
const pendencias = vi.hoisted(() => ({ invalidarPendenciasDoPortal: vi.fn<() => void>() }))

vi.mock('@/service/parceiro/onboarding-service', () => servico)
vi.mock('@/service/parceiro/acesso-service', () => acesso)
vi.mock('@/composables/usePendenciasDoPortal', () => pendencias)

const { ApiError } = await import('@/service/api')
const { useOnboarding } = await import('../useOnboarding')
const { useParceiroStore } = await import('@/stores/parceiro')

function estadoDaApi(extra: Partial<EstadoDoOnboarding> = {}): EstadoDoOnboarding {
  return {
    parceiroId: 'parceiro-1',
    estado: 'EM_ANDAMENTO',
    concluido: false,
    origem: 'CADASTRO',
    areas: [],
    versao: 2,
    versaoDoCatalogo: 1,
    passos: [],
    passoAtual: 'AREAS',
    pendentes: ['AREAS'],
    faltando: ['AREAS'],
    podeConcluir: false,
    podeGerir: true,
    opcoesDeArea: [],
    areasComDados: [],
    prefill: { estabelecimento: null },
    concluidoEm: null,
    reabertoEm: null,
    ...extra,
  }
}

beforeEach(() => {
  setActivePinia(createPinia())
  useParceiroStore().parceiroId = 'parceiro-1'
  for (const fn of [...Object.values(servico), ...Object.values(acesso)]) fn.mockReset()
  pendencias.invalidarPendenciasDoPortal.mockReset()
  acesso.obterEuNoParceiro.mockResolvedValue({ parceiroId: 'parceiro-1' } as EuNoParceiro)
})

describe('useOnboarding', () => {
  it('lê o estado com o parceiro da sessão', async () => {
    servico.lerOnboarding.mockResolvedValue(estadoDaApi())

    const { estado, ler } = useOnboarding()

    await ler()

    expect(servico.lerOnboarding).toHaveBeenCalledWith({ parceiroId: 'parceiro-1' })
    expect(estado.value?.versao).toBe(2)
  })

  it('leitura que falha (503 do servidor lento) pede tentar de novo, sem estado', async () => {
    servico.lerOnboarding.mockRejectedValue(new ApiError('Demorou demais.', 503))

    const { estado, falhouAoLer, ler } = useOnboarding()

    await ler()

    expect(estado.value).toBeNull()
    expect(falhouAoLer.value).toBe(true)
  })

  it('salva as áreas com a versão lida e relê o /eu e as pendências (o menu muda)', async () => {
    servico.lerOnboarding.mockResolvedValue(estadoDaApi())
    servico.definirAreas.mockResolvedValue(
      estadoDaApi({ areas: ['AGENDA', 'FINANCEIRO'], versao: 3 }),
    )

    const { estado, ler, salvarAreas } = useOnboarding()

    await ler()
    const resultado = await salvarAreas(['AGENDA', 'FINANCEIRO'])

    expect(resultado).toEqual({ ok: true })
    expect(servico.definirAreas).toHaveBeenCalledWith(
      { areas: ['AGENDA', 'FINANCEIRO'], versao: 2 },
      { parceiroId: 'parceiro-1' },
    )
    expect(estado.value?.versao).toBe(3)
    expect(pendencias.invalidarPendenciasDoPortal).toHaveBeenCalled()
    expect(acesso.obterEuNoParceiro).toHaveBeenCalledWith({ parceiroId: 'parceiro-1' })
  })

  it('lista vazia ("só o portal comercial") também vai pelo PUT, que grava e resolve o passo', async () => {
    servico.lerOnboarding.mockResolvedValue(estadoDaApi({ areas: ['AGENDA'] }))
    servico.definirAreas.mockResolvedValue(estadoDaApi({ areas: [], versao: 3 }))

    const { ler, salvarAreas } = useOnboarding()

    await ler()
    await salvarAreas([])

    expect(servico.definirAreas).toHaveBeenCalledWith(
      { areas: [], versao: 2 },
      { parceiroId: 'parceiro-1' },
    )
    expect(servico.confirmarPasso).not.toHaveBeenCalled()
  })

  it('com ONBOARDING_VERSAO_MUDOU, mostra a frase da API e relê o estado', async () => {
    servico.lerOnboarding
      .mockResolvedValueOnce(estadoDaApi())
      .mockResolvedValueOnce(estadoDaApi({ areas: ['HOTEL'], versao: 5 }))
    servico.definirAreas.mockRejectedValue(
      new ApiError('A configuração mudou em outro aparelho.', 409, 'Conflict', undefined, {
        codigo: 'ONBOARDING_VERSAO_MUDOU',
        detalhes: { versaoAtual: 5 },
      }),
    )

    const { estado, erro, ler, salvarAreas } = useOnboarding()

    await ler()
    const resultado = await salvarAreas(['AGENDA'])

    expect(resultado).toMatchObject({ ok: false, codigo: 'ONBOARDING_VERSAO_MUDOU' })
    expect(erro.value).toBe('A configuração mudou em outro aparelho.')
    expect(servico.lerOnboarding).toHaveBeenCalledTimes(2)
    expect(estado.value?.versao).toBe(5)
    expect(estado.value?.areas).toEqual(['HOTEL'])
  })

  it('com ONBOARDING_PASSOS_OBRIGATORIOS, devolve o faltando e relê o estado', async () => {
    servico.lerOnboarding.mockResolvedValue(estadoDaApi())
    servico.concluirOnboarding.mockRejectedValue(
      new ApiError('Faltam passos obrigatórios.', 409, 'Conflict', undefined, {
        codigo: 'ONBOARDING_PASSOS_OBRIGATORIOS',
        detalhes: { faltando: ['ESTABELECIMENTO'] },
      }),
    )

    const { ler, concluir } = useOnboarding()

    await ler()
    const resultado = await concluir()

    expect(resultado).toEqual({
      ok: false,
      codigo: 'ONBOARDING_PASSOS_OBRIGATORIOS',
      faltando: ['ESTABELECIMENTO'],
      semModulo: null,
    })
    expect(servico.lerOnboarding).toHaveBeenCalledTimes(2)
  })

  it('outro erro (ONBOARDING_TAXA_EXCEDIDA) só mostra a frase, sem reler', async () => {
    servico.lerOnboarding.mockResolvedValue(estadoDaApi())
    servico.pularPasso.mockRejectedValue(
      new ApiError('Muitas tentativas. Tente daqui a pouco.', 429, 'Too Many Requests', undefined, {
        codigo: 'ONBOARDING_TAXA_EXCEDIDA',
        detalhes: { janela: 'ESCRITA', tenteDeNovoEmSegundos: 60 },
      }),
    )

    const { erro, ler, pular, podeGerir } = useOnboarding()

    await ler()
    const resultado = await pular('EXPEDIENTE')

    expect(resultado).toMatchObject({ ok: false, codigo: 'ONBOARDING_TAXA_EXCEDIDA' })
    expect(erro.value).toBe('Muitas tentativas. Tente daqui a pouco.')
    expect(servico.lerOnboarding).toHaveBeenCalledTimes(1)
    expect(podeGerir.value).toBe(true)
  })

  it('com ONBOARDING_APENAS_DONO (PJ-7ARC8U), a tela para de oferecer as ações e o menu relê', async () => {
    servico.lerOnboarding.mockResolvedValue(estadoDaApi())
    servico.pularPasso.mockRejectedValue(
      new ApiError('Só o dono configura.', 403, 'Forbidden', undefined, {
        codigo: 'ONBOARDING_APENAS_DONO',
      }),
    )

    const { erro, ler, pular, podeGerir } = useOnboarding()

    await ler()
    expect(podeGerir.value).toBe(true)
    const resultado = await pular('EXPEDIENTE')

    expect(resultado).toMatchObject({ ok: false, codigo: 'ONBOARDING_APENAS_DONO' })
    expect(erro.value).toBe('Só o dono configura.')
    /* A leitura de novo ainda diz podeGerir (cache, outra aba): a recusa vale mesmo assim. */
    expect(servico.lerOnboarding).toHaveBeenCalledTimes(2)
    expect(podeGerir.value).toBe(false)
    expect(acesso.obterEuNoParceiro).toHaveBeenCalled()
  })

  it('com ONBOARDING_AREA_SEM_MODULO (PJ-7ARC8U), devolve a área e o caminho, e relê', async () => {
    servico.lerOnboarding.mockResolvedValue(estadoDaApi())
    servico.definirAreas.mockRejectedValue(
      new ApiError('Esta área precisa do módulo Hotel.', 409, 'Conflict', undefined, {
        codigo: 'ONBOARDING_AREA_SEM_MODULO',
        detalhes: { area: 'HOTEL', modulo: 'HOTEL', modulos: ['HOTEL'], comoResolver: 'CATEGORIA' },
      }),
    )

    const { erro, ler, salvarAreas } = useOnboarding()

    await ler()
    const resultado = await salvarAreas(['AGENDA', 'HOTEL'])

    expect(resultado).toEqual({
      ok: false,
      codigo: 'ONBOARDING_AREA_SEM_MODULO',
      faltando: [],
      semModulo: { area: 'HOTEL', comoResolver: 'CATEGORIA' },
    })
    expect(erro.value).toBe('Esta área precisa do módulo Hotel.')
    expect(servico.lerOnboarding).toHaveBeenCalledTimes(2)
  })

  it('reabrir (PJ-7ARC8U) volta a configuração a em andamento e relê o /eu (o menu muda)', async () => {
    servico.lerOnboarding.mockResolvedValue(
      estadoDaApi({ estado: 'CONCLUIDO', concluido: true, passoAtual: null, pendentes: [] }),
    )
    servico.reabrirOnboarding.mockResolvedValue(
      estadoDaApi({ areas: ['AGENDA'], passoAtual: 'AREAS', pendentes: ['AREAS'] }),
    )

    const { estado, ler, reabrir } = useOnboarding()

    await ler()
    const resultado = await reabrir()

    expect(resultado).toEqual({ ok: true })
    expect(servico.reabrirOnboarding).toHaveBeenCalledWith({ parceiroId: 'parceiro-1' })
    expect(estado.value?.concluido).toBe(false)
    expect(estado.value?.passoAtual).toBe('AREAS')
    expect(estado.value?.areas).toEqual(['AGENDA'])
    expect(acesso.obterEuNoParceiro).toHaveBeenCalled()
    expect(pendencias.invalidarPendenciasDoPortal).toHaveBeenCalled()
  })

  it('reabrir o que já foi reaberto (ONBOARDING_NAO_CONCLUIDO) relê o estado', async () => {
    servico.lerOnboarding
      .mockResolvedValueOnce(estadoDaApi({ estado: 'CONCLUIDO', concluido: true }))
      .mockResolvedValueOnce(estadoDaApi({ passoAtual: 'AREAS' }))
    servico.reabrirOnboarding.mockRejectedValue(
      new ApiError('A configuração não está concluída.', 409, 'Conflict', undefined, {
        codigo: 'ONBOARDING_NAO_CONCLUIDO',
      }),
    )

    const { estado, ler, reabrir } = useOnboarding()

    await ler()
    const resultado = await reabrir()

    expect(resultado).toMatchObject({ ok: false, codigo: 'ONBOARDING_NAO_CONCLUIDO' })
    expect(estado.value?.concluido).toBe(false)
  })

  it('uma ação de cada vez: a segunda, no meio da primeira, não sai', async () => {
    let soltar: (valor: EstadoDoOnboarding) => void = () => {}
    servico.pularPasso.mockReturnValue(new Promise((resolve) => (soltar = resolve)))

    const { pular } = useOnboarding()

    const primeira = pular('EXPEDIENTE')
    const segunda = await pular('EQUIPE')

    soltar(estadoDaApi())
    await primeira

    expect(segunda).toMatchObject({ ok: false })
    expect(servico.pularPasso).toHaveBeenCalledTimes(1)
  })
})
