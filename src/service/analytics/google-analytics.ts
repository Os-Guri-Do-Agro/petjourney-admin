/**
 * Google Analytics 4 no portal (card PJ-ZYM80G): a mesma propriedade do site e do CMS
 * (`G-360T12Y572`). Uma visualização por tela aberta, com a página já redigida
 * (`pagina-para-o-ga.ts`); o `config` vai com `send_page_view: false`, senão o gtag mandaria a
 * primeira com o endereço inteiro da barra.
 *
 * Só carrega no build de produção (a `main`; o `develop` publica em portal-dev e não mistura dados
 * com a produção), fora de localhost e da rede local, e fora do modo demonstração. `VITE_GA_ID`
 * troca o id; `desligado` tira o GA do ambiente.
 */
import type { Router } from 'vue-router'

import { moldeDaRota } from '@/service/uso/registro-de-uso'
import { FORA_DA_PRODUCAO } from '@/utils/versao'

import { paginaParaOGa, type PaginaParaOGa } from './pagina-para-o-ga'

export const GA_ID_PADRAO = 'G-360T12Y572'

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
    __gaDoPortalIniciado?: string
  }
}

/**
 * O id da propriedade. Vazio fica o padrão; `desligado` tira o GA; um valor que não é id do GA4
 * (`G-...`) também desliga, em vez de mandar dados para um lugar desconhecido.
 */
export function idDoGa(valor: string | undefined = import.meta.env.VITE_GA_ID): string | null {
  const texto = valor?.trim()
  if (!texto) return GA_ID_PADRAO
  if (texto.toLowerCase() === 'desligado') return null

  return /^G-[A-Z0-9]+$/i.test(texto) ? texto.toUpperCase() : null
}

/** Endereço da própria máquina ou da rede local: lá o GA não carrega. */
export function enderecoLocal(hostname: string): boolean {
  const host = hostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
  if (!host) return true
  if (host === 'localhost' || host.endsWith('.localhost')) return true
  if (host === '::1' || host === '0.0.0.0') return true
  if (host.startsWith('127.') || host.startsWith('10.') || host.startsWith('192.168.')) {
    return true
  }

  return /^172\.(1[6-9]|2\d|3[01])\./.test(host)
}

export type CondicoesDoGa = {
  hostname: string
  foraDaProducao: boolean
  emDemonstracao: boolean
  id: string | null
}

/** O id para carregar, ou `null` quando o GA fica fora deste ambiente. */
export function gaParaCarregar({
  hostname,
  foraDaProducao,
  emDemonstracao,
  id,
}: CondicoesDoGa): string | null {
  if (foraDaProducao || emDemonstracao || enderecoLocal(hostname)) return null

  return id
}

/**
 * Cria o `gtag` (fila no `dataLayer`, que o script do Google lê quando chega), põe o script e manda
 * o `config` sem a visualização automática. Uma vez por aba.
 */
export function iniciarGtag(id: string): void {
  if (window.__gaDoPortalIniciado === id) return
  window.__gaDoPortalIniciado = id
  window.dataLayer = window.dataLayer ?? []
  if (typeof window.gtag !== 'function') {
    window.gtag = function gtag() {
      /* O gtag.js lê o objeto `arguments`, não um array. */
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer?.push(arguments)
    }
  }
  window.gtag('js', new Date())
  window.gtag('config', id, { send_page_view: false })

  const script = document.createElement('script')
  script.async = true
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`
  document.head.appendChild(script)
}

/**
 * Uma visualização de página. O `set` fixa a página redigida para os eventos seguintes (rolagem,
 * engajamento): sem ele, o gtag completa com a barra de endereço e o `document.title`.
 */
export function enviarVisualizacao(id: string, pagina: PaginaParaOGa): void {
  if (typeof window.gtag !== 'function') return
  window.gtag('set', pagina)
  window.gtag('event', 'page_view', { ...pagina, send_to: id })
}

export type OpcoesDoGa = {
  emDemonstracao?: () => boolean
  /** Para os testes. */
  condicoes?: Partial<Omit<CondicoesDoGa, 'emDemonstracao'>>
}

/**
 * Liga o GA ao roteador: cada navegação concluída para uma tela nova vira uma visualização. Chamar
 * antes do `app.use(router)`, para a primeira tela entrar também. Fora das condições, não faz nada.
 */
export function instalarGoogleAnalytics(router: Router, opcoes: OpcoesDoGa = {}) {
  let paginaAnterior: string | undefined
  let iniciado: string | null = null

  return router.afterEach((to, from, falha) => {
    if (falha) return
    const molde = moldeDaRota(to)
    if (!molde) return
    /* Mesma tela com outra busca ou outro fragmento não é página nova. */
    if (from.matched.length && moldeDaRota(from) === molde && to.path === from.path) return

    const id = gaParaCarregar({
      hostname: window.location.hostname,
      foraDaProducao: FORA_DA_PRODUCAO,
      id: idDoGa(),
      ...opcoes.condicoes,
      emDemonstracao: opcoes.emDemonstracao?.() ?? false,
    })
    if (!id) return
    if (iniciado !== id) {
      iniciarGtag(id)
      iniciado = id
    }

    const pagina = paginaParaOGa({
      origem: window.location.origin,
      molde,
      referenciador: document.referrer,
      paginaAnterior,
    })
    paginaAnterior = pagina.page_location
    enviarVisualizacao(id, pagina)
  })
}
