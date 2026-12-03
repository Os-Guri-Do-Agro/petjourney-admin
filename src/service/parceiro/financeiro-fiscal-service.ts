/**
 * A nota fiscal de serviço (NFS-e) da clínica (dezembro de 2026, guia "nota fiscal de serviço").
 * Rotas em `/parceiro/portal/financeiro/fiscal`, com `?parceiroId=`; permissão `fiscal.emitir`
 * (dono, financeiro e gestão).
 *
 * A clínica conecta a conta dela no emissor (a Focus NFe) colando o token; o certificado digital
 * fica no emissor. A alíquota vai em pontos-base (`200` = 2%). O token nunca volta da API: a tela
 * mostra só o final e a data.
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  ConfiguracaoFiscalDto,
  CredencialResumoDto,
  EmitirNotaDto,
  EmpresaTomadoraDto,
  NotaFiscalDto,
  PaginaDeNotasDto,
  PreviaDaNotaDto,
  SalvarConfiguracaoFiscalDto,
  TesteDaCredencialDto,
} from '../contrato/openapi'
import { comIdempotencia } from '../idempotencia'
import { comQuery, dados, doParceiro, FINANCEIRO, json } from './financeiro-service'

type ParceiroQuery = { parceiroId?: string | null }

const FISCAL = `${FINANCEIRO}/fiscal`

export type ConfiguracaoFiscal = ConfiguracaoFiscalDto
export type NovaConfiguracaoFiscal = SalvarConfiguracaoFiscalDto
export type CredencialFiscal = CredencialResumoDto
export type TesteDaCredencial = TesteDaCredencialDto
export type RegimeTributario = SalvarConfiguracaoFiscalDto['regime']
export type AmbienteFiscal = NonNullable<SalvarConfiguracaoFiscalDto['ambiente']>

export const REGIMES: RegimeTributario[] = [
  'MEI',
  'SIMPLES_NACIONAL',
  'LUCRO_PRESUMIDO',
  'LUCRO_REAL',
]
export const AMBIENTES_FISCAIS: AmbienteFiscal[] = ['HOMOLOGACAO', 'PRODUCAO']

/** Os três serviços da lista nacional que a clínica e o banho e tosa usam. */
export const ITENS_DA_LISTA = ['05.01', '05.02', '05.08'] as const

/** O ISS vai de 0% a 5% (em pontos-base); a série da DPS, de 1 a 49999. */
export const ALIQUOTA_ISS_MAX_BP = 500
export const SERIE_MAX = 49_999
export const RAZAO_SOCIAL_MAX = 150
export const INSCRICAO_MAX = 20
export const TEXTO_PADRAO_MAX = 500

/** O que falta para emitir, na ordem do checklist (`faltam` da API). */
export const O_QUE_FALTA = ['configuracao', 'itemListaServico', 'provedor', 'credencial'] as const

/** `GET /fiscal/configuracao`: o que está salvo (ou tudo nulo com `salva: false`), `faltam` e `avisos`. */
export function obterConfiguracaoFiscal(params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ConfiguracaoFiscal>>(doParceiro(`${FISCAL}/configuracao`, params)),
  )
}

/**
 * `PUT /fiscal/configuracao`: grava tudo de uma vez (cria na primeira vez). Recusas:
 * `FISCAL_CONFIGURACAO_INVALIDA` (CNPJ_INVALIDO, CNPJ_DIFERENTE_DO_CADASTRO, SERIE_INVALIDA,
 * NUMERO_PARA_TRAS com `atual`) e a validação do formato (IBGE, UF, item, alíquota).
 */
export function salvarConfiguracaoFiscal(corpo: NovaConfiguracaoFiscal, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<ConfiguracaoFiscal>>(
      doParceiro(`${FISCAL}/configuracao`, params),
      json('PUT', corpo),
    ),
  )
}

/**
 * `PUT /fiscal/credencial`: a API testa o token no ambiente da configuração antes de gravar.
 * `INDISPONIVEL` = o emissor não respondeu e o token foi salvo sem conferência; 422
 * `FISCAL_CREDENCIAL_RECUSADA` = nada salvo; 409 `FISCAL_NAO_CONFIGURADO` = salve a configuração antes.
 */
export function salvarCredencialFiscal(token: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<TesteDaCredencial>>(
      doParceiro(`${FISCAL}/credencial`, params),
      json('PUT', { provedor: 'FOCUS_NFE', token }),
    ),
  )
}

/** `POST /fiscal/credencial/testar`: a mesma resposta do salvar; 409 `FISCAL_SEM_CREDENCIAL` sem token. */
export function testarCredencialFiscal(params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<TesteDaCredencial>>(
      doParceiro(`${FISCAL}/credencial/testar`, params),
      json('POST', {}),
    ),
  )
}

/** `DELETE /fiscal/credencial` (204): revoga o token; a emissão para até colar outro. */
export function removerCredencialFiscal(params?: ParceiroQuery) {
  return apiFetch<void>(doParceiro(`${FISCAL}/credencial`, params), { method: 'DELETE' })
}

/* ------------------------------------------------------------------------- a nota da conta */

export type NotaFiscal = NotaFiscalDto
export type StatusDaNota = NotaFiscalDto['status']
export type EmpresaTomadora = EmpresaTomadoraDto
export type NovaNota = EmitirNotaDto
/** O contrato ainda não lista o `SEM_CREDENCIAL`, que a prévia manda quando falta o token. */
export type AvisoDaPrevia = PreviaDaNotaDto['avisos'][number] | 'SEM_CREDENCIAL'
export type PreviaDaNota = Omit<PreviaDaNotaDto, 'avisos'> & { avisos: AvisoDaPrevia[] }

/** O texto que se acrescenta à nota vai até 300 letras (a nota inteira, até 1000). */
export const DISCRIMINACAO_ADICIONAL_MAX = 300
/** Depois de emitir, a tela consulta a nota a cada 10 s, por até 1 minuto. */
export const CONSULTA_DA_NOTA_MS = 10_000
export const CONSULTA_DA_NOTA_MAX_MS = 60_000

/**
 * `POST /fiscal/notas/previa`: confere a nota da conta fechada sem gravar nada (tomador com o CPF
 * mascarado, valores, ISS, o texto e os avisos). Recusas: `FISCAL_NAO_CONFIGURADO` (`faltam`),
 * `NOTA_FISCAL_NAO_EMITIVEL` (reason), `NOTA_FISCAL_SEM_TOMADOR` (reason, `faltam`),
 * `NOTA_FISCAL_TOMADOR_ANONIMIZADO`, `FISCAL_CNPJ_ALFANUMERICO_NAO_SUPORTADO` (reason).
 */
export function previaDaNota(corpo: NovaNota, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<PreviaDaNota>>(
      doParceiro(`${FISCAL}/notas/previa`, params),
      json('POST', corpo),
    ),
  )
}

/**
 * `POST /fiscal/notas` com `Idempotency-Key` (o clique duplo devolve a mesma nota): grava
 * EMITINDO e manda ao emissor. Volta EMITINDO (`emContingencia` com o emissor fora do ar),
 * AUTORIZADA ou REJEITADA. Além das recusas da prévia: `FISCAL_SEM_CREDENCIAL` e
 * `NOTA_FISCAL_JA_EMITIDA` (`notaFiscalId`).
 */
export function emitirNota(corpo: NovaNota, chave: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<NotaFiscal>>(
      doParceiro(`${FISCAL}/notas`, params),
      comIdempotencia(chave, json('POST', corpo)),
    ),
  )
}

/** `GET /fiscal/notas/:id`: a nota, com `podeCancelar` e `podeReprocessar`. */
export function obterNota(id: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<NotaFiscal>>(
      doParceiro(`${FISCAL}/notas/${encodeURIComponent(id)}`, params),
    ),
  )
}

/** `GET /fiscal/notas?comandaId=`: todas as notas da conta (inclusive as rejeitadas), a mais nova primeiro. */
export function listarNotasDaConta(comandaId: string, params?: ParceiroQuery) {
  return dados(
    apiFetch<ApiEnvelope<PaginaDeNotasDto>>(
      comQuery(`${FISCAL}/notas`, { parceiroId: params?.parceiroId, comandaId }),
    ),
  )
}
