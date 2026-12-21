/**
 * O aviso do convite para a equipe no sino (`PARCEIRO_CONVITE_EQUIPE`; E1-06 e a promoção a dono,
 * PJ-67NL9J). A API manda o aviso para a conta que já existe com o e-mail convidado, com `dados`
 * `parceiroId`, `parceiroNome`, `conviteId`, `papel` e `expiraEm`, e de propósito sem o token do
 * link: aviso, nunca porta (ter a conta não prova a posse do e-mail).
 *
 * Até 21/12/2026 o tipo não tinha rota no sino e o toque só marcava como lido ("ao clicar no
 * convite não acontece nada", teste do guia dos Revisados, item 39). Agora abre os convites desta
 * conta (`/parceiro/convite`, sem token): a promoção a dono tem "Recusar" e "Aceitar" ali mesmo, e
 * o convite de entrada diz para abrir o link do e-mail.
 */
import { ROTA_DO_CONVITE } from '@/router/convite-da-equipe'

export const AVISO_DO_CONVITE = 'PARCEIRO_CONVITE_EQUIPE'

export const ICONE_DOS_AVISOS_DO_CONVITE: Record<string, string> = {
  [AVISO_DO_CONVITE]: 'ph ph-envelope-simple',
}

/** O toque do aviso do convite; `null`: o aviso não é dele. */
export function rotaDoAvisoDoConvite(aviso: { tipo: string }): string | null {
  return aviso.tipo === AVISO_DO_CONVITE ? ROTA_DO_CONVITE : null
}
