import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, ref } from 'vue'

import type * as Servico from '@/service/parceiro/atendimentos-service'

const servico = vi.hoisted(() => ({
  obterAtendimento: vi.fn<typeof Servico.obterAtendimento>(),
  abrirEdicao: vi.fn<typeof Servico.abrirEdicao>(),
  liberarEdicao: vi.fn<typeof Servico.liberarEdicao>(),
  gravarSecao: vi.fn<typeof Servico.gravarSecao>(),
}))

vi.mock('@/service/parceiro/atendimentos-service', async (original) => ({
  ...(await original<typeof import('@/service/parceiro/atendimentos-service')>()),
  ...servico,
}))

/* O rascunho não importa aqui, só o lock e os complementos: o núcleo das seções está sempre em dia. */
vi.mock('../rascunho-do-atendimento', async (original) => ({
  ...(await original<typeof import('../rascunho-do-atendimento')>()),
  assinaturaDaSecao: () => '{}',
  dadosDaSecao: () => ({}),
  rascunhoDe: () => ({}),
}))

import { ApiError } from '@/service/api'

import { useEdicaoDoAtendimento, type ComplementoDaGravacao } from '../useEdicaoDoAtendimento'

function lido(id: string) {
  return {
    id,
    status: 'RASCUNHO',
    versao: 1,
    somenteLeitura: false,
    motivoSomenteLeitura: null,
    lock: null,
  }
}

let edicaoMontada: ReturnType<typeof useEdicaoDoAtendimento> | null = null

function montar(id: ReturnType<typeof ref<string>>) {
  return mount(
    defineComponent({
      setup() {
        const edicao = useEdicaoDoAtendimento(id as never, {
          parceiroQuery: () => undefined,
          podeEscrever: ref(true),
        })
        edicaoMontada = edicao
        /* A tela lê o atendimento ao montar (AtendimentoDaClinica). */
        void edicao.carregar()
        return () => null
      },
    }),
  )
}

describe('useEdicaoDoAtendimento: o lock', () => {
  beforeEach(() => {
    servico.obterAtendimento.mockImplementation(async (id) => lido(id) as never)
    servico.abrirEdicao.mockResolvedValue({
      somenteLeitura: false,
      motivoSomenteLeitura: null,
      lock: null,
      versao: 1,
    } as never)
    servico.liberarEdicao.mockResolvedValue(undefined as never)
  })
  afterEach(() => vi.clearAllMocks())

  it('ao sair da tela, solta o lock do atendimento que tinha, não um id vazio', async () => {
    const id = ref('at-1')
    const tela = montar(id)
    await flushPromises()
    expect(servico.abrirEdicao).toHaveBeenCalledWith('at-1', expect.anything(), undefined)

    /* A rota nova não tem atendimento: o id vira '' antes de a tela sair. */
    id.value = ''
    await flushPromises()
    tela.unmount()

    expect(servico.liberarEdicao).toHaveBeenCalledTimes(1)
    expect(servico.liberarEdicao).toHaveBeenCalledWith('at-1', expect.any(String), undefined)
    expect(servico.obterAtendimento).toHaveBeenCalledTimes(1)
  })

  it('trocando de atendimento, solta o antigo e lê o novo', async () => {
    const id = ref('at-1')
    const tela = montar(id)
    await flushPromises()

    id.value = 'at-2'
    await flushPromises()

    expect(servico.liberarEdicao).toHaveBeenCalledWith('at-1', expect.any(String), undefined)
    expect(servico.obterAtendimento).toHaveBeenLastCalledWith('at-2', expect.any(String), undefined)
    expect(servico.abrirEdicao).toHaveBeenLastCalledWith('at-2', expect.anything(), undefined)

    tela.unmount()
    expect(servico.liberarEdicao).toHaveBeenLastCalledWith('at-2', expect.any(String), undefined)
  })
})

describe('useEdicaoDoAtendimento: complementos (respostas dos modelos)', () => {
  const RESPOSTAS = { modelos: { respostas: [{ campoId: 'c-temp', valor: 40.5 }] } }

  beforeEach(() => {
    servico.obterAtendimento.mockImplementation(async (id) => lido(id) as never)
    servico.abrirEdicao.mockResolvedValue({
      somenteLeitura: false,
      motivoSomenteLeitura: null,
      lock: null,
      versao: 1,
    } as never)
    servico.liberarEdicao.mockResolvedValue(undefined as never)
    servico.gravarSecao.mockResolvedValue({ versao: 2, lock: null } as never)
  })
  afterEach(() => vi.clearAllMocks())

  function complementoCom(pendente: () => Record<string, unknown> | null) {
    let aceito = false
    const complemento = {
      pendente: vi.fn<ComplementoDaGravacao['pendente']>(() => (aceito ? null : pendente())),
      aceito: vi.fn<ComplementoDaGravacao['aceito']>(() => {
        aceito = true
      }),
    }
    return complemento
  }

  it('com o núcleo em dia, o PATCH leva só as respostas; o aceite recebe o que foi e a versão', async () => {
    const tela = montar(ref('at-1'))
    await flushPromises()
    const edicao = edicaoMontada!
    const complemento = complementoCom(() => RESPOSTAS)
    edicao.complementar(complemento)

    edicao.pedirGravacao('EXAME_FISICO')
    expect(await edicao.esperarGravar()).toBe(true)

    expect(servico.gravarSecao).toHaveBeenCalledTimes(1)
    expect(servico.gravarSecao).toHaveBeenCalledWith(
      'at-1',
      expect.objectContaining({ secao: 'EXAME_FISICO', dados: RESPOSTAS, versao: 1 }),
      undefined,
    )
    expect(complemento.aceito).toHaveBeenCalledWith('EXAME_FISICO', RESPOSTAS, 2)
    expect(edicao.versao.value).toBe(2)
    tela.unmount()
  })

  it('a evolução grava só pelo complemento, na seção EVOLUCAO', async () => {
    const tela = montar(ref('at-1'))
    await flushPromises()
    const edicao = edicaoMontada!
    const complemento = complementoCom(() => ({ texto: 'Melhorou.' }))
    edicao.complementar(complemento)

    edicao.pedirGravacao('EVOLUCAO')
    expect(await edicao.esperarGravar()).toBe(true)

    expect(servico.gravarSecao).toHaveBeenCalledWith(
      'at-1',
      expect.objectContaining({ secao: 'EVOLUCAO', dados: { texto: 'Melhorou.' } }),
      undefined,
    )
    expect(complemento.aceito).toHaveBeenCalledWith('EVOLUCAO', { texto: 'Melhorou.' }, 2)
    tela.unmount()
  })

  it('a resposta recusada sai pelo complemento e a seção grava de novo sem ela', async () => {
    const tela = montar(ref('at-1'))
    await flushPromises()
    const edicao = edicaoMontada!
    let recusada = false
    const complemento = {
      ...complementoCom(() => (recusada ? null : RESPOSTAS)),
      recusado: vi.fn<NonNullable<ComplementoDaGravacao['recusado']>>(() => {
        recusada = true
        return true
      }),
    }
    edicao.complementar(complemento)
    servico.gravarSecao.mockRejectedValueOnce(
      new ApiError('Fora dos limites', 400, undefined, 'FORA_DOS_LIMITES', {
        codigo: 'ATENDIMENTO_INVALIDO',
        detalhes: { campo: 'modelos.respostas.0.valor' },
      }),
    )

    edicao.pedirGravacao('EXAME_FISICO')
    expect(await edicao.esperarGravar()).toBe(true)

    expect(complemento.recusado).toHaveBeenCalledWith(
      'EXAME_FISICO',
      expect.any(ApiError),
      RESPOSTAS,
    )
    /* Sem nada no núcleo e sem resposta por gravar, não vai outro PATCH. */
    expect(servico.gravarSecao).toHaveBeenCalledTimes(1)
    expect(edicao.gravacao.situacao).toBe('salvo')
    tela.unmount()
  })
})
