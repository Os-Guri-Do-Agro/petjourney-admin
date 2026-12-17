/**
 * Os modelos de prontuário pela API (guia `modelos-de-prontuario.md`), módulo CLÍNICA, com
 * `?parceiroId=`.
 *
 * **Gestão** (PJ-3W5DE8 e PJ-R83N8I, guia 3.1 a 3.4): um texto pronto e/ou uma lista de perguntas
 * para uma parte do atendimento (anamnese, exame físico ou evolução). Os da clínica
 * (`modelos-de-prontuario`, `catalogo.gerir`: o dono e o gestor) e os pessoais
 * (`meus-modelos-de-prontuario`, `prontuario.escrever` com CRMV), com as mesmas 8 rotas: lista por
 * parte (`?secao=`, `?arquivados=true`), ler, criar, editar com a versão (409 `MODELO_ALTERADO`),
 * duplicar, arquivar, desarquivar e a ordem de uma parte. A primeira leitura da lista da clínica cria
 * os 6 modelos iniciais (`inicial: true`).
 *
 * Os erros vêm com `codigo` (`MODELO_INVALIDO` com `campo` `campos.2.unidade`, `MODELO_NOME_EM_USO`,
 * `NOME_SEM_LETRA`, `NOME_LONGO_DEMAIS`, `MODELO_ALTERADO`, `MODELO_ORDEM_DESATUALIZADA`,
 * `MODELO_LIMITE`...): a tela decide por ele e mostra a `message`, que já vem no idioma.
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  AtualizarModeloDto,
  CampoDoModeloDto,
  CampoDoModeloEntradaDto,
  CriarModeloDto,
  ListaDeModelosDto,
  ModeloDto,
  ModeloResumoDto,
} from '../contrato/openapi'
import { comIdempotencia } from '../idempotencia'

type ParceiroQuery = { parceiroId?: string | null }

const CLINICA = '/parceiro/portal/clinica'

export type ModeloDeProntuario = ModeloDto
export type ResumoDoModelo = ModeloResumoDto
export type ListaDeModelos = ListaDeModelosDto
export type CampoDoModelo = CampoDoModeloDto
export type CampoDoModeloEntrada = CampoDoModeloEntradaDto
export type NovoModelo = CriarModeloDto
export type EdicaoDoModelo = AtualizarModeloDto
export type TipoDoCampo = CampoDoModeloDto['tipo']
export type EspecieDoModelo = ModeloDto['especies'][number]

/** A parte do atendimento: anamnese, exame físico ou evolução. */
export type SecaoDoModelo = ModeloDto['secao']

/** Da clínica (o dono e o gestor) ou pessoal (só de quem criou, nesta clínica). */
export type EscopoDoModelo = ModeloDto['escopo']

/** As partes, na ordem do atendimento. */
export const SECOES_DO_MODELO: readonly SecaoDoModelo[] = ['ANAMNESE', 'EXAME_FISICO', 'EVOLUCAO']

/** Os tipos de campo, na ordem em que a tela os oferece. */
export const TIPOS_DE_CAMPO: readonly TipoDoCampo[] = [
  'TEXTO_CURTO',
  'TEXTO_LONGO',
  'NUMERO',
  'SIM_NAO',
  'ESCOLHA_UNICA',
  'ESCOLHA_MULTIPLA',
  'DATA',
]

/** Os tetos do guia (3.3) e da API (`regras/limites.ts`), em letras (code points). */
export const LIMITES_DO_MODELO = {
  nome: 80,
  texto: 2000,
  campos: 25,
  rotulo: 80,
  ajuda: 160,
  unidade: 20,
  opcoesMin: 2,
  opcoesMax: 15,
  opcao: 60,
  casasMax: 3,
} as const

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

/** Sem corpo, sem `Content-Type`: o Fastify responde 400 ao JSON vazio (guia 3.1). */
function post(corpo?: unknown): RequestInit {
  return corpo === undefined ? { method: 'POST' } : { method: 'POST', body: JSON.stringify(corpo) }
}

/** A base de cada escopo: os da clínica e os seus têm as mesmas rotas. */
function baseDosModelos(escopo: EscopoDoModelo) {
  return `${CLINICA}/${escopo === 'CLINICA' ? 'modelos-de-prontuario' : 'meus-modelos-de-prontuario'}`
}

function doModelo(escopo: EscopoDoModelo, id: string, acao = '') {
  return `${baseDosModelos(escopo)}/${encodeURIComponent(id)}${acao ? `/${acao}` : ''}`
}

/** Os modelos de uma parte, em ordem, e os limites do escopo (200 da clínica, 50 pessoais). */
export function listarModelos(
  escopo: EscopoDoModelo,
  filtro: { secao?: SecaoDoModelo; arquivados?: boolean } = {},
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ListaDeModelos>>(
      comQuery(baseDosModelos(escopo), {
        parceiroId: params?.parceiroId,
        secao: filtro.secao,
        arquivados: filtro.arquivados ? 'true' : null,
      }),
    ),
  )
}

/** Um modelo com o texto e os campos (a lista traz só o resumo). */
export function obterModelo(escopo: EscopoDoModelo, id: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ModeloDeProntuario>>(
      comQuery(doModelo(escopo, id), { parceiroId: params?.parceiroId }),
    ),
  )
}

/** Uma chave por clique em "Criar" (`Idempotency-Key`): repetir o mesmo não cria dois. */
export function criarModelo(
  escopo: EscopoDoModelo,
  corpo: NovoModelo,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ModeloDeProntuario>>(
      comQuery(baseDosModelos(escopo), { parceiroId: params?.parceiroId }),
      comIdempotencia(chave, post(corpo)),
    ),
  )
}

/** Com a `versao` que a tela tem; `campos` é a lista inteira. Divergiu: 409 `MODELO_ALTERADO`. */
export function editarModelo(
  escopo: EscopoDoModelo,
  id: string,
  corpo: EdicaoDoModelo,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ModeloDeProntuario>>(
      comQuery(doModelo(escopo, id), { parceiroId: params?.parceiroId }),
      { method: 'PATCH', body: JSON.stringify(corpo) },
    ),
  )
}

/**
 * Copia um modelo para o escopo `destino`: `CLINICA` copia para a clínica (um da clínica ou um
 * pessoal seu); `PESSOAL` copia para os seus ("copiar para os meus"). Sem nome, a API mantém o nome
 * (se estiver livre) ou dá "(cópia)", "(cópia 2)"... no idioma do pedido.
 */
export function duplicarModelo(
  destino: EscopoDoModelo,
  id: string,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ModeloDeProntuario>>(
      comQuery(doModelo(destino, id, 'duplicar'), { parceiroId: params?.parceiroId }),
      comIdempotencia(chave, post({})),
    ),
  )
}

/** Sai da escolha no atendimento (o atendimento antigo não muda). Já arquivado: 200 sem efeito. */
export function arquivarModelo(escopo: EscopoDoModelo, id: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ModeloDeProntuario>>(
      comQuery(doModelo(escopo, id, 'arquivar'), { parceiroId: params?.parceiroId }),
      post(),
    ),
  )
}

/** Volta para o fim da parte. */
export function desarquivarModelo(escopo: EscopoDoModelo, id: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ModeloDeProntuario>>(
      comQuery(doModelo(escopo, id, 'desarquivar'), { parceiroId: params?.parceiroId }),
      post(),
    ),
  )
}

/** A ordem nova de todos os ativos de uma parte (a lista inteira). */
export function ordenarModelos(
  escopo: EscopoDoModelo,
  secao: SecaoDoModelo,
  ids: string[],
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ListaDeModelos>>(
      comQuery(`${baseDosModelos(escopo)}/ordem`, { parceiroId: params?.parceiroId }),
      { method: 'PUT', body: JSON.stringify({ secao, ids }) },
    ),
  )
}
