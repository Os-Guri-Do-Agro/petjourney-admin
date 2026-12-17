/**
 * O financeiro integrado ao atendimento, à vacina e ao hotel (dezembro de 2026, guia "financeiro
 * integrado ao atendimento, à vacina e ao hotel").
 *
 * Todas as rotas moram em `/parceiro/portal/financeiro/integracoes` e aceitam `?parceiroId=`. Valores
 * em centavos. A conta (comanda), o caixa e o pagamento continuam no serviço do núcleo
 * (`financeiro-service.ts`); aqui fica o que liga a conta ao que acontece na clínica.
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  ContaDaOrigemDto,
  ContaResumoDto,
  ContasEmLoteDto,
  FalhaDaCobrancaDto,
  ItemVinculadoDto,
  PaginaDePendenciasDto,
  PendenciaDaCobrancaDto,
  PendenciaDoRelatorioDto,
  PrecosDasIntegracoesDto,
  TipoComPrecoDto,
  VacinaComPrecoDto,
} from '../contrato/openapi'
import {
  comQuery,
  dados,
  doParceiro,
  FINANCEIRO,
  json,
  listarPrecos,
  type ItemDePreco,
  type TipoDeItem,
} from './financeiro-service'

type ParceiroQuery = { parceiroId?: string | null }

const INTEGRACOES = `${FINANCEIRO}/integracoes`

/* ------------------------------------------------------------ a conta do atendimento e da reserva */

export type ContaDaOrigem = ContaDaOrigemDto
export type ContaResumo = ContaResumoDto
export type PendenciaDaCobranca = PendenciaDaCobrancaDto
export type CodigoDaPendencia = PendenciaDaCobrancaDto['codigo']
export type FalhaDaCobranca = FalhaDaCobrancaDto

/**
 * `GET /integracoes/atendimentos/:id/conta` (caixa.operar): **só lê**. Não acerta, não abre conta
 * e não liga o financeiro da clínica. A conta viva vem primeiro em `contas`; as canceladas por
 * último. `naFila`: o atendimento mudou e a conta ainda vai ser acertada (a rodada passa a cada
 * 30 s). `falha`: o financeiro não conseguiu acertar.
 */
export function obterContaDoAtendimento(atendimentoId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ContaDaOrigem>>(
      doParceiro(`${INTEGRACOES}/atendimentos/${encodeURIComponent(atendimentoId)}/conta`, params),
    ),
  )
}

/**
 * `POST /integracoes/atendimentos/:id/conta` (sem corpo): acerta a conta na hora e devolve o mesmo
 * que o GET. É o "Ir para o caixa", o "Tentar de novo" e o "Abrir conta" (que liga o financeiro da
 * clínica). `refazer` só para `CONTA_CANCELADA` e `ANTES_DO_FINANCEIRO`. Um por clique, nunca em laço.
 */
export function acertarContaDoAtendimento(
  atendimentoId: string,
  opcoes: { refazer?: boolean } = {},
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ContaDaOrigem>>(
      comQuery(`${INTEGRACOES}/atendimentos/${encodeURIComponent(atendimentoId)}/conta`, {
        parceiroId: params?.parceiroId,
        refazer: opcoes.refazer ? true : undefined,
      }),
      { method: 'POST' },
    ),
  )
}

/**
 * `GET /integracoes/reservas/:id/conta` (caixa.operar): como a do atendimento, **só lê**. Vem também
 * `hotel` (`pagoNaReservaCentavos`, `pagoSemFormaCentavos`: o pago registrado só no hotel, sem a
 * forma, que entrou na conta como "Outro"). Reserva pendente não tem conta (`contas: []`).
 */
export function obterContaDaReserva(reservaId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ContaDaOrigem>>(
      doParceiro(`${INTEGRACOES}/reservas/${encodeURIComponent(reservaId)}/conta`, params),
    ),
  )
}

/**
 * `POST /integracoes/reservas/:id/conta` (sem corpo): acerta a conta da reserva na hora. `refazer`
 * só para `CONTA_CANCELADA`, `ANTES_DO_FINANCEIRO` e a reserva encerrada há mais de 7 dias sem
 * conta. Um por clique, nunca em laço.
 */
export function acertarContaDaReserva(
  reservaId: string,
  opcoes: { refazer?: boolean } = {},
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ContaDaOrigem>>(
      comQuery(`${INTEGRACOES}/reservas/${encodeURIComponent(reservaId)}/conta`, {
        parceiroId: params?.parceiroId,
        refazer: opcoes.refazer ? true : undefined,
      }),
      { method: 'POST' },
    ),
  )
}

/**
 * `GET /integracoes/orcamentos/:id/conta` (caixa.operar): a conta do orçamento aprovado no app (guia
 * `orcamento-aprovado.md`, "A conta do aprovado"), **só lê**, como a do atendimento. A pendência
 * `POSSIVEL_DUPLICIDADE` traz o id da outra conta do paciente com o mesmo item da tabela.
 */
export function obterContaDoOrcamento(orcamentoId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ContaDaOrigem>>(
      doParceiro(`${INTEGRACOES}/orcamentos/${encodeURIComponent(orcamentoId)}/conta`, params),
    ),
  )
}

/**
 * `POST /integracoes/orcamentos/:id/conta` (caixa.operar): acerta a conta do aprovado na hora. Na
 * clínica que ainda não usa o financeiro (`usaFinanceiro: false` no orçamento), o "Abrir conta"
 * vai com `refazer`. Um por clique, nunca em laço.
 */
export function acertarContaDoOrcamento(
  orcamentoId: string,
  opcoes: { refazer?: boolean } = {},
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ContaDaOrigem>>(
      comQuery(`${INTEGRACOES}/orcamentos/${encodeURIComponent(orcamentoId)}/conta`, {
        parceiroId: params?.parceiroId,
        refazer: opcoes.refazer ? true : undefined,
      }),
      { method: 'POST' },
    ),
  )
}

/* ------------------------------------------------------------------- a conta de uma lista */

export type ContasEmLote = ContasEmLoteDto

/** Até 50 atendimentos (e 50 reservas) por chamada. */
export const ORIGENS_POR_LOTE = 50

/** A tela relê a conta da lista no máximo a cada 60 s (1.200 leituras por hora por pessoa). */
export const RELER_CONTAS_DA_LISTA_MS = 60_000

/**
 * `GET /integracoes/contas?atendimentoIds=a,b,c&reservaIds=x,y` (caixa.operar): a conta de cada
 * linha de uma lista (a agenda do dia, o mapa do hotel) numa chamada só; **só lê**. `conta: null`
 * é "ainda sem conta".
 */
export function listarContasEmLote(
  ids: { atendimentoIds?: readonly string[]; reservaIds?: readonly string[] },
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ContasEmLote>>(
      comQuery(`${INTEGRACOES}/contas`, {
        parceiroId: params?.parceiroId,
        atendimentoIds: ids.atendimentoIds?.length ? ids.atendimentoIds.join(',') : undefined,
        reservaIds: ids.reservaIds?.length ? ids.reservaIds.join(',') : undefined,
      }),
    ),
  )
}

/* --------------------------------------------------------- o que ficou sem cobrar (relatório) */

export type PendenciaDoRelatorio = PendenciaDoRelatorioDto
export type PaginaDePendencias = PaginaDePendenciasDto
/** As abas que o portal mostra; `DUPLICIDADES` é a cobrança em dobro do orçamento (PJ-6S5B1U). */
export type TipoDePendencia = PendenciaDoRelatorioDto['tipo']
export type SituacaoDaPendencia = NonNullable<PendenciaDoRelatorioDto['situacao']>
export type FonteDaPendencia = NonNullable<PendenciaDoRelatorioDto['fonte']>

/** As cinco abas do relatório, na ordem da tela. */
export const TIPOS_DE_PENDENCIA: readonly TipoDePendencia[] = [
  'ATENDIMENTOS',
  'RESERVAS',
  'ITENS_TIRADOS',
  'DUPLICIDADES',
  'FALHAS',
]

/** Período padrão: 30 dias até hoje; no máximo 92 (a API recusa com `LONGO_DEMAIS`). */
export const DIAS_DAS_PENDENCIAS_PADRAO = 30
export const DIAS_DAS_PENDENCIAS_MAX = 92

/** Até 50 por página; a próxima vem com o `proximoCursor` até ele vir `null`. */
export const PENDENCIAS_POR_PAGINA = 50

/**
 * `GET /integracoes/pendencias` (financeiro.ler): o que a clínica esqueceu de cobrar. `ATENDIMENTOS`
 * (finalizados no período sem conta fechada), `RESERVAS` (encerradas no período sem conta
 * fechada), `ITENS_TIRADOS` (o item que entrou sozinho e alguém tirou da conta: o que, quando e
 * quem), `DUPLICIDADES` (a conta do orçamento aprovado e outra conta viva do paciente com o mesmo
 * item da tabela, pelo dia em que o item entrou na outra) e `FALHAS` (o que a fila não conseguiu
 * acertar depois de 3 tentativas; sem período).
 * Recusas: 400 `FINANCEIRO_PERIODO_INVALIDO` (`INVERTIDO`, `LONGO_DEMAIS` com `maxDias`) e
 * `CURSOR_INVALIDO` (recomece da primeira página).
 */
export function listarPendencias(
  filtro: {
    tipo: TipoDePendencia
    de?: string | null
    ate?: string | null
    cursor?: string | null
  },
  params?: ParceiroQuery,
) {
  const comPeriodo = filtro.tipo !== 'FALHAS'

  return dados(
    apiFetch<ApiEnvelope<PaginaDePendencias>>(
      comQuery(`${INTEGRACOES}/pendencias`, {
        parceiroId: params?.parceiroId,
        tipo: filtro.tipo,
        de: comPeriodo ? filtro.de : null,
        ate: comPeriodo ? filtro.ate : null,
        cursor: filtro.cursor,
        limite: PENDENCIAS_POR_PAGINA,
      }),
    ),
  )
}

/* ------------------------------------------------------- preços do atendimento e das vacinas */

export type PrecosDasIntegracoes = PrecosDasIntegracoesDto
export type TipoComPreco = TipoComPrecoDto
export type VacinaComPreco = VacinaComPrecoDto
export type ItemVinculado = ItemVinculadoDto
export type KindDeAtendimento = TipoComPrecoDto['kind']

/** O que cobra um tipo de atendimento: serviço, procedimento ou outro. */
export const TIPOS_PARA_ATENDIMENTO: readonly TipoDeItem[] = ['SERVICO', 'PROCEDIMENTO', 'OUTRO']
/** O que cobra uma vacina: só item do tipo vacina. */
export const TIPOS_PARA_VACINA: readonly TipoDeItem[] = ['VACINA']

/**
 * `GET /integracoes/precos` (precos.gerir): cada tipo de atendimento (até 200) e cada vacina ativa
 * (até 300) com o item da tabela que cobra. `semPreco`: sem item, ou item a R$ 0 com preço livre
 * (a conta nasce a R$ 0).
 */
export function obterPrecosDasIntegracoes(params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<PrecosDasIntegracoes>>(doParceiro(`${INTEGRACOES}/precos`, params)),
  )
}

/**
 * `PUT /integracoes/precos/tipos-de-atendimento/:tipoId` (precos.gerir): `itemCobravelId` liga,
 * `null` solta. Um item cobra um alvo só: 409 `PRECO_VINCULO_INVALIDO` com `reason`
 * `TIPO_DO_ITEM` (`tiposAceitos`), `ITEM_JA_VINCULADO` (`tipoDeAtendimentoId` ou `vacinaId`) ou
 * `ALVO_JA_VINCULADO` (duas telas ao mesmo tempo).
 */
export function ligarPrecoDoTipo(
  tipoId: string,
  itemCobravelId: string | null,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<TipoComPreco>>(
      doParceiro(
        `${INTEGRACOES}/precos/tipos-de-atendimento/${encodeURIComponent(tipoId)}`,
        params,
      ),
      json('PUT', { itemCobravelId }),
    ),
  )
}

/** `PUT /integracoes/precos/vacinas/:vacinaId` (precos.gerir): como o do tipo, só item VACINA. */
export function ligarPrecoDaVacina(
  vacinaId: string,
  itemCobravelId: string | null,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<VacinaComPreco>>(
      doParceiro(`${INTEGRACOES}/precos/vacinas/${encodeURIComponent(vacinaId)}`, params),
      json('PUT', { itemCobravelId }),
    ),
  )
}

/** Páginas lidas no máximo para montar um seletor (100 por página: até 2.000 itens). */
const PAGINAS_DO_SELETOR = 20

/**
 * Os itens ativos da tabela de preços dos tipos pedidos, para o seletor: uma leitura por tipo
 * (`GET /financeiro/precos?tipo=`), página a página enquanto houver mais, em ordem de nome.
 */
export async function listarItensParaLigar(tipos: readonly TipoDeItem[], params?: ParceiroQuery) {
  const porTipo = await Promise.all(
    tipos.map(async (tipo) => {
      const itens: ItemDePreco[] = []

      for (let pagina = 1; pagina <= PAGINAS_DO_SELETOR; pagina++) {
        const resposta = await listarPrecos({ tipo, pagina }, params)
        itens.push(...resposta.itens)
        if (!resposta.temMais) break
      }

      return itens
    }),
  )

  return porTipo
    .flat()
    .filter((item) => item.ativo)
    .sort((a, b) => a.nome.localeCompare(b.nome))
}
