/**
 * Os modelos de prontuário dentro do atendimento (PJ-IK2J56 e PJ-22G29Q; guia
 * `modelos-de-prontuario.md`, 3.5 e 3.6): os blocos aplicados em cada parte, aplicar, remover e
 * responder.
 *
 * Aplicar e remover andam na mesma fila do autosave (`useEdicaoDoAtendimento`): antes, grava o que
 * está pendente (o texto do modelo entra depois do que já foi escrito, então o que foi escrito
 * precisa estar no servidor); depois, a versão da resposta vale para o próximo PATCH. O 409
 * `ATENDIMENTO_ALTERADO` (um ato em outra aba subiu a versão) tenta de novo uma vez com a versão
 * atual. O texto anexado volta para o rascunho da tela (`adotar`), para o autosave seguinte não
 * gravar o texto antigo por cima.
 *
 * As respostas vão no autosave de sempre, como complemento da seção (`dados.modelos.respostas`),
 * só as que mudaram. A tela mostra o valor digitado na hora: o que o servidor recusa (fora dos
 * limites, casas demais) fica no campo com o motivo e não volta a ir até mudar; o resto da seção
 * grava. Os limites, a faixa de referência e os obrigatórios vazios se calculam na tela, pela
 * mesma regra do servidor, sem esperar a gravação nem a leitura (o número fora dos limites nem vai).
 *
 * A evolução (PJ-XE1763) não vem no `GET` do atendimento: o texto se lê aqui (`evolucao.texto`) e
 * grava pelo mesmo complemento, na seção `EVOLUCAO` (`dados.texto`).
 */
import { computed, getCurrentScope, onScopeDispose, reactive, ref, type Ref } from 'vue'

import type {
  SecaoDaGravacao,
  useEdicaoDoAtendimento,
} from '@/components/atendimento/useEdicaoDoAtendimento'
import { ApiError } from '@/service/api'
import type { ModeloDeProntuario } from '@/service/parceiro/modelos-de-prontuario-service'
import {
  aplicarModelo,
  lerModelosDoAtendimento,
  removerModelo,
  type Aplicacao,
  type CampoAplicado,
  type ModeloAplicado,
  type ModelosDoAtendimento,
  type SecaoComModelo,
  type ValorDoCampo,
} from '@/service/parceiro/modelos-no-atendimento-service'

type Edicao = ReturnType<typeof useEdicaoDoAtendimento>
type ParceiroQuery = () => { parceiroId?: string | null } | undefined

/** Entre o que já estava escrito e o texto do modelo: uma linha em branco (como a API). */
export const SEPARADOR_DO_TEXTO = '\n\n'

/** O texto do modelo depois do que já está escrito; sem nada escrito, só o texto do modelo. */
export function juntarTexto(antes: string | null | undefined, texto: string) {
  const escrito = antes ?? ''
  return escrito.trim() ? `${escrito}${SEPARADOR_DO_TEXTO}${texto}` : texto
}

/** A resposta que conta como respondida (o `null`, o texto vazio e a lista vazia não). */
export function respondido(valor: ValorDoCampo) {
  if (valor === null || valor === undefined) return false
  if (typeof valor === 'string') return valor.trim() !== ''
  if (Array.isArray(valor)) return valor.length > 0
  return true
}

/** O bloco tem alguma resposta: remover pede confirmação. */
export function temResposta(
  aplicacao: ModeloAplicado,
  valorDe?: (campo: CampoAplicado) => ValorDoCampo,
) {
  return aplicacao.campos.some((campo) => respondido(valorDe ? valorDe(campo) : campo.valor))
}

/** O valor como o servidor guarda: texto vazio e lista vazia são "sem resposta". */
export function normalizar(valor: ValorDoCampo | undefined): ValorDoCampo {
  if (valor === undefined || valor === null) return null
  if (typeof valor === 'string') return valor === '' ? null : valor
  if (Array.isArray(valor)) return valor.length ? [...valor] : null
  return valor
}

const assinar = (valor: ValorDoCampo | undefined) => JSON.stringify(normalizar(valor))

export type Referencia = NonNullable<CampoAplicado['referencia']>

/** O número em relação à faixa de referência, pela regra do servidor (só marca; os limites recusam). */
export function referenciaDe(
  campo: Pick<CampoAplicado, 'tipo' | 'referenciaMinima' | 'referenciaMaxima'>,
  valor: ValorDoCampo,
): Referencia | null {
  if (campo.tipo !== 'NUMERO' || typeof valor !== 'number') return null
  if (campo.referenciaMinima === null && campo.referenciaMaxima === null) return null
  if (campo.referenciaMinima !== null && valor < campo.referenciaMinima) return 'ABAIXO'
  if (campo.referenciaMaxima !== null && valor > campo.referenciaMaxima) return 'ACIMA'
  return 'DENTRO'
}

/** A resposta que o servidor recusou (400 `ATENDIMENTO_INVALIDO`): o valor, o motivo e a frase. */
export type Recusa = { valor: string; motivo: string; mensagem: string }

/**
 * O número fora dos limites que o campo aceita, pela regra do servidor (`respostaParaColunas`: o
 * limite é inclusive). A tela recusa na hora, sem mandar: antes, o aviso de "não foi salva" só
 * chegava depois do 400, e o selo da referência aparecia junto como se valesse (PJ-22G29Q,
 * 21/12/2026). O resto (texto longo demais, opção que sumiu) continua com a recusa do servidor.
 */
export function recusaNaTela(
  campo: Pick<CampoAplicado, 'tipo' | 'minimo' | 'maximo'> | undefined,
  valor: ValorDoCampo,
): 'FORA_DOS_LIMITES' | null {
  if (!campo || campo.tipo !== 'NUMERO' || typeof valor !== 'number') return null
  if (campo.minimo !== null && valor < campo.minimo) return 'FORA_DOS_LIMITES'
  if (campo.maximo !== null && valor > campo.maximo) return 'FORA_DOS_LIMITES'
  return null
}

/** A nota de evolução como o servidor guarda: sem espaço nas pontas; vazia é `null`. */
export function textoDaEvolucao(texto: string | null | undefined) {
  const limpo = (texto ?? '').trim()
  return limpo ? limpo : null
}

type RespostaMandada = { campoId: string; valor: ValorDoCampo }

function respostasDe(mandado: Record<string, unknown>): RespostaMandada[] {
  const modelos = mandado.modelos as { respostas?: RespostaMandada[] } | undefined
  return Array.isArray(modelos?.respostas) ? modelos.respostas : []
}

/** Quantas respostas cabem num PATCH (o servidor aceita de 1 a 150). */
const RESPOSTAS_POR_GRAVACAO = 150

/** Os erros que dizem que esta aba não edita mais: a tela relê o atendimento. */
const PERDEU_A_EDICAO = new Set([
  'EDICAO_EM_OUTRO_DISPOSITIVO',
  'EDICAO_ASSUMIDA',
  'ATENDIMENTO_FINALIZADO',
  'ATENDIMENTO_ANULADO',
])

/** O que esta aba não gravou ainda impede aplicar (o texto entraria antes do que falta gravar). */
export class PendenteSemGravar extends Error {
  constructor() {
    super('PENDENTE_SEM_GRAVAR')
    this.name = 'PendenteSemGravar'
  }
}

export function useModelosNoAtendimento(
  id: Ref<string>,
  opcoes: { parceiroQuery: ParceiroQuery; edicao: Edicao },
) {
  const { edicao } = opcoes

  const lido = ref<ModelosDoAtendimento | null>(null)
  const lendo = ref(false)
  const erroDaLeitura = ref<unknown>(null)
  let pedido = 0

  async function carregar() {
    const meu = ++pedido
    lendo.value = true
    try {
      const resposta = await lerModelosDoAtendimento(id.value, opcoes.parceiroQuery())
      if (meu !== pedido) return
      /* Leitura de antes da última resposta aceita: os valores dela estão velhos. */
      if (resposta.versao < versaoAceita) {
        agendarLeitura()
        return
      }
      sincronizar(resposta)
      sincronizarEvolucao(resposta)
      lido.value = resposta
      erroDaLeitura.value = null
    } catch (err) {
      if (meu === pedido) erroDaLeitura.value = err
    } finally {
      if (meu === pedido) lendo.value = false
    }
  }

  /** Os blocos de uma parte, na ordem em que entraram. */
  function daSecao(secao: SecaoComModelo) {
    return (lido.value?.aplicacoes ?? [])
      .filter((aplicacao) => aplicacao.secao === secao)
      .sort((a, b) => a.ordem - b.ordem)
  }

  const porSecao = computed(() => ({
    ANAMNESE: daSecao('ANAMNESE'),
    EXAME_FISICO: daSecao('EXAME_FISICO'),
    EVOLUCAO: daSecao('EVOLUCAO'),
  }))

  /* ------------------------------------------------------------------------- a fila */

  /**
   * Aplicar e remover um de cada vez: cada um sobe a versão do atendimento, e o seguinte precisa da
   * versão que o anterior devolveu.
   */
  let fila: Promise<unknown> = Promise.resolve()

  function naFila<T>(tarefa: () => Promise<T>): Promise<T> {
    const vez = fila.then(tarefa, tarefa)
    fila = vez.catch(() => undefined)
    return vez
  }

  /** Chama com a versão de agora; o 409 de versão tenta de novo uma vez com a versão atual. */
  async function comVersao<T>(chamar: (versao: number) => Promise<T>): Promise<T> {
    try {
      return await chamar(edicao.versao.value)
    } catch (err) {
      if (!(err instanceof ApiError) || err.codigo !== 'ATENDIMENTO_ALTERADO') throw tratar(err)
      const atual = err.detalhes.atual as { versao?: unknown } | undefined
      if (typeof atual?.versao === 'number') edicao.versaoDoAto(atual.versao)
      else await edicao.reler()
      try {
        return await chamar(edicao.versao.value)
      } catch (outro) {
        throw tratar(outro)
      }
    }
  }

  /** Perdeu a edição ou o atendimento fechou: relê, e o erro segue para a tela mostrar. */
  function tratar(err: unknown) {
    if (err instanceof ApiError && err.codigo && PERDEU_A_EDICAO.has(err.codigo)) {
      void edicao.carregar()
    }
    return err
  }

  /* ------------------------------------------------------------------ as respostas */

  /** O valor de cada campo na tela (o digitado, antes de o servidor aceitar). */
  const respostas = reactive<Record<string, ValorDoCampo>>({})
  /** O que o servidor tem de cada campo (a última leitura ou a última gravação aceita). */
  const enviadas: Record<string, string> = {}
  const secaoDoCampo: Record<string, SecaoComModelo> = {}
  /** A definição de cada campo (os limites), para recusar na tela o que o servidor recusaria. */
  const definicaoDoCampo: Record<string, CampoAplicado> = {}
  /** As respostas recusadas: ficam na tela com o motivo e não vão de novo até mudar. */
  const recusas = reactive<Record<string, Recusa>>({})
  /** A versão da última gravação de respostas aceita: leitura mais velha não vale. */
  let versaoAceita = 0

  /**
   * A leitura nova entra na tela sem apagar o que ainda não foi gravado: o campo em dia fica com o
   * valor do servidor; o que a pessoa mudou e não gravou fica como está.
   */
  function sincronizar(novo: ModelosDoAtendimento) {
    const vistos = new Set<string>()
    for (const aplicacao of novo.aplicacoes) {
      for (const campo of aplicacao.campos) {
        vistos.add(campo.id)
        secaoDoCampo[campo.id] = aplicacao.secao
        definicaoDoCampo[campo.id] = campo
        const emDia =
          !(campo.id in respostas) || assinar(respostas[campo.id]) === enviadas[campo.id]
        enviadas[campo.id] = assinar(campo.valor)
        if (emDia) respostas[campo.id] = normalizar(campo.valor)
      }
    }
    for (const campoId of Object.keys(respostas)) {
      if (vistos.has(campoId)) continue
      delete respostas[campoId]
      delete enviadas[campoId]
      delete secaoDoCampo[campoId]
      delete definicaoDoCampo[campoId]
      delete recusas[campoId]
    }
  }

  /* ------------------------------------------------------------------- a evolução */

  /** A nota de evolução na tela (o digitado, antes de o servidor aceitar). */
  const evolucao = ref('')
  /** O que o servidor tem; `undefined` antes da primeira leitura (nada vai antes de ler). */
  let evolucaoEnviada: string | null | undefined

  /** Só a leitura de `GET .../modelos` traz a evolução: o que a pessoa não gravou fica. */
  function sincronizarEvolucao(novo: ModelosDoAtendimento) {
    const emDia =
      evolucaoEnviada === undefined || textoDaEvolucao(evolucao.value) === evolucaoEnviada
    evolucaoEnviada = textoDaEvolucao(novo.evolucao.texto)
    if (emDia) evolucao.value = novo.evolucao.texto ?? ''
  }

  function escreverEvolucao(texto: string) {
    evolucao.value = texto
    edicao.pedirGravacao('EVOLUCAO')
  }

  /** Outro atendimento na mesma tela ("Abrir a anterior"): nada do anterior fica. */
  function esquecer() {
    pedido++
    lido.value = null
    erroDaLeitura.value = null
    evolucao.value = ''
    evolucaoEnviada = undefined
  }

  function evolucaoPendente() {
    if (evolucaoEnviada === undefined) return undefined
    const agora = textoDaEvolucao(evolucao.value)
    return agora === evolucaoEnviada ? undefined : agora
  }

  /** O valor do campo na tela (o da leitura, se a tela ainda não tem). */
  function valorDe(campo: CampoAplicado): ValorDoCampo {
    return campo.id in respostas ? (respostas[campo.id] ?? null) : normalizar(campo.valor)
  }

  function responder(campoId: string, valor: ValorDoCampo) {
    const secao = secaoDoCampo[campoId]
    if (!secao) return
    respostas[campoId] = normalizar(valor)
    const motivo = recusaNaTela(definicaoDoCampo[campoId], respostas[campoId] ?? null)
    if (motivo) {
      /* Fora dos limites: fica na tela com o motivo e não vai (o `pendentes` pula a recusa). */
      recusas[campoId] = { valor: assinar(valor), motivo, mensagem: '' }
    } else {
      const recusa = recusas[campoId]
      if (recusa && recusa.valor !== assinar(valor)) delete recusas[campoId]
    }
    edicao.pedirGravacao(secao)
  }

  /** O que a seção tem por gravar: os campos mudados, menos os recusados que não mudaram. */
  function pendentes(secao: SecaoDaGravacao): RespostaMandada[] {
    return Object.keys(respostas)
      .filter((campoId) => secaoDoCampo[campoId] === secao)
      .filter((campoId) => {
        const agora = assinar(respostas[campoId])
        return agora !== enviadas[campoId] && recusas[campoId]?.valor !== agora
      })
      .map((campoId) => ({ campoId, valor: normalizar(respostas[campoId]) }))
      .slice(0, RESPOSTAS_POR_GRAVACAO)
  }

  /** Os obrigatórios ainda vazios na tela, pela regra do servidor (texto só de espaços não conta). */
  const faltando = computed(() => {
    const vazios = new Set<string>()
    for (const aplicacao of lido.value?.aplicacoes ?? []) {
      for (const campo of aplicacao.campos) {
        if (campo.obrigatorio && !respondido(valorDe(campo))) vazios.add(campo.id)
      }
    }
    return vazios
  })

  /** Os obrigatórios vazios com a parte e o bloco, para a gaveta de finalizar apontar. */
  const faltamParaFinalizar = computed(() =>
    (lido.value?.aplicacoes ?? []).flatMap((aplicacao) =>
      aplicacao.campos
        .filter((campo) => faltando.value.has(campo.id))
        .map((campo) => ({
          campoId: campo.id,
          rotulo: campo.rotulo,
          secao: aplicacao.secao,
          modeloNome: aplicacao.modeloNome,
        })),
    ),
  )

  let leitura: ReturnType<typeof setTimeout> | null = null

  /** Relê os blocos um pouco depois de gravar (a referência e os obrigatórios do servidor). */
  function agendarLeitura() {
    if (leitura) clearTimeout(leitura)
    leitura = setTimeout(() => {
      leitura = null
      void carregar()
    }, 1200)
  }

  const tirarComplemento = edicao.complementar({
    pendente(secao) {
      const lista = pendentes(secao)
      const texto = secao === 'EVOLUCAO' ? evolucaoPendente() : undefined
      if (!lista.length && texto === undefined) return null
      return {
        ...(texto === undefined ? {} : { texto }),
        ...(lista.length ? { modelos: { respostas: lista } } : {}),
      }
    },
    aceito(secao, mandado, versao) {
      const lista = respostasDe(mandado)
      const comTexto = secao === 'EVOLUCAO' && 'texto' in mandado
      if (!lista.length && !comTexto) return
      if (comTexto) evolucaoEnviada = (mandado.texto as string | null) ?? null
      for (const resposta of lista) enviadas[resposta.campoId] = assinar(resposta.valor)
      versaoAceita = Math.max(versaoAceita, versao)
      if (lista.length) agendarLeitura()
    },
    async recusado(_secao, erro, mandado) {
      const lista = respostasDe(mandado)
      if (!lista.length) return false
      if (erro.codigo === 'ATENDIMENTO_INVALIDO') {
        const indice = /^modelos\.respostas\.(\d+)\./.exec(String(erro.detalhes.campo ?? ''))
        const recusada = indice ? lista[Number(indice[1])] : undefined
        if (!recusada) return false
        recusas[recusada.campoId] = {
          valor: assinar(recusada.valor),
          motivo: erro.reason ?? String(erro.detalhes.reason ?? ''),
          mensagem: erro.message,
        }
        return true
      }
      /* Campo de bloco que saiu em outra aba: relê, e as respostas dele saem da fila. */
      if (erro.codigo === 'OWNERSHIP_FORBIDDEN') {
        await carregar()
        return true
      }
      return false
    },
    alterado(secao, atual) {
      /* O 409 traz só os ids dos blocos: outro conjunto, relê para remontar. */
      const ids = (atual.modelos as { aplicacoes?: { id: string }[] } | undefined)?.aplicacoes
      if (!Array.isArray(ids)) return
      if (secao === 'DIAGNOSTICO' || secao === 'CONDUTA') return
      const daTela = daSecao(secao).map((aplicacao) => aplicacao.id)
      const doServidor = ids.map((item) => item.id)
      if (daTela.length !== doServidor.length || doServidor.some((x) => !daTela.includes(x))) {
        void carregar()
      }
    },
  })

  if (getCurrentScope()) {
    onScopeDispose(() => {
      tirarComplemento()
      if (leitura) clearTimeout(leitura)
    })
  }

  /* ---------------------------------------------------------------------- aplicar */

  /**
   * O texto do modelo entrou no servidor: a tela adota o campo. Se a pessoa não mexeu nele enquanto
   * o pedido ia, fica o do servidor; se mexeu, o texto do modelo vai depois do que ela escreveu, e o
   * autosave grava (nada do que foi escrito some).
   */
  async function adotarTexto(secao: SecaoComModelo, antes: string | null, texto: string) {
    if (secao === 'EVOLUCAO') {
      /* A releitura traz a evolução com o texto do modelo; se a pessoa escreveu durante o pedido,
         o que ela escreveu fica e o texto do modelo vai depois. */
      await carregar()
      const agora = evolucao.value
      if (textoDaEvolucao(agora) !== textoDaEvolucao(antes) && !agora.includes(texto)) {
        escreverEvolucao(juntarTexto(agora, texto))
      }
      return
    }
    await edicao.reler()
    const servidor =
      secao === 'ANAMNESE'
        ? edicao.atendimento.value?.anamnese.historia
        : edicao.atendimento.value?.exameFisico.observacao
    const alvo = secao === 'ANAMNESE' ? 'ANAMNESE' : 'EXAME_FISICO'
    edicao.adotar(alvo, (rascunho) => {
      const atual = secao === 'ANAMNESE' ? rascunho.anamnese.historia : rascunho.exame.observacao
      const novo = (atual ?? '') === (antes ?? '') ? (servidor ?? null) : juntarTexto(atual, texto)
      if (secao === 'ANAMNESE') rascunho.anamnese.historia = novo
      else rascunho.exame.observacao = novo
    })
  }

  function textoDaTela(secao: SecaoComModelo) {
    const rascunho = edicao.rascunho.value
    if (!rascunho) return null
    if (secao === 'ANAMNESE') return rascunho.anamnese.historia
    if (secao === 'EXAME_FISICO') return rascunho.exame.observacao
    return evolucao.value
  }

  const aplicando = ref(false)

  function aplicar(modelo: Pick<ModeloDeProntuario, 'id' | 'versao' | 'secao'>) {
    return naFila(() => aplicarAgora(modelo))
  }

  async function aplicarAgora(modelo: Pick<ModeloDeProntuario, 'id' | 'versao' | 'secao'>) {
    aplicando.value = true
    try {
      if (!(await edicao.esperarGravar())) throw new PendenteSemGravar()
      const antes = textoDaTela(modelo.secao)
      const resposta: Aplicacao = await comVersao((versao) =>
        aplicarModelo(
          id.value,
          {
            modeloId: modelo.id,
            versaoDoModelo: modelo.versao,
            versao,
            dispositivoId: edicao.dispositivoId,
            dispositivoRotulo: edicao.dispositivoRotulo,
          },
          opcoes.parceiroQuery(),
        ),
      )
      edicao.versaoDoAto(resposta.versao)
      if (lido.value) {
        lido.value = {
          ...lido.value,
          versao: resposta.versao,
          aplicacoes: [
            ...lido.value.aplicacoes.filter((item) => item.id !== resposta.aplicacao.id),
            resposta.aplicacao,
          ],
        }
        sincronizar(lido.value)
      }
      if (resposta.textoAnexadoEm && resposta.aplicacao.textoAnexado) {
        await adotarTexto(modelo.secao, antes, resposta.aplicacao.textoAnexado)
      }
      void carregar()
      return resposta
    } finally {
      aplicando.value = false
    }
  }

  /* ---------------------------------------------------------------------- remover */

  const removendo = ref<string | null>(null)

  /** Um bloco por vez: o segundo toque no mesmo "Remover" não manda outro pedido. */
  function remover(aplicacao: ModeloAplicado) {
    if (removendo.value) return Promise.resolve(null)
    removendo.value = aplicacao.id
    return naFila(() => removerAgora(aplicacao))
  }

  async function removerAgora(aplicacao: ModeloAplicado) {
    removendo.value = aplicacao.id
    try {
      await edicao.esperarGravar()
      const resposta = await comVersao((versao) =>
        removerModelo(
          id.value,
          aplicacao.id,
          {
            versao,
            dispositivoId: edicao.dispositivoId,
            dispositivoRotulo: edicao.dispositivoRotulo,
          },
          opcoes.parceiroQuery(),
        ),
      )
      edicao.versaoDoAto(resposta.versao)
      if (lido.value) {
        lido.value = {
          ...lido.value,
          versao: resposta.versao,
          aplicacoes: lido.value.aplicacoes.filter((item) => item.id !== aplicacao.id),
          faltamParaFinalizar: lido.value.faltamParaFinalizar.filter(
            (falta) => falta.aplicacaoId !== aplicacao.id,
          ),
        }
        sincronizar(lido.value)
      }
      void carregar()
      return resposta
    } finally {
      removendo.value = null
    }
  }

  return {
    lido,
    lendo,
    erroDaLeitura,
    porSecao,
    aplicando,
    removendo,
    carregar,
    daSecao,
    aplicar,
    remover,
    respostas,
    recusas,
    faltando,
    faltamParaFinalizar,
    valorDe,
    responder,
    evolucao,
    escreverEvolucao,
    esquecer,
  }
}

export type ModelosNoAtendimento = ReturnType<typeof useModelosNoAtendimento>
