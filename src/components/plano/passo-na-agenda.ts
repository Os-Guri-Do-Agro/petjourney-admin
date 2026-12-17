/**
 * O passo do plano na agenda e no pedido de exame (PJ-JX6DQV), sem tela: o que as gavetas de
 * agendar, ligar um horário e ligar um pedido decidem. A API é quem confere; aqui só se escolhe o
 * que mostrar primeiro.
 */
import type { AgendamentoDaAgendaDto } from '@/service/contrato/openapi'
import type { TipoDeAtendimento } from '@/service/parceiro/agenda-config-service'
import type { PedidoDeExame } from '@/service/parceiro/exames-service'
import { janelaDoPasso, somarDiasAoDia } from '@/service/parceiro/planos-service'

/**
 * O passo de retorno como as gavetas da agenda o recebem: da lista "a agendar" (a recepção, sem o
 * plano) ou do plano (o veterinário). Nada clínico: só quem, quando e com quem.
 */
export type PassoParaAgendar = {
  passoId: string
  pacienteId: string
  pacienteNome: string
  dataAlvo: string
  toleranciaDias: number
  profissionalId?: string | null
  profissionalNome?: string | null
}

/** O retorno do plano se marca num tipo de consulta ou de retorno (a API recusa os outros). */
const KINDS_DO_RETORNO: readonly TipoDeAtendimento['kind'][] = ['RETORNO', 'CONSULTA']

/** Os tipos que servem ao retorno, os de retorno primeiro. */
export function tiposDoRetorno(tipos: readonly TipoDeAtendimento[]) {
  return tipos
    .filter((tipo) => KINDS_DO_RETORNO.includes(tipo.kind))
    .sort((a, b) => KINDS_DO_RETORNO.indexOf(a.kind) - KINDS_DO_RETORNO.indexOf(b.kind))
}

/** O primeiro dia a sugerir: a data-alvo, ou hoje quando ela já passou. */
export function sugerirAPartirDe(passo: Pick<PassoParaAgendar, 'dataAlvo'>, hoje: string) {
  return passo.dataAlvo < hoje ? hoje : passo.dataAlvo
}

/**
 * Onde procurar os horários do paciente: o período do passo e mais um pouco (a agenda lê até 31
 * dias por vez). Com o passo vencido, também os próximos 30 dias a partir de hoje: o horário que a
 * recepção marcou depois do prazo aparece, e a API diz que está fora do período.
 */
export function intervalosDaBusca(
  passo: Pick<PassoParaAgendar, 'dataAlvo' | 'toleranciaDias'>,
  hoje: string,
) {
  const de = janelaDoPasso(passo).de
  const ate = somarDiasAoDia(de, 30)
  const intervalos = [{ de, ate }]
  if (hoje > ate) intervalos.push({ de: hoje, ate: somarDiasAoDia(hoje, 30) })
  else if (somarDiasAoDia(hoje, 14) > ate) {
    intervalos.push({ de: somarDiasAoDia(ate, 1), ate: somarDiasAoDia(hoje, 30) })
  }

  return intervalos
}

/**
 * Os horários do paciente que dá para ligar: dele, não cancelados nem falta, num tipo de consulta
 * ou de retorno (com os tipos lidos), do mais cedo. Sem repetir o que veio em dois intervalos.
 */
export function horariosDoPaciente(
  agendamentos: readonly AgendamentoDaAgendaDto[],
  pacienteId: string,
  tipos: readonly TipoDeAtendimento[],
) {
  const doRetorno = new Set(tiposDoRetorno(tipos).map((tipo) => tipo.id))
  const vistos = new Set<string>()

  return agendamentos
    .filter((item) => {
      if (vistos.has(item.id)) return false
      vistos.add(item.id)
      return (
        item.paciente.id === pacienteId &&
        item.status !== 'CANCELADO' &&
        item.status !== 'FALTA' &&
        (!tipos.length || doRetorno.has(item.tipoId))
      )
    })
    .sort((a, b) => a.inicio.localeCompare(b.inicio))
}

/** O horário cai no período do passo (pelo dia da clínica, que vem no texto com o offset). */
export function noPeriodo(
  inicio: string,
  passo: Pick<PassoParaAgendar, 'dataAlvo' | 'toleranciaDias'>,
) {
  const dia = inicio.slice(0, 10)
  const { de, ate } = janelaDoPasso(passo)

  return dia >= de && dia <= ate
}

/** O pedido tem todos os exames do passo (a API recusa o que falta: `FALTAM_EXAMES`). */
export function temOsExamesDoPasso(pedido: Pick<PedidoDeExame, 'exames'>, exameIds: string[]) {
  return exameIds.every((id) => pedido.exames.some((exame) => exame.exameId === id))
}

/**
 * Os pedidos que dá para ligar ao passo de exame: do paciente, não cancelados, pedidos a partir do
 * início do plano; os que têm os exames do passo primeiro, depois do mais novo. O que já está ligado
 * a outro passo do plano vai por último, marcado (um pedido vale para um passo só).
 */
export function pedidosParaOPasso(
  pedidos: readonly PedidoDeExame[],
  plano: {
    pacienteId: string
    iniciadoEm: string
    passos?: { id: string; pedidoDeExameId: string | null }[]
  },
  passo: { id: string; exameIds: string[] },
) {
  const ligados = new Set(
    (plano.passos ?? [])
      .filter((outro) => outro.id !== passo.id && outro.pedidoDeExameId)
      .map((outro) => outro.pedidoDeExameId),
  )
  const inicio = plano.iniciadoEm.slice(0, 10)

  return pedidos
    .filter(
      (pedido) =>
        pedido.pacienteId === plano.pacienteId &&
        pedido.status !== 'CANCELADO' &&
        pedido.solicitadoEm.slice(0, 10) >= inicio,
    )
    .map((pedido) => ({
      pedido,
      completo: temOsExamesDoPasso(pedido, passo.exameIds),
      ligado: ligados.has(pedido.id),
    }))
    .sort(
      (a, b) =>
        Number(a.ligado) - Number(b.ligado) ||
        Number(b.completo) - Number(a.completo) ||
        b.pedido.solicitadoEm.localeCompare(a.pedido.solicitadoEm),
    )
}
