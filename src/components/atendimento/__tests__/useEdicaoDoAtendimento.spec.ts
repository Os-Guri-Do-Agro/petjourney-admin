import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, ref } from 'vue'

import type * as Servico from '@/service/parceiro/atendimentos-service'

const servico = vi.hoisted(() => ({
  obterAtendimento: vi.fn<typeof Servico.obterAtendimento>(),
  abrirEdicao: vi.fn<typeof Servico.abrirEdicao>(),
  liberarEdicao: vi.fn<typeof Servico.liberarEdicao>(),
}))

vi.mock('@/service/parceiro/atendimentos-service', async (original) => ({
  ...(await original<typeof import('@/service/parceiro/atendimentos-service')>()),
  ...servico,
}))

/* O rascunho não importa aqui, só o lock: nada fica para gravar. */
vi.mock('../rascunho-do-atendimento', async (original) => ({
  ...(await original<typeof import('../rascunho-do-atendimento')>()),
  assinaturaDaSecao: () => '',
  rascunhoDe: () => ({}),
}))

import { useEdicaoDoAtendimento } from '../useEdicaoDoAtendimento'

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

function montar(id: ReturnType<typeof ref<string>>) {
  return mount(
    defineComponent({
      setup() {
        const edicao = useEdicaoDoAtendimento(id as never, {
          parceiroQuery: () => undefined,
          podeEscrever: ref(true),
        })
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
