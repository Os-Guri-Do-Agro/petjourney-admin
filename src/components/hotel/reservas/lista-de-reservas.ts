/**
 * A lista de reservas do hotel em grupos (teste do Luís, 10/12/2026: "melhorar visual e organização
 * da lista de reservas"). Funções puras, sem tela, para a regra ter teste.
 *
 * - **Próximas**: por dia da entrada, na ordem da API (entrada crescente, a mais próxima primeiro).
 *   O que entrou antes de hoje (quem está na casa, quem atrasou, quem saiu ontem) fica num grupo só,
 *   no alto, antes do "Hoje".
 * - **Histórico**: por mês da entrada, do mais recente para o mais antigo; dentro do mês, a entrada
 *   mais recente primeiro. A API só ordena por entrada crescente (com cursor), então o histórico é
 *   lido um mês por vez, para trás, com `de` e `ate`: a janela de um mês traz também quem entrou
 *   antes e saiu nele, e esse fica no mês em que entrou.
 *
 * Datas são `AAAA-MM-DD` e instantes vêm em ISO com o offset da casa: a data e a hora são as da
 * parede da casa (a parte do texto), nunca as do fuso do navegador.
 */
import type { ItemDaLista } from '@/service/parceiro/hotel-reservas-service'

/** `AAAA-MM-DD` de uma data do calendário do navegador (o "hoje" da grade e do mapa). */
export function isoDoDia(data: Date) {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`
}

/** `AAAA-MM-DD` mais `n` dias (negativo volta). */
export function somarDias(dia: string, n: number) {
  const [ano, mes, d] = dia.split('-').map(Number)
  return isoDoDia(new Date(ano!, mes! - 1, d! + n))
}

/** Dias de calendário de `de` até `ate` (`AAAA-MM-DD`); negativo quando `ate` vem antes. */
export function diasEntre(de: string, ate: string) {
  const [a1, m1, d1] = de.split('-').map(Number)
  const [a2, m2, d2] = ate.split('-').map(Number)
  return Math.round((Date.UTC(a2!, m2! - 1, d2!) - Date.UTC(a1!, m1! - 1, d1!)) / 86_400_000)
}

/** A data da parede da casa de um instante da API. */
export const diaDoInstante = (instante: string) => instante.slice(0, 10)

/** O mês (`AAAA-MM`) da parede da casa de um instante da API. */
export const mesDoInstante = (instante: string) => instante.slice(0, 7)

type ComEntrada = { entradaPrevista: string }

export type GrupoDoDia<T> = {
  /** `antes` para o grupo do que entrou antes de hoje; senão, o dia (`AAAA-MM-DD`). */
  chave: string
  /** O dia da entrada; `null` no grupo do que entrou antes de hoje. */
  dia: string | null
  itens: T[]
}

/** Próximas: um grupo por dia da entrada, mantendo a ordem da API; o que entrou antes de hoje no alto. */
export function agruparPorDia<T extends ComEntrada>(itens: readonly T[], hoje: string) {
  const antes: T[] = []
  const porDia = new Map<string, T[]>()

  for (const item of itens) {
    const dia = diaDoInstante(item.entradaPrevista)
    if (dia < hoje) {
      antes.push(item)
      continue
    }
    porDia.set(dia, [...(porDia.get(dia) ?? []), item])
  }

  const grupos: GrupoDoDia<T>[] = [...porDia.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dia, doDia]) => ({ chave: dia, dia, itens: doDia }))

  return antes.length ? [{ chave: 'antes', dia: null, itens: antes }, ...grupos] : grupos
}

export type GrupoDoMes<T> = {
  /** `AAAA-MM`. */
  chave: string
  itens: T[]
}

/** Histórico: um grupo por mês da entrada, do mais recente; no mês, a entrada mais recente primeiro. */
export function agruparPorMes<T extends ComEntrada & { id: string }>(itens: readonly T[]) {
  const porMes = new Map<string, T[]>()

  for (const item of itens) {
    const mes = mesDoInstante(item.entradaPrevista)
    porMes.set(mes, [...(porMes.get(mes) ?? []), item])
  }

  return [...porMes.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(
      ([mes, doMes]): GrupoDoMes<T> => ({
        chave: mes,
        itens: [...doMes].sort(
          (a, b) => b.entradaPrevista.localeCompare(a.entradaPrevista) || b.id.localeCompare(a.id),
        ),
      }),
    )
}

/** O mês anterior a `AAAA-MM`. */
export function mesAnterior(mes: string) {
  const [ano, m] = mes.split('-').map(Number)
  return m === 1 ? `${ano! - 1}-12` : `${ano}-${String(m! - 1).padStart(2, '0')}`
}

/**
 * A janela de um mês para a lista da API (`de` e `ate`, inclusive): o mês inteiro, e o mês de hoje
 * só até hoje (o que entra depois de hoje mora nas Próximas).
 */
export function janelaDoMes(mes: string, hoje: string) {
  const [ano, m] = mes.split('-').map(Number)
  const ultimo = isoDoDia(new Date(ano!, m!, 0))
  return { de: `${mes}-01`, ate: ultimo < hoje ? ultimo : hoje }
}

/** Só as reservas que entraram no mês (a janela traz também quem entrou antes e saiu nele). */
export function doMes<T extends ComEntrada>(itens: readonly T[], mes: string) {
  return itens.filter((item) => mesDoInstante(item.entradaPrevista) === mes)
}

/** Falta o sinal: pendente ou confirmada, com o pago abaixo dele. Só com `hotel.valores` (sem os campos, nunca). */
export function faltaSinal(item: ItemDaLista) {
  return (
    (item.status === 'PENDENTE' || item.status === 'CONFIRMADA') &&
    typeof item.pagoCentavos === 'number' &&
    typeof item.sinalCentavos === 'number' &&
    item.pagoCentavos < item.sinalCentavos
  )
}

/** O que a documentação diz na lista: só o que cobra ação (a dispensada e a em dia não aparecem). */
export type FaltaDeDocumento = 'AUSENTE' | 'VENCIDO' | 'VENCE_DURANTE'

export function faltaDocumento(selo: string | null | undefined): FaltaDeDocumento | null {
  return selo === 'AUSENTE' || selo === 'VENCIDO' || selo === 'VENCE_DURANTE' ? selo : null
}

/**
 * A janela da grade que dá o selo da documentação às Próximas: de ontem até a última entrada
 * carregada, no máximo 45 dias (o teto da grade). Sem reserva pendente ou confirmada, nada a pedir.
 */
export function janelaDoSelo(itens: readonly ItemDaLista[], hoje: string, maxDias = 45) {
  const vivas = itens.filter((i) => i.status === 'PENDENTE' || i.status === 'CONFIRMADA')
  if (!vivas.length) return null
  const de = somarDias(hoje, -1)
  const dias = vivas.map((i) => diaDoInstante(i.entradaPrevista)).sort()
  const ultima = dias[dias.length - 1]!
  const teto = somarDias(de, maxDias - 1)
  const ate = ultima < de ? de : ultima > teto ? teto : ultima
  return { de, ate }
}

const TERMINADAS = new Set(['ENCERRADA', 'CANCELADA', 'NAO_COMPARECEU'])

/**
 * No grupo do que entrou antes de hoje, as vivas (na casa, atrasadas, pendentes) primeiro e as que
 * terminaram (saíram ontem, canceladas) depois; no resto, a ordem da API.
 */
export function vivasPrimeiro<T extends { status: string }>(itens: readonly T[]) {
  return [...itens].sort(
    (a, b) => Number(TERMINADAS.has(a.status)) - Number(TERMINADAS.has(b.status)),
  )
}

/** A entrada passou e a reserva não entrou: pede o balcão (confirmar, receber ou dar o não comparecimento). */
const ESPERADAS = new Set(['PENDENTE', 'CONFIRMADA'])

/**
 * O grupo de antes de hoje em duas partes: as que ainda esperam a entrada (pedem o balcão) e o
 * resto (quem está na casa, depois as que terminaram), que a lista pode recolher.
 */
export function separarAntes<T extends { status: string }>(itens: readonly T[]) {
  return {
    esperadas: itens.filter((r) => ESPERADAS.has(r.status)),
    resto: vivasPrimeiro(itens.filter((r) => !ESPERADAS.has(r.status))),
  }
}
