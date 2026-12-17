/**
 * Exames com resultado estruturado pela API (guia `exames-estruturados.md`, PJ-P5V8I0).
 *
 * O veterinário pede exames no atendimento (do catálogo ou com nome livre), registra a coleta e digita
 * o resultado de cada parâmetro vendo a faixa do paciente (espécie, porte e idade). A faixa do
 * laboratório, quando digitada, vale no lugar da nossa. O rascunho substitui o anterior inteiro e
 * leva a `versao` lida (0 no primeiro): outra pessoa gravou antes, 409 `EXAME_RESULTADO_ALTERADO`.
 */
import { ApiError, apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  CanalDoContatoDoExame,
  ColetaDoPedidoDto,
  ContatoDoResultadoDto,
  CriarPedidoDeExameDto,
  FinalizarResultadoDto,
  FlagDoValor,
  GravarResultadoDto,
  GrupoExame,
  ItemDoHistoricoDto,
  PaginaDoHistoricoDto,
  ParametroDoExameDto,
  ParametrosDoExameDto,
  PedidoDeExameDto,
  LiberarResultadoDto,
  ResultadoDeExameDto,
  RetificarResultadoDto,
  SerieDeExamesDto,
  SerieDoParametroDto,
  StatusDoPedidoDeExame,
  StatusDoResultado,
  TipoDoValor,
  ValorDigitadoDto,
  ValorDoResultadoDto,
} from '../contrato/openapi'
import { comIdempotencia } from '../idempotencia'

export type Parametros = ParametrosDoExameDto
export type Parametro = ParametroDoExameDto
export type NovoPedido = CriarPedidoDeExameDto
export type Coleta = ColetaDoPedidoDto
export type Rascunho = GravarResultadoDto
export type ValorDigitado = ValorDigitadoDto
export type Resultado = ResultadoDeExameDto
export type ValorDoResultado = ValorDoResultadoDto
export type StatusDoPedido = StatusDoPedidoDeExame
export type StatusDoResultadoDoExame = StatusDoResultado
export type TipoDeValor = TipoDoValor
export type Flag = FlagDoValor
export type Grupo = GrupoExame
export type Finalizacao = FinalizarResultadoDto
export type Retificacao = RetificarResultadoDto
export type Contato = ContatoDoResultadoDto
export type CanalDoContato = CanalDoContatoDoExame
export type Liberacao = LiberarResultadoDto
export type ItemDoHistorico = ItemDoHistoricoDto
export type PaginaDoHistorico = PaginaDoHistoricoDto
export type SerieDeExames = SerieDeExamesDto
export type SerieDoParametro = SerieDoParametroDto
export type PontoDaSerie = SerieDoParametroDto['pontos'][number]

/**
 * O resumo do resultado vivo de um exame do pedido (rascunho ou final).
 *
 * O contrato gerado em 15/12 tem dois `ExameDoPedidoDto` (o do pedido de exame e o do molde do PDF
 * PEDIDO_EXAME) e o do molde venceu: lá o item do pedido só tem `exameId` e `nome`, e o
 * `ResumoDoResultadoDto` some. Os dois tipos abaixo seguem a resposta da API
 * (`src/exames-clinicos/dto/exames.dto.ts` no develop) até o contrato separar os nomes (lacuna
 * anotada para o Nicolas).
 */
export type ResumoDoResultado = {
  id: string
  status: StatusDoResultado
  versao: number
  temCritico: boolean
  contatoRegistrado: boolean
  liberado: boolean
  /** Valores fora da faixa (abaixo, acima e os críticos). */
  foraDaFaixa: number
  /** Esta versão retifica outra. */
  retificacao: boolean
}

export type ExameDoPedido = {
  id: string
  ordem: number
  exameId: string | null
  nome: string
  grupo: GrupoExame | null
  /** O resultado vivo (rascunho ou final); nulo enquanto ninguém digitou. */
  resultado: ResumoDoResultado | null
}

export type PedidoDeExame = Omit<PedidoDeExameDto, 'exames'> & { exames: ExameDoPedido[] }

/** De 1 a 20 exames por pedido (o 21º: 400 `EXAME_ITENS_DEMAIS`). */
export const EXAMES_POR_PEDIDO_MAX = 20
/** Até 60 valores por resultado (o 61º: 400 `EXAME_VALORES_DEMAIS`). */
export const VALORES_POR_RESULTADO_MAX = 60
export const INDICACAO_MAX = 1000
export const LABORATORIO_MAX = 120
export const NOME_LIVRE_MAX = 200
export const NOME_DO_PARAMETRO_MAX = 120
export const UNIDADE_MAX = 30
export const TEXTO_DO_VALOR_MAX = 120
export const OBSERVACAO_MAX = 1000
export const INTERPRETACAO_MAX = 1000
export const MOTIVO_DO_CANCELAMENTO_MIN = 5
export const MOTIVO_DO_CANCELAMENTO_MAX = 300
/** O número do valor: até 4 casas e menor que 1e9 em módulo. */
export const CASAS_MAX = 4
/** O motivo da retificação (PJ-9SZOMI): de 5 a 300. */
export const MOTIVO_DA_RETIFICACAO_MIN = 5
export const MOTIVO_DA_RETIFICACAO_MAX = 300

/** Como a clínica falou com o responsável sobre o resultado crítico (sem texto livre). */
export const CANAIS_DE_CONTATO: readonly CanalDoContatoDoExame[] = [
  'TELEFONE',
  'PRESENCIAL',
  'MENSAGEM',
]

/** A escala do guia: "negativo, +, ++, +++". O texto vai como está. */
export const VALORES_DA_ESCALA = ['negativo', '+', '++', '+++'] as const

export const TIPOS_DE_VALOR: readonly TipoDoValor[] = ['NUMERICO', 'ESCALA', 'TEXTO']

type ParceiroQuery = { parceiroId?: string | null }

function comQuery(caminho: string, query: Record<string, string | number | null | undefined>) {
  const busca = new URLSearchParams()
  for (const [chave, valor] of Object.entries(query)) {
    if (valor !== undefined && valor !== null && valor !== '') busca.set(chave, String(valor))
  }
  const texto = busca.toString()
  return texto ? `${caminho}?${texto}` : caminho
}

async function dados<T>(promise: Promise<ApiEnvelope<T>>) {
  return (await promise).data
}

function json(method: string, corpo?: unknown): RequestInit {
  return corpo === undefined ? { method } : { method, body: JSON.stringify(corpo) }
}

const CLINICA = '/parceiro/portal/clinica'
const id = encodeURIComponent

/* ---------------------------------------------------------------------------- catálogo */

/** Os parâmetros do exame com a faixa que vale para o paciente (`faixa: null` = sem referência). */
export function parametrosDoExame(exameId: string, pacienteId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Parametros>>(
      comQuery(`${CLINICA}/catalogos/exames/${id(exameId)}/parametros`, {
        pacienteId,
        parceiroId: params?.parceiroId,
      }),
    ),
  )
}

/* ------------------------------------------------------------------------------ pedidos */

export function pedidosDoAtendimento(atendimentoId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<{ itens: PedidoDeExame[] }>>(
      comQuery(`${CLINICA}/atendimentos/${id(atendimentoId)}/pedidos-de-exame`, {
        parceiroId: params?.parceiroId,
      }),
    ),
  )
}

/**
 * Pede exames no atendimento (rascunho ou finalizado), com a `Idempotency-Key`: o duplo toque recebe
 * o mesmo pedido. No rascunho, a versão do atendimento sobe: a tela relê o atendimento depois.
 */
export function pedirExames(
  atendimentoId: string,
  corpo: NovoPedido,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PedidoDeExame>>(
      comQuery(`${CLINICA}/atendimentos/${id(atendimentoId)}/pedidos-de-exame`, {
        parceiroId: params?.parceiroId,
      }),
      comIdempotencia(chave, json('POST', corpo)),
    ),
  )
}

/** A fila da clínica, do mais novo, por cursor. */
export function pedidosDaClinica(
  filtro: { status?: StatusDoPedidoDeExame | null; cursor?: string | null; limit?: number },
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<{ itens: PedidoDeExame[]; proximoCursor: string | null }>>(
      comQuery(`${CLINICA}/pedidos-de-exame`, {
        status: filtro.status,
        cursor: filtro.cursor,
        limit: filtro.limit,
        parceiroId: params?.parceiroId,
      }),
    ),
  )
}

/** Registra a coleta (o dia no fuso da clínica; sem ele, hoje). */
export function registrarColeta(pedidoId: string, corpo: Coleta, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<PedidoDeExame>>(
      comQuery(`${CLINICA}/pedidos-de-exame/${id(pedidoId)}/coleta`, {
        parceiroId: params?.parceiroId,
      }),
      json('POST', corpo),
    ),
  )
}

/** Cancela com motivo; o pedido com resultado finalizado não se cancela. */
export function cancelarPedido(pedidoId: string, motivo: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<PedidoDeExame>>(
      comQuery(`${CLINICA}/pedidos-de-exame/${id(pedidoId)}/cancelar`, {
        parceiroId: params?.parceiroId,
      }),
      json('POST', { motivo }),
    ),
  )
}

/* ---------------------------------------------------------------------------- resultado */

/** Grava o rascunho do resultado de um exame do pedido (o corpo substitui o anterior inteiro). */
export function gravarRascunho(exameDoPedidoId: string, corpo: Rascunho, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Resultado>>(
      comQuery(`${CLINICA}/exames-do-pedido/${id(exameDoPedidoId)}/resultado`, {
        parceiroId: params?.parceiroId,
      }),
      json('PUT', corpo),
    ),
  )
}

export function lerResultado(resultadoId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Resultado>>(
      comQuery(`${CLINICA}/resultados/${id(resultadoId)}`, { parceiroId: params?.parceiroId }),
    ),
  )
}

/** Um pedido, com o resumo do resultado vivo de cada exame (a tela de um resultado lê o paciente daqui). */
export function lerPedido(pedidoId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<PedidoDeExame>>(
      comQuery(`${CLINICA}/pedidos-de-exame/${id(pedidoId)}`, { parceiroId: params?.parceiroId }),
    ),
  )
}

/*
 * PJ-9SZOMI: finalizar, retificar, contato e liberar. Finalizar e retificar pedem a senha da conta
 * ou a janela de 15 minutos (401 `ASSINATURA_SENHA_EXIGIDA`) e vão com a `Idempotency-Key`: a API
 * deixa a senha fora do que guarda.
 */

/** O 401 da senha da assinatura (`ASSINATURA_SENHA_*`) pede a senha; qualquer outro 401 é queda. */
const SENHA_NAO_E_QUEDA = {
  manterSessaoEm401: (codigo: string | undefined) =>
    Boolean(codigo?.startsWith('ASSINATURA_SENHA')),
}

/** Finaliza o rascunho na versão lida: cada valor ganha a marca, congelada (não muda mais). */
export function finalizarResultado(
  resultadoId: string,
  corpo: Finalizacao,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<Resultado>>(
      comQuery(`${CLINICA}/resultados/${id(resultadoId)}/finalizar`, {
        parceiroId: params?.parceiroId,
      }),
      comIdempotencia(chave, json('POST', corpo)),
      SENHA_NAO_E_QUEDA,
    ),
  )
}

/**
 * Retifica o finalizado: ele vira RETIFICADO e a resposta é a versão nova (FINAL), que não herda a
 * liberação. A marca de crítico do antigo vai junto, mande ou não `criticoManual`.
 */
export function retificarResultado(
  resultadoId: string,
  corpo: Retificacao,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<Resultado>>(
      comQuery(`${CLINICA}/resultados/${id(resultadoId)}/retificar`, {
        parceiroId: params?.parceiroId,
      }),
      comIdempotencia(chave, json('POST', corpo)),
      SENHA_NAO_E_QUEDA,
    ),
  )
}

/** A clínica falou com o responsável (uma vez; repetido devolve como está). */
export function registrarContato(resultadoId: string, corpo: Contato, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Resultado>>(
      comQuery(`${CLINICA}/resultados/${id(resultadoId)}/contato`, {
        parceiroId: params?.parceiroId,
      }),
      json('POST', corpo),
    ),
  )
}

/** Libera ao app do responsável; o crítico sem contato dá 409 `EXAME_CRITICO_SEM_CONTATO`. */
export function liberarResultado(resultadoId: string, corpo: Liberacao, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Resultado>>(
      comQuery(`${CLINICA}/resultados/${id(resultadoId)}/liberar`, {
        parceiroId: params?.parceiroId,
      }),
      json('POST', corpo),
    ),
  )
}

/*
 * PJ-SIA2RA: o histórico e a série do paciente, na ficha. O histórico traz só os finalizados vivos
 * (o retificado sai), do mais recente, por cursor; a série, até 24 pontos (os mais recentes) por
 * parâmetro e até 60 parâmetros, com `truncado` quando havia mais pontos.
 */

const doPaciente = (pacienteId: string, resto: string) =>
  `/parceiro/portal/pacientes/${id(pacienteId)}/exames${resto}`

/** Os resultados finalizados do paciente, do mais recente. */
export function historicoDeExames(
  pacienteId: string,
  filtro: { cursor?: string | null; limit?: number } = {},
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PaginaDoHistorico>>(
      comQuery(doPaciente(pacienteId, ''), {
        cursor: filtro.cursor,
        limit: filtro.limit,
        parceiroId: params?.parceiroId,
      }),
    ),
  )
}

/** A série de cada parâmetro (do mais antigo ao mais recente); `codigos` filtra. */
export function serieDeExames(pacienteId: string, codigos: string[] = [], params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<SerieDeExames>>(
      comQuery(doPaciente(pacienteId, '/serie'), {
        parametro: codigos.join(','),
        parceiroId: params?.parceiroId,
      }),
    ),
  )
}

/* -------------------------------------------------------------------------------- erros */

/** O erro das rotas de exame, com o que cada código traz para a tela decidir. */
export type ErroDoExame = {
  codigo: string
  mensagem: string
  reason?: string
  /** `valores[2].valorNumero`, `dataDaColeta`... (EXAME_RESULTADO_INVALIDO). */
  campo?: string
  /** EXAME_RESULTADO_ALTERADO: a versão que vale agora. */
  versaoAtual?: number
  limite?: number
  parametroId?: string
  /** EXAME_CRITICO_SEM_CONTATO na cópia e no pacote LGPD: quantos e até 20 ids. */
  resultados?: number
  resultadoIds?: string[]
}

export function lerErroDoExame(err: unknown, generico: string): ErroDoExame {
  if (!(err instanceof ApiError)) {
    return { codigo: '', mensagem: err instanceof Error && err.message ? err.message : generico }
  }
  const d = err.detalhes ?? {}
  const numero = (valor: unknown) => (typeof valor === 'number' ? valor : undefined)
  const texto = (valor: unknown) => (typeof valor === 'string' ? valor : undefined)
  return {
    codigo: err.codigo ?? '',
    mensagem: err.message || generico,
    reason: err.reason ?? texto(d.reason),
    campo: texto(d.campo),
    versaoAtual: numero(d.versaoAtual),
    limite: numero(d.limite),
    parametroId: texto(d.parametroId),
    resultados: numero(d.resultados),
    resultadoIds: Array.isArray(d.resultadoIds)
      ? d.resultadoIds.filter((item): item is string => typeof item === 'string')
      : undefined,
  }
}

/**
 * O índice do valor que a API apontou (`valores[3].faixaMin` → 3) e o pedaço do campo (`faixaMin`).
 * Fora da lista de valores (as datas, por exemplo), nulo.
 */
export function campoDoValor(campo: string | undefined) {
  const achado = /^valores\[(\d+)\](?:\.(\w+))?$/.exec(campo ?? '')
  if (!achado) return null
  return { indice: Number(achado[1]), parte: achado[2] ?? null }
}

/* ------------------------------------------------------------------------- apoio da tela */

/** O exame tem resultado que ainda se digita (sem resultado ou com rascunho). */
export function resultadoAberto(exame: ExameDoPedido) {
  return !exame.resultado || exame.resultado.status === 'RASCUNHO'
}

/** O resultado crítico ainda sem o contato com o responsável: não vai ao app (PJ-9SZOMI). */
export function criticoSemContato(
  resultado: Pick<Resultado, 'status' | 'temCritico' | 'contatoRegistradoEm'>,
) {
  return resultado.status === 'FINAL' && resultado.temCritico && !resultado.contatoRegistradoEm
}

/** Pedido com algum resultado final (ou retificado): o cancelar some (409 EXAME_PEDIDO_COM_RESULTADO). */
export function pedidoTemResultadoFinal(pedido: PedidoDeExame) {
  return pedido.exames.some((exame) => exame.resultado && exame.resultado.status !== 'RASCUNHO')
}

/** AAAA-MM-DD da data local (o dia que a pessoa escolheu no calendário). */
export function diaIso(data: Date) {
  const mes = String(data.getMonth() + 1).padStart(2, '0')
  const dia = String(data.getDate()).padStart(2, '0')
  return `${data.getFullYear()}-${mes}-${dia}`
}

/** A data do calendário a partir de AAAA-MM-DD, ao meio-dia (longe da troca de fuso). */
export function dataDoDia(iso: string | null | undefined) {
  if (!iso) return null
  const [ano, mes, dia] = iso.slice(0, 10).split('-').map(Number)
  if (!ano || !mes || !dia) return null
  return new Date(ano, mes - 1, dia, 12)
}
