/**
 * A importação do histórico clínico (guia `importacao-historico-clinico.md`): vacinas, consultas,
 * pesos, alergias e o manifesto dos anexos de um sistema anterior, para os animais que o migrador
 * do cadastro já trouxe.
 *
 * As planilhas ficam no navegador (o portal lê, liga as colunas e manda cada célula como está); o
 * plano (achar o animal, o de-para das vacinas, o que já existe), a gravação em lotes, o relatório e
 * o desfazer são da API. Tudo pede `importacao.executar` (DONO e GESTOR) e o módulo Clínica.
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  CamposDoHistoricoDto,
  CriarImportacaoDeHistoricoDto,
  ImportacaoDeHistoricoCriadaDto,
  ImportacaoDeHistoricoDto,
  LinhaDeHistoricoEnviadaDto,
  LinhaDeHistoricoRecebidaDto,
  LinhasDeHistoricoRecebidasDto,
  MapaRespondidoDto,
  PacoteRecebidoDto,
  PaginaImportacoesDeHistoricoDto,
  PaginaVacinasDaPlanilhaDto,
  RespostaDoMapaDto,
  ResumoDoHistoricoDto,
} from '../contrato/openapi'
import { comIdempotencia } from '../idempotencia'
import type { Permissao } from './acesso-service'

export type ImportacaoDeHistorico = ImportacaoDeHistoricoDto
export type ImportacaoDeHistoricoCriada = ImportacaoDeHistoricoCriadaDto
export type NovaImportacaoDeHistorico = CriarImportacaoDeHistoricoDto
export type StatusDoHistorico = ImportacaoDeHistoricoDto['status']
export type OrigemDoHistorico = NonNullable<CriarImportacaoDeHistoricoDto['origemDetectada']>
export type OrdemDasDatas = NonNullable<CriarImportacaoDeHistoricoDto['ordemDasDatas']>
export type UnidadeDoPeso = NonNullable<CriarImportacaoDeHistoricoDto['unidadeDoPeso']>
export type CamposDoHistorico = CamposDoHistoricoDto
export type CampoDoHistorico = keyof CamposDoHistoricoDto
export type LinhaDeHistoricoEnviada = LinhaDeHistoricoEnviadaDto
export type TipoDeHistorico = LinhaDeHistoricoEnviadaDto['tipo']
export type LinhaDeHistoricoRecebida = LinhaDeHistoricoRecebidaDto
export type LinhasDeHistoricoRecebidas = LinhasDeHistoricoRecebidasDto
export type DestinoDoHistorico = LinhaDeHistoricoRecebidaDto['destino']
export type MotivoDoHistorico = LinhaDeHistoricoRecebidaDto['motivos'][number]
export type ResumoDoHistorico = ResumoDoHistoricoDto
export type ResumoPorTipoDoHistorico = ResumoDoHistoricoDto['porTipo'][number]
export type ContagemPorMotivoDoHistorico = ResumoDoHistoricoDto['foraPorMotivo'][number]
export type PaginaDeVacinasDoHistorico = PaginaVacinasDaPlanilhaDto
export type VacinaDaPlanilha = PaginaVacinasDaPlanilhaDto['itens'][number]
export type SituacaoDaVacinaDaPlanilha = VacinaDaPlanilha['situacao']
export type RespostaDeVacina = RespostaDoMapaDto
export type VacinasRespondidas = MapaRespondidoDto
export type PacoteRecebido = PacoteRecebidoDto
export type ArquivoDoPacote = PacoteRecebidoDto['arquivos'][number]
export type SituacaoDoArquivo = ArquivoDoPacote['situacao']

/** O de-para: até 50 nomes por página (as pendentes primeiro) e 200 respostas por chamada. */
export const VACINAS_POR_PAGINA = 50
export const RESPOSTAS_POR_CHAMADA = 200

/**
 * Quem confirma (e quem desfaz) precisa da permissão clínica de cada tipo que entra, a mesma da tela
 * manual: o GESTOR prepara tudo, mas vacina, consulta e anexo pedem o dono ou um veterinário.
 */
export const PERMISSAO_DO_TIPO = {
  VACINA: 'vacina.aplicar',
  CONSULTA: 'prontuario.escrever',
  ANEXO: 'prontuario.escrever',
  PESO: 'paciente.escrever',
  ALERGIA: 'paciente.escrever',
} as const satisfies Record<TipoDeHistorico, Permissao>

/** Os tipos (dos que entram ou entraram) cuja permissão esta conta não tem: sem nenhum, confirma e desfaz. */
export function tiposSemPermissao(
  tipos: readonly TipoDeHistorico[],
  temPermissao: (permissao: Permissao) => boolean,
): TipoDeHistorico[] {
  return [...new Set(tipos)].filter((tipo) => !temPermissao(PERMISSAO_DO_TIPO[tipo]))
}

/**
 * Os tetos do guia: 60.000 linhas por importação (todas as planilhas somadas, com as em branco) e,
 * por chamada, até 500 linhas e 1 MB de corpo. O lote fecha antes de 1 MB, com folga para o
 * envelope `{ "linhas": [...] }`: consulta longa manda menos linhas.
 */
export const LINHAS_POR_IMPORTACAO = 60_000
export const LINHAS_POR_CHAMADA = 500
export const BYTES_POR_CHAMADA = 1_000_000 - 4_096

/** Começada e não acabada: a tela retoma por ela ao abrir (no máximo 2 abertas por clínica). */
export const STATUS_ABERTOS: readonly StatusDoHistorico[] = [
  'RECEBENDO_LINHAS',
  'COM_DUVIDAS',
  'PRONTA',
  'PROCESSANDO',
  'PAUSADA',
  'FALHOU',
  'DESFAZENDO',
]

/** Acabou: dá para começar outra. */
export const STATUS_FINAIS: readonly StatusDoHistorico[] = ['CONCLUIDA', 'DESFEITA', 'CANCELADA']

type ParceiroQuery = { parceiroId?: string | null }

const IMPORTACOES = '/parceiro/portal/importacoes-historico'

function comQuery(
  caminho: string,
  query: Record<string, string | number | boolean | null | undefined>,
) {
  const busca = new URLSearchParams()
  for (const [chave, valor] of Object.entries(query)) {
    if (valor !== undefined && valor !== null && valor !== '') busca.set(chave, String(valor))
  }
  const texto = busca.toString()

  return texto ? `${caminho}?${texto}` : caminho
}

function daImportacao(id: string, resto = '') {
  return `${IMPORTACOES}/${encodeURIComponent(id)}${resto}`
}

async function dados<T>(promise: Promise<ApiEnvelope<T>>) {
  return (await promise).data
}

function json(metodo: string, corpo: unknown): RequestInit {
  return { method: metodo, body: JSON.stringify(corpo) }
}

export function acaoDaImportacao<T>(
  id: string,
  nome: string,
  params?: ParceiroQuery,
  corpo: unknown = {},
) {
  return dados(
    apiFetch<ApiEnvelope<T>>(
      comQuery(daImportacao(id, `/${nome}`), { parceiroId: params?.parceiroId }),
      json('POST', corpo),
    ),
  )
}

/** As do último ano, a mais nova primeiro (até 20 por página). */
export function listarImportacoesDeHistorico(
  pagina: { limite?: number; cursor?: string | null } = {},
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PaginaImportacoesDeHistoricoDto>>(
      comQuery(IMPORTACOES, {
        parceiroId: params?.parceiroId,
        limite: Math.min(pagina.limite ?? 10, 20),
        cursor: pagina.cursor,
      }),
    ),
  )
}

export function obterImportacaoDeHistorico(id: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ImportacaoDeHistorico>>(
      comQuery(daImportacao(id), { parceiroId: params?.parceiroId }),
    ),
  )
}

/**
 * Com `jaImportadoEm`, o mesmo conjunto de planilhas (pelo hash) já entrou antes: reimportar não
 * duplica, e a clínica decide. 409 `HISTORICO_ABERTAS_NO_LIMITE` com duas abertas.
 */
export function criarImportacaoDeHistorico(
  nova: NovaImportacaoDeHistorico,
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<ImportacaoDeHistoricoCriada>>(
      comQuery(IMPORTACOES, { parceiroId: params?.parceiroId }),
      comIdempotencia(chave, json('POST', nova)),
    ),
  )
}

/** Um lote (até 500 linhas e 1 MB), uma chave: se a rede cair, repete-se a mesma. */
export function enviarLinhasDoHistorico(
  id: string,
  linhas: LinhaDeHistoricoEnviada[],
  chave: string,
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<LinhasDeHistoricoRecebidas>>(
      comQuery(daImportacao(id, '/linhas'), { parceiroId: params?.parceiroId }),
      comIdempotencia(chave, json('POST', { linhas })),
    ),
  )
}

/** A prévia: por tipo, quantos entram, já existem, não entram e ficaram em dúvida, e os motivos. */
export function lerResumoDoHistorico(id: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ResumoDoHistorico>>(
      comQuery(daImportacao(id, '/resumo'), { parceiroId: params?.parceiroId }),
    ),
  )
}

/** Os nomes de vacina da planilha, as pendentes primeiro, com as sugestões do catálogo. */
export function listarVacinasDoHistorico(
  id: string,
  pagina: { limite?: number; cursor?: string | null } = {},
  params?: ParceiroQuery,
) {
  return dados(
    apiFetch<ApiEnvelope<PaginaDeVacinasDoHistorico>>(
      comQuery(daImportacao(id, '/vacinas'), {
        parceiroId: params?.parceiroId,
        limite: Math.min(pagina.limite ?? VACINAS_POR_PAGINA, VACINAS_POR_PAGINA),
        cursor: pagina.cursor,
      }),
    ),
  )
}

/**
 * O nome vai para uma vacina do catálogo (global ou da clínica, ativa) ou fica de fora (`null`); o
 * plano roda de novo. 400 `HISTORICO_VACINA_INVALIDA` (`reason`: SEM_ESCOLHA, VACINA_INATIVA,
 * NOME_DESCONHECIDO).
 */
export function responderVacinasDoHistorico(
  id: string,
  respostas: RespostaDeVacina[],
  params?: ParceiroQuery,
) {
  return acaoDaImportacao<VacinasRespondidas>(id, 'vacinas', params, { respostas })
}

/**
 * Um pacote do zip dos anexos (até 50 MB, 1.000 arquivos), com a importação em COM_DUVIDAS ou PRONTA:
 * o servidor abre só o que o manifesto cita e ainda não chegou. `restantes` acima de zero pede o
 * mesmo pacote de novo; 503 `HISTORICO_PACOTES_OCUPADO` (`tenteDeNovoEmSegundos`) e
 * `HISTORICO_ARMAZEM_INDISPONIVEL` também. 400 `HISTORICO_PACOTE_INVALIDO` (`motivo`), 409
 * `HISTORICO_ANEXOS_NO_LIMITE` (`reason`, `limite`).
 */
export function enviarPacoteDoHistorico(
  id: string,
  pacote: Blob,
  nome: string,
  params?: ParceiroQuery,
) {
  const form = new FormData()
  form.append('file', pacote, nome)

  return dados(
    apiFetch<ApiEnvelope<PacoteRecebido>>(
      comQuery(daImportacao(id, '/pacotes'), { parceiroId: params?.parceiroId }),
      { method: 'POST', body: form },
    ),
  )
}

/**
 * Grava (PROCESSANDO): 403 `SEM_PERMISSAO` (`permissao`, `tipo`) sem a permissão clínica de um tipo
 * que entra; 409 `HISTORICO_COM_DUVIDAS` (`duvidasAbertas`) com vacina ainda sem escolha.
 */
export function confirmarImportacaoDeHistorico(id: string, params?: ParceiroQuery) {
  return acaoDaImportacao<ImportacaoDeHistorico>(id, 'confirmar', params)
}

/** Antes de confirmar: nada foi gravado; as linhas e os arquivos recebidos saem do servidor. */
export function descartarImportacaoDeHistorico(id: string, params?: ParceiroQuery) {
  return acaoDaImportacao<ImportacaoDeHistorico>(id, 'descartar', params)
}
