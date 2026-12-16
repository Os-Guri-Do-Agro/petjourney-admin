/**
 * A triagem da chegada pela API (guia `dezembro/guias/triagem.md`; cards PJ-D9JIC4, PJ-3KJADS e
 * PJ-0S45CJ). Só no módulo Clínica, sob `/parceiro/portal/clinica`.
 *
 * - **Na chegada:** a recepção escreve uma queixa curta (até 200) e liga o sinal de atenção, que só
 *   sobe. Vão no corpo da chegada (`triagem`), e o desfazer da chegada leva os dois junto.
 * - **Antes da chegada** (o responsável ligou avisando), o registro grava o sinal; a equipe é chamada
 *   quando o animal chega, mesmo na chegada simples.
 * - **Chamar de novo:** `chamarDeNovo` com a `versao` lida, no máximo a cada 10 minutos por chegada
 *   (a triagem traz `proximaChamadaEm`; antes disso, 429 `TRIAGEM_CHAMADA_RECENTE`).
 *
 * Toda escrita leva `Idempotency-Key`: o clique duplo não grava duas vezes. O erro decide a tela
 * pelo `codigo` (`lerErroDaTriagem`); a `message` da API já vem no idioma.
 */
import { apiFetch, ApiError } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  ChegadaDto,
  MutacaoDaAgendaDto,
  RegistroDaTriagemDto,
  TriagemDto,
  TriagemNaChegadaDto,
} from '../contrato/openapi'
import { comIdempotencia } from '../idempotencia'

export type Triagem = TriagemDto
export type CorDaTriagem = NonNullable<TriagemDto['cor']>
export type RegistroDaTriagem = RegistroDaTriagemDto
export type TriagemNaChegada = TriagemNaChegadaDto

type ParceiroQuery = { parceiroId?: string | null }

/** A queixa: de 1 a 200 caracteres, contados como a API conta (code points, depois de aparar). */
export const QUEIXA_MAX = 200

/** "Chamar de novo" no máximo uma vez a cada 10 minutos por chegada (o servidor manda a hora). */
export const INTERVALO_ENTRE_CHAMADAS_MIN = 10

const CLINICA = '/parceiro/portal/clinica'

function comQuery(caminho: string, params?: ParceiroQuery) {
  return params?.parceiroId
    ? `${caminho}?parceiroId=${encodeURIComponent(params.parceiroId)}`
    : caminho
}

function doAgendamento(id: string, resto = '') {
  return `${CLINICA}/agendamentos/${encodeURIComponent(id)}${resto}`
}

async function dados<T>(promise: Promise<ApiEnvelope<T>>) {
  return (await promise).data
}

/* ------------------------------------------------------------------------------- leitura */

/** A triagem corrente do agendamento (a perna principal). Sem triagem: `existe: false`, `versao: 0`. */
export function lerTriagem(agendamentoId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Triagem>>(comQuery(doAgendamento(agendamentoId, '/triagem'), params)),
  )
}

/* -------------------------------------------------------------------------------- escrita */

/**
 * A recepção registra a queixa e o sinal (antes de o atendimento começar). Sem `versao`, só cria
 * (já existindo, 409 `TRIAGEM_ALTERADA`); para mudar ou chamar de novo, a `versao` que a tela leu.
 */
export function registrarTriagem(
  agendamentoId: string,
  registro: RegistroDaTriagem,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<Triagem>>(
      comQuery(doAgendamento(agendamentoId, '/triagem/registro'), params),
      comIdempotencia(chave, { method: 'PUT', body: JSON.stringify(registro) }),
    ),
  )
}

/**
 * A chegada com a triagem, numa transação só (a mesma resposta da chegada de sempre, com o
 * `desfazerToken`: o desfazer leva a triagem junto). Sem `triagem`, é a chegada simples.
 */
export function chegarComTriagem(
  agendamentoId: string,
  versao: number,
  triagem: TriagemNaChegada | null,
  chave: string,
  params?: ParceiroQuery,
) {
  const corpo: ChegadaDto = triagem ? { versao, triagem } : { versao }
  return dados(
    apiFetch<ApiEnvelope<MutacaoDaAgendaDto>>(
      comQuery(doAgendamento(agendamentoId, '/chegada'), params),
      comIdempotencia(chave, { method: 'POST', body: JSON.stringify(corpo) }),
    ),
  )
}

/* ------------------------------------------------------------------------------- regras */

/** O tamanho da queixa como a API conta: em code points, depois de aparar. */
export function tamanhoDaQueixa(texto: string) {
  return [...texto.trim()].length
}

/** A queixa cabe (vazia vale: a queixa é opcional). */
export function queixaCabe(texto: string) {
  return tamanhoDaQueixa(texto) <= QUEIXA_MAX
}

/**
 * O que a chegada leva da triagem, a partir do que a recepção escreveu antes de marcar: a queixa
 * que mudou (vazia não apaga: a API só grava de 1 a 200) e o sinal que ainda não estava ligado.
 * Nada mudou: `null`, e a chegada vai simples (o sinal de antes chama a equipe do mesmo jeito).
 */
export function triagemParaAChegada(
  rascunho: { queixa: string; sinal: boolean },
  atual: Pick<Triagem, 'queixa' | 'sinalDeAtencao'> | null,
): TriagemNaChegada | null {
  const corpo: TriagemNaChegada = {}
  const queixa = rascunho.queixa.trim()
  if (queixa && queixa !== (atual?.queixa ?? '')) corpo.queixa = queixa
  if (rascunho.sinal && !atual?.sinalDeAtencao) corpo.sinalDeAtencao = true
  return Object.keys(corpo).length ? corpo : null
}

/**
 * O registro a partir do que a recepção mudou: a queixa nova e o sinal que sobe. Com a triagem já
 * gravada vai a `versao`; sem ela, nada (só cria). `null` quando não há o que gravar (a API recusaria
 * com 400 `TRIAGEM_SEM_QUEIXA_NEM_COR`).
 */
export function registroDoRascunho(
  rascunho: { queixa: string; sinal: boolean },
  atual: Pick<Triagem, 'existe' | 'versao' | 'queixa' | 'sinalDeAtencao'> | null,
): RegistroDaTriagem | null {
  const doCorpo = triagemParaAChegada(rascunho, atual)
  if (!doCorpo) return null
  const registro: RegistroDaTriagem = {}
  if (doCorpo.queixa) registro.queixa = doCorpo.queixa
  if (doCorpo.sinalDeAtencao) registro.sinalDeAtencao = true
  if (atual?.existe) registro.versao = atual.versao
  return registro
}

/** Chamar de novo só com o sinal ligado e depois de `proximaChamadaEm` (o relógio da tela). */
export function podeChamarDeNovo(
  triagem: Pick<Triagem, 'sinalDeAtencao' | 'proximaChamadaEm'> | null,
  agora: number,
) {
  if (!triagem?.sinalDeAtencao) return false
  if (!triagem.proximaChamadaEm) return true
  return Date.parse(triagem.proximaChamadaEm) <= agora
}

/** As situações em que a recepção ainda registra a queixa e o sinal (o atendimento não começou). */
export function triagemAberta(status: string | null | undefined) {
  return status === 'AGENDADO' || status === 'CONFIRMADO' || status === 'AGUARDANDO'
}

/* -------------------------------------------------------------------------------- erros */

export type ErroDaTriagem = {
  codigo: string
  mensagem: string
  status: number
  reason: string | null
  /** `TRIAGEM_ALTERADA`: a versão de agora. */
  versaoAtual: number | null
  /** `TRIAGEM_CHAMADA_RECENTE`: quando a recepção pode chamar de novo. */
  proximaChamadaEm: string | null
  /** 429: quantos segundos esperar. */
  tenteDeNovoEmSegundos: number | null
}

/** O erro de uma rota da triagem, pelo `codigo` (a tela decide por ele, nunca pela mensagem). */
export function lerErroDaTriagem(err: unknown, generico: string): ErroDaTriagem {
  if (!(err instanceof ApiError)) {
    return {
      codigo: '',
      mensagem: err instanceof Error && err.message ? err.message : generico,
      status: 0,
      reason: null,
      versaoAtual: null,
      proximaChamadaEm: null,
      tenteDeNovoEmSegundos: null,
    }
  }
  const d = err.detalhes
  const numero = (valor: unknown) => (typeof valor === 'number' ? valor : null)
  return {
    codigo: err.codigo ?? '',
    mensagem: err.message || generico,
    status: err.statusCode,
    reason: err.reason ?? (typeof d.reason === 'string' ? d.reason : null),
    versaoAtual: numero(d.versaoAtual),
    proximaChamadaEm: typeof d.proximaChamadaEm === 'string' ? d.proximaChamadaEm : null,
    tenteDeNovoEmSegundos: numero(d.tenteDeNovoEmSegundos),
  }
}
