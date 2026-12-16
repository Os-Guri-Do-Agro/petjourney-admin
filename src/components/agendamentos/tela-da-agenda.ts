/**
 * A agenda do dia numa resposta (`telas/agenda`, PJ-WJZDAI, guia `bff-telas.md` seção 2): o que a
 * tela decide com a resposta e com os erros dela, sem o componente.
 */
import { ApiError } from '@/service/api'
import type { ContaResumo } from '@/service/parceiro/financeiro-integracoes-service'
import type { TelaDaAgenda } from '@/service/parceiro/telas-service'

/** Quanto esperar quando o 429 não diz o tempo. */
export const ESPERA_PADRAO_DA_TAXA_MS = 60_000

/**
 * As contas que vieram na tela, por atendimento, e se a tela precisa pedi-las em lote (como antes):
 * com `contas.ok: false`. Sem `caixa.operar` a parte nem vem (`semPermissao: ["contas"]`): nada a
 * mostrar e nada a pedir.
 */
export function contasDaTelaDaAgenda(tela: Pick<TelaDaAgenda, 'contas'>): {
  contas: Record<string, ContaResumo | null>
  emLote: boolean
} {
  if (tela.contas?.ok && tela.contas.dados) {
    return {
      contas: Object.fromEntries(
        tela.contas.dados.atendimentos.map((linha) => [linha.origemId, linha.conta ?? null]),
      ),
      emLote: false,
    }
  }
  return { contas: {}, emLote: Boolean(tela.contas) }
}

/** A rota nova faltou de vez (a API não tem, 404, ou caiu, 5xx): o dia vem pelas rotas de sempre. */
export function telaDaAgendaFaltou(err: unknown) {
  return err instanceof ApiError && (err.statusCode === 404 || err.statusCode >= 500)
}

/** 429 `TELA_TAXA_EXCEDIDA`: a pessoa abriu a agenda mais de 600 vezes na hora. */
export function taxaDaTelaExcedida(err: unknown): err is ApiError {
  return err instanceof ApiError && err.codigo === 'TELA_TAXA_EXCEDIDA'
}

/** Quanto esperar antes de pedir a tela de novo: o `tenteDeNovoEmSegundos` do 429. */
export function esperaDaTaxa(err: ApiError) {
  const segundos = Number(err.detalhes.tenteDeNovoEmSegundos)
  return Number.isFinite(segundos) && segundos > 0 ? segundos * 1000 : ESPERA_PADRAO_DA_TAXA_MS
}
