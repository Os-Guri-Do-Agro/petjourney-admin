/**
 * As regras do assistente de configuração (PJ-JIZWGB) que não dependem da tela: quando ele abre
 * sozinho, em que passo, qual vem depois, e o ícone de cada passo e de cada área.
 */
import type {
  AreaDoPortal,
  ChaveDoPasso,
  EstadoDoOnboarding,
  OnboardingNoEu,
} from '@/service/parceiro/onboarding-service'

export const ICONE_DO_PASSO: Record<ChaveDoPasso, string> = {
  TIPO: 'ph ph-storefront',
  AREAS: 'ph ph-squares-four',
  ESTABELECIMENTO: 'ph ph-buildings',
  EXPEDIENTE: 'ph ph-clock',
  SERVICOS: 'ph ph-list-bullets',
  ESPACOS: 'ph ph-door-open',
  EQUIPE: 'ph ph-users-three',
  FINANCEIRO: 'ph ph-wallet',
  REVISAO: 'ph ph-flag-checkered',
}

export const ICONE_DA_AREA: Record<AreaDoPortal, string> = {
  AGENDA: 'ph ph-calendar-blank',
  PRONTUARIO: 'ph ph-clipboard-text',
  VACINACAO: 'ph ph-syringe',
  INTERNACAO: 'ph ph-bed',
  ESTOQUE: 'ph ph-package',
  FINANCEIRO: 'ph ph-wallet',
  HOTEL: 'ph ph-house-line',
  ONG: 'ph ph-hand-heart',
  BANHO_TOSA: 'ph ph-scissors',
}

/** O caminho do assistente (a rota da pendência `onboardingPendente`). */
export const CAMINHO_DO_ASSISTENTE = '/onboarding'

/**
 * O assistente abre sozinho para o dono enquanto a configuração não foi concluída. Quem já usava o
 * portal entra com ela concluída (origem `LEGADO`); sem leitura do onboarding (`indisponivel`), o
 * portal segue como antes, sem abrir nada.
 */
export function deveAbrirOAssistente(onboarding: OnboardingNoEu | null | undefined) {
  return Boolean(
    onboarding &&
    onboarding.podeGerir &&
    !onboarding.indisponivel &&
    !onboarding.concluido &&
    onboarding.estado !== 'CONCLUIDO',
  )
}

/**
 * O passo que a tela mostra: o pedido no endereço (`?passo=`), se ele aparece; senão o `passoAtual`
 * (o primeiro que falta); sem nada faltando, a revisão.
 */
export function passoParaAbrir(
  estado: Pick<EstadoDoOnboarding, 'passos' | 'passoAtual'>,
  pedido?: string | null,
): ChaveDoPasso | null {
  const chaves = estado.passos.map((passo) => passo.chave)

  if (pedido && chaves.includes(pedido as ChaveDoPasso)) return pedido as ChaveDoPasso
  if (estado.passoAtual && chaves.includes(estado.passoAtual)) return estado.passoAtual
  if (chaves.includes('REVISAO')) return 'REVISAO'

  return chaves[0] ?? null
}

/** O passo depois deste na ordem da tela (o último devolve `null`). */
export function passoSeguinte(
  estado: Pick<EstadoDoOnboarding, 'passos'>,
  atual: ChaveDoPasso,
): ChaveDoPasso | null {
  const indice = estado.passos.findIndex((passo) => passo.chave === atual)

  return indice >= 0 ? (estado.passos[indice + 1]?.chave ?? null) : null
}

export function passoAnterior(
  estado: Pick<EstadoDoOnboarding, 'passos'>,
  atual: ChaveDoPasso,
): ChaveDoPasso | null {
  const indice = estado.passos.findIndex((passo) => passo.chave === atual)

  return indice > 0 ? (estado.passos[indice - 1]?.chave ?? null) : null
}

/**
 * Depois de salvar um passo: o seguinte que ainda falta, a partir deste (quem volta para arrumar um
 * passo feito segue em frente, não volta ao começo). Sem nada faltando à frente, o `passoAtual`
 * da API; sem ele, a revisão.
 */
export function passoDepoisDeSalvar(
  estado: Pick<EstadoDoOnboarding, 'passos' | 'passoAtual'>,
  atual: ChaveDoPasso,
): ChaveDoPasso | null {
  const indice = estado.passos.findIndex((passo) => passo.chave === atual)
  const aFrente = estado.passos
    .slice(indice + 1)
    .find((passo) => passo.chave !== 'REVISAO' && passo.estado === 'PENDENTE' && passo.disponivel)

  return aFrente?.chave ?? passoParaAbrir(estado)
}

/** Quantos passos já estão resolvidos (feitos ou pulados), sem contar a revisão. */
export function andamento(estado: Pick<EstadoDoOnboarding, 'passos'>) {
  const passos = estado.passos.filter((passo) => passo.chave !== 'REVISAO')

  return {
    feitos: passos.filter((passo) => passo.estado !== 'PENDENTE').length,
    total: passos.length,
  }
}
