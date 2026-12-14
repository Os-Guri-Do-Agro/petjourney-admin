/**
 * A procura de vaga no mapa do hotel (pedido do Luís, 14/12/2026): "quando eu seleciono o filtro, a
 * acomodação disponível deveria aparecer com mais importância; tem uma ala disponível, mas ela está
 * no fim da fila, e o usuário pode não ver".
 *
 * O mapa continua sendo a planta da casa, corredor por corredor, mas na ordem da procura: primeiro
 * os corredores com acomodação livre para o animal do filtro, depois os que servem para ele mas
 * estão cheios no período, e por último, à parte, os que não servem para ele de jeito nenhum
 * (porte ou espécie). Dentro de cada grupo vale a ordem da casa.
 *
 * Com o filtro limpo (pedido do Luís, 14/12/2026: "uma opção de limpar filtro que mostra todas as
 * acomodações"), o mapa é a casa inteira, na ordem dela, sem o "serve" e o "não serve".
 */
import type { EspecieDaCasa, PorteDaCasa } from '@/service/parceiro/hotel-casa-service'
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

/** A API manda até 3 reservas de cada acomodação no período (`conflitos`): com 3, pode haver mais. */
export const RESERVAS_NO_LADRILHO = 3

/** Livre no período e serve para o animal: é onde ele pode ficar. */
export const livreParaOAnimal = (v: ComImpedimentos) => v.impedimentos.length === 0

/**
 * O animal que a tela manda com o filtro limpo. A API só responde o mapa com um animal
 * (`pacienteId` OU `porte` + `especie`, senão 400), mas a situação de cada acomodação (livre,
 * reservada, ocupada, parada) não depende dele: o animal só acrescenta os impedimentos de porte,
 * espécie e capacidade (`regras/disponibilidade.ts` da API), que a tela tira
 * (`semOsLimitesDoAnimal`). Lacuna D1 de dezembro: a API aceitar o mapa sem animal.
 */
export const ANIMAL_DA_CASA_INTEIRA: Readonly<{ porte: PorteDaCasa; especie: EspecieDaCasa }> = {
  porte: 'MINI',
  especie: 'CACHORRO',
}

/** A vaga sem os limites do animal: com o filtro limpo, só a ocupação no período conta. */
export function semOsLimitesDoAnimal<V extends ComImpedimentos>(v: V): V {
  return v.impedimentos.some((i) => LIMITES_DO_ANIMAL.has(i))
    ? { ...v, impedimentos: v.impedimentos.filter((i) => !LIMITES_DO_ANIMAL.has(i)) }
    : v
}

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
