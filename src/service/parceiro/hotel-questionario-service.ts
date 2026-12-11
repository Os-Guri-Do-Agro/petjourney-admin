/**
 * O questionário da casa antes do pedido de hospedagem (spec B2, Nevo PJ-ATB8EB): a casa monta as
 * perguntas em "A casa › Questionário" e o responsável responde ao pedir, pelo app ou pelo link.
 *
 * - `GET /parceiro/portal/hotel/questionario` (`hotel.ler`): as perguntas, ativas e inativas, na
 *   ordem.
 * - `PUT` a lista inteira na ordem (quem edita a casa, como a política). Sem `id` é pergunta nova;
 *   a que some da lista é apagada. Até 20 ativas (`QUESTIONARIO_GRANDE_DEMAIS`); campo fora da
 *   regra: `QUESTIONARIO_INVALIDO` com `detalhes: { indice, campo }[]`.
 * - Mudar ou apagar a pergunta não mexe no que já foi respondido (a resposta guarda uma cópia).
 *
 * Enquanto a API não tem a rota, ela responde 404 (`semRotaAinda`): a aba some na produção.
 * Os tipos são daqui porque o contrato gerado ainda não os tem.
 */
import { ApiError, apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type { DetalheDoPedidoDoHotelDto } from '../contrato/openapi'
import type { AceiteDosTermos } from './hotel-termos-service'

export type TipoDePergunta = 'SIM_NAO' | 'NUMERO' | 'TEXTO'
export const TIPOS_DE_PERGUNTA: readonly TipoDePergunta[] = ['SIM_NAO', 'NUMERO', 'TEXTO']

export type PerguntaDaCasa = {
  id: string
  /** 3 a 200 caracteres. */
  texto: string
  tipo: TipoDePergunta
  obrigatoria: boolean
  /** Até 200: a dica sob a pergunta. */
  ajuda: string | null
  /** Só no número, até 20 ("kg", "vezes ao dia"). */
  unidade: string | null
  minimo: number | null
  maximo: number | null
  ativa: boolean
}

export type QuestionarioDaCasa = {
  perguntas: PerguntaDaCasa[]
  atualizadoEm: string | null
  atualizadoPorNome: string | null
}

/** A pergunta como vai no `PUT`: sem `id` é nova. */
export type PerguntaParaSalvar = Omit<PerguntaDaCasa, 'id'> & { id?: string }

/** A resposta guardada no pedido (cópia do texto da pergunta no momento da resposta). */
export type RespostaDoPedido = {
  perguntaId: string
  texto: string
  tipo: TipoDePergunta
  unidade: string | null
  /** `null`: pergunta opcional sem resposta. */
  valor: boolean | number | string | null
}

/** O pedido da casa com as respostas (B2) e o aceite dos termos (B3), quando a API mandar. */
export type PedidoComRespostas = DetalheDoPedidoDoHotelDto & {
  respostas?: RespostaDoPedido[] | null
  termos?: AceiteDosTermos | null
}

export const PERGUNTA_TEXTO_MIN = 3
export const PERGUNTA_TEXTO_MAX = 200
export const PERGUNTA_AJUDA_MAX = 200
export const PERGUNTA_UNIDADE_MAX = 20
export const PERGUNTAS_ATIVAS_MAX = 20

type ParceiroQuery = { parceiroId?: string | null }

const CAMINHO = '/parceiro/portal/hotel/questionario'

function comParceiro(caminho: string, params?: ParceiroQuery) {
  return params?.parceiroId
    ? `${caminho}?${new URLSearchParams({ parceiroId: params.parceiroId })}`
    : caminho
}

/** A API ainda não tem a rota (ou o recurso): 404. */
export function semRotaAinda(err: unknown) {
  return err instanceof ApiError && err.statusCode === 404
}

export async function lerQuestionario(params?: ParceiroQuery) {
  return (await apiFetch<ApiEnvelope<QuestionarioDaCasa>>(comParceiro(CAMINHO, params))).data
}

export async function salvarQuestionario(perguntas: PerguntaParaSalvar[], params?: ParceiroQuery) {
  return (
    await apiFetch<ApiEnvelope<QuestionarioDaCasa>>(comParceiro(CAMINHO, params), {
      method: 'PUT',
      body: JSON.stringify({ perguntas }),
    })
  ).data
}
