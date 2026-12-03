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
  SalvarConfiguracaoFiscalDto,
  TesteDaCredencialDto,
} from '../contrato/openapi'
import { dados, doParceiro, FINANCEIRO, json } from './financeiro-service'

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
