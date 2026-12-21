/**
 * O tour do primeiro acesso (guia `ajuda-tour-e-suporte.md`, 1.3; PJ-1R0O6T): o estado e as regras,
 * fora dos componentes, para o balão (`TourDoPortal.vue`) e o "Rever o tour" do painel de ajuda
 * falarem do mesmo tour.
 *
 * - Ao abrir o portal, depois do `eu`, os tours dos papéis da pessoa nesta clínica
 *   (`GET /ajuda/tours`). O primeiro com `mostrarAgora` roda sozinho, uma vez por visita.
 * - Cada passo vai até a tela dele (a chave da tabela 1.6), espera a âncora `data-tour` aparecer por
 *   até 3 s e mostra o balão; sem a âncora, o passo é pulado. Os 3 s contam com a tela pronta: enquanto
 *   ela carrega, a espera não corre (até 15 s).
 * - A página que recarrega no meio do tour volta ao passo em que estava (até 1 min depois).
 * - O fim é gravado (`PUT /ajuda/tours/:chave`): CONCLUIDO no último passo, PULADO no "Pular", VISTO
 *   quando a pessoa sai no meio (vai para outra tela ou fecha a aba).
 * - Depois de gravar, se houver outro tour com `mostrarAgora`, a pessoa é perguntada antes. Nunca
 *   encadeia sem perguntar; "Pular" na pergunta grava PULADO naquele tour.
 * - "Rever o tour" roda qualquer um, mesmo os já vistos, e não pergunta pelo próximo.
 *
 * O estado é por pessoa: o portal só lê e grava; quem decide `mostrarAgora` é a API.
 */
import { computed, ref } from 'vue'
import type { Router } from 'vue-router'

import { ApiError } from '@/service/api'
import {
  gravarTourDoPortal,
  listarToursDoPortal,
  type EstadoDoTourDoPortal,
  type TourDoPortal,
} from '@/service/parceiro/ajuda-service'

import {
  ancoraNaBarraFechada,
  elementoDaAncora,
  estaNaBarra,
  telaCarregando,
} from './ancoras-do-tour'
import { caminhoDaTela, chaveDaTela } from './telas-da-ajuda'

/** Quanto o passo espera a âncora aparecer na tela antes de ser pulado (guia: até 3 s). */
export const ESPERA_DA_ANCORA_MS = 3000
/**
 * O teto da espera, contando o tempo da tela carregando (21/12/2026). Os 3 s do guia são para a
 * âncora que não vem (o papel sem a tela); na API de dev cada pedido leva ~1 s, e a internação e o
 * painel do hotel só montam a âncora depois dos dados, com os 3 s já passados: o passo era pulado e
 * o tour "não levava às telas". Enquanto a tela mostra que carrega, os 3 s não correm, até este teto.
 */
export const TETO_DA_ESPERA_MS = 15000
const INTERVALO_MS = 100

export type ModoDoTour = 'auto' | 'rever'

type Execucao = { tour: TourDoPortal; indice: number; modo: ModoDoTour }

/**
 * O tour no meio, guardado na aba (21/12/2026). A página que recarregava no meio do tour perdia o
 * tour e gravava VISTO ("Visto em parte"). Acontece sem a pessoa pedir: depois de uma publicação, a
 * tela que ela ainda não abriu sumiu do servidor e o portal recarrega na tela pedida
 * (`router/pagina-velha.ts`), e o tour é justamente quem abre telas novas. Voltando em até 1 min,
 * na mesma aba, o tour segue do passo em que estava; o VISTO gravado ao sair é trocado pelo fim.
 */
const CHAVE_DO_TOUR_EM_CURSO = 'pj.tour-do-portal.em-curso'
export const JANELA_DA_RETOMADA_MS = 60_000

type TourEmCurso = {
  chave: string
  indice: number
  modo: ModoDoTour
  parceiroId: string | null
  /** Quando a página saiu (o `pagehide`); sem ele, a página não saiu e não há o que retomar. */
  saiuEm?: number
}

function guardarEmCurso(valor: TourEmCurso | null) {
  try {
    if (valor) sessionStorage.setItem(CHAVE_DO_TOUR_EM_CURSO, JSON.stringify(valor))
    else sessionStorage.removeItem(CHAVE_DO_TOUR_EM_CURSO)
  } catch {
    /* Sem armazenamento: o tour só não volta depois de recarregar. */
  }
}

function lerEmCurso(): TourEmCurso | null {
  try {
    const texto = sessionStorage.getItem(CHAVE_DO_TOUR_EM_CURSO)
    return texto ? (JSON.parse(texto) as TourEmCurso) : null
  } catch {
    return null
  }
}

const tours = ref<TourDoPortal[] | null>(null)
const execucao = ref<Execucao | null>(null)
/** O elemento do passo na tela; `null` enquanto o tour procura a âncora. */
const alvo = ref<HTMLElement | null>(null)
/** O próximo tour, esperando a resposta da pessoa ("Quer ver…?"). */
const pergunta = ref<TourDoPortal | null>(null)
/**
 * O passo mora na barra do lado. No tablet (até 900 px) a barra é uma gaveta fechada: a moldura abre
 * a gaveta enquanto o passo dura e a fecha quando o tour sai dela.
 */
const naGaveta = ref(false)

let roteador: Router | null = null
let parceiroId: string | null = null
/** Muda a cada passo e a cada fim: a procura de um passo velho para sozinha. */
let geracao = 0
/** O tour está trocando de tela: a mudança de rota não é a pessoa saindo no meio. */
let navegando = false
/** A tela em que o tour deixou a pessoa; sair dela no meio grava VISTO. */
let caminhoDoTour: string | null = null

const passo = computed(() => {
  const atual = execucao.value
  return atual ? (atual.tour.passos[atual.indice] ?? null) : null
})

function esperar(ms: number) {
  return new Promise<void>((resolver) => setTimeout(resolver, ms))
}

/** Liga o tour ao roteador do portal (a moldura chama uma vez). */
export function ligarTourAoRoteador(router: Router) {
  roteador = router
}

/** Os tours da pessoa nesta clínica. Falhou: sem tour nesta visita, sem erro na tela. */
export async function carregarTours(doParceiro: string | null) {
  parceiroId = doParceiro
  try {
    const resposta = await listarToursDoPortal(doParceiro ? { parceiroId: doParceiro } : undefined)
    if (parceiroId !== doParceiro) return
    tours.value = resposta?.tours ?? []
  } catch {
    if (parceiroId === doParceiro) tours.value = []
  }
}

/** Esquece os tours (saiu da clínica, trocou de conta). Um tour no meio para sem gravar. */
export function esquecerTours() {
  geracao += 1
  guardarEmCurso(null)
  execucao.value = null
  alvo.value = null
  naGaveta.value = false
  pergunta.value = null
  tours.value = null
  parceiroId = null
}

/** O primeiro tour com `mostrarAgora`, se nada estiver rodando. Devolve se começou. */
export function iniciarSozinho() {
  if (execucao.value || pergunta.value) return false
  const primeiro = tours.value?.find((tour) => tour.mostrarAgora)
  if (!primeiro) return false
  rodar(primeiro, 'auto')
  return true
}

/** Roda o tour do começo. "Rever o tour" usa o modo `rever`: no fim, não pergunta pelo próximo. */
export function rodar(tour: TourDoPortal, modo: ModoDoTour = 'rever') {
  pergunta.value = null
  execucao.value = { tour, indice: 0, modo }
  void irParaOPasso(0)
}

async function irParaOPasso(indice: number) {
  const atual = execucao.value
  if (!atual) return
  const minha = ++geracao
  const doPasso = atual.tour.passos[indice]

  if (!doPasso) {
    void terminar('CONCLUIDO')
    return
  }

  execucao.value = { ...atual, indice }
  alvo.value = null
  guardarEmCurso({ chave: atual.tour.chave, indice, modo: atual.modo, parceiroId })

  const rota = roteador?.currentRoute.value
  const caminho = caminhoDaTela(doPasso.tela)
  const jaEstaNaTela = rota ? chaveDaTela(rota.path, rota.query) === doPasso.tela : false

  if (roteador && caminho && !jaEstaNaTela) {
    navegando = true
    try {
      await roteador.push(caminho)
    } catch {
      /* Navegação recusada (sem permissão, por exemplo): a âncora não aparece e o passo é pulado. */
    } finally {
      navegando = false
    }
  }
  if (minha !== geracao) return
  caminhoDoTour = roteador?.currentRoute.value.path ?? null

  /*
   * Tela com id (o atendimento, a ficha) não tem caminho: fora dela, a âncora não vai aparecer, e o
   * passo é pulado na hora, sem a pessoa esperar 3 s olhando para nada.
   */
  const podeAparecer = Boolean(caminho) || jaEstaNaTela
  const elemento = await procurarAncora(
    doPasso.ancora,
    minha,
    podeAparecer ? ESPERA_DA_ANCORA_MS : 0,
  )
  if (minha !== geracao) return

  if (elemento) {
    naGaveta.value = estaNaBarra(elemento)
    alvo.value = elemento
    return
  }

  /* A âncora não está na tela (sem atendimento aberto, papel sem a tela): o passo é pulado. */
  void irParaOPasso(indice + 1)
}

/**
 * Procura a âncora a cada 100 ms. `limite` é o tempo de tela pronta que o passo espera (0: olha uma
 * vez só); o tempo da tela carregando não conta, até o teto.
 */
async function procurarAncora(ancora: string, minha: number, limite: number) {
  let contada = 0

  for (let passou = 0; ; passou += INTERVALO_MS) {
    if (minha !== geracao) return null
    const elemento = elementoDaAncora(ancora)
    if (elemento) return elemento
    if (contada >= limite || passou >= TETO_DA_ESPERA_MS) break
    /* Só na gaveta fechada do tablet: a moldura abre a gaveta e a âncora aparece na volta seguinte. */
    if (ancoraNaBarraFechada(ancora)) naGaveta.value = true
    if (!telaCarregando()) contada += INTERVALO_MS
    await esperar(INTERVALO_MS)
  }

  return null
}

/** "Próximo"; no último passo, conclui. */
export function proximo() {
  const atual = execucao.value
  if (!atual) return
  void irParaOPasso(atual.indice + 1)
}

/** "Pular": grava PULADO e fecha. */
export function pular() {
  return terminar('PULADO')
}

/**
 * A pessoa foi para outra tela no meio do tour: grava VISTO e fecha. Quem chama é a moldura, a cada
 * troca de rota; a troca feita pelo próprio tour não conta.
 */
export function aoMudarDeTela(caminho: string) {
  if (!execucao.value || navegando || caminho === caminhoDoTour) return
  void terminar('VISTO')
}

/**
 * A aba vai fechar ou recarregar no meio do tour: o VISTO sai com `keepalive`, e o passo fica
 * guardado na aba com a hora da saída, para a recarga voltar a ele (`retomarDepoisDeRecarregar`).
 */
export function aoSairDaPagina() {
  const atual = execucao.value
  if (!atual) return
  guardarEmCurso({
    chave: atual.tour.chave,
    indice: atual.indice,
    modo: atual.modo,
    parceiroId,
    saiuEm: Date.now(),
  })
  geracao += 1
  execucao.value = null
  alvo.value = null
  naGaveta.value = false
  void gravarTourDoPortal(
    atual.tour.chave,
    'VISTO',
    atual.tour.versao,
    parceiroId ? { parceiroId } : undefined,
    { keepalive: true },
  ).catch(() => {})
}

/**
 * Depois de ler os tours: a página recarregou no meio de um tour, nesta aba e nesta clínica, há
 * menos de 1 min? Segue do passo em que estava e devolve `true` (a moldura não começa outro).
 */
export function retomarDepoisDeRecarregar(agora = Date.now()) {
  const salvo = lerEmCurso()
  guardarEmCurso(null)
  if (!salvo?.saiuEm || agora - salvo.saiuEm > JANELA_DA_RETOMADA_MS) return false
  if (execucao.value || pergunta.value || salvo.parceiroId !== parceiroId) return false

  const tour = tours.value?.find((item) => item.chave === salvo.chave)
  if (!tour?.passos[salvo.indice]) return false

  execucao.value = { tour, indice: salvo.indice, modo: salvo.modo }
  void irParaOPasso(salvo.indice)
  return true
}

async function terminar(estado: EstadoDoTourDoPortal) {
  const atual = execucao.value
  if (!atual) return
  geracao += 1
  guardarEmCurso(null)
  execucao.value = null
  alvo.value = null
  naGaveta.value = false
  caminhoDoTour = null

  await gravar(atual.tour, estado)

  if (atual.modo === 'auto' && estado !== 'VISTO') perguntarPeloProximo()
}

async function gravar(tour: TourDoPortal, estado: EstadoDoTourDoPortal) {
  /* Na tela, na hora: o tour gravado não roda mais sozinho e o "Rever" mostra o estado novo. */
  tours.value =
    tours.value?.map((item) =>
      item.chave === tour.chave
        ? { ...item, estado, versaoVista: tour.versao, mostrarAgora: false }
        : item,
    ) ?? null

  try {
    await gravarTourDoPortal(
      tour.chave,
      estado,
      tour.versao,
      parceiroId ? { parceiroId } : undefined,
    )
  } catch (erro) {
    /* Versão maior que a do catálogo: o tour mudou na API, lê de novo. 404: não é do papel, ignora. */
    if (erro instanceof ApiError && erro.codigo === 'AJUDA_TOUR_VERSAO_INVALIDA') {
      await carregarTours(parceiroId)
    }
  }
}

function perguntarPeloProximo() {
  pergunta.value = tours.value?.find((tour) => tour.mostrarAgora) ?? null
}

/** A resposta ao "Quer ver…?": ver roda o tour; pular grava PULADO e pergunta pelo seguinte. */
export async function responderPergunta(ver: boolean) {
  const proximoTour = pergunta.value
  pergunta.value = null
  if (!proximoTour) return

  if (ver) {
    rodar(proximoTour, 'auto')
    return
  }

  await gravar(proximoTour, 'PULADO')
  perguntarPeloProximo()
}

export function useTourDoPortal() {
  return { tours, execucao, passo, alvo, pergunta, naGaveta }
}
