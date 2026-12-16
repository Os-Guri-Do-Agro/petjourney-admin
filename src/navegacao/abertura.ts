/**
 * Onde o portal abre (PJ-1DOHZZ): o caminho do espaço inicial que a pessoa escolheu em "Personalizar
 * menu", guardado neste navegador por pessoa e por estabelecimento.
 *
 * Quem grava é a moldura (`espacos.ts`, pelo `useMenuDoParceiro`), que sabe o primeiro destino do
 * espaço no menu da pessoa. Quem lê é o roteador, antes de a moldura montar: por isso este arquivo
 * não importa nada além da sessão.
 */
import { getAuthUser } from '@/service/auth/auth-session'

const PREFIXO = 'petjourney-menu-abertura'
const CHAVE_DO_PARCEIRO = 'petjourney-parceiro-id'

/** `<usuario>:<parceiro>` da sessão de agora, ou `null` sem os dois. */
export function donoDaAbertura(parceiroId: string | null): string | null {
  const usuario = getAuthUser()?.userId

  return usuario && parceiroId ? `${usuario}:${parceiroId}` : null
}

/** Guarda o caminho de abertura (o Início apaga: é o padrão). */
export function gravarCaminhoDeAbertura(dono: string, caminho: string) {
  try {
    if (caminho === '/inicio') localStorage.removeItem(`${PREFIXO}:${dono}`)
    else localStorage.setItem(`${PREFIXO}:${dono}`, caminho)
  } catch {
    /* Sem armazenamento, o portal abre no Início. */
  }
}

/** O caminho de abertura desta pessoa no estabelecimento aberto (`null`: o Início). */
export function lerCaminhoDeAbertura(): string | null {
  try {
    const dono = donoDaAbertura(localStorage.getItem(CHAVE_DO_PARCEIRO))
    const caminho = dono ? localStorage.getItem(`${PREFIXO}:${dono}`) : null

    return caminho && caminho.startsWith('/') && !caminho.startsWith('//') ? caminho : null
  } catch {
    return null
  }
}
