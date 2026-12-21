/**
 * O tour do primeiro acesso (PJ-1R0O6T): o primeiro tour com `mostrarAgora` roda sozinho; cada passo
 * vai até a tela dele e espera a âncora por até 3 s (sem ela, pula); o fim grava CONCLUIDO, PULADO ou
 * VISTO; entre um tour e outro, a pessoa é perguntada; o "Rever" não pergunta pelo próximo.
 */
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'

import { ApiError } from '@/service/api'
import type { TourDoPortal } from '@/service/parceiro/ajuda-service'

import {
  ANCORAS_DO_TOUR,
  ancoraDoCaminho,
  elementoDaAncora as elementoDeVerdade,
  telaCarregando as telaCarregandoDeVerdade,
} from '../ancoras-do-tour'
import {
  aoMudarDeTela,
  aoSairDaPagina,
  carregarTours,
  esquecerTours,
  iniciarSozinho,
  JANELA_DA_RETOMADA_MS,
  ligarTourAoRoteador,
  proximo,
  pular,
  responderPergunta,
  retomarDepoisDeRecarregar,
  rodar,
  TETO_DA_ESPERA_MS,
  useTourDoPortal,
} from '../tour-do-portal'

const listar = vi.hoisted(() => vi.fn<(...args: unknown[]) => Promise<unknown>>())
const gravar = vi.hoisted(() => vi.fn<(...args: unknown[]) => Promise<unknown>>())
/** As âncoras "na tela" do teste; a procura de verdade (com caixa e `inert`) tem o próprio teste. */
const naTela = vi.hoisted(() => new Set<string>())
/** A tela "carregando" do teste (o esqueleto de verdade tem o próprio teste). */
const carregandoNaTela = vi.hoisted(() => ({ agora: false }))

vi.mock('@/service/parceiro/ajuda-service', async (original) => ({
  ...(await original<typeof import('@/service/parceiro/ajuda-service')>()),
  listarToursDoPortal: listar,
  gravarTourDoPortal: gravar,
}))

vi.mock('../ancoras-do-tour', async (original) => {
  const modulo = await original<typeof import('../ancoras-do-tour')>()
  return {
    ...modulo,
    elementoDaAncora: (ancora: string, raiz?: ParentNode) =>
      raiz
        ? modulo.elementoDaAncora(ancora, raiz)
        : naTela.has(ancora)
          ? (document.querySelector<HTMLElement>(`[data-tour="${ancora}"]`) ?? document.body)
          : null,
    telaCarregando: (raiz?: ParentNode) =>
      raiz ? modulo.telaCarregando(raiz) : carregandoNaTela.agora,
  }
})

const passo = (chave: string, tela: string, ancora: string) => ({
  chave,
  tela,
  ancora,
  titulo: chave,
  texto: chave,
})

function tour(
  chave: string,
  passos: ReturnType<typeof passo>[],
  mostrarAgora = true,
): TourDoPortal {
  return {
    chave,
    titulo: chave,
    versao: 1,
    estado: null,
    versaoVista: null,
    mostrarAgora,
    passos,
  } as unknown as TourDoPortal
}

const PORTAL = tour('portal', [
  passo('menu', 'inicio', 'menu-principal'),
  passo('avisos', 'inicio', 'sino'),
])
const DONO = tour('dono', [
  passo('equipe', 'portal.equipe', 'menu-equipe'),
  passo('estabelecimento', 'portal.estabelecimento', 'menu-estabelecimento'),
])
const VET = tour(
  'clinica-veterinario',
  [
    passo('meu-dia', 'clinica.hoje', 'meu-dia-lista'),
    passo('receita', 'clinica.atendimento', 'botao-receita'),
  ],
  false,
)

let router: Router

async function abrirPortal(tours: TourDoPortal[]) {
  listar.mockResolvedValue({ parceiroId: 'p1', tours })
  await carregarTours('p1')
}

function estados() {
  return gravar.mock.calls.map(([chave, estado]) => `${chave}=${estado}`)
}

beforeEach(async () => {
  esquecerTours()
  sessionStorage.clear()
  carregandoNaTela.agora = false
  listar.mockReset()
  gravar.mockReset().mockResolvedValue({ tour: 'x', estado: 'CONCLUIDO', versaoVista: 1 })
  naTela.clear()
  ;['menu-principal', 'sino', 'menu-equipe', 'menu-estabelecimento', 'meu-dia-lista'].forEach((a) =>
    naTela.add(a),
  )

  router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:qualquer(.*)*', component: { template: '<div />' } }],
  })
  /* A moldura avisa o tour a cada troca de rota (no portal, um `watch` síncrono da rota). */
  router.afterEach((para) => aoMudarDeTela(para.path))
  await router.push('/inicio')
  await router.isReady()
  ligarTourAoRoteador(router)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('o tour que roda sozinho', () => {
  it('roda o primeiro com mostrarAgora; o último passo grava CONCLUIDO e pergunta pelo próximo', async () => {
    await abrirPortal([PORTAL, DONO, VET])
    const { execucao, passo: atual, alvo, pergunta } = useTourDoPortal()

    expect(iniciarSozinho()).toBe(true)
    await flushPromises()
    expect(execucao.value?.tour.chave).toBe('portal')
    expect(atual.value?.chave).toBe('menu')
    expect(alvo.value).not.toBeNull()

    proximo()
    await flushPromises()
    expect(atual.value?.chave).toBe('avisos')

    proximo()
    await flushPromises()
    expect(execucao.value).toBeNull()
    expect(gravar).toHaveBeenCalledWith('portal', 'CONCLUIDO', 1, { parceiroId: 'p1' })
    expect(pergunta.value?.chave).toBe('dono')
    /* Nunca encadeia sem perguntar. */
    expect(iniciarSozinho()).toBe(false)
  })

  it('"Ver o tour" na pergunta roda o próximo, indo até a tela de cada passo', async () => {
    await abrirPortal([PORTAL, DONO])
    iniciarSozinho()
    await flushPromises()
    proximo()
    await flushPromises()
    proximo()
    await flushPromises()

    await responderPergunta(true)
    await flushPromises()
    const { passo: atual } = useTourDoPortal()
    expect(atual.value?.chave).toBe('equipe')
    expect(router.currentRoute.value.path).toBe('/parceiro/equipe')

    proximo()
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/parceiro/estabelecimento')
    /* A troca de tela feita pelo próprio tour não é a pessoa saindo no meio. */
    expect(estados()).toEqual(['portal=CONCLUIDO'])
  })

  it('"Pular" grava PULADO; "Pular" na pergunta grava PULADO naquele tour e pergunta pelo seguinte', async () => {
    const recepcao = tour('clinica-recepcao', [
      passo('agenda', 'clinica.agenda', 'agenda-novo-horario'),
    ])
    await abrirPortal([PORTAL, DONO, recepcao])
    const { pergunta } = useTourDoPortal()
    iniciarSozinho()
    await flushPromises()

    await pular()
    expect(pergunta.value?.chave).toBe('dono')

    await responderPergunta(false)
    expect(pergunta.value?.chave).toBe('clinica-recepcao')
    await responderPergunta(false)
    expect(pergunta.value).toBeNull()
    expect(estados()).toEqual(['portal=PULADO', 'dono=PULADO', 'clinica-recepcao=PULADO'])
  })

  it('sem tour com mostrarAgora (ou com a leitura falhando), nada roda', async () => {
    await abrirPortal([{ ...PORTAL, mostrarAgora: false }])
    expect(iniciarSozinho()).toBe(false)

    listar.mockRejectedValue(new Error('rede'))
    await carregarTours('p1')
    expect(useTourDoPortal().tours.value).toEqual([])
    expect(iniciarSozinho()).toBe(false)
  })
})

describe('sair no meio', () => {
  it('ir para outra tela grava VISTO e não pergunta pelo próximo', async () => {
    await abrirPortal([PORTAL, DONO])
    iniciarSozinho()
    await flushPromises()

    await router.push('/clinica/agenda')
    await flushPromises()

    const { execucao, pergunta } = useTourDoPortal()
    expect(execucao.value).toBeNull()
    expect(pergunta.value).toBeNull()
    expect(estados()).toEqual(['portal=VISTO'])
  })

  it('fechar a aba grava VISTO com keepalive', async () => {
    await abrirPortal([PORTAL])
    iniciarSozinho()
    await flushPromises()

    aoSairDaPagina()

    expect(gravar).toHaveBeenCalledWith(
      'portal',
      'VISTO',
      1,
      { parceiroId: 'p1' },
      { keepalive: true },
    )
    expect(useTourDoPortal().execucao.value).toBeNull()
  })
})

describe('o passo sem âncora', () => {
  const RECEPCAO = tour(
    'clinica-recepcao',
    [
      passo('agenda', 'clinica.agenda', 'agenda-novo-horario'),
      passo('pacientes', 'clinica.pacientes', 'pacientes-busca'),
    ],
    false,
  )

  it('espera até 3 s pela âncora na tela do passo e pula o passo; sem passo depois, conclui', async () => {
    vi.useFakeTimers()
    naTela.add('agenda-novo-horario')
    await abrirPortal([RECEPCAO])
    rodar(RECEPCAO)
    await vi.advanceTimersByTimeAsync(10)
    const { passo: atual, execucao, alvo } = useTourDoPortal()
    expect(atual.value?.chave).toBe('agenda')

    proximo()
    await vi.advanceTimersByTimeAsync(2500)
    expect(router.currentRoute.value.path).toBe('/clinica/pacientes')
    expect(atual.value?.chave).toBe('pacientes')
    expect(gravar).not.toHaveBeenCalled()

    /* A âncora aparece dentro dos 3 s (a lista carregou): o passo é mostrado. */
    naTela.add('pacientes-busca')
    await vi.advanceTimersByTimeAsync(200)
    expect(alvo.value).not.toBeNull()

    naTela.delete('pacientes-busca')
    rodar(RECEPCAO)
    await vi.advanceTimersByTimeAsync(10)
    proximo()
    await vi.advanceTimersByTimeAsync(2900)
    expect(execucao.value).not.toBeNull()
    await vi.advanceTimersByTimeAsync(300)
    expect(execucao.value).toBeNull()
    expect(estados()).toEqual(['clinica-recepcao=CONCLUIDO'])
  })

  /*
   * 21/12/2026: na API de dev, a internação e o painel do hotel montavam a âncora depois dos dados,
   * passados os 3 s, e o passo era pulado (medido: a internação levou 19 s numa carga inteira).
   */
  it('a tela carregando não gasta os 3 s: a âncora que chega depois dos dados é mostrada', async () => {
    vi.useFakeTimers()
    naTela.add('agenda-novo-horario')
    await abrirPortal([RECEPCAO])
    rodar(RECEPCAO)
    await vi.advanceTimersByTimeAsync(10)
    const { passo: atual, alvo, execucao } = useTourDoPortal()

    carregandoNaTela.agora = true
    proximo()
    await vi.advanceTimersByTimeAsync(6000)
    expect(atual.value?.chave).toBe('pacientes')
    expect(execucao.value).not.toBeNull()

    /* Os dados chegaram: a tela deixa de carregar e a âncora aparece dentro dos 3 s de tela pronta. */
    carregandoNaTela.agora = false
    await vi.advanceTimersByTimeAsync(2000)
    naTela.add('pacientes-busca')
    await vi.advanceTimersByTimeAsync(200)
    expect(alvo.value).not.toBeNull()
    expect(gravar).not.toHaveBeenCalled()
  })

  it('a tela que não para de carregar: o passo é pulado no teto', async () => {
    vi.useFakeTimers()
    naTela.add('agenda-novo-horario')
    await abrirPortal([RECEPCAO])
    rodar(RECEPCAO)
    await vi.advanceTimersByTimeAsync(10)
    const { execucao } = useTourDoPortal()

    carregandoNaTela.agora = true
    proximo()
    await vi.advanceTimersByTimeAsync(TETO_DA_ESPERA_MS - 500)
    expect(execucao.value).not.toBeNull()
    await vi.advanceTimersByTimeAsync(800)
    expect(execucao.value).toBeNull()
    expect(estados()).toEqual(['clinica-recepcao=CONCLUIDO'])
  })

  it('tela com id (o atendimento) fora dela: o passo é pulado na hora', async () => {
    vi.useFakeTimers()
    await abrirPortal([VET])
    rodar(VET)
    await vi.advanceTimersByTimeAsync(10)
    const { passo: atual, execucao } = useTourDoPortal()
    expect(atual.value?.chave).toBe('meu-dia')

    proximo()
    await vi.advanceTimersByTimeAsync(10)
    expect(execucao.value).toBeNull()
    expect(estados()).toEqual(['clinica-veterinario=CONCLUIDO'])
  })

  it('na tela com id, espera a âncora como nas outras', async () => {
    vi.useFakeTimers()
    await router.push('/clinica/atendimento/at-1')
    await abrirPortal([VET])
    rodar({ ...VET, passos: [VET.passos[1]!] })
    await vi.advanceTimersByTimeAsync(1000)
    expect(useTourDoPortal().passo.value?.chave).toBe('receita')

    naTela.add('botao-receita')
    await vi.advanceTimersByTimeAsync(200)
    expect(router.currentRoute.value.path).toBe('/clinica/atendimento/at-1')
    expect(useTourDoPortal().alvo.value).not.toBeNull()
  })
})

/*
 * 21/12/2026: a página que recarregava no meio do tour (a tela nova que sumiu do servidor depois de
 * uma publicação, `pagina-velha.ts`) perdia o tour e gravava VISTO: os dois tours da portal-demo
 * seguiram "Visto em parte" no teste do Luís.
 */
describe('a página recarrega no meio do tour', () => {
  /** A recarga: a aba sai (VISTO com keepalive) e o portal abre de novo, lendo os tours. */
  async function recarregar(tours: TourDoPortal[]) {
    aoSairDaPagina()
    await abrirPortal(tours)
  }

  it('volta ao passo em que estava, e o fim troca o VISTO pelo CONCLUIDO', async () => {
    await abrirPortal([PORTAL, DONO])
    rodar(DONO)
    await flushPromises()
    proximo()
    await flushPromises()
    expect(useTourDoPortal().passo.value?.chave).toBe('estabelecimento')

    await recarregar([PORTAL, DONO])
    expect(estados()).toEqual(['dono=VISTO'])

    expect(retomarDepoisDeRecarregar()).toBe(true)
    await flushPromises()
    const { passo: atual, execucao, pergunta } = useTourDoPortal()
    expect(atual.value?.chave).toBe('estabelecimento')
    expect(router.currentRoute.value.path).toBe('/parceiro/estabelecimento')

    proximo()
    await flushPromises()
    expect(execucao.value).toBeNull()
    expect(estados()).toEqual(['dono=VISTO', 'dono=CONCLUIDO'])
    /* Era o "Rever": no fim, não pergunta pelo próximo. */
    expect(pergunta.value).toBeNull()
    /* E não volta de novo numa recarga seguinte. */
    expect(retomarDepoisDeRecarregar()).toBe(false)
  })

  it('não volta depois de 1 min, nem em outra clínica, nem depois do fim', async () => {
    await abrirPortal([PORTAL])
    rodar(PORTAL)
    await flushPromises()
    await recarregar([PORTAL])
    expect(retomarDepoisDeRecarregar(Date.now() + JANELA_DA_RETOMADA_MS + 1000)).toBe(false)

    rodar(PORTAL)
    await flushPromises()
    aoSairDaPagina()
    listar.mockResolvedValue({ parceiroId: 'p2', tours: [PORTAL] })
    await carregarTours('p2')
    expect(retomarDepoisDeRecarregar()).toBe(false)

    await abrirPortal([PORTAL])
    rodar(PORTAL)
    await flushPromises()
    await pular()
    aoSairDaPagina()
    expect(retomarDepoisDeRecarregar()).toBe(false)
  })

  it('ir para outra tela no meio continua sendo sair: não volta', async () => {
    await abrirPortal([PORTAL])
    iniciarSozinho()
    await flushPromises()
    await router.push('/clinica/agenda')
    await flushPromises()
    expect(estados()).toEqual(['portal=VISTO'])

    aoSairDaPagina()
    expect(retomarDepoisDeRecarregar()).toBe(false)
  })
})

describe('no tablet, a barra é gaveta', () => {
  it('o passo que mora na barra fechada pede a gaveta; o passo fora dela e o fim a soltam', async () => {
    vi.useFakeTimers()
    document.body.innerHTML = `<aside id="barra-do-portal" inert><nav data-tour="menu-principal"></nav></aside>`
    naTela.delete('menu-principal')
    await abrirPortal([PORTAL])
    const { naGaveta, passo: atual, alvo } = useTourDoPortal()

    rodar(PORTAL)
    await vi.advanceTimersByTimeAsync(150)
    expect(naGaveta.value).toBe(true)
    expect(alvo.value).toBeNull()

    /* A moldura abriu a gaveta: a âncora aparece e o passo é mostrado nela. */
    document.getElementById('barra-do-portal')!.removeAttribute('inert')
    naTela.add('menu-principal')
    await vi.advanceTimersByTimeAsync(150)
    expect(alvo.value?.dataset.tour).toBe('menu-principal')
    expect(naGaveta.value).toBe(true)

    proximo()
    await vi.advanceTimersByTimeAsync(10)
    expect(atual.value?.chave).toBe('avisos')
    expect(naGaveta.value).toBe(false)

    proximo()
    await vi.advanceTimersByTimeAsync(10)
    expect(naGaveta.value).toBe(false)
    document.body.innerHTML = ''
  })
})

describe('"Rever o tour"', () => {
  it('roda um tour já visto e, no fim, não pergunta pelo próximo', async () => {
    await abrirPortal([{ ...PORTAL, mostrarAgora: false }, DONO])
    rodar(useTourDoPortal().tours.value![0]!)
    await flushPromises()
    proximo()
    await flushPromises()
    proximo()
    await flushPromises()

    expect(estados()).toEqual(['portal=CONCLUIDO'])
    expect(useTourDoPortal().pergunta.value).toBeNull()
  })
})

describe('a gravação', () => {
  it('versão inválida (o tour mudou na API): lê os tours de novo', async () => {
    await abrirPortal([PORTAL])
    gravar.mockRejectedValueOnce(
      new ApiError('versão', 400, undefined, undefined, { codigo: 'AJUDA_TOUR_VERSAO_INVALIDA' }),
    )
    iniciarSozinho()
    await flushPromises()

    await pular()
    await flushPromises()
    expect(listar).toHaveBeenCalledTimes(2)
  })

  it('o tour gravado sai da fila na hora, mesmo antes da resposta', async () => {
    await abrirPortal([PORTAL, DONO])
    gravar.mockReturnValue(new Promise(() => {}))
    iniciarSozinho()
    await flushPromises()

    void pular()
    const portal = useTourDoPortal().tours.value?.find((t) => t.chave === 'portal')
    expect(portal).toMatchObject({ estado: 'PULADO', mostrarAgora: false })
  })
})

describe('as âncoras', () => {
  it('são as 23 da tabela do guia, sem repetir', () => {
    expect(ANCORAS_DO_TOUR).toHaveLength(23)
    expect(new Set(ANCORAS_DO_TOUR).size).toBe(23)
  })

  it('o destino do menu e a aba ganham a âncora pelo caminho', () => {
    expect(ancoraDoCaminho('/parceiro/equipe')).toBe('menu-equipe')
    expect(ancoraDoCaminho('/clinica/pedidos?status=NOVO')).toBe('menu-pedidos')
    expect(ancoraDoCaminho('/inicio')).toBeUndefined()
  })

  it('aponta a que a pessoa vê: o espaço recolhido do menu (inert) fica de fora', () => {
    document.body.innerHTML = `
      <nav><div inert><a data-tour="menu-equipe" id="escondida">Equipe</a></div></nav>
      <div aria-hidden="true"><a data-tour="menu-equipe" id="oculta">Equipe</a></div>
      <a data-tour="menu-equipe" id="visivel">Equipe</a>
      <a data-tour="sino" id="sem-caixa" style="display: none">Avisos</a>`
    const caixa = { width: 100, height: 30, top: 0, left: 0, right: 100, bottom: 30, x: 0, y: 0 }
    const espiaCaixa = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        return (this.id === 'sem-caixa' ? { ...caixa, width: 0, height: 0 } : caixa) as DOMRect
      })
    const espiaRetangulos = vi
      .spyOn(HTMLElement.prototype, 'getClientRects')
      .mockImplementation(function (this: HTMLElement) {
        return (this.id === 'sem-caixa' ? [] : [caixa]) as unknown as DOMRectList
      })

    expect(elementoDeVerdade('menu-equipe', document)?.id).toBe('visivel')
    expect(elementoDeVerdade('sino', document)).toBeNull()

    espiaCaixa.mockRestore()
    espiaRetangulos.mockRestore()
    document.body.innerHTML = ''
  })

  it('a tela carregando: o "Carregando" da página, o esqueleto ou a lista ocupada, só no conteúdo', () => {
    const espiaRetangulos = vi
      .spyOn(HTMLElement.prototype, 'getClientRects')
      .mockImplementation(function (this: HTMLElement) {
        return (this.id === 'escondido' ? [] : [{}]) as unknown as DOMRectList
      })

    document.body.innerHTML = `
      <aside id="barra-do-portal"><div class="p-skeleton"></div></aside>
      <main id="conteudo"><ul class="ui-lista" aria-busy="false"></ul></main>`
    expect(telaCarregandoDeVerdade(document)).toBe(false)

    document.querySelector('#conteudo')!.innerHTML =
      `<div class="p-skeleton" aria-hidden="true"></div>`
    expect(telaCarregandoDeVerdade(document)).toBe(true)

    document.querySelector('#conteudo')!.innerHTML = `<span class="pagina__girando"></span>`
    expect(telaCarregandoDeVerdade(document)).toBe(true)

    document.querySelector('#conteudo')!.innerHTML =
      `<ul id="escondido" aria-busy="true"></ul><ul aria-busy="false"></ul>`
    expect(telaCarregandoDeVerdade(document)).toBe(false)

    espiaRetangulos.mockRestore()
    document.body.innerHTML = ''
  })
})
