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
  ItemVinculadoDto,
  PrecosDasIntegracoesDto,
  TipoComPrecoDto,
  VacinaComPrecoDto,
} from '../contrato/openapi'
import {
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
