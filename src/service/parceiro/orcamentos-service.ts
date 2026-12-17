/**
 * O orçamento do tratamento pela API (guia `orcamento-aprovado.md`), módulo CLÍNICA, com
 * `?parceiroId=`.
 *
 * **Montar e enviar** (PJ-4DSDCA, `orcamento.emitir`: o veterinário, o gestor e o dono): o orçamento
 * nasce em RASCUNHO com os itens da tabela de preços da clínica, por fase (consulta, exames,
 * cirurgia, internação, pós). O preço segue a tabela até o envio e **congela no envio**; depois, mudar
 * é "Revisar" (versão nova, que pede aprovação nova). O PDF é o da versão enviada.
 *
 * A aba da ficha (`pacientes/:id/orcamentos`) abre também para quem opera o caixa (`caixa.operar`).
 *
 * Os erros vêm com `codigo` (`ORCAMENTO_ITEM_INDISPONIVEL` com `ordens`, `ORCAMENTO_DADOS_INVALIDOS`
 * e `PRECO_NAO_EDITAVEL` com `ordem`, `ORCAMENTO_TEXTO_NAO_IMPRIMIVEL` com `campo`): a tela decide
 * por ele e mostra a `message`, que já vem no idioma.
 */
import { ApiError, apiFetch, apiFetchArquivo } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  CriarOrcamentoDto,
  DecisaoDoOrcamentoDto,
  EditarOrcamentoDto,
  FaseDoOrcamento,
  ItemDaTabelaDoOrcamentoDto,
  ItemDoOrcamentoDto,
  ItemDoOrcamentoEntradaDto,
  KindDoItemDoOrcamento,
  OrcamentoDetalheDto,
  OrcamentoEnviadoDto,
  OrcamentoResumoDto,
  OrcamentosDoPacienteDto,
  PaginaDeOrcamentosDto,
  StatusDoOrcamento,
  TabelaDoOrcamentoDto,
} from '../contrato/openapi'
import { comIdempotencia } from '../idempotencia'

type ParceiroQuery = { parceiroId?: string | null }

const BASE = '/parceiro/portal/clinica/orcamentos'

export type OrcamentoResumo = OrcamentoResumoDto
export type OrcamentoDetalhe = OrcamentoDetalheDto
export type OrcamentoEnviado = OrcamentoEnviadoDto
export type ItemDoOrcamento = ItemDoOrcamentoDto
export type ItemDoOrcamentoEntrada = ItemDoOrcamentoEntradaDto
export type NovoOrcamento = CriarOrcamentoDto
export type EdicaoDoOrcamento = EditarOrcamentoDto
export type ItemDaTabela = ItemDaTabelaDoOrcamentoDto
export type TabelaDoOrcamento = TabelaDoOrcamentoDto
export type PaginaDeOrcamentos = PaginaDeOrcamentosDto
export type OrcamentosDoPaciente = OrcamentosDoPacienteDto
export type DecisaoDoOrcamento = DecisaoDoOrcamentoDto
export type { FaseDoOrcamento, StatusDoOrcamento }
export type KindDoItem = KindDoItemDoOrcamento
export type TipoDaTabela = ItemDaTabelaDoOrcamentoDto['tipo']

/** As fases, na ordem do tratamento (é a ordem em que a tela agrupa os itens). */
export const FASES_DO_ORCAMENTO: readonly FaseDoOrcamento[] = [
  'CONSULTA',
  'EXAMES',
  'CIRURGIA',
  'INTERNACAO',
  'POS',
  'OUTRA',
]

export const KINDS_DO_ITEM: readonly KindDoItem[] = [
  'ATENDIMENTO',
  'EXAME',
  'PROCEDIMENTO',
  'MEDICAMENTO',
  'DIARIA',
  'OUTRO',
]

/** As situações, na ordem do filtro da lista. */
export const STATUS_DO_ORCAMENTO: readonly StatusDoOrcamento[] = [
  'RASCUNHO',
  'ENVIADO',
  'APROVADO',
  'APROVADO_PARCIAL',
  'RECUSADO',
  'VENCIDO',
  'CANCELADO',
]

/** Os tetos do guia ("Criar") e da API (`regras/orcamento.ts`). */
export const LIMITES_DO_ORCAMENTO = {
  itens: 60,
  quantidade: 999,
  /** R$ 1 milhão por unidade. */
  precoUnitarioCentavos: 100_000_000,
  /** R$ 10 milhões por item e no total. */
  totalCentavos: 1_000_000_000,
  validadeMin: 1,
  validadeMax: 60,
  validadePadrao: 15,
  titulo: 120,
  observacao: 1000,
  descricao: 200,
  motivoMin: 10,
  motivoMax: 300,
} as const

/* ------------------------------------------------------------------------- o que cada situação deixa */

export type AcoesDoOrcamento = {
  editar: boolean
  enviar: boolean
  revisar: boolean
  cancelar: boolean
  pdf: boolean
}

/**
 * A tabela "Situações" do guia: o que cada situação deixa fazer. O cancelado só tem PDF se chegou a
 * ser enviado (`enviadoEm`).
 */
export function acoesDoOrcamento(
  orcamento: Pick<OrcamentoResumo, 'status' | 'enviadoEm'>,
): AcoesDoOrcamento {
  switch (orcamento.status) {
    case 'RASCUNHO':
      return { editar: true, enviar: true, revisar: false, cancelar: true, pdf: false }
    case 'ENVIADO':
    case 'VENCIDO':
      return { editar: false, enviar: false, revisar: true, cancelar: true, pdf: true }
    case 'RECUSADO':
      return { editar: false, enviar: false, revisar: true, cancelar: false, pdf: true }
    case 'APROVADO':
    case 'APROVADO_PARCIAL':
      return { editar: false, enviar: false, revisar: false, cancelar: true, pdf: true }
    case 'CANCELADO':
      return {
        editar: false,
        enviar: false,
        revisar: false,
        cancelar: false,
        pdf: Boolean(orcamento.enviadoEm),
      }
  }
}

/**
 * Depois do primeiro envio, cancelar pede o motivo (10 a 300). `publicadoEm` é o primeiro envio: o
 * `enviadoEm` volta a vazio quando a clínica revisa.
 */
export function cancelarPedeMotivo(orcamento: Pick<OrcamentoDetalhe, 'publicadoEm'>) {
  return Boolean(orcamento.publicadoEm)
}

/* ---------------------------------------------------------------------- o item vindo da tabela */

/**
 * O tipo do item no orçamento a partir da linha da tabela, que a pessoa muda na linha: o
 * procedimento, a diária e o produto (medicamento) têm o seu; a vacina também é medicamento; o
 * serviço é atendimento (a consulta). No "outro", só o ligado a um tipo de atendimento da agenda é
 * atendimento. O tipo da tabela vem antes da ligação: um procedimento ligado à agenda continua
 * procedimento.
 */
export function kindDaTabela(item: Pick<ItemDaTabela, 'tipo' | 'tipoDeAtendimentoId'>): KindDoItem {
  switch (item.tipo) {
    case 'PROCEDIMENTO':
      return 'PROCEDIMENTO'
    case 'PRODUTO':
    case 'VACINA':
      return 'MEDICAMENTO'
    case 'DIARIA_HOTEL':
      return 'DIARIA'
    case 'SERVICO':
      return 'ATENDIMENTO'
    default:
      return item.tipoDeAtendimentoId ? 'ATENDIMENTO' : 'OUTRO'
  }
}

/** A fase em que o item começa, pelo tipo (a pessoa muda na linha). */
export function faseDoKind(kind: KindDoItem): FaseDoOrcamento {
  switch (kind) {
    case 'ATENDIMENTO':
      return 'CONSULTA'
    case 'EXAME':
      return 'EXAMES'
    case 'PROCEDIMENTO':
      return 'CIRURGIA'
    case 'DIARIA':
      return 'INTERNACAO'
    case 'MEDICAMENTO':
      return 'POS'
    default:
      return 'OUTRA'
  }
}

/** O total do item, em centavos (quantidade × preço). */
export function totalDoItem(quantidade: number | null, precoUnitarioCentavos: number | null) {
  return Math.round((quantidade ?? 0) * (precoUnitarioCentavos ?? 0))
}

/** Os itens agrupados pela fase, na ordem do tratamento; fase sem item não aparece. */
export function itensPorFase<T extends { fase: FaseDoOrcamento }>(itens: readonly T[]) {
  return FASES_DO_ORCAMENTO.map((fase) => ({
    fase,
    itens: itens.filter((item) => item.fase === fase),
  })).filter((grupo) => grupo.itens.length > 0)
}

/* ---------------------------------------------------------------------------------- os erros */

export type ErroDoOrcamento = {
  codigo: string
  mensagem: string
  reason: string
  /** `ORCAMENTO_ITEM_INDISPONIVEL`: as ordens das linhas com o item da tabela desativado. */
  ordens: number[]
  /** `ORCAMENTO_DADOS_INVALIDOS` e `PRECO_NAO_EDITAVEL`: a linha com o problema. */
  ordem: number | null
  /** `ORCAMENTO_TEXTO_NAO_IMPRIMIVEL`: o campo com o texto que o PDF não imprime. */
  campo: string | null
  status: number | null
}

/** A mensagem da API (já no idioma) e o que ela aponta: a linha, as linhas ou o campo. */
export function lerErroDoOrcamento(err: unknown, generico: string): ErroDoOrcamento {
  if (!(err instanceof ApiError)) {
    return {
      codigo: '',
      mensagem: err instanceof Error && err.message ? err.message : generico,
      reason: '',
      ordens: [],
      ordem: null,
      campo: null,
      status: null,
    }
  }
  const d = err.detalhes
  const ordens = Array.isArray(d.ordens)
    ? d.ordens.filter((ordem): ordem is number => typeof ordem === 'number')
    : []
  return {
    codigo: err.codigo ?? '',
    mensagem: err.message || generico,
    reason: err.reason ?? (typeof d.reason === 'string' ? d.reason : ''),
    ordens,
    ordem: typeof d.ordem === 'number' ? d.ordem : null,
    campo: typeof d.campo === 'string' ? d.campo : null,
    status: err.statusCode,
  }
}

/* ---------------------------------------------------------------------------------- as rotas */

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

function doOrcamento(id: string, acao = '') {
  return `${BASE}/${encodeURIComponent(id)}${acao ? `/${acao}` : ''}`
}

/** A tabela de preços para montar (até 50 por nome, sem custo), com quem pode trocar o preço. */
export function tabelaDoOrcamento(
  filtro: { q?: string | null; tipo?: TipoDaTabela | null } = {},
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<TabelaDoOrcamento>>(
      comQuery(`${BASE}/tabela`, {
        parceiroId: params?.parceiroId,
        q: filtro.q?.trim(),
        tipo: filtro.tipo,
      }),
    ),
  )
}

/** A lista da clínica (50 por página). `VENCIDO` inclui o enviado que passou da validade. */
export function listarOrcamentos(
  filtro: { status?: StatusDoOrcamento | null; pacienteId?: string | null; cursor?: string | null },
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PaginaDeOrcamentos>>(
      comQuery(BASE, {
        parceiroId: params?.parceiroId,
        pacienteId: filtro.pacienteId,
        status: filtro.status,
        cursor: filtro.cursor,
      }),
    ),
  )
}

/** Os 100 mais novos do paciente (`cortado` quando há mais). Abre também com `caixa.operar`. */
export function orcamentosDoPaciente(pacienteId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<OrcamentosDoPaciente>>(
      comQuery(`/parceiro/portal/pacientes/${encodeURIComponent(pacienteId)}/orcamentos`, {
        parceiroId: params?.parceiroId,
      }),
    ),
  )
}

/** O orçamento: os itens da versão atual (ou de `versao`), as respostas do dono e a conta. */
export function obterOrcamento(id: string, versao?: number | null, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<OrcamentoDetalhe>>(
      comQuery(doOrcamento(id), { parceiroId: params?.parceiroId, versao }),
    ),
  )
}

/** Cria em RASCUNHO. Uma chave por clique em "Salvar" (`Idempotency-Key`): repetir não cria dois. */
export function criarOrcamento(corpo: NovoOrcamento, chave: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<OrcamentoDetalhe>>(
      comQuery(BASE, { parceiroId: params?.parceiroId }),
      comIdempotencia(chave, { method: 'POST', body: JSON.stringify(corpo) }),
    ),
  )
}

/** Edita o RASCUNHO: `itens` troca a lista inteira; `titulo`, `observacao` e `atendimentoId` `null` limpam. */
export function editarOrcamento(id: string, corpo: EdicaoDoOrcamento, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<OrcamentoDetalhe>>(
      comQuery(doOrcamento(id), { parceiroId: params?.parceiroId }),
      { method: 'PATCH', body: JSON.stringify(corpo) },
    ),
  )
}

/** Congela preços, validade e hash, e avisa o dono no app (`responsavelNoApp`). */
export function enviarOrcamento(id: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<OrcamentoEnviado>>(
      comQuery(doOrcamento(id, 'enviar'), { parceiroId: params?.parceiroId }),
      { method: 'POST' },
    ),
  )
}

/** Volta a RASCUNHO com a versão + 1 e os itens copiados (do enviado, vencido ou recusado). */
export function revisarOrcamento(id: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<OrcamentoDetalhe>>(
      comQuery(doOrcamento(id, 'revisar'), { parceiroId: params?.parceiroId }),
      { method: 'POST' },
    ),
  )
}

/** Cancela. Depois do primeiro envio, `motivo` (10 a 300) é obrigatório. */
export function cancelarOrcamento(id: string, motivo: string | null, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<OrcamentoDetalhe>>(
      comQuery(doOrcamento(id, 'cancelar'), { parceiroId: params?.parceiroId }),
      { method: 'POST', body: JSON.stringify(motivo ? { motivo } : {}) },
    ),
  )
}

/** O PDF da versão enviada, com o token e sem guardar nada (`no-store`). */
export function pdfDoOrcamento(id: string, params?: ParceiroQuery) {
  return apiFetchArquivo(comQuery(doOrcamento(id, 'pdf'), { parceiroId: params?.parceiroId }), {
    cache: 'no-store',
  })
}

/** O nome do arquivo, como a API dá: `orcamento-12-v2.pdf`. */
export function nomeDoPdf(orcamento: Pick<OrcamentoResumo, 'numero' | 'versao'>) {
  return `orcamento-${orcamento.numero}-v${orcamento.versao}.pdf`
}
