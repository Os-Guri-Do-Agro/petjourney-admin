/**
 * A resposta de uma ação da casa vai direto para a tela (teste do hotel, 1.1, 10/12/2026: "o
 * botão demora 1 a 2 s para trocar o texto depois do carregando"). Cada aba devolve uma mudança
 * (`MudancaDaCasa`) feita com a resposta da API; a tela da casa aplica na hora, junto com o fim do
 * carregando, e só então relê a casa sem pressa (contagens e nomes que a API recalcula).
 *
 * `arrumarCasa` refaz na hora o que depende das acomodações: quantas cada corredor, tipo e tabela
 * têm (o apagar deles depende disso) e o nome do corredor, do tipo e da tabela em cada acomodação.
 */
import type { CasaDoHotel } from '@/service/parceiro/hotel-casa-service'

export type MudancaDaCasa = (casa: CasaDoHotel) => CasaDoHotel

/** As listas da casa que têm itens com `id`. */
export type ListaDaCasa =
  | 'blocos'
  | 'tipos'
  | 'acomodacoes'
  | 'tarifas'
  | 'temporadas'
  | 'servicos'
  | 'exigencias'

type ItemDa<L extends ListaDaCasa> = NonNullable<CasaDoHotel[L]>[number]

function lista<L extends ListaDaCasa>(casa: CasaDoHotel, qual: L): ItemDa<L>[] {
  return [...((casa[qual] ?? []) as ItemDa<L>[])]
}

/** O item salvo no lugar do antigo (ou no fim, quando é novo). */
export function salvarNaCasa<L extends ListaDaCasa>(qual: L, item: ItemDa<L>): MudancaDaCasa {
  return (casa) => {
    const itens = lista(casa, qual)
    const onde = itens.findIndex((i) => i.id === item.id)
    if (onde >= 0) itens[onde] = item
    else itens.push(item)
    return { ...casa, [qual]: itens }
  }
}

/** O item apagado sai da lista. */
export function tirarDaCasa(qual: ListaDaCasa, id: string): MudancaDaCasa {
  return (casa) => ({ ...casa, [qual]: lista(casa, qual).filter((i) => i.id !== id) })
}

/** A lista inteira na ordem nova (mover corredor ou tipo devolve a lista já reordenada). */
export function ordenarNaCasa<L extends 'blocos' | 'tipos'>(
  qual: L,
  itens: ItemDa<L>[],
): MudancaDaCasa {
  return (casa) => ({ ...casa, [qual]: itens })
}

/** Contagens e nomes que dependem das acomodações, refeitos com a lista da tela. */
export function arrumarCasa(casa: CasaDoHotel): CasaDoHotel {
  const contar = (campo: 'blocoId' | 'tipoId' | 'tarifaId', id: string) =>
    casa.acomodacoes.filter((a) => a[campo] === id).length
  const nome = (itens: readonly { id: string; nome: string }[] | undefined, id?: string) =>
    id ? itens?.find((i) => i.id === id)?.nome : undefined

  return {
    ...casa,
    blocos: casa.blocos.map((b) => ({ ...b, quantidadeDeAcomodacoes: contar('blocoId', b.id) })),
    tipos: casa.tipos.map((tp) => ({ ...tp, quantidadeDeAcomodacoes: contar('tipoId', tp.id) })),
    ...(casa.tarifas
      ? {
          tarifas: casa.tarifas.map((tr) => ({
            ...tr,
            quantidadeDeAcomodacoes: contar('tarifaId', tr.id),
          })),
        }
      : {}),
    acomodacoes: casa.acomodacoes.map((a) => ({
      ...a,
      blocoNome: nome(casa.blocos, a.blocoId) ?? a.blocoNome,
      tipoNome: nome(casa.tipos, a.tipoId) ?? a.tipoNome,
      ...(a.tarifaId ? { tarifaNome: nome(casa.tarifas, a.tarifaId) ?? a.tarifaNome } : {}),
    })),
  }
}
