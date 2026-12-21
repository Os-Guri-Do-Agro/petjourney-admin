/**
 * As âncoras do tour do primeiro acesso (guia `ajuda-tour-e-suporte.md`, 1.3; PJ-1R0O6T): cada
 * passo aponta para `data-tour="<ancora>"` num elemento do portal.
 *
 * A maioria fica escrita no próprio componente. As que moram num item do menu ou numa aba de destino
 * saem daqui, pelo caminho: o mesmo destino aparece na barra e nas abas da tela, e o tour aponta o
 * primeiro que estiver visível (o da barra; com o espaço recolhido ou o menu no alto, a aba).
 */

/** Os 23 pontos da tabela 1.3 do guia. */
export const ANCORAS_DO_TOUR = [
  'menu-principal',
  'seletor-de-clinica',
  'sino',
  'botao-ajuda',
  'menu-equipe',
  'menu-estabelecimento',
  'menu-modulos',
  'menu-auditoria',
  'chamados-da-clinica',
  'agenda-novo-horario',
  'menu-pedidos',
  'pacientes-busca',
  'meu-dia-lista',
  'prontuario-secoes',
  'botao-receita',
  'internacao-mapa',
  'menu-vacinas',
  'hotel-painel',
  'hotel-rotina',
  'ajuda-busca',
  'botao-novo-chamado',
  'ong-animais',
  'ong-entregar',
] as const

/** As âncoras que moram num destino do menu ou numa aba, pelo caminho do destino. */
export const ANCORA_DO_CAMINHO: Readonly<Record<string, string>> = {
  '/parceiro/equipe': 'menu-equipe',
  '/parceiro/estabelecimento': 'menu-estabelecimento',
  '/parceiro/auditoria': 'menu-auditoria',
  '/clinica/pedidos': 'menu-pedidos',
  '/clinica/vacinas': 'menu-vacinas',
}

/** A âncora do destino ou da aba que leva a `caminho`; `undefined` nos outros (sem atributo). */
export function ancoraDoCaminho(caminho: string): string | undefined {
  return ANCORA_DO_CAMINHO[caminho.split('?')[0]!]
}

/**
 * O elemento da âncora que a pessoa está vendo. Fica de fora o que não tem caixa, o que mora numa
 * parte escondida (o espaço recolhido do menu é `inert` e `aria-hidden`) e o invisível.
 */
export function elementoDaAncora(ancora: string, raiz: ParentNode = document): HTMLElement | null {
  /* Pelo valor do atributo, sem montar seletor: a âncora vem da API e não precisa de escape. */
  for (const elemento of raiz.querySelectorAll<HTMLElement>('[data-tour]')) {
    if (elemento.dataset.tour === ancora && estaVisivel(elemento)) return elemento
  }

  return null
}

export function estaVisivel(elemento: HTMLElement) {
  if (!elemento.isConnected || !elemento.getClientRects().length) return false
  const caixa = elemento.getBoundingClientRect()
  if (caixa.width < 1 || caixa.height < 1) return false
  if (elemento.closest('[inert], [aria-hidden="true"]')) return false

  return getComputedStyle(elemento).visibility !== 'hidden'
}

/**
 * O que diz que a tela ainda está chegando: o "Carregando" da página (`UiPagina`), o esqueleto e a
 * lista ocupada (`aria-busy`). Só no conteúdo (`#conteudo`), fora da barra e dos painéis.
 */
const CARREGANDO = '.pagina__girando, .p-skeleton, [aria-busy="true"]'

/**
 * A tela aberta ainda está carregando os dados (21/12/2026): o tour não conta os 3 s da âncora
 * enquanto isso. O esqueleto pode estar com `aria-hidden` (é enfeite para o leitor de tela), então
 * aqui basta ter caixa.
 */
export function telaCarregando(raiz: ParentNode = document) {
  const conteudo = raiz.querySelector('#conteudo') ?? raiz
  for (const elemento of conteudo.querySelectorAll<HTMLElement>(CARREGANDO)) {
    if (elemento.isConnected && elemento.getClientRects().length) return true
  }

  return false
}

/** A barra do lado do portal; no tablet, a gaveta do menu. */
const BARRA = '#barra-do-portal'

/** O elemento mora na barra do lado. */
export function estaNaBarra(elemento: HTMLElement) {
  return Boolean(elemento.closest(BARRA))
}

/** A âncora existe, mas só dentro da barra fechada (a gaveta do tablet, `inert` enquanto fechada). */
export function ancoraNaBarraFechada(ancora: string, raiz: ParentNode = document) {
  for (const elemento of raiz.querySelectorAll<HTMLElement>(`${BARRA}[inert] [data-tour]`)) {
    if (elemento.dataset.tour === ancora) return true
  }

  return false
}
