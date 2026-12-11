/**
 * As contas da ficha da entrada na estadia, sem Vue (item 13.1 do teste do Luís, 10/12/2026: "as
 * autorizações estão visualmente muito confusas"). A linha "Banho: sim; Passeio: sim; ...; Transporte:
 * não" vira duas listas, o que pode e o que não pode, na ordem do check-in.
 */
import {
  AUTORIZACOES,
  type Autorizacao,
  type Hospedagem,
} from '@/service/parceiro/hotel-estadia-service'

export type AutorizacaoDaFicha = Hospedagem['autorizacoes'][number]

/** A posição de cada tipo na ordem do check-in; o tipo que a tela não conhece vai para o fim. */
function posicao(kind: Autorizacao) {
  const indice = AUTORIZACOES.indexOf(kind)
  return indice === -1 ? AUTORIZACOES.length : indice
}

/**
 * As autorizações em duas listas, na ordem do check-in: `sim` (com o limite do veterinário, quando
 * tem) e `nao`. Repetida (a mesma gravada duas vezes), vale a mais nova.
 */
export function autorizacoesDaFicha(lista: readonly AutorizacaoDaFicha[]) {
  const porTipo = new Map<Autorizacao, AutorizacaoDaFicha>()
  for (const autorizacao of lista) {
    const anterior = porTipo.get(autorizacao.kind)
    if (!anterior || Date.parse(autorizacao.registradaEm) >= Date.parse(anterior.registradaEm))
      porTipo.set(autorizacao.kind, autorizacao)
  }
  const ordenadas = [...porTipo.values()].sort((a, b) => posicao(a.kind) - posicao(b.kind))
  return {
    sim: ordenadas.filter((autorizacao) => autorizacao.concedida),
    nao: ordenadas.filter((autorizacao) => !autorizacao.concedida),
  }
}
