/**
 * Os modelos de prontuário dentro do atendimento (guia `modelos-de-prontuario.md`, 3.5 a 3.7),
 * módulo CLÍNICA, com `?parceiroId=`.
 *
 * - **Seletor** (`prontuario.escrever` com CRMV): os modelos ativos da parte, da clínica e os seus,
 *   só os da espécie do paciente, e os que já estão no atendimento (`jaAplicados`).
 * - **Prévia**: o modelo com o texto e as perguntas, antes de aplicar.
 * - **Aplicar e remover** passam pelo mesmo lock e pela mesma versão do autosave: mandam a `versao`
 *   e o `dispositivoId` do atendimento, e a resposta traz a versão nova para o próximo PATCH. Aplicar
 *   anexa o texto ao campo livre da parte (`textoAnexadoEm`) e põe o bloco de perguntas; remover tira
 *   o bloco e as respostas, e o texto fica.
 * - **Ler** (`prontuario.ler`): a evolução, os blocos com o retrato do modelo e as respostas, e os
 *   obrigatórios ainda vazios (`faltamParaFinalizar`).
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  AplicarModeloDto,
  CampoAplicadoDto,
  ModeloAplicadoDto,
  ModeloAplicadoNaGravacaoDto,
  ModeloDto,
  ModelosDisponiveisDto,
  ModelosDoAtendimentoDto,
  RemocaoDoModeloDto,
  RemoverModeloAplicadoDto,
} from '../contrato/openapi'

type ParceiroQuery = { parceiroId?: string | null }

const BASE = '/parceiro/portal/clinica/atendimentos'

export type ModelosDisponiveis = ModelosDisponiveisDto
export type ModelosDoAtendimento = ModelosDoAtendimentoDto
export type ModeloAplicado = ModeloAplicadoDto
export type CampoAplicado = CampoAplicadoDto
export type ValorDoCampo = CampoAplicadoDto['valor']
export type Aplicacao = ModeloAplicadoNaGravacaoDto
export type Remocao = RemocaoDoModeloDto
export type ParaAplicar = AplicarModeloDto
export type ParaRemover = RemoverModeloAplicadoDto

/** A parte do atendimento que recebe modelo. */
export type SecaoComModelo = ModeloAplicadoDto['secao']

/** Quantos modelos cabem numa parte do mesmo atendimento (`MODELO_LIMITE` `APLICADOS_NA_SECAO`). */
export const APLICADOS_POR_SECAO = 2

function comQuery(caminho: string, query: Record<string, string | null | undefined>) {
  const busca = new URLSearchParams()
  for (const [chave, valor] of Object.entries(query)) {
    if (valor !== undefined && valor !== null && valor !== '') busca.set(chave, valor)
  }
  const texto = busca.toString()

  return texto ? `${caminho}?${texto}` : caminho
}

async function dados<T>(promise: Promise<ApiEnvelope<T>>) {
  return (await promise).data
}

const doAtendimento = (id: string, resto = '') => `${BASE}/${encodeURIComponent(id)}${resto}`

/** O seletor de uma parte: os da clínica e os seus, da espécie do paciente, e os já aplicados. */
export function modelosDisponiveis(id: string, secao: SecaoComModelo, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ModelosDisponiveis>>(
      comQuery(doAtendimento(id, '/modelos/disponiveis'), {
        secao,
        parceiroId: params?.parceiroId,
      }),
    ),
  )
}

/** A prévia: o modelo inteiro (texto e perguntas) com a `versao` que vai no aplicar. */
export function previaDoModelo(id: string, modeloId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ModeloDto>>(
      comQuery(doAtendimento(id, `/modelos/disponiveis/${encodeURIComponent(modeloId)}`), {
        parceiroId: params?.parceiroId,
      }),
    ),
  )
}

/** Aplica com a versão do atendimento e a do modelo que a tela mostrou. */
export function aplicarModelo(id: string, corpo: ParaAplicar, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Aplicacao>>(
      comQuery(doAtendimento(id, '/modelos'), { parceiroId: params?.parceiroId }),
      { method: 'POST', body: JSON.stringify(corpo) },
    ),
  )
}

/** Tira o bloco (e as respostas); o texto que já entrou no campo livre fica. */
export function removerModelo(
  id: string,
  aplicacaoId: string,
  corpo: ParaRemover,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<Remocao>>(
      comQuery(doAtendimento(id, `/modelos/${encodeURIComponent(aplicacaoId)}/remover`), {
        parceiroId: params?.parceiroId,
      }),
      { method: 'POST', body: JSON.stringify(corpo) },
    ),
  )
}

/** A evolução, os blocos (o retrato e as respostas) e os obrigatórios vazios. */
export function lerModelosDoAtendimento(id: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ModelosDoAtendimento>>(
      comQuery(doAtendimento(id, '/modelos'), { parceiroId: params?.parceiroId }),
    ),
  )
}
