/**
 * Os modelos de prontuário dentro do atendimento (PJ-IK2J56; guia `modelos-de-prontuario.md`, 3.5):
 * os blocos aplicados em cada parte, aplicar e remover.
 *
 * Aplicar e remover andam na mesma fila do autosave (`useEdicaoDoAtendimento`): antes, grava o que
 * está pendente (o texto do modelo entra depois do que já foi escrito, então o que foi escrito
 * precisa estar no servidor); depois, a versão da resposta vale para o próximo PATCH. O 409
 * `ATENDIMENTO_ALTERADO` (um ato em outra aba subiu a versão) tenta de novo uma vez com a versão
 * atual. O texto anexado volta para o rascunho da tela (`adotar`), para o autosave seguinte não
 * gravar o texto antigo por cima.
 */
import { computed, ref, type Ref } from 'vue'

import type { useEdicaoDoAtendimento } from '@/components/atendimento/useEdicaoDoAtendimento'
import { ApiError } from '@/service/api'
import type { ModeloDeProntuario } from '@/service/parceiro/modelos-de-prontuario-service'
import {
  aplicarModelo,
  lerModelosDoAtendimento,
  removerModelo,
  type Aplicacao,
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
export function temResposta(aplicacao: ModeloAplicado) {
  return aplicacao.campos.some((campo) => respondido(campo.valor))
}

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

  /* ---------------------------------------------------------------------- aplicar */

  /**
   * O texto do modelo entrou no servidor: a tela adota o campo. Se a pessoa não mexeu nele enquanto
   * o pedido ia, fica o do servidor; se mexeu, o texto do modelo vai depois do que ela escreveu, e o
   * autosave grava (nada do que foi escrito some).
   */
  async function adotarTexto(secao: SecaoComModelo, antes: string | null, texto: string) {
    if (secao === 'EVOLUCAO') return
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
    return null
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
  }
}

export type ModelosNoAtendimento = ReturnType<typeof useModelosNoAtendimento>
