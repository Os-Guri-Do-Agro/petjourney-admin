/**
 * Promover a DONO pede o aceite da pessoa (PJ-67NL9J, guia `sem-flags-portal-cms-app-site.md`,
 * "Promover a DONO pede o aceite"): o `PATCH` da equipe não muda mais o papel, sai um convite de
 * DONO preso à conta do membro. Na lista da equipe esse convite vem em `convites` com `promocaoDe`
 * (o `usuarioId` do membro); os convites de entrada vêm com `promocaoDe: null`.
 *
 * A tela mostra a promoção na linha do membro ("Aguardando a pessoa aceitar", reenviar e cancelar
 * no menu dela), e não na lista de convites, que é de quem ainda vai entrar.
 */
import type { ConvitePendenteDto } from '@/service/contrato/openapi'

/** O convite de DONO que espera o aceite deste membro, se houver. */
export function promocaoDoMembro(
  convites: readonly ConvitePendenteDto[] | undefined,
  usuarioId: string,
): ConvitePendenteDto | null {
  return convites?.find((convite) => convite.promocaoDe === usuarioId) ?? null
}

/** Os convites de quem ainda vai entrar na equipe (sem as promoções). */
export function convitesDeEntrada(
  convites: readonly ConvitePendenteDto[] | undefined,
): ConvitePendenteDto[] {
  return (convites ?? []).filter((convite) => !convite.promocaoDe)
}
