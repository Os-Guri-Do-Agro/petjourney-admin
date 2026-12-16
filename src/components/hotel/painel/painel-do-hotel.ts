/**
 * As contas do painel do hotel (PJ-LJEOMH), separadas da tela para o teste ler sem montar nada.
 *
 * Tudo sai de uma resposta só (`GET .../hotel/telas/painel`): os hóspedes, a prancheta do dia, a
 * passagem do turno, as reservas de hoje e as saídas com o que trava o check-out. Aqui não há
 * relógio nem catálogo: o dia é o `hoje` da casa que a API manda, e cada data já vem com o offset
 * da casa.
 */
import { diaDaParede } from '@/components/hotel/rotina/rotina-do-hotel'
import type { Hospede } from '@/service/parceiro/hotel-estadia-service'
import type { ItemDaLista } from '@/service/parceiro/hotel-reservas-service'
import type {
  Prancheta,
  TarefaDaPrancheta,
  TurnoAtual,
} from '@/service/parceiro/hotel-rotina-service'
import type { SaidaDoPainel } from '@/service/parceiro/telas-service'

/* ------------------------------------------------------------------------------- chegam hoje */

/** Quem entra hoje: reserva pendente ou confirmada com a entrada prevista para o dia da casa. */
export function chegamHoje(reservas: readonly ItemDaLista[], hoje: string): ItemDaLista[] {
  return reservas
    .filter(
      (reserva) =>
        (reserva.status === 'PENDENTE' || reserva.status === 'CONFIRMADA') &&
        diaDaParede(reserva.entradaPrevista) === hoje,
    )
    .sort((um, outro) => um.entradaPrevista.localeCompare(outro.entradaPrevista))
}

/** O animal que dá nome à reserva (o principal; sem papel marcado, o primeiro). */
export function animalPrincipal(reserva: ItemDaLista) {
  return (
    reserva.animais.find((animal) => animal.papel === 'PRINCIPAL') ?? reserva.animais[0] ?? null
  )
}

/** Os outros animais da mesma reserva ("com Amora"). */
export function acompanhantes(reserva: ItemDaLista) {
  const principal = animalPrincipal(reserva)
  return reserva.animais.filter((animal) => animal !== principal)
}

/* -------------------------------------------------------------------------------- saem hoje */

export type SaidaNoPainel = {
  saida: SaidaDoPainel
  nome: string
  especie: string | null
  fotoUrl: string | null
  acomodacaoNome: string
}

/**
 * As saídas de hoje com o rosto de quem sai. O nome e a foto vêm do hóspede (a primeira página da
 * lista); fora dela, da reserva de hoje; sem nenhum dos dois, a linha fica só com a hora e o que
 * trava (a tela escreve "Hóspede").
 */
export function saidasNoPainel(
  saidas: readonly SaidaDoPainel[],
  hospedes: readonly Hospede[],
  reservas: readonly ItemDaLista[],
): SaidaNoPainel[] {
  const porEstadia = new Map(hospedes.map((hospede) => [hospede.hospedagemId, hospede]))
  const porReserva = new Map(reservas.map((reserva) => [reserva.id, reserva]))

  return [...saidas]
    .sort((uma, outra) => uma.saidaPrevista.localeCompare(outra.saidaPrevista))
    .map((saida) => {
      const hospede = porEstadia.get(saida.hospedagemId)
      const reserva = porReserva.get(saida.reservaId)
      const animal = reserva?.animais.find((item) => item.pacienteId === saida.pacienteId)

      return {
        saida,
        nome: hospede?.pacienteNome ?? animal?.nome ?? '',
        especie: hospede?.especie ?? animal?.especie ?? null,
        fotoUrl: hospede?.fotoUrl ?? null,
        acomodacaoNome: hospede?.acomodacaoNome ?? reserva?.acomodacao.nome ?? '',
      }
    })
}

/** Sem impedimento e sem saldo a receber: o check-out pode ser feito agora. */
export function prontaParaSair(saida: SaidaDoPainel) {
  return saida.impedimentos.length === 0 && !((saida.saldoCentavos ?? 0) > 0)
}

/* --------------------------------------------------------------------------------- na casa */

/** As tarefas da prancheta numa lista só, na ordem das rondas. */
export function tarefasDaPrancheta(prancheta: Prancheta | null): TarefaDaPrancheta[] {
  return (prancheta?.rondas ?? []).flatMap((ronda) => ronda.grupos.flatMap((grupo) => grupo.linhas))
}

const porHora = (uma: TarefaDaPrancheta, outra: TarefaDaPrancheta) =>
  uma.previstaPara.localeCompare(outra.previstaPara)

/** As doses ainda por dar, por estadia, da mais cedo para a mais tarde (as atrasadas inclusive). */
export function remediosPendentes(prancheta: Prancheta | null): Map<string, TarefaDaPrancheta[]> {
  const mapa = new Map<string, TarefaDaPrancheta[]>()
  for (const tarefa of tarefasDaPrancheta(prancheta)) {
    if (tarefa.kind !== 'MEDICACAO' || tarefa.status !== 'PENDENTE') continue
    mapa.set(tarefa.hospedagemId, [...(mapa.get(tarefa.hospedagemId) ?? []), tarefa])
  }
  for (const doses of mapa.values()) doses.sort(porHora)
  return mapa
}

/** As ocorrências graves sem ligação ao responsável, por estadia (do turno). */
export function ocorrenciasPorEstadia(turno: TurnoAtual | null): Map<string, number> {
  const mapa = new Map<string, number>()
  for (const ocorrencia of turno?.ocorrenciasSemContato ?? [])
    mapa.set(ocorrencia.hospedagemId, (mapa.get(ocorrencia.hospedagemId) ?? 0) + 1)
  return mapa
}

/**
 * O peso que ordena "Na casa": ligação primeiro (é o único trabalho que não se resolve andando
 * pelo corredor), remédio atrasado, boletim parado, remédio na hora, remédio mais tarde, e por fim
 * quem está bem. Empate: pela acomodação, com o número em ordem de gente ("Baia 2" antes de "Baia 10").
 */
export function pesoNaCasa(fatos: {
  ocorrencia: boolean
  remedio: TarefaDaPrancheta['situacao'] | null
  boletimRetido: boolean
}) {
  if (fatos.ocorrencia) return 0
  if (fatos.remedio === 'ATRASADA') return 1
  if (fatos.boletimRetido) return 2
  if (fatos.remedio === 'NA_JANELA') return 3
  if (fatos.remedio) return 4
  return 5
}

export type HospedeNoPainel = {
  hospede: Hospede
  ocorrencias: number
  remedio: TarefaDaPrancheta | null
  peso: number
}

export function naCasa(
  hospedes: readonly Hospede[],
  ocorrencias: ReadonlyMap<string, number>,
  remedios: ReadonlyMap<string, TarefaDaPrancheta[]>,
): HospedeNoPainel[] {
  return hospedes
    .map((hospede) => {
      const remedio = remedios.get(hospede.hospedagemId)?.[0] ?? null
      const quantas = ocorrencias.get(hospede.hospedagemId) ?? 0
      return {
        hospede,
        ocorrencias: quantas,
        remedio,
        peso: pesoNaCasa({
          ocorrencia: quantas > 0,
          remedio: remedio?.situacao ?? null,
          boletimRetido: hospede.boletimRetido,
        }),
      }
    })
    .sort(
      (um, outro) =>
        um.peso - outro.peso ||
        um.hospede.acomodacaoNome.localeCompare(outro.hospede.acomodacaoNome, undefined, {
          numeric: true,
        }),
    )
}

/** As noites desde a entrada, contadas pelo dia da casa (a primeira noite conta desde a entrada). */
export function noitesNaCasa(entradaEm: string, hoje: string) {
  const [a1, m1, d1] = diaDaParede(entradaEm).split('-').map(Number)
  const [a2, m2, d2] = hoje.split('-').map(Number)
  const dias = Math.round(
    (Date.UTC(a2 ?? 1970, (m2 ?? 1) - 1, d2 ?? 1) - Date.UTC(a1 ?? 1970, (m1 ?? 1) - 1, d1 ?? 1)) /
      86_400_000,
  )
  return Math.max(1, dias)
}

/* --------------------------------------------------------------------------- o que pede ação */

/** Uma linha da pauta, ainda sem texto: o que é, de quem e onde se resolve. */
export type AssuntoDaPauta =
  | { tipo: 'ocorrencia'; hospedagemId: string; pacienteNome: string; quantas: number }
  | { tipo: 'boletim'; hospede: Hospede }
  | { tipo: 'rotina'; atrasadas: number; medicacoes: number; tom: 'risco' | 'atencao' | 'neutro' }

/**
 * O que alguém precisa fazer agora. As ocorrências graves sem contato vêm do turno, **todas** (a
 * passagem traz as graves sempre inteiras, mesmo cortada): uma linha por estadia, com o nome que a
 * ocorrência carrega, esteja o hóspede na primeira página da lista ou não. O boletim retido entra
 * só onde não há ocorrência (é ela que o segura). A rotina atrasada é uma linha só, no tom da API.
 */
export function assuntosDaPauta(
  turno: TurnoAtual | null,
  hospedes: readonly Hospede[],
  prancheta: Prancheta | null,
): AssuntoDaPauta[] {
  const assuntos: AssuntoDaPauta[] = []
  const comOcorrencia = new Map<string, { pacienteNome: string; quantas: number }>()

  for (const ocorrencia of turno?.ocorrenciasSemContato ?? []) {
    const atual = comOcorrencia.get(ocorrencia.hospedagemId)
    comOcorrencia.set(ocorrencia.hospedagemId, {
      pacienteNome: atual?.pacienteNome ?? ocorrencia.pacienteNome,
      quantas: (atual?.quantas ?? 0) + 1,
    })
  }

  for (const [hospedagemId, { pacienteNome, quantas }] of comOcorrencia)
    assuntos.push({ tipo: 'ocorrencia', hospedagemId, pacienteNome, quantas })

  for (const hospede of hospedes)
    if (hospede.boletimRetido && !comOcorrencia.has(hospede.hospedagemId))
      assuntos.push({ tipo: 'boletim', hospede })

  if (prancheta && prancheta.atrasadas > 0)
    assuntos.push({
      tipo: 'rotina',
      atrasadas: prancheta.atrasadas,
      medicacoes: prancheta.medicacoesAtrasadas,
      tom: prancheta.tom === 'RISCO' ? 'risco' : prancheta.tom === 'ATENCAO' ? 'atencao' : 'neutro',
    })

  return assuntos
}

/* ----------------------------------------------------------------------------- bem-estar */

/** As doses de hoje (feitas, recusadas e puladas também: são informação), em ordem de relógio. */
export function dosesDeHoje(prancheta: Prancheta | null, hoje: string) {
  return tarefasDaPrancheta(prancheta)
    .filter((tarefa) => tarefa.kind === 'MEDICACAO' && tarefa.dia === hoje)
    .sort(porHora)
}

/**
 * Os cuidados de hoje ainda em aberto (curativo, compressa), em ordem de relógio. Os atrasados de
 * outros dias que a prancheta também traz ficam na linha da rotina atrasada, na pauta: aqui eles
 * repetiam o mesmo colírio às 09:00 e às 21:00 de cada dia, sem dizer de que dia.
 */
export function cuidadosEmAberto(prancheta: Prancheta | null, hoje: string) {
  return tarefasDaPrancheta(prancheta)
    .filter(
      (tarefa) => tarefa.kind === 'CUIDADO' && tarefa.status === 'PENDENTE' && tarefa.dia === hoje,
    )
    .sort(porHora)
}

/** O que mais se cortou na resposta do painel: a tela avisa e pede a rota de sempre. */
export function passagemCortada(turno: TurnoAtual | null) {
  return Boolean(turno?.pendenciasTruncado || turno?.passagemRecebida?.pendenciasTruncado)
}
