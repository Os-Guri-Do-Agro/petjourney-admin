/**
 * As telas numa resposta (guia `bff-telas.md`, dezembro de 2026): a demonstração responde as rotas
 * novas para as telas continuarem abrindo nela.
 *
 * - Painel do hotel (`telas/painel`, PJ-LJEOMH): a clínica da demonstração não tem o Hotel (o
 *   módulo vem fora da categoria em `base/clinica.ts`), e a API responde 403 `MODULO_INATIVO` a quem
 *   não tem o módulo. O portal nem abre o painel sem o módulo (`rotas-dos-modulos.ts`).
 */
import { erro, rota } from '../roteador'

export function registrarTelas() {
  rota('GET', '/parceiro/portal/hotel/telas/painel', () =>
    erro(403, 'MODULO_INATIVO', 'Este módulo não está ativo para o seu estabelecimento.', {
      reason: 'SEM_MODULO',
    }),
  )
}
