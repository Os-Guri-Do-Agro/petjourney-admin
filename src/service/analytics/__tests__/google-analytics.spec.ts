/**
 * O Google Analytics do portal (PJ-ZYM80G): a página vai redigida (molde da rota, título fixo, sem
 * busca nem fragmento), e o GA só carrega na produção, fora da máquina e fora da demonstração.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/service/api', () => ({ getApiUrl: () => 'https://api.teste' }))

import {
  enderecoLocal,
  GA_ID_PADRAO,
  gaParaCarregar,
  idDoGa,
  instalarGoogleAnalytics,
} from '../google-analytics'
import {
  CAMINHO_SEM_TELA,
  caminhoParaOGa,
  paginaParaOGa,
  referenciadorParaOGa,
} from '../pagina-para-o-ga'

const Vazio = { template: '<div />' }
const ORIGEM = 'https://portal.petjourney.health'
const PET = 'cmxgsz6pc086m0po4uiuqqw69'

function criarRotas() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/inicio', component: Vazio },
      { path: '/clinica/agenda', component: Vazio },
      { path: '/clinica/paciente/:petId/resumo', component: Vazio },
      { path: '/agendar/:clinica', component: Vazio },
      { path: '/:pathMatch(.*)*', component: Vazio },
    ],
  })
}

/** O que o gtag recebeu, na ordem: cada chamada é o `arguments` dela. */
function chamadas() {
  return (window.dataLayer ?? []).map((item) => Array.from(item as ArrayLike<unknown>))
}

const visualizacoes = () =>
  chamadas().filter(([tipo, nome]) => tipo === 'event' && nome === 'page_view')

beforeEach(() => {
  delete window.dataLayer
  delete window.gtag
  delete window.__gaDoPortalIniciado
  document.head.querySelectorAll('script[src*="googletagmanager"]').forEach((s) => s.remove())
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('pagina-para-o-ga', () => {
  it('o caminho é o molde da rota, com o nome de cada parâmetro', () => {
    expect(caminhoParaOGa('/clinica/paciente/:petId/resumo')).toBe(
      '/clinica/paciente/[petId]/resumo',
    )
    expect(caminhoParaOGa('/ajuda/:slug')).toBe('/ajuda/[slug]')
    expect(caminhoParaOGa('/clinica/agenda')).toBe('/clinica/agenda')
    expect(caminhoParaOGa('/:pathMatch(.*)*')).toBe(CAMINHO_SEM_TELA)
  })

  it('o título é o nome fixo da tela, nunca o que a tela mostra', () => {
    const pagina = paginaParaOGa({
      origem: ORIGEM,
      molde: '/clinica/agenda',
      referenciador: '',
    })

    expect(pagina).toEqual({
      page_title: 'PetJourney Portal · Agenda',
      page_path: '/clinica/agenda',
      page_location: `${ORIGEM}/clinica/agenda`,
    })
  })

  it('o referenciador de fora fica só com a origem; o de dentro não vai', () => {
    expect(referenciadorParaOGa('https://mail.exemplo.com/msg/abc123token?x=1', ORIGEM)).toBe(
      'https://mail.exemplo.com/',
    )
    expect(referenciadorParaOGa(`${ORIGEM}/clinica/ficha/${PET}`, ORIGEM)).toBeUndefined()
    expect(referenciadorParaOGa('', ORIGEM)).toBeUndefined()
    expect(referenciadorParaOGa('não é url', ORIGEM)).toBeUndefined()
  })
})

describe('quando o GA carrega', () => {
  it('o id: o padrão, o da variável, ou desligado', () => {
    expect(idDoGa(undefined)).toBe(GA_ID_PADRAO)
    expect(idDoGa('')).toBe(GA_ID_PADRAO)
    expect(idDoGa('g-abc123')).toBe('G-ABC123')
    expect(idDoGa('desligado')).toBeNull()
    expect(idDoGa('UA-123')).toBeNull()
  })

  it('nunca na máquina nem na rede local', () => {
    for (const host of [
      'localhost',
      '127.0.0.1',
      '192.168.0.10',
      '10.0.0.2',
      '172.20.1.1',
      '[::1]',
    ]) {
      expect(enderecoLocal(host)).toBe(true)
    }
    expect(enderecoLocal('portal.petjourney.health')).toBe(false)
    expect(enderecoLocal('172.40.0.1')).toBe(false)
  })

  it('só na produção, fora da demonstração e com id', () => {
    const base = {
      hostname: 'portal.petjourney.health',
      foraDaProducao: false,
      emDemonstracao: false,
      id: GA_ID_PADRAO,
    }

    expect(gaParaCarregar(base)).toBe(GA_ID_PADRAO)
    expect(gaParaCarregar({ ...base, foraDaProducao: true })).toBeNull()
    expect(gaParaCarregar({ ...base, emDemonstracao: true })).toBeNull()
    expect(gaParaCarregar({ ...base, hostname: 'localhost' })).toBeNull()
    expect(gaParaCarregar({ ...base, id: null })).toBeNull()
  })
})

describe('instalarGoogleAnalytics', () => {
  const NA_PRODUCAO = {
    condicoes: { hostname: 'portal.petjourney.health', foraDaProducao: false, id: GA_ID_PADRAO },
  }

  it('cada tela vira uma visualização redigida, com a anterior como referenciador', async () => {
    const rotas = criarRotas()
    instalarGoogleAnalytics(rotas, NA_PRODUCAO)

    await rotas.push('/clinica/agenda?data=2026-12-20#topo')
    await rotas.push(`/clinica/paciente/${PET}/resumo?aba=vacinas`)
    await rotas.push('/agendar/vila-madalena-pet')
    await rotas.push('/endereco/que/nao/existe/joao@exemplo.com')

    const paginas = visualizacoes().map(([, , dados]) => dados as Record<string, string>)
    expect(paginas.map((p) => p.page_path)).toEqual([
      '/clinica/agenda',
      '/clinica/paciente/[petId]/resumo',
      '/agendar/[clinica]',
      CAMINHO_SEM_TELA,
    ])
    expect(paginas[1]?.page_referrer).toBe(paginas[0]?.page_location)
    expect(paginas.map((p) => p.page_title)).toEqual([
      'PetJourney Portal · Agenda',
      'PetJourney Portal · Paciente · Resumo',
      'PetJourney Portal · /agendar/[clinica]',
      `PetJourney Portal · ${CAMINHO_SEM_TELA}`,
    ])
    expect(JSON.stringify(chamadas())).not.toMatch(
      new RegExp(`${PET}|vila-madalena|joao@|data=|aba=|#topo`),
    )
    expect(chamadas()).toContainEqual(['config', GA_ID_PADRAO, { send_page_view: false }])
    expect(
      document.head.querySelector('script[src*="googletagmanager"]')?.getAttribute('src'),
    ).toBe(`https://www.googletagmanager.com/gtag/js?id=${GA_ID_PADRAO}`)
  })

  it('a mesma tela com outra busca não conta de novo', async () => {
    const rotas = criarRotas()
    instalarGoogleAnalytics(rotas, NA_PRODUCAO)

    await rotas.push('/clinica/agenda?data=2026-12-20')
    await rotas.push('/clinica/agenda?data=2026-12-21')

    expect(visualizacoes()).toHaveLength(1)
  })

  it('fora da produção ou na demonstração, nada carrega e nada sai', async () => {
    const rotas = criarRotas()
    instalarGoogleAnalytics(rotas, {
      condicoes: { ...NA_PRODUCAO.condicoes, foraDaProducao: true },
    })
    await rotas.push('/inicio')

    const demo = criarRotas()
    instalarGoogleAnalytics(demo, { ...NA_PRODUCAO, emDemonstracao: () => true })
    await demo.push('/inicio')

    expect(window.dataLayer).toBeUndefined()
    expect(document.head.querySelector('script[src*="googletagmanager"]')).toBeNull()
  })
})
