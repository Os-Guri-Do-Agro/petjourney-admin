/**
 * Os nomes de um horário do `meu-dia` (PJ-ME2D4S, guia `bff-telas.md`, seção 1): o tipo de
 * atendimento e quem atende vêm no próprio item (`tipoNome`, `profissionalNome`). O Início e o Meu
 * dia não pedem mais `tipos-de-atendimento` e `profissionais` só para trocar id por nome.
 *
 * Tipo ou profissional apagado vem sem o nome (campo ausente): a linha diz "Atendimento" ou
 * "Profissional", nunca o id. Item sem o id não tem o que nomear e fica sem a parte.
 */
import type { ItemDoPainel } from '@/service/parceiro/painel-service'

type Traduzir = (chave: string) => string

export type NomesDoItem = { tipo: string; profissional: string }

export function nomesDoItem(
  item: Pick<ItemDoPainel, 'tipoId' | 'tipoNome' | 'profissionalId' | 'profissionalNome'>,
  t: Traduzir,
): NomesDoItem {
  return {
    tipo: item.tipoNome || (item.tipoId ? t('diaDaClinica.semNome.tipo') : ''),
    profissional:
      item.profissionalNome || (item.profissionalId ? t('diaDaClinica.semNome.profissional') : ''),
  }
}
