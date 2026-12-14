/**
 * As contas da tela da rotina do hotel (E7-05, guia e7 42 a 44), sem Vue: o que a prancheta pede
 * ao servidor, o que vai numa ronda, quando tentar de novo em silêncio, quem pode desfazer e os
 * horários digitados. A situação de cada tarefa (na janela, atrasada) **não** se calcula aqui: vem
 * pronta do servidor.
 */
import { ApiError } from '@/service/api'
import type {
  HospedeDaPrancheta,
  Prancheta,
  RondaDaPrancheta,
  TarefaDaPrancheta,
} from '@/service/parceiro/hotel-rotina-service'
import type { Ocorrencia } from '@/service/parceiro/hotel-ocorrencias-service'

/* ------------------------------------------------------------------- ler sem assustar ninguém */

/** Quanto esperar quando a API não diz (`tenteDeNovoEmSegundos` ausente), e o teto. */
const ESPERA_PADRAO_S = 5
const ESPERA_MAX_S = 60

/**
 * A prancheta ocupada (503 `ROTINA_OCUPADA`): o tablet que se relê sozinho espera o tempo que a
 * API pediu e tenta de novo, **sem mostrar erro na primeira vez**. Devolve os milissegundos de
 * espera, ou `null` quando é hora de mostrar o erro (outro erro, ou já tentou de novo em silêncio).
 */
export function esperaAntesDeTentarDeNovo(err: unknown, tentativasSilenciosas: number) {
  if (!(err instanceof ApiError) || err.codigo !== 'ROTINA_OCUPADA') return null
  if (tentativasSilenciosas > 0) return null
  const pedido = Number(err.detalhes.tenteDeNovoEmSegundos)
  const segundos = Number.isFinite(pedido) && pedido > 0 ? pedido : ESPERA_PADRAO_S
  return Math.min(segundos, ESPERA_MAX_S) * 1000
}

const dormir = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * Uma leitura da rotina com a mesma paciência da prancheta: ocupada (503 `ROTINA_OCUPADA`), espera
 * o tempo que a API pediu e tenta de novo uma vez, em silêncio; o segundo erro sobe.
 */
export async function lerComUmaEspera<T>(ler: () => Promise<T>, esperar = dormir): Promise<T> {
  try {
    return await ler()
  } catch (err) {
    const espera = esperaAntesDeTentarDeNovo(err, 0)
    if (espera === null) throw err
    await esperar(espera)
    return ler()
  }
}

/* -------------------------------------------------------------------------------- o recorte */

/** A hora da parede da casa num ISO com o offset dela (`2026-11-09T14:20:00-03:00` → 14). */
export function horaDaParede(iso: string) {
  const texto = iso.slice(11, 13)
  if (!/^\d{2}$/.test(texto)) return null
  const hora = Number(texto)
  return hora <= 23 ? hora : null
}

/** O dia da parede da casa (`AAAA-MM-DD`). */
export function diaDaParede(iso: string) {
  return iso.slice(0, 10)
}

const doisDigitos = (n: number) => String(n).padStart(2, '0')

/**
 * As próximas horas para o tablet (guia 42, "Recorte por hora"): de uma hora antes da hora de
 * agora até quatro horas depois. `ate` é exclusivo e não passa da meia-noite: perto do fim do dia
 * ele some e o recorte vai até o fim. As pendentes atrasadas de antes do `de` vêm sempre.
 */
export function recorteDasProximasHoras(hora: number, antes = 1, depois = 4) {
  const de = Math.max(0, hora - antes)
  const fim = hora + depois + 1
  return fim <= 23
    ? { de: `${doisDigitos(de)}:00`, ate: `${doisDigitos(fim)}:00` }
    : {
        de: `${doisDigitos(de)}:00`,
      }
}

/** Soma dias a um `AAAA-MM-DD`, no calendário (sem fuso). */
export function somarDias(dia: string, dias: number) {
  const [ano, mes, d] = dia.split('-').map(Number)
  const data = new Date(Date.UTC(ano ?? 1970, (mes ?? 1) - 1, (d ?? 1) + dias))
  return data.toISOString().slice(0, 10)
}

/** Quantos dias de `hoje` até `dia` (ontem: -1; amanhã: 1). */
export function diasEntre(hoje: string, dia: string) {
  const [a1, m1, d1] = hoje.split('-').map(Number)
  const [a2, m2, d2] = dia.split('-').map(Number)
  const um = Date.UTC(a1 ?? 1970, (m1 ?? 1) - 1, d1 ?? 1)
  const outro = Date.UTC(a2 ?? 1970, (m2 ?? 1) - 1, d2 ?? 1)
  return Math.round((outro - um) / 86_400_000)
}

/** O deslocamento de um ISO em minutos (`-03:00` → -180; `Z` → 0); `null` quando não tem. */
export function deslocamentoDoIso(iso: string) {
  const achado = /(?:([+-])(\d{2}):?(\d{2})|Z)$/.exec(iso.trim())
  if (!achado) return null
  if (!achado[1]) return 0
  const minutos = Number(achado[2]) * 60 + Number(achado[3])
  return achado[1] === '-' ? -minutos : minutos
}

/**
 * A parede da casa agora (`dia` `AAAA-MM-DD` e `hora` `HH:mm`), pelo deslocamento de um ISO que a
 * API escreveu com o offset da casa (a saída prevista de um hóspede, o `agora` da prancheta). Sem
 * offset no ISO, vale o relógio do aparelho.
 */
export function paredeAgora(isoDaCasa: string | null | undefined, agoraMs: number) {
  const deslocamento = isoDaCasa ? deslocamentoDoIso(isoDaCasa) : null
  const minutos = deslocamento ?? -new Date(agoraMs).getTimezoneOffset()
  const texto = new Date(agoraMs + minutos * 60_000).toISOString()
  return { dia: texto.slice(0, 10), hora: texto.slice(11, 16) }
}

/* -------------------------------------------------------------------------------- as rondas */

export type TempoDaRonda = 'AGORA' | 'ADIANTE' | 'PASSADO'

export function linhasDaRonda(ronda: RondaDaPrancheta) {
  return ronda.grupos.flatMap((grupo) => grupo.linhas)
}

/** Em que parte da tela a ronda inteira moraria: a parte da linha mais urgente dela. */
export function tempoDaRonda(ronda: RondaDaPrancheta): TempoDaRonda {
  const linhas = linhasDaRonda(ronda)
  if (linhas.some((linha) => linha.tempo === 'AGORA')) return 'AGORA'
  if (linhas.some((linha) => linha.tempo === 'ADIANTE')) return 'ADIANTE'
  return 'PASSADO'
}

/**
 * As rondas repartidas pelo tempo de **cada linha** (teste do Luís, 10/12/2026): a tarefa marcada
 * sai de "Para agora" e vai para "Já resolvidas" quando a releitura chega, em vez de ficar cinza no
 * lugar. A ronda que tem linhas nas duas partes aparece nas duas, cada uma só com as suas linhas; o
 * `total` e as `pendentes` continuam os da ronda inteira (o "2 de 5 resolvidas" do cabeçalho).
 */
export function rondasPorTempo(rondas: readonly RondaDaPrancheta[]) {
  const partes: Record<TempoDaRonda, RondaDaPrancheta[]> = { AGORA: [], ADIANTE: [], PASSADO: [] }
  for (const ronda of rondas) {
    const tempos = new Set(linhasDaRonda(ronda).map((linha) => linha.tempo))
    if (tempos.size <= 1) {
      partes[tempoDaRonda(ronda)].push(ronda)
      continue
    }
    for (const tempo of ['AGORA', 'ADIANTE', 'PASSADO'] as const) {
      if (!tempos.has(tempo)) continue
      const grupos = ronda.grupos
        .map((grupo) => ({ ...grupo, linhas: grupo.linhas.filter((l) => l.tempo === tempo) }))
        .filter((grupo) => grupo.linhas.length > 0)
      partes[tempo].push({ ...ronda, grupos })
    }
  }
  return partes
}

/* ------------------------------------------------------------------------- as atrasadas */

/** O remédio atrasado vem primeiro (é o único atraso em vermelho); depois, a mais antiga. */
function ordemDasAtrasadas(a: TarefaDaPrancheta, b: TarefaDaPrancheta) {
  const remedio = Number(b.kind === 'MEDICACAO') - Number(a.kind === 'MEDICACAO')
  return (
    remedio || Date.parse(a.previstaPara) - Date.parse(b.previstaPara) || a.id.localeCompare(b.id)
  )
}

/**
 * As atrasadas pendentes de cada hóspede (item 0.0 do teste de 10/12/2026: o cartão diz quais são,
 * "Água 18:00, Refeição 18:00", e leva até elas). Vêm da prancheta, que traz sempre as pendentes
 * atrasadas de antes do recorte; o remédio primeiro, depois da mais antiga para a mais nova.
 */
export function atrasadasPorHospede(rondas: readonly RondaDaPrancheta[]) {
  const porHospede = new Map<string, TarefaDaPrancheta[]>()
  for (const linha of rondas.flatMap((ronda) => linhasDaRonda(ronda))) {
    if (linha.status !== 'PENDENTE' || linha.situacao !== 'ATRASADA') continue
    const lista = porHospede.get(linha.hospedagemId)
    if (lista) lista.push(linha)
    else porHospede.set(linha.hospedagemId, [linha])
  }
  for (const lista of porHospede.values()) lista.sort(ordemDasAtrasadas)
  return porHospede
}

/** As primeiras para a frase do cartão ("Água 07:00, Refeição 07:00 e mais 3"). */
export function primeirasAtrasadas<T>(tarefas: readonly T[], quantas = 2) {
  return { mostradas: tarefas.slice(0, quantas), resto: Math.max(0, tarefas.length - quantas) }
}

/* ------------------------------------------------------------- o atraso que ficou sem registro */

/**
 * Doze horas (decisão do Luís, 14/12/2026, depois de a Rotina lotar com dias sem uso): é até onde a
 * API aceita o `executadaEm` de uma marcação. Passado isso, não há como registrar a hora verdadeira,
 * e a pendente deixa de ser trabalho. Até a API fechar essas tarefas como `NAO_REGISTRADA` (lacuna
 * D2, `docs/integracao-portal-parceiro/dezembro/spec-rotina-nao-registrada.md`), o portal as tira
 * das listas de trabalho e as mostra por dia, só para leitura, em "Sem registro".
 */
export const HORAS_PARA_REGISTRAR = 12
const PRAZO_PARA_REGISTRAR_MS = HORAS_PARA_REGISTRAR * 3_600_000

/** A hora prevista passou há mais de 12 horas. */
export function passouDoPrazoDeRegistro(previstaPara: string, agoraMs: number) {
  const prevista = Date.parse(previstaPara)
  return Number.isFinite(prevista) && agoraMs - prevista > PRAZO_PARA_REGISTRAR_MS
}

/** A pendente que passou das 12 horas: fica sem registro (a registrada nunca). */
export function ficouSemRegistro(
  tarefa: Pick<TarefaDaPrancheta, 'status' | 'previstaPara'>,
  agoraMs: number,
) {
  return tarefa.status === 'PENDENTE' && passouDoPrazoDeRegistro(tarefa.previstaPara, agoraMs)
}

export type DiaSemRegistro = {
  /** `AAAA-MM-DD` na parede da casa. */
  dia: string
  tarefas: number
  medicacoes: number
  /** As rondas do dia só com as linhas sem registro, na ordem do relógio. */
  rondas: RondaDaPrancheta[]
}

export type AtrasoSeparado = {
  /** As rondas sem as linhas que ficaram sem registro; a ronda que fica sem linha sai. */
  rondas: RondaDaPrancheta[]
  /** As que ficaram sem registro, por dia, do mais recente para o mais antigo. */
  dias: DiaSemRegistro[]
  tarefas: number
  medicacoes: number
  /** Quantas de cada estadia: saem do progresso do cartão do hóspede. */
  porHospede: Map<string, number>
}

/**
 * Tira da prancheta o atraso que passou das 12 horas. A ronda guarda o `total` e as `pendentes` da
 * ronda inteira (o "0 de 17" do cabeçalho continua dizendo quanto dela foi registrado). Numa ronda,
 * as pendentes têm a mesma hora: ou todas ficaram sem registro, ou nenhuma; o que resta dela são as
 * registradas, que seguem para "Já resolvidas".
 */
export function separarSemRegistro(
  rondas: readonly RondaDaPrancheta[],
  agoraMs: number,
): AtrasoSeparado {
  const ficam: RondaDaPrancheta[] = []
  const porDia = new Map<string, DiaSemRegistro>()
  const porHospede = new Map<string, number>()
  let tarefas = 0
  let medicacoes = 0
  for (const ronda of rondas) {
    const semRegistro = linhasDaRonda(ronda).filter((linha) => ficouSemRegistro(linha, agoraMs))
    if (!semRegistro.length) {
      ficam.push(ronda)
      continue
    }
    const parte = (sem: boolean) =>
      ronda.grupos
        .map((grupo) => ({
          ...grupo,
          linhas: grupo.linhas.filter((linha) => ficouSemRegistro(linha, agoraMs) === sem),
        }))
        .filter((grupo) => grupo.linhas.length > 0)
    const resto = parte(false)
    if (resto.length) ficam.push({ ...ronda, grupos: resto })

    let doDia = porDia.get(ronda.dia)
    if (!doDia) {
      doDia = { dia: ronda.dia, tarefas: 0, medicacoes: 0, rondas: [] }
      porDia.set(ronda.dia, doDia)
    }
    doDia.rondas.push({ ...ronda, grupos: parte(true) })
    doDia.tarefas += semRegistro.length
    tarefas += semRegistro.length
    if (ronda.kind === 'MEDICACAO') {
      doDia.medicacoes += semRegistro.length
      medicacoes += semRegistro.length
    }
    for (const linha of semRegistro)
      porHospede.set(linha.hospedagemId, (porHospede.get(linha.hospedagemId) ?? 0) + 1)
  }
  const dias = [...porDia.values()].sort((a, b) => b.dia.localeCompare(a.dia))
  return { rondas: ficam, dias, tarefas, medicacoes, porHospede }
}

/**
 * O atraso que ainda dá para registrar veio inteiro? Com mais de 500 pendentes atrasadas
 * (`atrasoTruncado`), a API manda as medicações e, depois delas, as outras da mais recente para a
 * mais antiga. Se alguma dessas outras já passou das 12 horas, todas as mais novas que ela vieram.
 */
export function atrasoRecenteInteiro(
  prancheta: Pick<Prancheta, 'atrasoTruncado' | 'rondas'>,
  agoraMs: number,
) {
  if (!prancheta.atrasoTruncado) return true
  return prancheta.rondas.some(
    (ronda) =>
      ronda.kind !== 'MEDICACAO' &&
      linhasDaRonda(ronda).some((linha) => ficouSemRegistro(linha, agoraMs)),
  )
}

/**
 * A tarefa que decide o cartão do hóspede pela regra da API (`focoDoHospede`: a atrasada mais
 * antiga; sem atraso, a próxima), só entre as que ainda dá para registrar.
 */
export function focoQueAindaVale(linhas: readonly TarefaDaPrancheta[], agoraMs: number) {
  let atrasada: TarefaDaPrancheta | null = null
  let proxima: TarefaDaPrancheta | null = null
  for (const linha of linhas) {
    if (linha.status !== 'PENDENTE' || ficouSemRegistro(linha, agoraMs)) continue
    const quando = Date.parse(linha.previstaPara)
    if (linha.situacao === 'ATRASADA') {
      if (!atrasada || quando < Date.parse(atrasada.previstaPara)) atrasada = linha
    } else if (quando > agoraMs && (!proxima || quando < Date.parse(proxima.previstaPara))) {
      proxima = linha
    }
  }
  return atrasada ?? proxima
}

/**
 * A prancheta com a linha trocada pela que a API devolveu (marcar ou desfazer), com as contas da
 * ronda, do hóspede e do dia refeitas. Serve quando a releitura depois da marcação falha: a tela
 * não volta a oferecer o "Feito" de uma tarefa que o servidor já registrou.
 */
export function comTarefaTrocada(prancheta: Prancheta, nova: TarefaDaPrancheta): Prancheta {
  const antiga = tarefasPorId(prancheta.rondas).get(nova.id)
  if (!antiga) return prancheta
  const resolveu = Number(pedeRegistro(antiga)) - Number(pedeRegistro(nova))
  const atrasou = Number(nova.situacao === 'ATRASADA') - Number(antiga.situacao === 'ATRASADA')
  const remedio = nova.kind === 'MEDICACAO' ? atrasou : 0
  const rondas = prancheta.rondas.map((ronda) => {
    if (!linhasDaRonda(ronda).some((linha) => linha.id === nova.id)) return ronda
    const grupos = ronda.grupos.map((grupo) => ({
      ...grupo,
      linhas: grupo.linhas.map((linha) => (linha.id === nova.id ? nova : linha)),
    }))
    const pendentes = grupos.flatMap((grupo) => grupo.linhas).filter(pedeRegistro).length
    return { ...ronda, grupos, pendentes }
  })
  const hospedes = prancheta.hospedes.map((hospede) =>
    hospede.hospedagemId === nova.hospedagemId
      ? {
          ...hospede,
          progresso: {
            ...hospede.progresso,
            resolvidas: hospede.progresso.resolvidas + resolveu,
          },
        }
      : hospede,
  )
  return {
    ...prancheta,
    rondas,
    hospedes,
    progresso: {
      ...prancheta.progresso,
      resolvidas: prancheta.progresso.resolvidas + resolveu,
    },
    atrasadas: Math.max(0, prancheta.atrasadas + atrasou),
    medicacoesAtrasadas: Math.max(0, prancheta.medicacoesAtrasadas + remedio),
  }
}

/**
 * Os ids que "marcar a ronda" manda: **só os que a tela mostrou**, pendentes e já na janela (ou
 * atrasados). Medicação nunca (`aceitaLote: false`), e ronda de uma linha só não precisa de lote.
 * Vazio quando a ronda não oferece o botão.
 */
export function idsParaARonda(ronda: RondaDaPrancheta) {
  if (!ronda.aceitaLote || ronda.kind === 'MEDICACAO') return []
  const pendentes = linhasDaRonda(ronda).filter((linha) => linha.status === 'PENDENTE')
  if (pendentes.length < 2) return []
  if (pendentes.some((linha) => linha.tempo !== 'AGORA')) return []
  return pendentes.map((linha) => linha.id)
}

/** A API aceita de 1 a 60 ids por ronda: a ronda maior vai em lotes, um depois do outro. */
export function emLotes<T>(itens: readonly T[], tamanho: number) {
  const lotes: T[][] = []
  for (let i = 0; i < itens.length; i += tamanho) lotes.push(itens.slice(i, i + tamanho))
  return lotes
}

/** O mapa de tarefas por id, para achar a do `focoId` de cada hóspede. */
export function tarefasPorId(rondas: readonly RondaDaPrancheta[]) {
  return new Map(
    rondas.flatMap((ronda) => linhasDaRonda(ronda)).map((linha) => [linha.id, linha] as const),
  )
}

export const REGISTRADAS = new Set(['FEITA', 'RECUSADA', 'PULADA'])

/** Uma linha que ainda pede registro (pendente, na janela, atrasada ou futura). */
export function pedeRegistro(tarefa: Pick<TarefaDaPrancheta, 'status'>) {
  return tarefa.status === 'PENDENTE'
}

/**
 * Quem pode desfazer: só quem registrou, em até 12 h (o turno a API confere). Decide pelo id da
 * ficha de quem registrou (`executadaPorId`, N38), não pelo nome: dois profissionais com o mesmo
 * nome não se confundem. O nome continua aparecendo na linha.
 */
export function podeDesfazerTarefa(
  tarefa: Pick<TarefaDaPrancheta, 'status' | 'executadaPorId' | 'executadaEm'>,
  meuId: string | null | undefined,
  agoraMs: number,
) {
  if (!REGISTRADAS.has(tarefa.status)) return false
  if (!meuId || tarefa.executadaPorId !== meuId) return false
  if (!tarefa.executadaEm) return false
  const quando = Date.parse(tarefa.executadaEm)
  return Number.isFinite(quando) && agoraMs - quando < 12 * 3600 * 1000
}

/** Os hóspedes com a rotina parada vêm primeiro (a API já ordena); o tom do cartão. */
export function tomDoHospede(hospede: Pick<HospedeDaPrancheta, 'urgencia'>) {
  if (hospede.urgencia === 'URGENTE') return 'risco'
  if (hospede.urgencia === 'ATENCAO') return 'atencao'
  return ''
}

/* ------------------------------------------------------------------------------- horários */

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/

export type HorariosLidos = { horarios: string[]; erro: '' | 'FORMATO' | 'DEMAIS' }

/**
 * "07:00, 12:00 18:00" → `['07:00', '12:00', '18:00']`: repetidos saem e a lista volta ordenada,
 * como a API grava. `9:00` e `24:00` não passam (a API dá 400). Mais de `maximo`, erro.
 */
export function lerHorarios(texto: string, maximo = 12): HorariosLidos {
  const partes = texto
    .split(/[\s,;]+/)
    .map((parte) => parte.trim())
    .filter(Boolean)
  if (partes.some((parte) => !HORA.test(parte))) return { horarios: [], erro: 'FORMATO' }
  const horarios = [...new Set(partes)].sort()
  if (horarios.length > maximo) return { horarios, erro: 'DEMAIS' }
  return { horarios, erro: '' }
}

export function escreverHorarios(horarios: readonly string[]) {
  return horarios.join(', ')
}

/* ---------------------------------------------------------------------------- ocorrências */

/**
 * A R3 na tela: a GRAVE sem contato de verdade ainda pede a ligação (o `SEM_RESPOSTA` libera a
 * passagem e o check-out, mas o boletim continua retido até o contato).
 */
export function pedeLigacao(ocorrencia: Pick<Ocorrencia, 'exigeContato' | 'semContato'>) {
  return ocorrencia.exigeContato && ocorrencia.semContato
}

/**
 * Descer uma GRAVE: só antes da primeira tentativa de ligação e nunca depois do contato ou do
 * `SEM_RESPOSTA`. A permissão (gestor ou dono) a tela confere à parte.
 */
export function podeRebaixarGrave(
  ocorrencia: Pick<Ocorrencia, 'gravidade' | 'tentativas' | 'contato' | 'semResposta'>,
) {
  return (
    ocorrencia.gravidade === 'GRAVE' &&
    ocorrencia.tentativas === 0 &&
    !ocorrencia.contato &&
    !ocorrencia.semResposta
  )
}

/** As graves que seguram a passagem primeiro; dentro de cada parte, a ordem da API. */
export function ocorrenciasNaOrdem<T extends Pick<Ocorrencia, 'travaAPassagem' | 'semContato'>>(
  lista: readonly T[],
) {
  const peso = (item: T) => (item.travaAPassagem ? 0 : item.semContato ? 1 : 2)
  return lista
    .map((item, indice) => ({ item, indice }))
    .sort((a, b) => peso(a.item) - peso(b.item) || a.indice - b.indice)
    .map(({ item }) => item)
}
