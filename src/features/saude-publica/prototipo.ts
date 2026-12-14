/**
 * Saúde pública: protótipo para as apresentações à Câmara de Campo Grande e à Subea (Ofícios 001 e
 * 002/2026, 17/11/2026).
 *
 * O módulo inteiro roda sobre dados ilustrativos (`dados.ts`), sem API, e mostra o que os ofícios
 * prometem ao município: o painel por região e bairro, o piloto com a Subea, as campanhas avisadas
 * aos tutores, as ONGs com a adoção que leva o histórico, e o relatório de 90 dias.
 *
 * **Só fora da produção** (pedidos do Luís, 18/11/2026: "na branch de develop deixe ele aberto", e
 * 14/12/2026: "quando em produção ele não deve aparecer"): no `npm run dev` e no build do `develop`
 * (portal-dev), o espaço fica no menu de todos. No build da `main` ele não aparece no menu e o
 * endereço (`/saude-publica`) volta ao Início; até 14/12 abria para quem digitasse o endereço.
 * "Sair do protótipo" volta ao Início. A marca que uma versão antiga gravava no navegador é apagada
 * na primeira leitura.
 */
import { FORA_DA_PRODUCAO } from '@/utils/versao'

const CHAVE_ANTIGA = 'pj.prototipo.saude-publica'

let antigaApagada = false

function apagarMarcaAntiga() {
  if (antigaApagada) return
  antigaApagada = true
  try {
    localStorage.removeItem(CHAVE_ANTIGA)
  } catch {
    /* Armazenamento bloqueado: não há marca para apagar. */
  }
}

/** O caminho é de uma tela do protótipo. */
export function noPrototipoDeSaudePublica(caminho: string) {
  apagarMarcaAntiga()
  return caminho === '/saude-publica' || caminho.startsWith('/saude-publica/')
}

/** O espaço aparece no menu só fora da produção. */
export function saudePublicaNoMenu(foraDaProducao = FORA_DA_PRODUCAO) {
  return foraDaProducao
}

/** Em produção, as telas do protótipo não abrem: a guarda do router manda ao Início. */
export function saudePublicaFechada(caminho: string, foraDaProducao = FORA_DA_PRODUCAO) {
  return !foraDaProducao && noPrototipoDeSaudePublica(caminho)
}
