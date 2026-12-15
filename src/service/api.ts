import i18n from '@/i18n'
import { API_LOCALE, DEFAULT_LOCALE, isLocale } from '@/i18n/locales'

import { clearAuthSession, getAccessToken } from './auth/auth-session'
import type { CodigoClinico } from './contrato/openapi'

/**
 * A base da API. Endereço sem protocolo ("api.exemplo.com") virava caminho relativo: o fetch ia para
 * a origem do painel, o S3 devolvia o index.html e o login caía em "formato inesperado". A API só
 * existe em https, então é esse o protocolo que falta.
 */
function baseDaApi(valor: string | undefined) {
  const limpo = (valor ?? '').trim().replace(/\/+$/, '')

  if (!limpo || /^[a-z][a-z\d+.-]*:\/\//i.test(limpo)) {
    return limpo
  }

  return `https://${limpo.replace(/^\/+/, '')}`
}

// Fonte única: o Vite escolhe .env.development no dev e .env.production no build.
const API_URL = baseDaApi(import.meta.env.VITE_API_URL)

export class ApiError extends Error {
  readonly statusCode: number
  readonly error?: string
  /** Código estável de erro do funil de parceiro (Parte 9). Roteie UX por ele, nunca pela message. */
  readonly reason?: string
  /**
   * Código estável das rotas novas do portal (equipe, módulos, Clínica, Hotel): decide a tela; a
   * `message` só se mostra (E1-04). A lista é o enum `CodigoClinico` do contrato; o `string` fica
   * aberto para código que uma rota mais antiga mande fora dele.
   */
  readonly codigo?: CodigoClinico | (string & {})
  /** O resto do corpo de erro, que alguns códigos trazem: `faltando`, `permissao`, `campo`... */
  readonly detalhes: Readonly<Record<string, unknown>>

  constructor(
    message: string,
    statusCode: number,
    error?: string,
    reason?: string,
    extra: { codigo?: string; detalhes?: Record<string, unknown> } = {},
  ) {
    super(message)
    this.name = 'ApiError'
    this.statusCode = statusCode
    this.error = error
    this.reason = reason
    this.codigo = extra.codigo
    this.detalhes = extra.detalhes ?? {}
  }
}

/** O que sobra do corpo de erro depois dos campos que o `ApiError` já tem com nome. */
function detalhesDoErro(corpo: Record<string, unknown> | null) {
  if (!corpo) {
    return {}
  }

  const {
    message: _message,
    statusCode: _statusCode,
    error: _error,
    reason: _reason,
    codigo: _codigo,
    timestamp: _timestamp,
    path: _path,
    ...detalhes
  } = corpo

  return detalhes
}

/**
 * A frase que a tela mostra. Erro com `codigo` traz a mensagem da API, já no idioma da sessão. Sem
 * código, duas respostas eram texto de servidor, em inglês, na cara de quem usa: o 5xx genérico
 * ("Internal server error") e a lista do validador ("token must be longer than..."). Essas viram
 * frase da casa; `statusCode`, `error` e `codigo` continuam no erro para quem decide por eles.
 */
function mensagemDoErro(status: number, corpo: Record<string, unknown> | null) {
  const temCodigo = typeof corpo?.codigo === 'string'
  const mensagem = corpo?.message

  if (status >= 500 && !temCodigo) {
    return String(i18n.global.t('errors.api.servidor'))
  }

  if (Array.isArray(mensagem)) {
    return String(i18n.global.t('errors.api.dadosRecusados'))
  }

  if (typeof mensagem === 'string' && mensagem) {
    /* O 429 e o 503 de "ocupado" (RECIBO_OCUPADO) dizem quanto esperar: a frase ganha o tempo. */
    return status === 429 || corpo?.tenteDeNovoEmSegundos !== undefined
      ? comAEspera(mensagem, corpo?.tenteDeNovoEmSegundos)
      : mensagem
  }

  return String(i18n.global.t('errors.api.genericStatus', { status }))
}

/**
 * O 429 do portal (`ErroDeTaxaDto`, N51b) pode trazer `tenteDeNovoEmSegundos`: a frase da API diz
 * "aguarde alguns minutos", e a tela diz quanto. Sem o número, fica a frase como veio. Uma hora ou mais
 * vai em horas: o teto de upload do dia (`PARCEIRO_UPLOAD_TETO_DIARIO`) espera até a meia-noite.
 */
function comAEspera(mensagem: string, segundos: unknown) {
  const n = Number(segundos)
  if (!Number.isFinite(n) || n <= 0) return mensagem
  const espera =
    n < 60
      ? i18n.global.t('errors.api.tenteDeNovoEmSegundos', { n: Math.ceil(n) }, Math.ceil(n))
      : n < 3600
        ? i18n.global.t(
            'errors.api.tenteDeNovoEmMinutos',
            { n: Math.ceil(n / 60) },
            Math.ceil(n / 60),
          )
        : i18n.global.t(
            'errors.api.tenteDeNovoEmHoras',
            { n: Math.ceil(n / 3600) },
            Math.ceil(n / 3600),
          )
  return `${mensagem} ${String(espera)}`
}

export function getApiUrl() {
  return API_URL
}

/**
 * Build sem `VITE_API_URL` deixa a base vazia: o fetch cai na origem do painel, o fallback do SPA
 * devolve index.html com 200 e o erro só aparece no `JSON.parse`. Falhe aqui, com causa nomeada.
 */
export function requireApiUrl() {
  if (!API_URL) {
    throw new ApiError(
      String(i18n.global.t('errors.api.missingBaseUrl')),
      0,
      'API_URL_MISSING',
      'API_URL_MISSING',
    )
  }

  return API_URL
}

/**
 * Locale da sessão na tag BCP 47 que o backend normaliza (`pt` → `pt-BR`, `es` → `es-419`,
 * `sr` → `sr-Latn`, `ar` → `ar`).
 * O `@Locale()` do Nest lê `Accept-Language` em toda rota de conteúdo localizado; sem o
 * header, o portal recebia tudo em pt-BR mesmo com a sessão em outro idioma.
 */
function acceptLanguage() {
  const atual = i18n.global.locale.value

  return API_LOCALE[isLocale(atual) ? atual : DEFAULT_LOCALE]
}

function isJsonResponse(response: Response) {
  return (response.headers.get('content-type') ?? '').toLowerCase().includes('json')
}

function hasNoBody(response: Response) {
  return (
    response.status === 204 ||
    response.status === 205 ||
    response.headers.get('content-length') === '0'
  )
}

export interface ApiFetchOpcoes {
  /**
   * 401 que quer dizer "a senha digitada não confere", e não "a sessão caiu". A troca de senha da
   * API anterior ao PJ-4BI7TE responde 401 para a senha atual errada: limpar a sessão ali derrubava
   * a pessoa no meio da tela, sem o menu e sem aviso.
   *
   * Com uma função, decide pelo `codigo` do erro: o finalizar e o anular do prontuário mantêm a
   * sessão só nos 401 da senha da assinatura (`ASSINATURA_SENHA_*`); o resto ainda é queda.
   */
  manterSessaoEm401?: boolean | ((codigo: string | undefined) => boolean)
}

/** Avisa a raiz (App.vue) que a sessão caiu no meio do uso, para levar de volta à entrada. */
export const EVENTO_SESSAO_EXPIRADA = 'petjourney:sessao-expirada'

type Interceptador = (endpoint: string, init: RequestInit) => Promise<Response>

let interceptador: Interceptador | null = null

/**
 * Responde as chamadas no lugar do servidor: é o modo demonstração (`src/demonstracao`), que só
 * existe fora da produção. A resposta segue pelo mesmo caminho da rede (erro, 401, JSON).
 */
export function interceptarApi(responder: Interceptador | null) {
  interceptador = responder
}

/**
 * A chamada em si. Sem rede (ou com o servidor fora), o `fetch` solta um `TypeError` com o texto do
 * navegador em inglês ("Failed to fetch"), que as telas mostravam cru. Vira um `ApiError` com a frase
 * da casa e `statusCode` 0. O cancelamento de propósito (`AbortError`) segue como veio.
 */
async function chamar(endpoint: string, init: RequestInit) {
  if (interceptador) return interceptador(endpoint, init)

  const url = `${requireApiUrl()}${endpoint}`

  try {
    return await fetch(url, init)
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err

    throw new ApiError(
      String(i18n.global.t('errors.api.semConexao')),
      0,
      'NETWORK_ERROR',
      'SEM_CONEXAO',
    )
  }
}

/**
 * A resposta de erro vira `ApiError` (com a frase da API, o `codigo`, o `reason` e os detalhes);
 * o 401 sem `manterSessaoEm401` derruba a sessão. Serve ao JSON e ao arquivo.
 */
async function falhou(
  response: Response,
  token: string | null,
  opcoes?: ApiFetchOpcoes,
): Promise<never> {
  const errorBody = isJsonResponse(response) ? await response.json().catch(() => null) : null

  const manterSessao =
    typeof opcoes?.manterSessaoEm401 === 'function'
      ? opcoes.manterSessaoEm401(
          typeof errorBody?.codigo === 'string' ? errorBody.codigo : undefined,
        )
      : opcoes?.manterSessaoEm401

  if (response.status === 401 && !manterSessao) {
    clearAuthSession()

    /* Só quem tinha sessão perde a sessão: o 401 do login (senha errada) não é queda. */
    if (token && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(EVENTO_SESSAO_EXPIRADA))
    }
  }

  throw new ApiError(
    mensagemDoErro(response.status, errorBody),
    response.status,
    errorBody?.error,
    typeof errorBody?.reason === 'string' ? errorBody.reason : undefined,
    {
      codigo: typeof errorBody?.codigo === 'string' ? errorBody.codigo : undefined,
      detalhes: detalhesDoErro(errorBody),
    },
  )
}

export async function apiFetch<T>(
  endpoint: string,
  options?: RequestInit,
  opcoes?: ApiFetchOpcoes,
): Promise<T> {
  const token = getAccessToken()
  const headers = new Headers(options?.headers)
  const hasBody = options?.body != null && options.body !== ''

  // Evita Nest 400: Content-Type application/json com body ausente.
  if (hasBody && !headers.has('Content-Type') && !(options?.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json')
  }

  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  // Chamador que já definiu o header manda o dele.
  if (!headers.has('Accept-Language')) {
    headers.set('Accept-Language', acceptLanguage())
  }

  const init: RequestInit = { ...options, headers }
  const response = await chamar(endpoint, init)

  if (!response.ok) await falhou(response, token, opcoes)

  if (hasNoBody(response)) {
    return undefined as T
  }

  // 200 com HTML = requisição atendida pelo próprio SPA (base errada, proxy ou rewrite catch-all).
  if (!isJsonResponse(response)) {
    throw new ApiError(
      String(i18n.global.t('errors.api.invalidResponse')),
      response.status,
      'INVALID_CONTENT_TYPE',
      'RESPOSTA_NAO_JSON',
    )
  }

  return response.json() as Promise<T>
}

/**
 * O arquivo que a API devolve direto (o PDF do recibo, por exemplo), baixado com o token: vira um
 * `Blob` para `URL.createObjectURL`. Link direto não leva o token; por isso o fetch.
 */
export async function apiFetchArquivo(endpoint: string, options?: RequestInit): Promise<Blob> {
  const token = getAccessToken()
  const headers = new Headers(options?.headers)

  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  if (!headers.has('Accept-Language')) {
    headers.set('Accept-Language', acceptLanguage())
  }

  const response = await chamar(endpoint, { ...options, headers })

  if (!response.ok) await falhou(response, token)

  return response.blob()
}
