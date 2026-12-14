/**
 * A procura de vaga no mapa do hotel (pedido do Luís, 14/12/2026): "quando eu seleciono o filtro, a
 * acomodação disponível deveria aparecer com mais importância; tem uma ala disponível, mas ela está
 * no fim da fila, e o usuário pode não ver".
 *
 * O mapa continua sendo a planta da casa, corredor por corredor, mas na ordem da procura: primeiro
 * os corredores com acomodação livre para o animal do filtro, depois os que servem para ele mas
 * estão cheios no período, e por último, à parte, os que não servem para ele de jeito nenhum
 * (porte ou espécie). Dentro de cada grupo vale a ordem da casa.
 */
import type { Impedimento, VagaDoMapa } from '@/service/parceiro/hotel-reservas-service'

/** O que é limite do animal (porte, espécie, quantos cabem), e não da ocupação no período. */
export const LIMITES_DO_ANIMAL: ReadonlySet<Impedimento> = new Set<Impedimento>([
  'PORTE',
  'ESPECIE',
  'CAPACIDADE',
])

type ComImpedimentos = Pick<VagaDoMapa, 'impedimentos'>

/** Serve para o animal do filtro, livre ou não no período. */
export const serveAoAnimal = (v: ComImpedimentos) =>
  !v.impedimentos.some((i) => LIMITES_DO_ANIMAL.has(i))

/** Livre no período e serve para o animal: é onde ele pode ficar. */
export const livreParaOAnimal = (v: ComImpedimentos) => v.impedimentos.length === 0

/**
 * O tipo da acomodação quando ele acrescenta algo ao nome: "Baia 1" já diz que é baia, "Gaiola 1"
 * do tipo Suíte não diz.
 */
export function tipoQueAcrescenta(nome: string, tipo: string | null | undefined, intl: string) {
  const limpo = tipo?.trim() ?? ''
  if (!limpo) return ''
  return nome.trim().toLocaleLowerCase(intl).startsWith(limpo.toLocaleLowerCase(intl)) ? '' : limpo
}

export interface CorredorNoMapa<B> {
  id: string
  /** O corredor no cadastro da casa; `null` quando a casa não foi lida ou não o tem. */
  bloco: B | null
  vagas: VagaDoMapa[]
  /** Quantas estão livres e servem para o animal. */
  livres: number
  /** Quantas servem para o animal, livres ou não. */
  servem: number
}

/** As vagas do mapa por corredor, na ordem da casa (o corredor que a casa não tem vai no fim). */
export function porCorredor<B extends { id: string; ordem: number }>(
  vagas: readonly VagaDoMapa[],
  blocos: readonly B[],
): CorredorNoMapa<B>[] {
  const doId = new Map(blocos.map((b) => [b.id, b]))
  const grupos = new Map<string, VagaDoMapa[]>()
  for (const v of vagas) grupos.set(v.blocoId, [...(grupos.get(v.blocoId) ?? []), v])

  return [...grupos.entries()]
    .map(([id, doCorredor]) => ({
      id,
      bloco: doId.get(id) ?? null,
      vagas: doCorredor,
      livres: doCorredor.filter(livreParaOAnimal).length,
      servem: doCorredor.filter(serveAoAnimal).length,
    }))
    .sort(
      (a, b) =>
        (a.bloco?.ordem ?? Number.MAX_SAFE_INTEGER) - (b.bloco?.ordem ?? Number.MAX_SAFE_INTEGER),
    )
}

/**
 * A ordem da procura: `naFrente` traz os corredores com livre e, atrás deles, os que servem mas
 * estão cheios; `semLugar`, os que não servem para o animal (a tela os recolhe). A ordem da casa
 * vale dentro de cada grupo.
 */
export function ordemDaProcura<C extends { livres: number; servem: number }>(
  corredores: readonly C[],
): { naFrente: C[]; semLugar: C[] } {
  return {
    naFrente: [
      ...corredores.filter((c) => c.livres > 0),
      ...corredores.filter((c) => c.livres === 0 && c.servem > 0),
    ],
    semLugar: corredores.filter((c) => c.servem === 0),
  }
}
