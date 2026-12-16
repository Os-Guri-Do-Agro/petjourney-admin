/**
 * O assistente de configuração do parceiro (PJ-JIZWGB, guia `onboarding-do-parceiro.md`): o estado
 * dos passos, as áreas de uso, pular, confirmar, concluir e reabrir, e o pacote inicial da Clínica.
 *
 * Cada passo de domínio (estabelecimento, horários, tipos, salas, convites) salva na rota de sempre
 * da tela dele; estas rotas só guardam o que é do assistente. Todas as de escrita devolvem o estado
 * inteiro, o mesmo do GET. Erro decide pelo `codigo` (`ONBOARDING_VERSAO_MUDOU`,
 * `ONBOARDING_PASSOS_OBRIGATORIOS`, `ONBOARDING_APENAS_DONO`, `ONBOARDING_AREA_SEM_MODULO`,
 * `ONBOARDING_TAXA_EXCEDIDA`...); a frase é a `message` da API.
 *
 * As áreas arrumam o menu, os selos e o painel: nunca liberam nem fecham tela (quem libera é o
 * módulo).
 */
import { apiFetch } from '../api'
import type { ApiEnvelope } from '../api-envelope'
import type {
  AreaDoPortal,
  ConfiguracaoInicialDto,
  DefinirAreasDto,
  OnboardingDoParceiroDto,
  OnboardingNoEuDto,
  OpcaoDeAreaDto,
  PassoDoOnboardingChave,
  PassoDoOnboardingDto,
} from '../contrato/openapi'

export type EstadoDoOnboarding = OnboardingDoParceiroDto
export type PassoDoOnboarding = PassoDoOnboardingDto
export type ChaveDoPasso = PassoDoOnboardingChave
export type OpcaoDeArea = OpcaoDeAreaDto
export type OnboardingNoEu = OnboardingNoEuDto
export type PacoteInicial = ConfiguracaoInicialDto
export type { AreaDoPortal }

type ParceiroQuery = { parceiroId?: string | null }

const BASE = '/parceiro/portal/onboarding'

function comParceiro(caminho: string, params?: ParceiroQuery) {
  return params?.parceiroId
    ? `${caminho}?parceiroId=${encodeURIComponent(params.parceiroId)}`
    : caminho
}

async function estado(caminho: string, init?: RequestInit, params?: ParceiroQuery) {
  const resposta = await apiFetch<ApiEnvelope<EstadoDoOnboarding>>(
    comParceiro(caminho, params),
    init,
  )

  return resposta.data
}

/** O estado do assistente. O primeiro GET do dono cria a configuração; 503 quando demorou demais. */
export function lerOnboarding(params?: ParceiroQuery) {
  return estado(BASE, undefined, params)
}

/** As áreas de uso, com a `versao` lida (409 `ONBOARDING_VERSAO_MUDOU` quando outra escrita veio antes). */
export function definirAreas(corpo: DefinirAreasDto, params?: ParceiroQuery) {
  return estado(`${BASE}/areas`, { method: 'PUT', body: JSON.stringify(corpo) }, params)
}

export function pularPasso(passo: ChaveDoPasso, params?: ParceiroQuery) {
  return estado(`${BASE}/passos/${passo}/pular`, { method: 'POST' }, params)
}

/** Só `AREAS` ("só o portal comercial") e `FINANCEIRO` ("vejo depois"). */
export function confirmarPasso(passo: ChaveDoPasso, params?: ParceiroQuery) {
  return estado(`${BASE}/passos/${passo}/confirmar`, { method: 'POST' }, params)
}

/** 409 `ONBOARDING_PASSOS_OBRIGATORIOS` com `faltando`; já concluído, 200 sem mudar nada. */
export function concluirOnboarding(params?: ParceiroQuery) {
  return estado(`${BASE}/concluir`, { method: 'POST' }, params)
}

/** Mantém áreas e marcas e leva o `passoAtual` para `AREAS`. 409 `ONBOARDING_NAO_CONCLUIDO`. */
export function reabrirOnboarding(params?: ParceiroQuery) {
  return estado(`${BASE}/reabrir`, { method: 'POST' }, params)
}

/**
 * O pacote inicial da Clínica (passos Serviços e Espaços): tipos de atendimento e a sala, sem preço,
 * pelas categorias. Chamar de novo não duplica (o que existe vem `JA_EXISTIA`).
 */
export async function criarPacoteInicial(params?: ParceiroQuery) {
  const resposta = await apiFetch<ApiEnvelope<PacoteInicial>>(
    comParceiro('/parceiro/portal/clinica/configuracao-inicial', params),
    { method: 'POST' },
  )

  return resposta.data
}
