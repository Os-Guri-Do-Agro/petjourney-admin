import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import { ApiError } from '@/service/api'
import type * as Servico from '@/service/parceiro/modelos-no-atendimento-service'

const servico = vi.hoisted(() => ({
  aplicarModelo: vi.fn<typeof Servico.aplicarModelo>(),
  removerModelo: vi.fn<typeof Servico.removerModelo>(),
  lerModelosDoAtendimento: vi.fn<typeof Servico.lerModelosDoAtendimento>(),
}))

vi.mock('@/service/parceiro/modelos-no-atendimento-service', async (original) => ({
  ...(await original<typeof import('@/service/parceiro/modelos-no-atendimento-service')>()),
  ...servico,
}))

import {
  juntarTexto,
  PendenteSemGravar,
  temResposta,
  useModelosNoAtendimento,
} from '../useModelosNoAtendimento'

/** A edição do atendimento, só com o que os modelos usam. */
function edicaoFalsa() {
  const versao = ref(3)
  const rascunho = ref({
    anamnese: { historia: 'Escrito antes.' as string | null },
    exame: { observacao: null as string | null },
  })
  const atendimento = ref({
    anamnese: { historia: 'Escrito antes.\n\nTutor relata: ...' },
    exameFisico: { observacao: null },
  })
  type Rascunho = typeof rascunho.value
  return {
    dispositivoId: 'aba-1',
    dispositivoRotulo: 'Chrome · Windows',
    versao,
    rascunho,
    atendimento,
    esperarGravar: vi.fn<() => Promise<boolean>>(async () => true),
    versaoDoAto: vi.fn<(nova: number) => void>((nova) => {
      versao.value = Math.max(versao.value, nova)
    }),
    reler: vi.fn<() => Promise<void>>(async () => undefined),
    carregar: vi.fn<() => Promise<void>>(async () => undefined),
    adotar: vi.fn<(secao: string, mudar: (r: Rascunho) => void) => void>((_secao, mudar) =>
      mudar(rascunho.value),
    ),
  }
}

function aplicacao(id = 'ap-1', campos: { valor: unknown }[] = []) {
  return {
    id,
    secao: 'ANAMNESE',
    modeloId: 'mod-1',
    modeloNome: 'Anamnese QA',
    modeloVersao: 2,
    modeloEscopo: 'CLINICA',
    textoAnexado: 'Tutor relata: ...',
    ordem: 0,
    aplicadoEm: '2026-12-17T11:20:00-03:00',
    aplicadoPor: { profissionalId: 'p1', nome: 'Portal Demo' },
    campos,
  }
}

function montar(edicao = edicaoFalsa()) {
  const modelos = useModelosNoAtendimento(ref('at-1'), {
    parceiroQuery: () => undefined,
    edicao: edicao as never,
  })
  return { modelos, edicao }
}

const MODELO = { id: 'mod-1', versao: 2, secao: 'ANAMNESE' } as const

describe('useModelosNoAtendimento: aplicar', () => {
  beforeEach(() => {
    servico.lerModelosDoAtendimento.mockResolvedValue({
      atendimentoId: 'at-1',
      status: 'RASCUNHO',
      versao: 4,
      evolucao: { texto: null },
      aplicacoes: [aplicacao()],
      faltamParaFinalizar: [],
    } as never)
    servico.aplicarModelo.mockResolvedValue({
      id: 'at-1',
      versao: 4,
      semMudanca: false,
      lock: null,
      aplicacao: aplicacao(),
      textoAnexadoEm: 'historia',
    } as never)
  })
  afterEach(() => vi.clearAllMocks())

  it('grava o pendente antes, manda a versão do atendimento e a do modelo e usa a da resposta', async () => {
    const { modelos, edicao } = montar()

    await modelos.aplicar(MODELO)

    expect(edicao.esperarGravar).toHaveBeenCalledBefore(servico.aplicarModelo)
    expect(servico.aplicarModelo).toHaveBeenCalledWith(
      'at-1',
      {
        modeloId: 'mod-1',
        versaoDoModelo: 2,
        versao: 3,
        dispositivoId: 'aba-1',
        dispositivoRotulo: 'Chrome · Windows',
      },
      undefined,
    )
    expect(edicao.versaoDoAto).toHaveBeenCalledWith(4)
    expect(edicao.versao.value).toBe(4)
  })

  it('o texto anexado volta para a história da tela, sem apagar o que estava escrito', async () => {
    const { modelos, edicao } = montar()

    await modelos.aplicar(MODELO)

    expect(edicao.reler).toHaveBeenCalled()
    expect(edicao.adotar).toHaveBeenCalledWith('ANAMNESE', expect.any(Function))
    expect(edicao.rascunho.value.anamnese.historia).toBe('Escrito antes.\n\nTutor relata: ...')
  })

  it('o que foi digitado enquanto o pedido ia fica, e o texto do modelo vai depois', async () => {
    const edicao = edicaoFalsa()
    servico.aplicarModelo.mockImplementation(async () => {
      edicao.rascunho.value.anamnese.historia = 'Escrito antes. E mais isto.'
      return {
        id: 'at-1',
        versao: 4,
        semMudanca: false,
        lock: null,
        aplicacao: aplicacao(),
        textoAnexadoEm: 'historia',
      } as never
    })
    const { modelos } = montar(edicao)

    await modelos.aplicar(MODELO)

    expect(edicao.rascunho.value.anamnese.historia).toBe(
      'Escrito antes. E mais isto.\n\nTutor relata: ...',
    )
  })

  it('com o pendente sem gravar, não aplica', async () => {
    const edicao = edicaoFalsa()
    edicao.esperarGravar.mockResolvedValue(false)
    const { modelos } = montar(edicao)

    await expect(modelos.aplicar(MODELO)).rejects.toBeInstanceOf(PendenteSemGravar)
    expect(servico.aplicarModelo).not.toHaveBeenCalled()
  })

  it('o 409 ATENDIMENTO_ALTERADO tenta de novo uma vez com a versão atual', async () => {
    servico.aplicarModelo.mockRejectedValueOnce(
      new ApiError('Alterado', 409, undefined, undefined, {
        codigo: 'ATENDIMENTO_ALTERADO',
        detalhes: { atual: { versao: 7 } },
      }),
    )
    const { modelos } = montar()

    await modelos.aplicar(MODELO)

    expect(servico.aplicarModelo).toHaveBeenCalledTimes(2)
    expect(servico.aplicarModelo.mock.calls[1]![1].versao).toBe(7)
  })

  it('perdeu a edição: relê o atendimento e o erro segue para a tela', async () => {
    servico.aplicarModelo.mockRejectedValueOnce(
      new ApiError('Em outra aba', 409, undefined, undefined, {
        codigo: 'EDICAO_EM_OUTRO_DISPOSITIVO',
      }),
    )
    const { modelos, edicao } = montar()

    await expect(modelos.aplicar(MODELO)).rejects.toBeInstanceOf(ApiError)
    expect(edicao.carregar).toHaveBeenCalled()
  })
})

describe('useModelosNoAtendimento: remover', () => {
  beforeEach(() => {
    servico.lerModelosDoAtendimento.mockResolvedValue({
      atendimentoId: 'at-1',
      status: 'RASCUNHO',
      versao: 3,
      evolucao: { texto: null },
      aplicacoes: [aplicacao('ap-1'), aplicacao('ap-2')],
      faltamParaFinalizar: [{ aplicacaoId: 'ap-1', campoId: 'c1', rotulo: 'Queixa' }],
    } as never)
  })
  afterEach(() => vi.clearAllMocks())

  it('tira o bloco e as faltas dele, com a versão do atendimento; o segundo toque não repete', async () => {
    let soltar: () => void = () => undefined
    servico.removerModelo.mockImplementation(
      () =>
        new Promise((resolve) => {
          soltar = () => resolve({ id: 'at-1', versao: 4, semMudanca: false, lock: null } as never)
        }),
    )
    const { modelos, edicao } = montar()
    await modelos.carregar()
    const bloco = modelos.lido.value!.aplicacoes[0]!
    /* Relido depois de remover, o servidor já não tem o bloco. */
    servico.lerModelosDoAtendimento.mockResolvedValue({
      atendimentoId: 'at-1',
      status: 'RASCUNHO',
      versao: 4,
      evolucao: { texto: null },
      aplicacoes: [aplicacao('ap-2')],
      faltamParaFinalizar: [],
    } as never)

    const primeiro = modelos.remover(bloco as never)
    const segundo = modelos.remover(bloco as never)
    await flushPromises()
    soltar()
    await primeiro

    expect(await segundo).toBeNull()
    expect(servico.removerModelo).toHaveBeenCalledTimes(1)
    expect(servico.removerModelo).toHaveBeenCalledWith(
      'at-1',
      'ap-1',
      { versao: 3, dispositivoId: 'aba-1', dispositivoRotulo: 'Chrome · Windows' },
      undefined,
    )
    expect(edicao.versao.value).toBe(4)
    expect(modelos.porSecao.value.ANAMNESE.map((a) => a.id)).toEqual(['ap-2'])
    expect(modelos.lido.value!.faltamParaFinalizar).toEqual([])
  })
})

describe('juntarTexto e temResposta', () => {
  it('o texto do modelo vai depois de uma linha em branco; sem nada escrito, sozinho', () => {
    expect(juntarTexto('Já escrito.', 'Modelo')).toBe('Já escrito.\n\nModelo')
    expect(juntarTexto('  ', 'Modelo')).toBe('Modelo')
    expect(juntarTexto(null, 'Modelo')).toBe('Modelo')
  })

  it('só conta resposta de verdade (nem nulo, nem texto vazio, nem lista vazia)', () => {
    expect(
      temResposta(aplicacao('a', [{ valor: null }, { valor: '' }, { valor: [] }]) as never),
    ).toBe(false)
    expect(temResposta(aplicacao('a', [{ valor: false }]) as never)).toBe(true)
    expect(temResposta(aplicacao('a', [{ valor: 0 }]) as never)).toBe(true)
  })
})
