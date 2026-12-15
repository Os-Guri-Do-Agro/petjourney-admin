/**
 * A LGPD da clínica (guia `lgpd-da-clinica.md`): o relatório de consentimentos e o pedido de dados
 * do titular (art. 18). Base `/parceiro/portal/lgpd`, com `?parceiroId=`; tudo pede `lgpd.gerir`
 * (o dono e o gestor). A recepção e o veterinário recebem 403 `SEM_PERMISSAO`.
 *
 * O CSV (`consentimentos.csv`) e o ZIP (`pacote`) vêm crus, sem o envelope; só os erros vêm em
 * JSON. Os dois são baixados com o token (`apiFetchArquivo`): não existe URL pública do pacote, de
 * propósito.
 */
import { apiFetch, apiFetchArquivo } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type { operations, PedidoDoTitularDto } from '../contrato/openapi'

type ParceiroQuery = { parceiroId?: string | null }

type QueryDosConsentimentos = NonNullable<
  operations['LgpdParceiroController_listarConsentimentos']['parameters']['query']
>

export type TipoDeConsentimento = NonNullable<QueryDosConsentimentos['tipo']>
export type EstadoDoConsentimento = NonNullable<QueryDosConsentimentos['estado']>

export const TIPOS_DE_CONSENTIMENTO: readonly TipoDeConsentimento[] = [
  'VINCULO_COM_O_APP',
  'LEITURA_DO_APP',
  'TERMO_CLINICO',
  'GRAVACAO_DA_CONSULTA',
  'AUTORIZACAO_DO_HOTEL',
  'TERMO_DO_HOTEL',
]

export const ESTADOS_DE_CONSENTIMENTO: readonly EstadoDoConsentimento[] = [
  'VIGENTE',
  'REVOGADO',
  'ENCERRADO',
]

/**
 * Uma linha do relatório. Escrita aqui, e não tirada do contrato: no Swagger, o `ConsentimentoDto`
 * da LGPD tem o mesmo nome do consentimento de leitura do app (o do vínculo), e o gerador ficou só
 * com o segundo. Os campos são os de `src/lgpd-clinica/dto/lgpd.dto.ts` da API (lacuna anotada).
 */
export type LinhaDeConsentimento = {
  /** Chave estável da linha (prefixo da fonte + id). */
  id: string
  tipo: TipoDeConsentimento
  /** O detalhe do tipo: o campo lido do app, o tipo do termo, a autorização do hotel. */
  item: string | null
  /** Null: consentimento de antes do responsável atual. */
  clienteId: string | null
  /** "Anonimizado" depois da exclusão; null no responsável anterior. */
  clienteNome: string | null
  /** O consentimento é de antes do responsável atual (o animal mudou de dono). */
  responsavelAnterior: boolean
  pacienteId: string | null
  /** Null para o cliente anonimizado. */
  pacienteNome: string | null
  /** Instante no fuso da clínica. */
  data: string
  canal: 'APP' | 'EMAIL' | 'CODIGO' | 'LINK' | 'QR' | 'BALCAO' | (string & {})
  /** O hash do termo clínico, a referência do termo do hotel; null no que vem do app. */
  versao: string | null
  /** `false`: a pessoa recusou ou negou. */
  concedido: boolean
  estado: EstadoDoConsentimento
  encerradoEm: string | null
  encerradoPor: 'RESPONSAVEL' | 'CLINICA' | 'SISTEMA' | (string & {}) | null
  /** Quem assinou o termo ou autorizou a gravação (nunca do cliente anonimizado). */
  quem: string | null
}

export type PaginaDeConsentimentos = {
  itens: LinhaDeConsentimento[]
  proximoCursor: string | null
  /** O período que a API usou (`AAAA-MM-DD`): sem filtro, os últimos 90 dias. */
  de: string
  ate: string
}

export type FiltroDosConsentimentos = {
  tipo?: TipoDeConsentimento | null
  estado?: EstadoDoConsentimento | null
  /** `AAAA-MM-DD`, no dia da clínica. */
  de?: string | null
  ate?: string | null
  clienteId?: string | null
}

/** O período mais longo que a API aceita, e o que ela usa sem filtro. */
export const PERIODO_MAXIMO_EM_DIAS = 366
export const PERIODO_PADRAO_EM_DIAS = 90
/** O teto de linhas do CSV (acima: 422 `LGPD_RELATORIO_GRANDE_DEMAIS`). */
export const LINHAS_MAXIMAS_DO_CSV = 10_000

const BASE = '/parceiro/portal/lgpd'

export function comQuery(
  caminho: string,
  query: Record<string, string | number | null | undefined>,
) {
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

function filtrosNaQuery(filtro: FiltroDosConsentimentos) {
  return {
    tipo: filtro.tipo,
    estado: filtro.estado,
    de: filtro.de,
    ate: filtro.ate,
    clienteId: filtro.clienteId,
  }
}

/** `GET consentimentos`: do mais novo, com cursor (até 100 por página). */
export function listarConsentimentos(
  filtro: FiltroDosConsentimentos & { cursor?: string | null; limit?: number },
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PaginaDeConsentimentos>>(
      comQuery(`${BASE}/consentimentos`, {
        parceiroId: params?.parceiroId,
        ...filtrosNaQuery(filtro),
        cursor: filtro.cursor,
        limit: filtro.limit,
      }),
    ),
  )
}

/** `GET consentimentos.csv`: o mesmo filtro, sem cursor (separador `;`, BOM UTF-8). */
export function baixarCsvDosConsentimentos(
  filtro: FiltroDosConsentimentos,
  params?: ParceiroQuery,
) {
  return apiFetchArquivo(
    comQuery(`${BASE}/consentimentos.csv`, {
      parceiroId: params?.parceiroId,
      ...filtrosNaQuery(filtro),
    }),
  )
}

/** O nome do arquivo salvo: o da API (`consentimentos.csv`) com o período. */
export function nomeDoCsv(periodo: { de: string; ate: string }) {
  return `consentimentos_${periodo.de}_${periodo.ate}.csv`
}

/* ------------------------------------------------------------------- pedidos do titular */

export type PedidoDoTitular = PedidoDoTitularDto
export type StatusDoPedidoDoTitular = PedidoDoTitularDto['status']
export type CanalDoPedidoDoTitular = PedidoDoTitularDto['canalDoPedido']
export type CanalDaEntrega = NonNullable<PedidoDoTitularDto['canalDaEntrega']>
export type SituacaoDosPedidos = 'ABERTOS' | 'ENCERRADOS'

export const CANAIS_DO_PEDIDO: readonly CanalDoPedidoDoTitular[] = [
  'PRESENCIAL',
  'EMAIL',
  'TELEFONE',
  'WHATSAPP',
  'CORRESPONDENCIA',
  'OUTRO',
]

export const CANAIS_DA_ENTREGA: readonly CanalDaEntrega[] = ['EM_MAOS', 'EMAIL', 'OUTRO']

/** O motivo do pedido: 3 a 500 caracteres. */
export const MOTIVO_DO_PEDIDO_MIN = 3
export const MOTIVO_DO_PEDIDO_MAX = 500
/** O motivo da recusa: 20 a 1000 caracteres. */
export const MOTIVO_DA_RECUSA_MIN = 20
export const MOTIVO_DA_RECUSA_MAX = 1000
/** O prazo legal: 15 dias corridos do pedido (LGPD, art. 19). */
export const DIAS_DO_PRAZO = 15
/** O aviso à equipe: 3 dias antes do vencimento. */
export const DIAS_DO_AVISO = 3
/** A tela relê o pedido que está gerando nesse ritmo. */
export const RELER_GERACAO_MS = 3000

const PEDIDOS = `${BASE}/pedidos-do-titular`
const doPedido = (id: string, resto = '') => `${PEDIDOS}/${encodeURIComponent(id)}${resto}`

function post(corpo?: unknown): RequestInit {
  return corpo === undefined ? { method: 'POST' } : { method: 'POST', body: JSON.stringify(corpo) }
}

export function listarPedidosDoTitular(
  filtro: {
    situacao: SituacaoDosPedidos
    clienteId?: string | null
    cursor?: string | null
    limit?: number
  },
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<{ itens: PedidoDoTitular[]; proximoCursor: string | null }>>(
      comQuery(PEDIDOS, {
        parceiroId: params?.parceiroId,
        situacao: filtro.situacao,
        clienteId: filtro.clienteId,
        cursor: filtro.cursor,
        limit: filtro.limit ?? 30,
      }),
    ),
  )
}

export function lerPedidoDoTitular(id: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<PedidoDoTitular>>(
      comQuery(doPedido(id), { parceiroId: params?.parceiroId }),
    ),
  )
}

/**
 * Registra o pedido (201). Já havia um aberto do mesmo cliente: a API devolve o mesmo, com
 * `jaExistia`, e a tela abre esse em vez de mostrar erro.
 */
export function registrarPedidoDoTitular(
  corpo: {
    clienteId: string
    canal: CanalDoPedidoDoTitular
    motivo: string
    identidadeConferida: boolean
  },
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<{ pedido: PedidoDoTitular; jaExistia: boolean }>>(
      comQuery(PEDIDOS, { parceiroId: params?.parceiroId }),
      post(corpo),
    ),
  )
}

/** 202: o pedido vai a `GERANDO`; a tela relê a cada 3 s até sair dele. */
export function gerarPacoteDoTitular(id: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<PedidoDoTitular>>(
      comQuery(doPedido(id, '/gerar'), { parceiroId: params?.parceiroId }),
      post(),
    ),
  )
}

/**
 * O ZIP, com o token. Cada download inteiro conta uma baixada (até 5); o que cai no meio volta.
 * Os cabeçalhos `X-Baixadas` não chegam ao navegador (a API não os expõe no CORS): depois de
 * baixar, a tela relê o pedido para mostrar a conta.
 */
export function baixarPacoteDoTitular(id: string, params?: ParceiroQuery) {
  return apiFetchArquivo(comQuery(doPedido(id, '/pacote'), { parceiroId: params?.parceiroId }))
}

/** O nome do arquivo salvo: o mesmo que a API dá ao ZIP. */
export function nomeDoPacote(id: string) {
  return `dados-do-titular-${id.slice(-8).toLowerCase()}.zip`
}

export function entregarPacoteDoTitular(id: string, canal: CanalDaEntrega, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<PedidoDoTitular>>(
      comQuery(doPedido(id, '/entregar'), { parceiroId: params?.parceiroId }),
      post({ canal }),
    ),
  )
}

export function recusarPedidoDoTitular(id: string, motivo: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<PedidoDoTitular>>(
      comQuery(doPedido(id, '/recusar'), { parceiroId: params?.parceiroId }),
      post({ motivo }),
    ),
  )
}

/** O pedido ainda pede ação (os encerrados não têm botão). */
export function pedidoEmAberto(status: StatusDoPedidoDoTitular) {
  return status === 'ABERTO' || status === 'GERANDO' || status === 'PRONTO'
}

/** Salva um arquivo baixado com o token (CSV, ZIP) com o nome dado, sem sair da tela. */
export function salvarArquivo(arquivo: Blob, nome: string) {
  const url = URL.createObjectURL(arquivo)
  const link = document.createElement('a')
  link.href = url
  link.download = nome
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
