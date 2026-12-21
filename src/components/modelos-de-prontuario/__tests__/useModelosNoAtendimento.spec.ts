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

import type { ComplementoDaGravacao } from '@/components/atendimento/useEdicaoDoAtendimento'

import {
  juntarTexto,
  PendenteSemGravar,
  recusaNaTela,
  referenciaDe,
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
  const complementos: ComplementoDaGravacao[] = []
  return {
    complementos,
    complementar: vi.fn<(c: ComplementoDaGravacao) => () => void>((c) => {
      complementos.push(c)
      return () => undefined
    }),
    pedirGravacao: vi.fn<(secao: string) => void>(),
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

/* ------------------------------------------------------------------------- as respostas */

const TEMPERATURA = {
  id: 'c-temp',
  ordem: 0,
  rotulo: 'Temperatura',
  tipo: 'NUMERO',
  obrigatorio: true,
  ajuda: null,
  unidade: '°C',
  minimo: 30,
  maximo: 45,
  referenciaMinima: 37.5,
  referenciaMaxima: 39.2,
  casasDecimais: 1,
  opcoes: [],
  valor: null as unknown,
  referencia: null,
}
const MUCOSAS = {
  ...TEMPERATURA,
  id: 'c-muc',
  rotulo: 'Mucosas coradas',
  tipo: 'SIM_NAO',
  obrigatorio: false,
}

function exame(versao: number, valores: { temp?: unknown; muc?: unknown } = {}) {
  return {
    atendimentoId: 'at-1',
    status: 'RASCUNHO',
    versao,
    evolucao: { texto: null },
    aplicacoes: [
      {
        ...aplicacao('ap-ex'),
        secao: 'EXAME_FISICO',
        campos: [
          { ...TEMPERATURA, valor: valores.temp ?? null },
          { ...MUCOSAS, valor: valores.muc ?? null },
        ],
      },
    ],
    faltamParaFinalizar: [],
  } as never
}

describe('useModelosNoAtendimento: responder', () => {
  /* A releitura depois de gravar espera 1,2 s: o relógio falso não deixa ela cair no teste seguinte. */
  beforeEach(() => {
    vi.useFakeTimers()
    servico.lerModelosDoAtendimento.mockResolvedValue(exame(5))
  })
  afterEach(() => {
    vi.clearAllMocks()
    vi.useRealTimers()
  })

  it('a resposta vai no autosave da parte, só os campos que mudaram', async () => {
    const { modelos, edicao } = montar()
    await modelos.carregar()
    const [complemento] = edicao.complementos

    expect(complemento!.pendente('EXAME_FISICO')).toBeNull()
    modelos.responder('c-temp', 40.5)

    expect(edicao.pedirGravacao).toHaveBeenCalledWith('EXAME_FISICO')
    expect(complemento!.pendente('EXAME_FISICO')).toEqual({
      modelos: { respostas: [{ campoId: 'c-temp', valor: 40.5 }] },
    })
    expect(complemento!.pendente('ANAMNESE')).toBeNull()

    complemento!.aceito('EXAME_FISICO', complemento!.pendente('EXAME_FISICO')!, 6)
    expect(complemento!.pendente('EXAME_FISICO')).toBeNull()
  })

  it('o número fora dos limites é recusado na tela, na hora, e nem vai ao servidor', async () => {
    const { modelos, edicao } = montar()
    await modelos.carregar()
    const [complemento] = edicao.complementos
    modelos.responder('c-muc', true)

    modelos.responder('c-temp', 50)

    expect(modelos.recusas['c-temp']?.motivo).toBe('FORA_DOS_LIMITES')
    expect(modelos.respostas['c-temp']).toBe(50)
    expect(complemento!.pendente('EXAME_FISICO')).toEqual({
      modelos: { respostas: [{ campoId: 'c-muc', valor: true }] },
    })

    /* Dentro dos limites: a recusa sai e a resposta vai. O limite vale (45 é aceito). */
    modelos.responder('c-temp', 45)
    expect(modelos.recusas['c-temp']).toBeUndefined()
    expect(complemento!.pendente('EXAME_FISICO')).toEqual({
      modelos: {
        respostas: [
          { campoId: 'c-temp', valor: 45 },
          { campoId: 'c-muc', valor: true },
        ],
      },
    })
  })

  it('a resposta recusada fica na tela com o motivo e não vai de novo até mudar', async () => {
    const { modelos, edicao } = montar()
    await modelos.carregar()
    const [complemento] = edicao.complementos
    modelos.responder('c-muc', true)
    /* Dentro dos limites da tela; o servidor recusa mesmo assim (a regra dele manda). */
    modelos.responder('c-temp', 40)
    const mandado = complemento!.pendente('EXAME_FISICO')!

    const resolvido = await complemento!.recusado!(
      'EXAME_FISICO',
      new ApiError('Fora dos limites', 400, undefined, 'FORA_DOS_LIMITES', {
        codigo: 'ATENDIMENTO_INVALIDO',
        detalhes: { campo: 'modelos.respostas.0.valor' },
      }),
      mandado,
    )

    expect(resolvido).toBe(true)
    expect(modelos.recusas['c-temp']?.motivo).toBe('FORA_DOS_LIMITES')
    expect(complemento!.pendente('EXAME_FISICO')).toEqual({
      modelos: { respostas: [{ campoId: 'c-muc', valor: true }] },
    })

    modelos.responder('c-temp', 39)
    expect(modelos.recusas['c-temp']).toBeUndefined()
    expect(complemento!.pendente('EXAME_FISICO')).toEqual({
      modelos: {
        respostas: [
          { campoId: 'c-temp', valor: 39 },
          { campoId: 'c-muc', valor: true },
        ],
      },
    })
  })

  it('a leitura nova não apaga o que ainda não foi gravado; a leitura velha não vale', async () => {
    const { modelos, edicao } = montar()
    await modelos.carregar()
    const [complemento] = edicao.complementos

    modelos.responder('c-temp', 39)
    complemento!.aceito('EXAME_FISICO', complemento!.pendente('EXAME_FISICO')!, 6)
    modelos.responder('c-muc', false)

    /* Leitura de antes da gravação aceita (versão 5): fica o que a tela tem. */
    servico.lerModelosDoAtendimento.mockResolvedValueOnce(exame(5))
    await modelos.carregar()
    expect(modelos.respostas['c-temp']).toBe(39)

    /* Leitura nova: a temperatura vem do servidor; as mucosas, sem gravar, ficam. */
    servico.lerModelosDoAtendimento.mockResolvedValueOnce(exame(6, { temp: 39 }))
    await modelos.carregar()
    expect(modelos.respostas['c-temp']).toBe(39)
    expect(modelos.respostas['c-muc']).toBe(false)
    expect(complemento!.pendente('EXAME_FISICO')).toEqual({
      modelos: { respostas: [{ campoId: 'c-muc', valor: false }] },
    })
  })

  it('a obrigatória vazia falta para finalizar; respondida, não', async () => {
    const { modelos } = montar()
    await modelos.carregar()

    expect(modelos.faltamParaFinalizar.value).toEqual([
      {
        campoId: 'c-temp',
        rotulo: 'Temperatura',
        secao: 'EXAME_FISICO',
        modeloNome: 'Anamnese QA',
      },
    ])
    modelos.responder('c-temp', 38)
    expect(modelos.faltamParaFinalizar.value).toEqual([])
  })

  it('o número fora da faixa de referência fica acima ou abaixo; sem faixa, nada', () => {
    expect(referenciaDe(TEMPERATURA as never, 40.5)).toBe('ACIMA')
    expect(referenciaDe(TEMPERATURA as never, 36)).toBe('ABAIXO')
    expect(referenciaDe(TEMPERATURA as never, 38)).toBe('DENTRO')
    expect(referenciaDe(TEMPERATURA as never, null)).toBeNull()
    expect(
      referenciaDe({ ...TEMPERATURA, referenciaMinima: null, referenciaMaxima: null } as never, 50),
    ).toBeNull()
  })

  it('fora dos limites, pela regra do servidor (o limite é aceito); sem limite ou sem número, nada', () => {
    expect(recusaNaTela(TEMPERATURA as never, 50)).toBe('FORA_DOS_LIMITES')
    expect(recusaNaTela(TEMPERATURA as never, 29.9)).toBe('FORA_DOS_LIMITES')
    expect(recusaNaTela(TEMPERATURA as never, 45)).toBeNull()
    expect(recusaNaTela(TEMPERATURA as never, 30)).toBeNull()
    expect(recusaNaTela(TEMPERATURA as never, null)).toBeNull()
    expect(recusaNaTela({ ...TEMPERATURA, minimo: null, maximo: null } as never, 500)).toBeNull()
    expect(recusaNaTela(MUCOSAS as never, true)).toBeNull()
    expect(recusaNaTela(undefined, 50)).toBeNull()
  })
})

describe('useModelosNoAtendimento: a evolução', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    servico.lerModelosDoAtendimento.mockResolvedValue({
      atendimentoId: 'at-1',
      status: 'RASCUNHO',
      versao: 5,
      evolucao: { texto: 'Melhorou do vômito.' },
      aplicacoes: [],
      faltamParaFinalizar: [],
    } as never)
  })
  afterEach(() => {
    vi.clearAllMocks()
    vi.useRealTimers()
  })

  it('o texto vem da leitura dos modelos e grava na seção EVOLUCAO só quando muda', async () => {
    const { modelos, edicao } = montar()
    const [complemento] = edicao.complementos
    expect(complemento!.pendente('EVOLUCAO')).toBeNull()

    await modelos.carregar()
    expect(modelos.evolucao.value).toBe('Melhorou do vômito.')
    expect(complemento!.pendente('EVOLUCAO')).toBeNull()

    modelos.escreverEvolucao('Melhorou do vômito. Come bem.  ')
    expect(edicao.pedirGravacao).toHaveBeenCalledWith('EVOLUCAO')
    expect(complemento!.pendente('EVOLUCAO')).toEqual({ texto: 'Melhorou do vômito. Come bem.' })
    expect(complemento!.pendente('ANAMNESE')).toBeNull()

    complemento!.aceito('EVOLUCAO', { texto: 'Melhorou do vômito. Come bem.' }, 6)
    expect(complemento!.pendente('EVOLUCAO')).toBeNull()
  })

  it('apagar a nota manda null', async () => {
    const { modelos, edicao } = montar()
    await modelos.carregar()
    modelos.escreverEvolucao('   ')
    expect(edicao.complementos[0]!.pendente('EVOLUCAO')).toEqual({ texto: null })
  })

  it('o modelo de evolução aplicado: a releitura traz o texto dele para a tela', async () => {
    servico.aplicarModelo.mockResolvedValue({
      id: 'at-1',
      versao: 6,
      semMudanca: false,
      lock: null,
      aplicacao: { ...aplicacao('ap-ev'), secao: 'EVOLUCAO', textoAnexado: 'S: ... O: ...' },
      textoAnexadoEm: 'texto',
    } as never)
    const { modelos, edicao } = montar()
    await modelos.carregar()
    servico.lerModelosDoAtendimento.mockResolvedValue({
      atendimentoId: 'at-1',
      status: 'RASCUNHO',
      versao: 6,
      evolucao: { texto: 'Melhorou do vômito.\n\nS: ... O: ...' },
      aplicacoes: [{ ...aplicacao('ap-ev'), secao: 'EVOLUCAO' }],
      faltamParaFinalizar: [],
    } as never)

    await modelos.aplicar({ id: 'mod-ev', versao: 1, secao: 'EVOLUCAO' })

    expect(modelos.evolucao.value).toBe('Melhorou do vômito.\n\nS: ... O: ...')
    expect(edicao.complementos[0]!.pendente('EVOLUCAO')).toBeNull()
    expect(modelos.porSecao.value.EVOLUCAO.map((a) => a.id)).toEqual(['ap-ev'])
  })

  it('outro atendimento na mesma tela: a nota do anterior sai e nada vai antes da leitura nova', async () => {
    const { modelos, edicao } = montar()
    await modelos.carregar()
    modelos.escreverEvolucao('Texto do atendimento anterior.')

    modelos.esquecer()

    expect(modelos.lido.value).toBeNull()
    expect(modelos.evolucao.value).toBe('')
    expect(edicao.complementos[0]!.pendente('EVOLUCAO')).toBeNull()
  })
})
