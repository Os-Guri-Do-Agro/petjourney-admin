/**
 * O repasse por profissional (dezembro de 2026, guia "repasse, maquininhas, convênios e
 * conciliação", seção 1). Rotas em `/parceiro/portal/financeiro/repasse`, com `?parceiroId=`.
 *
 * O repasse é a **participação** do profissional sobre o que a clínica recebeu de verdade de cada
 * item. A regra que vale é a do dia em que a conta fechou, na precedência item da tabela >
 * categoria > padrão. Regra não se edita: mudar é criar outra com `substituir`.
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  CalculoDoFechamentoDto,
  CriarFechamentoDto,
  CriarRegraDeRepasseDto,
  EncerramentoDeRegraDto,
  FechamentoDto,
  LinhaDoFechamentoDto,
  LinhaDoMeuRepasseDto,
  ListaDeRegrasDto,
  MeuRepasseDto,
  PaginaDeFechamentosDto,
  PaginaDeLinhasDto,
  PagarRepasseDto,
  PreviaDoRepasseDto,
  RegraDeRepasseDto,
  RegrasDoProfissionalDto,
  ResumoDoProfissionalDto,
} from '../contrato/openapi'
import { comQuery, dados, doParceiro, FINANCEIRO, json } from './financeiro-service'

type ParceiroQuery = { parceiroId?: string | null }

const REPASSE = `${FINANCEIRO}/repasse`

export type RegraDeRepasse = RegraDeRepasseDto
export type RegrasDoProfissional = RegrasDoProfissionalDto
export type ListaDeRegras = ListaDeRegrasDto
export type NovaRegraDeRepasse = CriarRegraDeRepasseDto
export type EncerramentoDeRegra = EncerramentoDeRegraDto
export type AlvoDaRegra = RegraDeRepasseDto['alvo']
export type ModoDaRegra = RegraDeRepasseDto['modo']

/** A regra começa até 366 dias para trás ou para a frente; percentual de 0,01% a 100%. */
export const DIAS_DA_VIGENCIA_MAX = 366
export const PERCENTUAL_BP_MAX = 10_000

/**
 * `GET /repasse/regras?profissionalId&incluirEncerradas` (financeiro.ler): por profissional, a
 * padrão, as por categoria e por item vigentes hoje, as futuras e (se pedir) as encerradas.
 */
export function listarRegrasDeRepasse(
  filtro: { profissionalId?: string | null; incluirEncerradas?: boolean } = {},
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ListaDeRegras>>(
      comQuery(`${REPASSE}/regras`, {
        parceiroId: params?.parceiroId,
        profissionalId: filtro.profissionalId,
        incluirEncerradas: filtro.incluirEncerradas ? true : undefined,
      }),
    ),
  )
}

/**
 * `POST /repasse/regras` (financeiro.gerir): sem item e sem categoria, a padrão do profissional.
 * Recusas: `REPASSE_REGRA_INVALIDA` (MODO, ITEM_E_CATEGORIA, TAXA_SO_NO_PERCENTUAL,
 * CATEGORIA_NAO_E_RECEITA, VIGENCIA, JA_VIGENTE com `regraId`, VIGENCIA_SOBREPOSTA,
 * VIGENCIA_EM_PERIODO_FECHADO com `fechadoAte`, JA_ENCERRADA) e `FINANCEIRO_LIMITE`.
 */
export function criarRegraDeRepasse(corpo: NovaRegraDeRepasse, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<RegraDeRepasse>>(
      doParceiro(`${REPASSE}/regras`, params),
      json('POST', corpo),
    ),
  )
}

/**
 * `POST /repasse/regras/:id/encerrar` (financeiro.gerir): o último dia da regra (padrão hoje). A
 * regra que ainda não começou é apagada (`apagada: true`, nunca valeu para nada).
 */
export function encerrarRegraDeRepasse(
  id: string,
  vigenteAte: string | null = null,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<EncerramentoDeRegra>>(
      doParceiro(`${REPASSE}/regras/${encodeURIComponent(id)}/encerrar`, params),
      json('POST', vigenteAte ? { vigenteAte } : {}),
    ),
  )
}

/* ---------------------------------------------------------------------------- fechamentos */

export type Fechamento = FechamentoDto
export type CalculoDoFechamento = CalculoDoFechamentoDto
export type StatusDoFechamento = FechamentoDto['status']
export type LinhaDoFechamento = LinhaDoFechamentoDto
export type PaginaDeLinhas = PaginaDeLinhasDto
export type PaginaDeFechamentos = PaginaDeFechamentosDto
export type PreviaDoRepasse = PreviaDoRepasseDto
export type ResumoDoProfissional = ResumoDoProfissionalDto
export type NovoFechamento = CriarFechamentoDto
export type PagamentoDoRepasse = PagarRepasseDto
export type FormaDePagarRepasse = NonNullable<PagarRepasseDto['forma']>

export const FORMAS_DE_PAGAR_REPASSE: FormaDePagarRepasse[] = [
  'PIX',
  'TRANSFERENCIA',
  'DINHEIRO',
  'BOLETO',
  'OUTRO',
]
/** O período do fechamento vai até 92 dias; o motivo do cancelamento, de 10 a 300 letras. */
export const DIAS_DO_FECHAMENTO_MAX = 92
export const MOTIVO_DO_CANCELAMENTO_DO_REPASSE_MIN = 10
export const MOTIVO_DO_CANCELAMENTO_DO_REPASSE_MAX = 300
export const LINHAS_POR_PAGINA = 200

const FECHAMENTOS = `${REPASSE}/fechamentos`
const doFechamento = (id: string, sufixo = '') =>
  `${FECHAMENTOS}/${encodeURIComponent(id)}${sufixo}`

/** `GET /repasse/previa?profissionalId&fim&inicio` (financeiro.ler): quanto ele tem a receber se fechar agora; não grava. */
export function previaDoRepasse(
  filtro: { profissionalId: string; fim: string; inicio?: string | null },
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PreviaDoRepasse>>(
      comQuery(`${REPASSE}/previa`, {
        parceiroId: params?.parceiroId,
        profissionalId: filtro.profissionalId,
        fim: filtro.fim,
        inicio: filtro.inicio,
      }),
    ),
  )
}

/** `GET /repasse/profissionais/:id/resumo` (financeiro.ler): a pagar, em aberto, último pago e pago no ano. */
export function resumoDoProfissional(profissionalId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ResumoDoProfissional>>(
      doParceiro(`${REPASSE}/profissionais/${encodeURIComponent(profissionalId)}/resumo`, params),
    ),
  )
}

/** `GET /repasse/fechamentos?profissionalId&status&cursor` (financeiro.ler): o mais recente primeiro. */
export function listarFechamentos(
  filtro: { profissionalId?: string | null; cursor?: string | null },
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PaginaDeFechamentos>>(
      comQuery(FECHAMENTOS, {
        parceiroId: params?.parceiroId,
        profissionalId: filtro.profissionalId,
        cursor: filtro.cursor,
      }),
    ),
  )
}

/**
 * `POST /repasse/fechamentos` (financeiro.gerir): abre e calcula (ABERTO). O primeiro do profissional
 * pede `inicio`; os seguintes começam no dia seguinte ao último. Recusas:
 * `REPASSE_FECHAMENTO_EM_ABERTO` (`fechamentoId`), `REPASSE_PERIODO_SOBREPOSTO`,
 * `FINANCEIRO_PERIODO_INVALIDO` (reason; INICIO_DIFERENTE com `inicioEsperado`).
 */
export function abrirFechamento(corpo: NovoFechamento, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<CalculoDoFechamento>>(
      doParceiro(FECHAMENTOS, params),
      json('POST', corpo),
    ),
  )
}

/** `GET /repasse/fechamentos/:id` (financeiro.ler): cabeçalho e totais (sem `semRegra`). */
export function obterFechamento(id: string, params?: ParceiroQuery) {
  return dados(apiFetch<ApiEnvelope<Fechamento>>(doParceiro(doFechamento(id), params)))
}

/** `GET /repasse/fechamentos/:id/linhas?cursor&limit` (financeiro.ler): até 200 por página. */
export function linhasDoFechamento(id: string, cursor: string | null, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<PaginaDeLinhas>>(
      comQuery(doFechamento(id, '/linhas'), {
        parceiroId: params?.parceiroId,
        cursor,
        limit: LINHAS_POR_PAGINA,
      }),
    ),
  )
}

/** `POST /:id/recalcular` (financeiro.gerir): refaz o ABERTO. */
export function recalcularFechamento(id: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<CalculoDoFechamento>>(
      doParceiro(doFechamento(id, '/recalcular'), params),
      json('POST', {}),
    ),
  )
}

/**
 * `POST /:id/fechar { totalEsperadoCentavos }` (financeiro.gerir): confere e congela (FECHADO), com o
 * total que a tela mostrou. Recusas: `FINANCEIRO_ALTERADO` (`totalCentavos` novo),
 * `REPASSE_PERIODO_EM_ANDAMENTO` (fim hoje ou depois), `REPASSE_TOTAL_NEGATIVO`, `REPASSE_NAO_ABERTO`.
 */
export function fecharFechamento(
  id: string,
  totalEsperadoCentavos: number,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<Fechamento>>(
      doParceiro(doFechamento(id, '/fechar'), params),
      json('POST', { totalEsperadoCentavos }),
    ),
  )
}

/**
 * `POST /:id/pagar` (financeiro.gerir): PAGO, com a saída no livro. PIX, transferência, boleto e outro
 * saem de uma conta (padrão: a bancária padrão); dinheiro sai do caixa aberto de quem paga, só hoje.
 */
export function pagarFechamento(id: string, corpo: PagamentoDoRepasse, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Fechamento>>(
      doParceiro(doFechamento(id, '/pagar'), params),
      json('POST', corpo),
    ),
  )
}

/** `POST /:id/cancelar { motivo }` (financeiro.gerir): só o último do profissional (`REPASSE_FORA_DE_ORDEM`). */
export function cancelarFechamento(id: string, motivo: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Fechamento>>(
      doParceiro(doFechamento(id, '/cancelar'), params),
      json('POST', { motivo }),
    ),
  )
}

/* ------------------------------------------------------------ o meu repasse (seção 1b) */

export type MeuRepasse = MeuRepasseDto
export type LinhaDoMeuRepasse = LinhaDoMeuRepasseDto

/** Os períodos da tela "Meu repasse", em dias até hoje (a API aceita até 366; o padrão é 90). */
export const PERIODOS_DO_MEU_REPASSE = [30, 90, 180, 365] as const
export const PERIODO_PADRAO_DO_MEU_REPASSE = 90
export const LINHAS_DO_MEU_REPASSE_POR_PAGINA = 50

/**
 * `GET /repasse/meu?de&ate&cursor&limit` (repasse.proprio): o resumo e as linhas da **própria**
 * participação. Quem pede é quem aparece: nunca mande `profissionalId` (a API devolve 400). Login
 * sem ficha de profissional volta 200 com `motivo: SEM_CADASTRO_DE_PROFISSIONAL` e o resto vazio.
 */
export function meuRepasse(
  filtro: { de: string; ate: string; cursor?: string | null },
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<MeuRepasse>>(
      comQuery(`${REPASSE}/meu`, {
        parceiroId: params?.parceiroId,
        de: filtro.de,
        ate: filtro.ate,
        cursor: filtro.cursor,
        limit: LINHAS_DO_MEU_REPASSE_POR_PAGINA,
      }),
    ),
  )
}
