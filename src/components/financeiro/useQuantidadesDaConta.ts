/**
 * A quantidade na própria linha da conta, sem esperar a API a cada clique (teste do hotel, item
 * 16, 10/12/2026: "Troco as quantidades e tenho que esperar a requisição para poder fazer
 * novamente, isso é muito ruim para a experiência do usuário").
 *
 * - Cada clique no − / + muda a quantidade na tela na hora, e os cliques seguidos se somam: o
 *   campo nunca trava.
 * - A gravação sai sozinha, uma vez, depois de uma pausa curta (`PAUSA_DA_QUANTIDADE`), com o
 *   valor final. Mudou de novo enquanto gravava? Quando a gravação volta, sai outra com o valor
 *   novo (uma por linha de cada vez, nunca duas em voo para o mesmo item).
 * - O total da linha e os valores da conta acompanham na hora, estimados pela tabela
 *   (`totalEstimadoDaLinha`, `valoresEstimados`), e a resposta da API confirma.
 * - Digitando no campo, o total acompanha enquanto se digita; grava ao sair do campo ou no Enter
 *   (o `InputNumber` só entrega o número aí). Enquanto se digita, nenhuma propriedade do campo
 *   pode mudar: o `InputNumber` desenhado de novo põe de volta o número de antes e apaga o que foi
 *   digitado. Por isso o mínimo não muda ao digitar e o 0,5 digitado é resgatado em `mudar`.
 * - No erro, a linha volta ao que estava gravado e a tela avisa (`falhou`).
 * - Antes de fechar, receber, dar desconto ou cancelar, `gravarAgora` manda o que falta e espera:
 *   nada sai da tela com a quantidade velha. Saindo da tela, o que faltava é mandado assim mesmo.
 */
import { computed, onBeforeUnmount, ref } from 'vue'

/** A pausa depois do último clique antes de gravar. */
export const PAUSA_DA_QUANTIDADE = 600

/** O que a conta diz de cada linha (o `ItemDaComandaDto` da API). */
export type LinhaDaConta = {
  id: string
  quantidade: number
  precoUnitarioCentavos: number
  descontoCentavos: number
  totalCentavos: number
}

/** Os valores da conta que a quantidade muda. */
export type ValoresDaConta = {
  subtotalCentavos: number
  totalCentavos: number
  saldoCentavos: number
}

const valida = (quantidade: unknown): quantidade is number =>
  typeof quantidade === 'number' && Number.isFinite(quantidade) && quantidade > 0

const bruto = (quantidade: number, precoCentavos: number) => Math.round(quantidade * precoCentavos)

/**
 * O total da linha com outra quantidade: o total gravado mais a diferença do bruto (o desconto do
 * item é em reais e não muda com a quantidade). Com a quantidade gravada, é o total da API.
 */
export function totalEstimadoDaLinha(linha: LinhaDaConta, quantidade: number | null | undefined) {
  if (!valida(quantidade) || quantidade === linha.quantidade) return linha.totalCentavos
  const diferenca =
    bruto(quantidade, linha.precoUnitarioCentavos) -
    bruto(linha.quantidade, linha.precoUnitarioCentavos)
  return Math.max(0, linha.totalCentavos + diferenca)
}

/**
 * Os valores da conta com as quantidades da tela que a API ainda não confirmou. `estimado` diz se
 * alguma linha mexeu (a tela mostra que ainda vai confirmar).
 */
export function valoresEstimados(
  conta: ValoresDaConta & { itens: readonly LinhaDaConta[] },
  naTela: Readonly<Record<string, number | null | undefined>>,
) {
  let diferenca = 0
  for (const linha of conta.itens) {
    diferenca += totalEstimadoDaLinha(linha, naTela[linha.id]) - linha.totalCentavos
  }
  return {
    subtotalCentavos: conta.subtotalCentavos + diferenca,
    totalCentavos: conta.totalCentavos + diferenca,
    saldoCentavos: conta.saldoCentavos + diferenca,
    estimado: diferenca !== 0,
  }
}

/**
 * O menor número do − : de 1 para cima, o passo para no 1 (o − no 1 não vira "0,001"); a linha
 * gravada com fração abaixo de 1 (0,5 kg) continua descendo até o mínimo da API.
 */
export function minimoDaQuantidade(quantidade: number) {
  return quantidade >= 1 ? 1 : 0.001
}

export type OpcoesDasQuantidades = {
  /** As linhas como a API gravou (a conta da tela). */
  linhas: () => readonly LinhaDaConta[]
  /** Grava na API e põe a resposta na conta da tela (a linha e os valores). */
  gravar: (itemId: string, quantidade: number) => Promise<void>
  /** A gravação falhou: a linha já voltou ao gravado; a tela avisa. */
  falhou: (itemId: string, erro: unknown) => void
  /** Tudo gravado e nada mais por gravar: a tela pode reler a conta sem pressa. */
  sossegou?: () => void
  pausa?: number
}

export function useQuantidadesDaConta(opcoes: OpcoesDasQuantidades) {
  const pausa = opcoes.pausa ?? PAUSA_DA_QUANTIDADE

  /** O que a pessoa escolheu e a API ainda não confirmou, por item. */
  const escolhidas = ref<Record<string, number>>({})
  /** O que está no campo enquanto se digita (só para a estimativa). */
  const digitando = ref<Record<string, number>>({})
  /** O que está indo para a API agora, por item. */
  const emVoo = ref<Record<string, number>>({})
  /** Muda para o `InputNumber` nascer de novo quando o campo fica vazio e precisa voltar. */
  const versaoDoCampo = ref<Record<string, number>>({})

  const esperas = new Map<string, ReturnType<typeof setTimeout>>()
  const voos = new Map<string, Promise<boolean>>()
  /** Gravou algo desde o último sossego (voltar ao mesmo número antes da pausa não relê a conta). */
  let gravouAlgo = false

  const gravada = (id: string) => opcoes.linhas().find((linha) => linha.id === id)?.quantidade

  /** A quantidade do campo (o − / + e o Enter partem dela). */
  function quantidade(linha: LinhaDaConta) {
    return escolhidas.value[linha.id] ?? linha.quantidade
  }

  /** A quantidade que o total da linha e os valores mostram (com o que se está digitando). */
  function quantidadeDaConta(linha: LinhaDaConta) {
    return digitando.value[linha.id] ?? quantidade(linha)
  }

  function totalDaLinha(linha: LinhaDaConta) {
    return totalEstimadoDaLinha(linha, quantidadeDaConta(linha))
  }

  const naTela = computed(() => {
    const mapa: Record<string, number> = {}
    for (const linha of opcoes.linhas()) {
      const q = quantidadeDaConta(linha)
      if (q !== linha.quantidade) mapa[linha.id] = q
    }
    return mapa
  })

  /** Há algo esperando a pausa ou indo para a API. */
  const pendente = computed(
    () => Object.keys(escolhidas.value).length > 0 || Object.keys(emVoo.value).length > 0,
  )
  const gravando = (id: string) => id in emVoo.value

  function esquecer(id: string) {
    const nova = { ...escolhidas.value }
    delete nova[id]
    escolhidas.value = nova
  }

  function limparDigitacao(id: string) {
    if (!(id in digitando.value)) return
    const nova = { ...digitando.value }
    delete nova[id]
    digitando.value = nova
  }

  function cancelarEspera(id: string) {
    clearTimeout(esperas.get(id))
    esperas.delete(id)
  }

  /** O número que o campo entregou (clique no − / +, Enter ou saída do campo). */
  function mudar(linha: LinhaDaConta, entregue: number | null) {
    const digitado = digitando.value[linha.id]
    limparDigitacao(linha.id)
    /*
     * O campo leva o mínimo do − (1) e, ao sair, troca o que foi digitado abaixo dele pelo
     * mínimo: o 0,5 digitado (0,5 kg) vale o 0,5.
     */
    const valor =
      valida(digitado) &&
      valida(entregue) &&
      digitado < entregue &&
      entregue === minimoDaQuantidade(quantidade(linha))
        ? digitado
        : entregue
    if (!valida(valor)) {
      /* Campo apagado: volta a mostrar a quantidade de antes (o campo nasce de novo com ela). */
      versaoDoCampo.value = {
        ...versaoDoCampo.value,
        [linha.id]: (versaoDoCampo.value[linha.id] ?? 0) + 1,
      }
      return
    }
    if (valor === quantidade(linha)) return
    escolhidas.value = { ...escolhidas.value, [linha.id]: valor }
    cancelarEspera(linha.id)
    esperas.set(
      linha.id,
      setTimeout(() => {
        esperas.delete(linha.id)
        void enviar(linha.id)
      }, pausa),
    )
  }

  /** Enquanto se digita: só a estimativa acompanha (o eco do − / + não conta). */
  function digitar(linha: LinhaDaConta, valor: number | null) {
    if (!valida(valor) || valor === quantidade(linha)) limparDigitacao(linha.id)
    else digitando.value = { ...digitando.value, [linha.id]: valor }
  }

  function talvezSossegou() {
    if (!gravouAlgo || pendente.value || esperas.size > 0 || voos.size > 0) return
    gravouAlgo = false
    opcoes.sossegou?.()
  }

  /** Manda o valor escolhido do item (um voo por item; o que mudar no meio vai depois). */
  function enviar(id: string): Promise<boolean> {
    const emCurso = voos.get(id)
    if (emCurso) return emCurso

    const quero = escolhidas.value[id]
    if (quero === undefined) return Promise.resolve(true)
    if (quero === gravada(id)) {
      esquecer(id)
      talvezSossegou()
      return Promise.resolve(true)
    }

    emVoo.value = { ...emVoo.value, [id]: quero }
    const voo = (async () => {
      let deuCerto = true
      try {
        await opcoes.gravar(id, quero)
        gravouAlgo = true
        /* Gravou o que está na tela e nada mais mudou: a tela passa a mostrar o da conta. */
        if (escolhidas.value[id] === quero && !esperas.has(id)) esquecer(id)
      } catch (erro) {
        deuCerto = false
        cancelarEspera(id)
        esquecer(id)
        limparDigitacao(id)
        opcoes.falhou(id, erro)
      } finally {
        const novo = { ...emVoo.value }
        delete novo[id]
        emVoo.value = novo
        voos.delete(id)
      }
      /* Mudou de novo enquanto gravava e a pausa já passou: o valor novo sai agora. */
      if (deuCerto && escolhidas.value[id] !== undefined && !esperas.has(id)) {
        deuCerto = await enviar(id)
      }
      talvezSossegou()
      return deuCerto
    })()
    voos.set(id, voo)
    return voo
  }

  /**
   * Manda já o que está esperando a pausa e espera tudo voltar. `true` quando tudo gravou; no
   * erro, as linhas que falharam já voltaram e a tela avisou.
   */
  async function gravarAgora() {
    /* Tirar do Map a chave da vez, no meio do `for...of`, é seguro: a iteração segue nas outras. */
    for (const id of esperas.keys()) cancelarEspera(id)
    const ids = new Set([...Object.keys(escolhidas.value), ...voos.keys()])
    const resultados = await Promise.all([...ids].map((id) => enviar(id)))
    return resultados.every(Boolean)
  }

  /* Saindo da tela com clique por gravar: manda assim mesmo (sem esperar a resposta). */
  onBeforeUnmount(() => {
    for (const id of esperas.keys()) {
      cancelarEspera(id)
      void enviar(id)
    }
  })

  return {
    quantidade,
    totalDaLinha,
    naTela,
    pendente,
    gravando,
    versaoDoCampo,
    mudar,
    digitar,
    gravarAgora,
  }
}
