/**
 * O plano de acompanhamento crônico pela API (guia `plano-cronico.md`), módulo CLÍNICA, com
 * `?parceiroId=`.
 *
 * **Modelos** (PJ-VQD00P): "doença renal: retorno em 15 dias, exame em 30, pesagem todo mês" montado
 * uma vez. Os da clínica (`planos-modelo`, `catalogo.gerir`: o dono e o gestor) e os pessoais
 * (`meus-planos-modelo`, `prontuario.escrever`: o veterinário com CRMV), com as mesmas rotas: lista
 * (`?arquivados=true`), criar, editar com a versão (409 `PLANO_MODELO_ALTERADO`), duplicar, arquivar,
 * desarquivar e a ordem. O pessoal é só de quem o criou: a API nunca o mostra a outra pessoa.
 *
 * Os erros vêm com `codigo` (`PLANO_MODELO_ALTERADO`, `PLANO_MODELO_NOME_EM_USO`,
 * `PLANO_MODELOS_DEMAIS`, `PLANO_PASSOS_DEMAIS`, `PLANO_PASSO_INVALIDO` com `indice`...): a tela
 * decide por ele e mostra a `message`, que já vem no idioma.
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  AtualizarModeloDePlanoDto,
  CriarModeloDePlanoDto,
  ListaDeModelosDePlanoDto,
  ModeloDePlanoDto,
  PassoDefinicaoDto,
  PassoDoModeloDto,
} from '../contrato/openapi'
import { comIdempotencia } from '../idempotencia'

type ParceiroQuery = { parceiroId?: string | null }

const CLINICA = '/parceiro/portal/clinica'

export type ModeloDePlano = ModeloDePlanoDto
export type ListaDeModelosDePlano = ListaDeModelosDePlanoDto
export type PassoDoModelo = PassoDoModeloDto
export type PassoDefinicao = PassoDefinicaoDto
export type NovoModeloDePlano = CriarModeloDePlanoDto
export type EdicaoDeModeloDePlano = AtualizarModeloDePlanoDto
export type KindDoPasso = PassoDefinicaoDto['kind']
export type AncoraDoPasso = NonNullable<PassoDefinicaoDto['ancora']>
export type EspecieDoModelo = ModeloDePlanoDto['especies'][number]

/** Da clínica (o dono e o gestor) ou pessoal (só de quem criou). */
export type EscopoDoModelo = ModeloDePlanoDto['escopo']

/** Os tipos de passo, na ordem em que a tela os oferece. */
export const KINDS_DO_PASSO: readonly KindDoPasso[] = [
  'RETORNO',
  'EXAME_DE_CONTROLE',
  'PESAGEM',
  'REAVALIACAO_DE_MEDICACAO',
]

/** Os tetos do guia e da API (`regras/limites.ts`). */
export const LIMITES_DO_PLANO = {
  nome: 80,
  rotulo: 80,
  descricao: 300,
  instrucao: 300,
  nota: 300,
  notaDoFimMin: 10,
  passosDoModelo: 12,
  passosDoPlano: 60,
  diasAposMax: 730,
  toleranciaMax: 30,
  toleranciaPadrao: 7,
  repeteACadaDiasMax: 365,
  repeticoesMin: 2,
  repeticoesMax: 12,
  examesMin: 1,
  examesMax: 8,
  pesoMinKg: 0.1,
  pesoMaxKg: 200,
} as const

/**
 * Quantos passos o modelo vira no plano: a repetição conta todas as vezes ("pesar todo mês por 6"
 * vira 6). É a conta do `passosNoPlano` da API, feita na tela enquanto a pessoa monta.
 */
export function passosNoPlano(passos: readonly Pick<PassoDefinicaoDto, 'repeticoes'>[]) {
  return passos.reduce((soma, passo) => soma + (passo.repeticoes ?? 1), 0)
}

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

function post(corpo?: unknown): RequestInit {
  return corpo === undefined ? { method: 'POST' } : { method: 'POST', body: JSON.stringify(corpo) }
}

/* -------------------------------------------------------------------------------- modelos */

/** A base de cada escopo: os da clínica e os seus têm as mesmas rotas. */
function baseDosModelos(escopo: EscopoDoModelo) {
  return `${CLINICA}/${escopo === 'CLINICA' ? 'planos-modelo' : 'meus-planos-modelo'}`
}

function doModelo(escopo: EscopoDoModelo, id: string, acao = '') {
  return `${baseDosModelos(escopo)}/${encodeURIComponent(id)}${acao ? `/${acao}` : ''}`
}

/** Os modelos em ordem, com os passos, e os limites (100 da clínica, 30 por profissional). */
export function listarModelosDePlano(
  escopo: EscopoDoModelo,
  filtro: { arquivados?: boolean } = {},
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ListaDeModelosDePlano>>(
      comQuery(baseDosModelos(escopo), {
        parceiroId: params?.parceiroId,
        arquivados: filtro.arquivados ? 'true' : null,
      }),
    ),
  )
}

/** Um modelo (para reler depois do 409 `PLANO_MODELO_ALTERADO`). */
export function obterModeloDePlano(escopo: EscopoDoModelo, id: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ModeloDePlano>>(
      comQuery(doModelo(escopo, id), { parceiroId: params?.parceiroId }),
    ),
  )
}

/** Uma chave por clique em "Salvar" (`Idempotency-Key`): repetir o mesmo não cria dois. */
export function criarModeloDePlano(
  escopo: EscopoDoModelo,
  corpo: NovoModeloDePlano,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ModeloDePlano>>(
      comQuery(baseDosModelos(escopo), { parceiroId: params?.parceiroId }),
      comIdempotencia(chave, post(corpo)),
    ),
  )
}

/** Com a `versao` que a tela tem; `passos` é a lista inteira. Divergiu: 409 `PLANO_MODELO_ALTERADO`. */
export function editarModeloDePlano(
  escopo: EscopoDoModelo,
  id: string,
  corpo: EdicaoDeModeloDePlano,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ModeloDePlano>>(
      comQuery(doModelo(escopo, id), { parceiroId: params?.parceiroId }),
      { method: 'PATCH', body: JSON.stringify(corpo) },
    ),
  )
}

/**
 * Copia um modelo para o escopo `destino`: `CLINICA` copia para a clínica (um da clínica ou um
 * pessoal seu); `PESSOAL` copia para os seus ("copiar para os meus"). Sem nome, a API dá o mesmo
 * nome (outro escopo) ou o nome com "(cópia)".
 */
export function duplicarModeloDePlano(
  destino: EscopoDoModelo,
  id: string,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ModeloDePlano>>(
      comQuery(doModelo(destino, id, 'duplicar'), { parceiroId: params?.parceiroId }),
      comIdempotencia(chave, post({})),
    ),
  )
}

/** Sai da escolha; os planos criados com ele seguem. Já arquivado: 200 sem efeito. */
export function arquivarModeloDePlano(escopo: EscopoDoModelo, id: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ModeloDePlano>>(
      comQuery(doModelo(escopo, id, 'arquivar'), { parceiroId: params?.parceiroId }),
      post(),
    ),
  )
}

/** Volta para o fim da lista. Já ativo: 200 sem efeito. */
export function desarquivarModeloDePlano(
  escopo: EscopoDoModelo,
  id: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ModeloDePlano>>(
      comQuery(doModelo(escopo, id, 'desarquivar'), { parceiroId: params?.parceiroId }),
      post(),
    ),
  )
}

/** A ordem nova de todos os modelos ativos do escopo (a lista inteira). */
export function ordenarModelosDePlano(
  escopo: EscopoDoModelo,
  ids: string[],
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ListaDeModelosDePlano>>(
      comQuery(`${baseDosModelos(escopo)}/ordem`, { parceiroId: params?.parceiroId }),
      { method: 'PUT', body: JSON.stringify({ ids }) },
    ),
  )
}
