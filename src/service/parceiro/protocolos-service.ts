/**
 * Os kits de prescrição pela API (guia `protocolos-terapeuticos.md`), módulo CLÍNICA, com
 * `?parceiroId=`.
 *
 * **Biblioteca** (PJ-4F5HPF, guia 3.1 a 3.3): a "receita de sempre" de um caso (remédios com via, de
 * quantas em quantas horas e por quantos dias, exames e a orientação ao responsável). Os da clínica
 * (`protocolos`, `catalogo.gerir`: o dono e o gestor) e os pessoais (`meus-protocolos`,
 * `prontuario.escrever` com CRMV), com as mesmas 8 rotas: lista (`?arquivados=true`), ler, criar,
 * editar com a versão (409 `PROTOCOLO_ALTERADO`), duplicar, arquivar, desarquivar e a ordem. O
 * pessoal é só de quem o criou: a API nunca o mostra a outra pessoa.
 *
 * O item de remédio **nunca leva dose**: só o ponto da faixa do bulário (`INICIO`, `MEIO`, `FIM`) da
 * espécie do paciente; a conta é feita no atendimento, com o peso. Mandar `mgPorKg` ou `quantidade`
 * dá 400.
 *
 * Os erros vêm com `codigo` (`PROTOCOLO_ALTERADO`, `PROTOCOLO_NOME_EM_USO`, `PROTOCOLO_ARQUIVADO`,
 * `PROTOCOLO_LIMITE`, `PROTOCOLO_ITENS_DEMAIS`, `PROTOCOLO_INVALIDO` com `campo`...): a tela decide
 * por ele e mostra a `message`, que já vem no idioma.
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  AplicarProtocoloDto,
  AtualizarProtocoloDto,
  AvaliacaoDoItemDto,
  CriarProtocoloDto,
  ItemDoProtocoloDto,
  ItemDoProtocoloEntradaDto,
  ListaDeProtocolosDto,
  PreviaDoProtocoloDto,
  ProtocoloAplicadoDto,
  ProtocoloAplicadoNaGravacaoDto,
  ProtocoloDto,
  ProtocoloResumoDto,
  ProtocolosDisponiveisDto,
  ProtocolosDoAtendimentoDto,
} from '../contrato/openapi'
import { comIdempotencia } from '../idempotencia'

type ParceiroQuery = { parceiroId?: string | null }

const CLINICA = '/parceiro/portal/clinica'

export type Kit = ProtocoloDto
export type ResumoDoKit = ProtocoloResumoDto
export type ListaDeKits = ListaDeProtocolosDto
export type ItemDoKit = ItemDoProtocoloDto
export type TipoDoItemDoKit = ItemDoProtocoloDto['tipo']
export type ViaDoKit = NonNullable<ItemDoProtocoloEntradaDto['via']>
export type PontoDaFaixa = NonNullable<ItemDoProtocoloEntradaDto['pontoDaFaixa']>
export type EspecieDoKit = ProtocoloDto['especies'][number]

/** Da clínica (o dono e o gestor) ou pessoal (só de quem criou). */
export type EscopoDoKit = ProtocoloDto['escopo']

/*
 * O item que a tela manda. O gerador do contrato saiu com `Record<string, never>` em `medicamentoId`,
 * `frequenciaHoras`, `critico`, `exameId` e `orientacao` (o `@IsOptional` sem `@ApiProperty({ type })`
 * no DTO da API): o guia 3.3 diz o tipo de cada um, e o resto vem do contrato. Lacuna da noite de
 * 17/12 (noite-exames).
 */
type ItemDoKitEntradaPeloGuia = Omit<
  ItemDoProtocoloEntradaDto,
  'medicamentoId' | 'frequenciaHoras' | 'critico' | 'exameId' | 'orientacao'
> & {
  medicamentoId?: string
  frequenciaHoras?: number
  critico?: boolean
  exameId?: string
  orientacao?: string
}

export type ItemDoKitEntrada = ItemDoKitEntradaPeloGuia
export type NovoKit = Omit<CriarProtocoloDto, 'itens'> & { itens: ItemDoKitEntrada[] }
export type EdicaoDoKit = Omit<AtualizarProtocoloDto, 'itens'> & { itens?: ItemDoKitEntrada[] }

/** Os pontos da faixa, na ordem em que a tela os oferece. */
export const PONTOS_DA_FAIXA: readonly PontoDaFaixa[] = ['INICIO', 'MEIO', 'FIM']

/** Os tetos do guia (3.3). */
export const LIMITES_DO_KIT = {
  nome: 80,
  indicacao: 300,
  instrucoes: 300,
  orientacao: 1000,
  itens: 15,
  medicamentos: 10,
  frequenciaMin: 1,
  frequenciaMax: 720,
  duracaoMin: 1,
  duracaoMax: 3650,
  reavaliarMin: 1,
  reavaliarMax: 730,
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
function baseDosKits(escopo: EscopoDoKit) {
  return `${CLINICA}/${escopo === 'CLINICA' ? 'protocolos' : 'meus-protocolos'}`
}

function doKit(escopo: EscopoDoKit, id: string, acao = '') {
  return `${baseDosKits(escopo)}/${encodeURIComponent(id)}${acao ? `/${acao}` : ''}`
}

/** Os kits em ordem e os limites (200 ativos da clínica, 50 pessoais). */
export function listarKits(
  escopo: EscopoDoKit,
  filtro: { arquivados?: boolean } = {},
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ListaDeKits>>(
      comQuery(baseDosKits(escopo), {
        parceiroId: params?.parceiroId,
        arquivados: filtro.arquivados ? 'true' : null,
      }),
    ),
  )
}

/** Um kit com os itens (a lista traz só o resumo). */
export function obterKit(escopo: EscopoDoKit, id: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Kit>>(comQuery(doKit(escopo, id), { parceiroId: params?.parceiroId })),
  )
}

/** Uma chave por clique em "Salvar" (`Idempotency-Key`): repetir o mesmo não cria dois. */
export function criarKit(
  escopo: EscopoDoKit,
  corpo: NovoKit,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<Kit>>(
      comQuery(baseDosKits(escopo), { parceiroId: params?.parceiroId }),
      comIdempotencia(chave, post(corpo)),
    ),
  )
}

/** Com a `versao` que a tela tem; `itens` é a lista inteira. Divergiu: 409 `PROTOCOLO_ALTERADO`. */
export function editarKit(
  escopo: EscopoDoKit,
  id: string,
  corpo: EdicaoDoKit,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<Kit>>(comQuery(doKit(escopo, id), { parceiroId: params?.parceiroId }), {
      method: 'PATCH',
      body: JSON.stringify(corpo),
    }),
  )
}

/**
 * Copia um kit para o escopo `destino`: `CLINICA` copia para a clínica (um da clínica ou um pessoal
 * seu); `PESSOAL` copia para os seus ("copiar para os meus"). Sem nome, a API dá o mesmo nome (se
 * estiver livre) ou o nome com "(cópia)".
 */
export function duplicarKit(
  destino: EscopoDoKit,
  id: string,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<Kit>>(
      comQuery(doKit(destino, id, 'duplicar'), { parceiroId: params?.parceiroId }),
      comIdempotencia(chave, post({})),
    ),
  )
}

/** Sai da escolha no atendimento. Já arquivado: 200 sem efeito. */
export function arquivarKit(escopo: EscopoDoKit, id: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Kit>>(
      comQuery(doKit(escopo, id, 'arquivar'), { parceiroId: params?.parceiroId }),
      post(),
    ),
  )
}

/** Volta para o fim da lista. */
export function desarquivarKit(escopo: EscopoDoKit, id: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Kit>>(
      comQuery(doKit(escopo, id, 'desarquivar'), { parceiroId: params?.parceiroId }),
      post(),
    ),
  )
}

/** A ordem nova de todos os kits ativos do escopo (a lista inteira). */
export function ordenarKits(escopo: EscopoDoKit, ids: string[], params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ListaDeKits>>(
      comQuery(`${baseDosKits(escopo)}/ordem`, { parceiroId: params?.parceiroId }),
      { method: 'PUT', body: JSON.stringify({ ids }) },
    ),
  )
}

/* --------------------------------------------------------------- no atendimento (PJ-73729J) */

/*
 * Aplicar um kit no atendimento em rascunho (guia 3.4): o seletor traz só os kits da espécie do
 * paciente e os já aplicados; a prévia faz a conta da dose com o peso dele (o `mgReal` é o que o
 * animal recebe); o aplicar é tudo ou nada e manda a `chaveDaPrevia` e só as confirmações que a
 * prévia pediu, item a item. Os 409/422 do aplicar trazem `itens` (a avaliação de todos) e a
 * `chaveDaPrevia` de agora, que chegam no `detalhes` do `ApiError`.
 */

export type KitsDoAtendimento = ProtocolosDisponiveisDto
export type PreviaDoKit = PreviaDoProtocoloDto
export type ItemDaPrevia = AvaliacaoDoItemDto
export type ConfirmacaoDoKit = AvaliacaoDoItemDto['confirmacoes'][number]
export type AplicacaoDoKit = AplicarProtocoloDto
export type KitAplicado = ProtocoloAplicadoNaGravacaoDto
export type AplicacaoNoAtendimento = ProtocoloAplicadoDto

function noAtendimento(atendimentoId: string, resto = '') {
  return `${CLINICA}/atendimentos/${encodeURIComponent(atendimentoId)}/protocolos${resto}`
}

/** Os kits que servem a este paciente (os da clínica e os seus) e os já aplicados. */
export function kitsDoAtendimento(atendimentoId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<KitsDoAtendimento>>(
      comQuery(noAtendimento(atendimentoId, '/disponiveis'), { parceiroId: params?.parceiroId }),
    ),
  )
}

/** O kit inteiro, pela rota do atendimento (o veterinário não lê o kit pela gestão). */
export function kitNoAtendimento(atendimentoId: string, kitId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<Kit>>(
      comQuery(noAtendimento(atendimentoId, `/${encodeURIComponent(kitId)}`), {
        parceiroId: params?.parceiroId,
      }),
    ),
  )
}

/** A conta de cada item com o peso do paciente; sem peso no atendimento, mande `pesoKg`. */
export function previaDoKit(
  atendimentoId: string,
  kitId: string,
  pesoKg: number | null,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PreviaDoKit>>(
      comQuery(noAtendimento(atendimentoId, `/${encodeURIComponent(kitId)}/previa`), {
        parceiroId: params?.parceiroId,
        pesoKg: pesoKg ? String(pesoKg) : null,
      }),
    ),
  )
}

/** Uma chave por "Aplicar" (`Idempotency-Key`): o toque repetido não aplica duas vezes. */
export function aplicarKit(
  atendimentoId: string,
  kitId: string,
  corpo: AplicacaoDoKit,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<KitAplicado>>(
      comQuery(noAtendimento(atendimentoId, `/${encodeURIComponent(kitId)}/aplicar`), {
        parceiroId: params?.parceiroId,
      }),
      comIdempotencia(chave, post(corpo)),
    ),
  )
}

/** O que já foi aplicado neste atendimento, na ordem. */
export function kitsAplicados(atendimentoId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ProtocolosDoAtendimentoDto>>(
      comQuery(noAtendimento(atendimentoId), { parceiroId: params?.parceiroId }),
    ),
  )
}
