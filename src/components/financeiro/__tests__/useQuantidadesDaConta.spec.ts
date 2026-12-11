/**
 * A quantidade na linha da conta (teste do hotel, 16): cada clique muda na hora, os cliques
 * seguidos se somam e a gravação sai uma vez depois da pausa com o valor final; no erro, a linha
 * volta ao gravado; antes de fechar a conta, `gravarAgora` manda o que falta.
 */
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, reactive } from 'vue'

import {
  minimoDaQuantidade,
  totalEstimadoDaLinha,
  useQuantidadesDaConta,
  valoresEstimados,
  type LinhaDaConta,
  type OpcoesDasQuantidades,
} from '../useQuantidadesDaConta'

const vacina = (extra: Partial<LinhaDaConta> = {}): LinhaDaConta => ({
  id: 'i1',
  quantidade: 2,
  precoUnitarioCentavos: 9000,
  descontoCentavos: 0,
  totalCentavos: 18000,
  ...extra,
})

describe('a conta de cabeça', () => {
  it('o total da linha soma a diferença do bruto e mantém o desconto do item', () => {
    const linha = vacina({ descontoCentavos: 1000, totalCentavos: 17000 })

    expect(totalEstimadoDaLinha(linha, 2)).toBe(17000)
    expect(totalEstimadoDaLinha(linha, 5)).toBe(44000)
    expect(totalEstimadoDaLinha(linha, 1)).toBe(8000)
    expect(totalEstimadoDaLinha(linha, 0.5)).toBe(3500)
  })

  it('quantidade inválida fica com o total da API, e o total nunca fica negativo', () => {
    const linha = vacina({ descontoCentavos: 17000, totalCentavos: 1000 })

    expect(totalEstimadoDaLinha(linha, null)).toBe(1000)
    expect(totalEstimadoDaLinha(linha, 0)).toBe(1000)
    expect(totalEstimadoDaLinha(linha, Number.NaN)).toBe(1000)
    expect(totalEstimadoDaLinha(linha, 1)).toBe(0)
  })

  it('os valores somam a diferença de cada linha e dizem que são estimados', () => {
    const conta = {
      subtotalCentavos: 34000,
      totalCentavos: 34000,
      saldoCentavos: 25000,
      itens: [
        vacina(),
        vacina({ id: 'i2', quantidade: 1, precoUnitarioCentavos: 16000, totalCentavos: 16000 }),
      ],
    }

    expect(valoresEstimados(conta, {})).toEqual({
      subtotalCentavos: 34000,
      totalCentavos: 34000,
      saldoCentavos: 25000,
      estimado: false,
    })
    expect(valoresEstimados(conta, { i1: 5, i2: 2 })).toEqual({
      subtotalCentavos: 34000 + 27000 + 16000,
      totalCentavos: 34000 + 27000 + 16000,
      saldoCentavos: 25000 + 27000 + 16000,
      estimado: true,
    })
  })

  it('o − para no 1; abaixo de 1 (fração) desce até o mínimo da API', () => {
    expect(minimoDaQuantidade(3)).toBe(1)
    expect(minimoDaQuantidade(1)).toBe(1)
    expect(minimoDaQuantidade(0.5)).toBe(0.001)
  })
})

type Quantidades = ReturnType<typeof useQuantidadesDaConta>

/** Monta o composable num componente (ele grava o que falta ao sair da tela). */
function montar(opcoes: Partial<OpcoesDasQuantidades> = {}) {
  const linhas = reactive<LinhaDaConta[]>([
    vacina(),
    vacina({ id: 'i2', quantidade: 1, totalCentavos: 9000 }),
  ])
  const gravar = vi.fn<OpcoesDasQuantidades['gravar']>(async (id, quantidade) => {
    /* A tela põe a resposta na conta: a linha passa a ter a quantidade gravada. */
    const linha = linhas.find((l) => l.id === id)!
    linha.totalCentavos = totalEstimadoDaLinha(linha, quantidade)
    linha.quantidade = quantidade
  })
  const falhou = vi.fn<OpcoesDasQuantidades['falhou']>()
  const sossegou = vi.fn<() => void>()
  let api!: Quantidades
  const tela = mount(
    defineComponent({
      setup() {
        api = useQuantidadesDaConta({ linhas: () => linhas, gravar, falhou, sossegou, ...opcoes })
        return () => null
      },
    }),
  )
  return { api, linhas, gravar, falhou, sossegou, tela }
}

/** Uma gravação que só volta quando o teste manda. */
function gravacaoSegura() {
  const pendentes: { resolver: () => void; rejeitar: (erro: unknown) => void }[] = []
  const gravar = vi.fn<OpcoesDasQuantidades['gravar']>(
    () =>
      new Promise<void>((resolver, rejeitar) => {
        pendentes.push({ resolver, rejeitar })
      }),
  )
  return { gravar, pendentes }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('a quantidade na linha', () => {
  it('cliques seguidos se somam na tela e gravam uma vez, com o valor final, depois da pausa', async () => {
    const { api, linhas, gravar, sossegou, tela } = montar()
    const linha = linhas[0]!

    api.mudar(linha, 3)
    await vi.advanceTimersByTimeAsync(200)
    api.mudar(linha, 4)
    await vi.advanceTimersByTimeAsync(200)
    api.mudar(linha, 5)

    expect(api.quantidade(linha)).toBe(5)
    expect(api.totalDaLinha(linha)).toBe(45000)
    expect(api.naTela.value).toEqual({ i1: 5 })
    expect(api.pendente.value).toBe(true)

    await vi.advanceTimersByTimeAsync(599)
    expect(gravar).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    expect(gravar).toHaveBeenCalledTimes(1)
    expect(gravar).toHaveBeenCalledWith('i1', 5)
    expect(api.pendente.value).toBe(false)
    expect(api.naTela.value).toEqual({})
    expect(sossegou).toHaveBeenCalledTimes(1)
    tela.unmount()
  })

  it('voltar ao número gravado antes da pausa não grava nada nem relê a conta', async () => {
    const { api, linhas, gravar, sossegou, tela } = montar()
    const linha = linhas[0]!

    api.mudar(linha, 3)
    api.mudar(linha, 2)
    await vi.advanceTimersByTimeAsync(1000)

    expect(gravar).not.toHaveBeenCalled()
    expect(sossegou).not.toHaveBeenCalled()
    expect(api.pendente.value).toBe(false)
    tela.unmount()
  })

  it('mudou enquanto gravava: nunca dois envios do mesmo item; o valor novo sai quando o primeiro volta', async () => {
    const { gravar, pendentes } = gravacaoSegura()
    const { api, linhas, sossegou, tela } = montar({ gravar })
    const linha = linhas[0]!

    api.mudar(linha, 3)
    await vi.advanceTimersByTimeAsync(600)
    expect(gravar).toHaveBeenCalledTimes(1)
    expect(api.gravando('i1')).toBe(true)

    /* O campo continua livre: mais dois cliques enquanto o primeiro está em voo. */
    api.mudar(linha, 4)
    api.mudar(linha, 5)
    expect(api.quantidade(linha)).toBe(5)
    await vi.advanceTimersByTimeAsync(600)
    expect(gravar).toHaveBeenCalledTimes(1)

    linha.quantidade = 3
    pendentes[0]!.resolver()
    await vi.advanceTimersByTimeAsync(0)
    expect(gravar).toHaveBeenCalledTimes(2)
    expect(gravar).toHaveBeenLastCalledWith('i1', 5)
    expect(api.quantidade(linha)).toBe(5)
    expect(sossegou).not.toHaveBeenCalled()

    linha.quantidade = 5
    pendentes[1]!.resolver()
    await vi.advanceTimersByTimeAsync(0)
    expect(api.pendente.value).toBe(false)
    expect(api.gravando('i1')).toBe(false)
    expect(sossegou).toHaveBeenCalledTimes(1)
    tela.unmount()
  })

  it('no erro, a linha volta ao gravado e a tela avisa uma vez', async () => {
    const erro = new Error('Conta fechada')
    const gravar = vi.fn<OpcoesDasQuantidades['gravar']>(() => Promise.reject(erro))
    const { api, linhas, falhou, sossegou, tela } = montar({ gravar })
    const linha = linhas[0]!

    api.mudar(linha, 3)
    api.mudar(linha, 4)
    await vi.advanceTimersByTimeAsync(600)

    expect(gravar).toHaveBeenCalledTimes(1)
    expect(falhou).toHaveBeenCalledTimes(1)
    expect(falhou).toHaveBeenCalledWith('i1', erro)
    expect(api.quantidade(linha)).toBe(2)
    expect(api.totalDaLinha(linha)).toBe(18000)
    expect(api.pendente.value).toBe(false)
    expect(sossegou).not.toHaveBeenCalled()
    tela.unmount()
  })

  it('cada linha tem a sua pausa e a sua gravação', async () => {
    const { api, linhas, gravar, tela } = montar()

    api.mudar(linhas[0]!, 3)
    api.mudar(linhas[1]!, 4)
    await vi.advanceTimersByTimeAsync(600)

    expect(gravar).toHaveBeenCalledTimes(2)
    expect(gravar).toHaveBeenCalledWith('i1', 3)
    expect(gravar).toHaveBeenCalledWith('i2', 4)
    tela.unmount()
  })

  it('campo apagado não grava: o campo nasce de novo com o número de antes', () => {
    const { api, linhas, gravar, tela } = montar()
    const linha = linhas[0]!

    api.mudar(linha, null)

    expect(api.versaoDoCampo.value.i1).toBe(1)
    expect(api.quantidade(linha)).toBe(2)
    expect(api.pendente.value).toBe(false)
    expect(gravar).not.toHaveBeenCalled()
    tela.unmount()
  })

  it('digitando, só o total acompanha; grava quando o campo entrega o número', async () => {
    const { api, linhas, gravar, tela } = montar()
    const linha = linhas[0]!

    api.digitar(linha, 12)
    expect(api.totalDaLinha(linha)).toBe(108000)
    expect(api.naTela.value).toEqual({ i1: 12 })
    expect(api.quantidade(linha)).toBe(2)
    expect(api.pendente.value).toBe(false)
    await vi.advanceTimersByTimeAsync(1000)
    expect(gravar).not.toHaveBeenCalled()

    /* Enter ou saída do campo: o InputNumber entrega o número. */
    api.mudar(linha, 12)
    await vi.advanceTimersByTimeAsync(600)
    expect(gravar).toHaveBeenCalledWith('i1', 12)
    tela.unmount()
  })

  it('a fração digitada abaixo do mínimo do − (0,5 kg) vale o que foi digitado', async () => {
    const { api, linhas, gravar, tela } = montar()
    const linha = linhas[0]!

    api.digitar(linha, 0.5)
    /* Ao sair, o campo troca o 0,5 pelo mínimo dele (1): a tela fica com o 0,5. */
    api.mudar(linha, 1)

    expect(api.quantidade(linha)).toBe(0.5)
    await vi.advanceTimersByTimeAsync(600)
    expect(gravar).toHaveBeenCalledWith('i1', 0.5)
    tela.unmount()
  })

  it('o − que chega no 1 fica no 1 (sem nada digitado, nada é resgatado)', async () => {
    const { api, linhas, gravar, tela } = montar()
    const linha = linhas[0]!

    api.mudar(linha, 3)
    /* O eco do + no evento de digitação não vira digitação. */
    api.digitar(linha, 3)
    expect(api.naTela.value).toEqual({ i1: 3 })
    api.mudar(linha, 2)
    api.mudar(linha, 1)

    expect(api.quantidade(linha)).toBe(1)
    await vi.advanceTimersByTimeAsync(600)
    expect(gravar).toHaveBeenCalledTimes(1)
    expect(gravar).toHaveBeenCalledWith('i1', 1)
    tela.unmount()
  })

  it('gravarAgora manda já o que espera a pausa e diz se tudo gravou', async () => {
    const { api, linhas, gravar, tela } = montar()

    api.mudar(linhas[0]!, 3)
    const tudo = api.gravarAgora()
    expect(gravar).toHaveBeenCalledWith('i1', 3)
    await expect(tudo).resolves.toBe(true)
    await vi.advanceTimersByTimeAsync(1000)
    expect(gravar).toHaveBeenCalledTimes(1)
    tela.unmount()
  })

  it('gravarAgora espera o envio em voo e o que mudou no meio', async () => {
    const { gravar, pendentes } = gravacaoSegura()
    const { api, linhas, tela } = montar({ gravar })
    const linha = linhas[0]!

    api.mudar(linha, 3)
    await vi.advanceTimersByTimeAsync(600)
    api.mudar(linha, 6)

    let terminou: boolean | null = null
    void api.gravarAgora().then((ok) => (terminou = ok))
    expect(gravar).toHaveBeenCalledTimes(1)

    linha.quantidade = 3
    pendentes[0]!.resolver()
    await vi.advanceTimersByTimeAsync(0)
    expect(gravar).toHaveBeenLastCalledWith('i1', 6)
    expect(terminou).toBeNull()

    linha.quantidade = 6
    pendentes[1]!.resolver()
    await vi.advanceTimersByTimeAsync(0)
    expect(terminou).toBe(true)
    tela.unmount()
  })

  it('gravarAgora diz que não deu quando a gravação falha', async () => {
    const gravar = vi.fn<OpcoesDasQuantidades['gravar']>(() => Promise.reject(new Error('x')))
    const { api, linhas, falhou, tela } = montar({ gravar })

    api.mudar(linhas[0]!, 3)

    await expect(api.gravarAgora()).resolves.toBe(false)
    expect(falhou).toHaveBeenCalledTimes(1)
    expect(api.quantidade(linhas[0]!)).toBe(2)
    tela.unmount()
  })

  it('saindo da tela antes da pausa, o que faltava é mandado assim mesmo', () => {
    const { api, linhas, gravar, tela } = montar()

    api.mudar(linhas[0]!, 3)
    tela.unmount()

    expect(gravar).toHaveBeenCalledWith('i1', 3)
  })
})
