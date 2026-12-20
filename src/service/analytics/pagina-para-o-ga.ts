/**
 * A página que vai para o Google Analytics (card PJ-ZYM80G, 20/12/2026: o GA nas plataformas que
 * ainda não tinham). O portal mostra prontuário, nome de tutor e de pet, e o endereço carrega o id
 * do paciente, do atendimento, da reserva: nada disso pode chegar ao relatório do GA.
 *
 * Por isso o caminho é o molde da rota, o mesmo do registro de uso (`moldeDaRota`): cada parâmetro
 * vira o nome dele entre colchetes (`/clinica/paciente/[petId]/resumo`), e a busca e o fragmento
 * nunca vão. O título é o nome fixo da tela (`titulos-das-telas.ts`), nunca o `document.title`. O
 * referenciador de fora fica só com a origem; o de dentro é a página anterior, já no molde.
 *
 * Funções puras, sem `window`, para o teste cobrir sem navegador.
 */
import { tituloDaTela } from '@/service/uso/titulos-das-telas'

/** Prefixo do título: separa o portal do site e do CMS na mesma propriedade do GA. */
export const PREFIXO_DO_TITULO = 'PetJourney Portal'

/** O caminho do endereço que não existe: o que a pessoa digitou não vai. */
export const CAMINHO_SEM_TELA = '/[nao-encontrada]'

/**
 * `/clinica/paciente/:petId/resumo` -> `/clinica/paciente/[petId]/resumo`. O curinga do endereço
 * inexistente (`/:pathMatch(.*)*`) vira `CAMINHO_SEM_TELA`.
 */
export function caminhoParaOGa(molde: string): string {
  if (molde.includes('(.*)')) return CAMINHO_SEM_TELA

  const caminho = molde.replace(/:(\w+)(\([^)]*\))?[?*+]?/g, '[$1]')

  return caminho.startsWith('/') ? caminho : `/${caminho}`
}

export type PaginaParaOGa = {
  page_title: string
  page_path: string
  page_location: string
  page_referrer?: string
}

/**
 * O referenciador da primeira página da aba: de fora, só a origem (um link de e-mail ou de conversa
 * pode trazer token no caminho); de dentro do portal (recarregar), nada, porque o caminho dele não
 * tem molde conhecido.
 */
export function referenciadorParaOGa(referenciador: string, origem: string): string | undefined {
  if (!referenciador) return undefined

  try {
    const url = new URL(referenciador)

    return url.origin === origem ? undefined : `${url.origin}/`
  } catch {
    return undefined
  }
}

export function paginaParaOGa({
  origem,
  molde,
  referenciador,
  paginaAnterior,
}: {
  /** `window.location.origin` */
  origem: string
  /** O molde da rota de destino (`moldeDaRota`). */
  molde: string
  /** `document.referrer` */
  referenciador: string
  /** O `page_location` da visualização anterior nesta aba, se houve. */
  paginaAnterior?: string
}): PaginaParaOGa {
  const page_path = caminhoParaOGa(molde)
  /* Tela sem nome cadastrado (as públicas, por exemplo) leva o caminho já redigido. */
  const nome = tituloDaTela(molde)
  const titulo = nome === molde ? page_path : nome
  const pagina: PaginaParaOGa = {
    page_title: `${PREFIXO_DO_TITULO} · ${titulo}`,
    page_path,
    page_location: `${origem}${page_path}`,
  }
  const page_referrer = paginaAnterior ?? referenciadorParaOGa(referenciador, origem)

  return page_referrer === undefined ? pagina : { ...pagina, page_referrer }
}
