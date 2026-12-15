/**
 * O Financeiro ainda está em teste: só aparece fora da produção (pedido do Luís, 15/12/2026:
 * "esconder o módulo financeiro em produção, mostrar apenas em develop").
 *
 * No `npm run dev` e no build do `develop` (portal-dev), nada muda. No build da `main`, a conta
 * entra no portal sem as permissões do dinheiro, como se o papel dela não as tivesse. Com isso,
 * tudo o que já se guia por elas se fecha junto, sem uma regra em cada tela:
 * - o espaço Financeiro sai do menu e da busca, e os endereços (`/clinica/caixa`,
 *   `/clinica/financeiro`, `/clinica/repasses`, `/clinica/recebiveis`, `/clinica/notas-fiscais`)
 *   voltam ao Início pela guarda do router (`navegacao/rotas-dos-modulos.ts`);
 * - a conta some da agenda, do atendimento e do mapa do hotel;
 * - o hotel confirma e faz o check-out sem a forma do pagamento, como faz para o cuidador.
 *
 * `hotel.valores` e `hotel.faturamento` são do Hotel (o preço da diária e a receita do resumo) e
 * ficam. Para liberar o Financeiro na produção, `financeiroAberto` passa a devolver `true`.
 */
import type { Permissao } from '@/service/parceiro/acesso-service'
import { FORA_DA_PRODUCAO } from '@/utils/versao'

/** As permissões do dinheiro da casa: caixa, gestão, preços, nota fiscal e repasse. */
export const PERMISSOES_DO_FINANCEIRO: ReadonlySet<Permissao> = new Set<Permissao>([
  'caixa.operar',
  'financeiro.ler',
  'financeiro.gerir',
  'precos.gerir',
  'fiscal.emitir',
  'repasse.proprio',
])

/** O Financeiro aparece: fora da produção, sim; na `main`, não. */
export function financeiroAberto(foraDaProducao = FORA_DA_PRODUCAO) {
  return foraDaProducao
}

/** As permissões que o portal usa: na produção, sem as do dinheiro. */
export function permissoesNoPortal(
  permissoes: readonly Permissao[],
  foraDaProducao = FORA_DA_PRODUCAO,
): readonly Permissao[] {
  return financeiroAberto(foraDaProducao)
    ? permissoes
    : permissoes.filter((permissao) => !PERMISSOES_DO_FINANCEIRO.has(permissao))
}
