/**
 * As regras da ficha cirúrgica que a tela usa, sem tela (testáveis). Quem decide é a API: aqui só
 * mora o que a tela precisa saber antes de mostrar um botão (a fase em que cada coisa vale, quem
 * pode marcar o quê) e o resumo do que mudou quando a ficha volta relida depois de um 409
 * `CIRURGIA_ALTERADA` (guia "Rotas": "a tela relê e mostra o que mudou").
 */
import {
  FASES,
  FASES_ABERTAS,
  FASES_DA_FICHA,
  FASES_DA_MONITORACAO,
  FASES_DO_MOMENTO,
  ITENS_DE_JEJUM,
  MEDIDAS_DO_PONTO,
  type Cirurgia,
  type FaseDaFicha,
  type ItemDoChecklist,
  type MarcacaoDoItem,
  type MedidaDoPonto,
  type Momento,
  type Situacao,
} from '@/service/parceiro/cirurgia-service'

/** O que mudou entre a ficha que a tela tinha e a relida, na ordem em que a tela conta. */
export type Mudanca =
  | { tipo: 'fase'; de: FaseDaFicha; para: FaseDaFicha }
  | { tipo: 'procedimento' }
  | { tipo: 'sala' }
  | { tipo: 'asa' }
  | { tipo: 'emergencia' }
  | { tipo: 'equipe' }
  | { tipo: 'checklist'; itens: ItemDoChecklist[] }
  | { tipo: 'anestesia' }
  | { tipo: 'farmacos'; n: number }
  | { tipo: 'pontos'; n: number }
  | { tipo: 'intercorrencias'; n: number }
  | { tipo: 'contatos'; n: number }
  | { tipo: 'alta' }
  | { tipo: 'liberacao' }

const assinaturaDoItem = (m: MarcacaoDoItem) =>
  [m.situacao, m.valorRelatado, m.justificativa, m.em].join('|')

const assinaturaDaEquipe = (f: Cirurgia) =>
  f.equipe
    .map((m) => `${m.papel}:${m.profissionalId}`)
    .sort()
    .join(',')

/** Quantos itens a mais (ou com outra marca, como uma anulação) a lista relida tem. */
function contarNovos<T extends { id: string }>(
  antes: readonly T[],
  depois: readonly T[],
  assinatura: (x: T) => string,
) {
  const vistos = new Map(antes.map((x) => [x.id, assinatura(x)]))
  return depois.filter((x) => vistos.get(x.id) !== assinatura(x)).length
}

export function oQueMudou(antes: Cirurgia, depois: Cirurgia): Mudanca[] {
  const mudancas: Mudanca[] = []
  if (antes.fase !== depois.fase) mudancas.push({ tipo: 'fase', de: antes.fase, para: depois.fase })
  if (antes.procedimento !== depois.procedimento) mudancas.push({ tipo: 'procedimento' })
  if ((antes.sala?.id ?? null) !== (depois.sala?.id ?? null)) mudancas.push({ tipo: 'sala' })
  if (antes.asa !== depois.asa) mudancas.push({ tipo: 'asa' })
  if (antes.emergencia !== depois.emergencia) mudancas.push({ tipo: 'emergencia' })
  if (assinaturaDaEquipe(antes) !== assinaturaDaEquipe(depois)) mudancas.push({ tipo: 'equipe' })

  const marcasAntes = new Map(
    [...antes.checklist.pre, ...antes.checklist.pos].map((m) => [m.item, assinaturaDoItem(m)]),
  )
  const itens = [...depois.checklist.pre, ...depois.checklist.pos]
    .filter((m) => marcasAntes.get(m.item) !== assinaturaDoItem(m))
    .map((m) => m.item)
  if (itens.length) mudancas.push({ tipo: 'checklist', itens })

  if (JSON.stringify(antes.anestesia) !== JSON.stringify(depois.anestesia)) {
    mudancas.push({ tipo: 'anestesia' })
  }
  const farmacos = contarNovos(antes.farmacos, depois.farmacos, (f) => `${f.anuladoEm}`)
  if (farmacos) mudancas.push({ tipo: 'farmacos', n: farmacos })
  const pontos = contarNovos(antes.pontos, depois.pontos, (p) => `${p.anuladoEm}`)
  if (pontos) mudancas.push({ tipo: 'pontos', n: pontos })
  const intercorrencias = contarNovos(antes.intercorrencias, depois.intercorrencias, () => '')
  if (intercorrencias) mudancas.push({ tipo: 'intercorrencias', n: intercorrencias })
  const contatos = contarNovos(antes.contatos, depois.contatos, () => '')
  if (contatos) mudancas.push({ tipo: 'contatos', n: contatos })
  if (JSON.stringify(antes.alta) !== JSON.stringify(depois.alta)) mudancas.push({ tipo: 'alta' })
  if (JSON.stringify(antes.liberacao) !== JSON.stringify(depois.liberacao)) {
    mudancas.push({ tipo: 'liberacao' })
  }
  return mudancas
}

/* --------------------------------------------------------------------------- as fases */

/** A posição da fase na linha (a cancelada fica antes de tudo: só sai do pré). */
export function indiceDaFase(fase: FaseDaFicha) {
  return FASES.indexOf(fase)
}

/** A ficha aberta: nem alta, nem cancelada. */
export const fichaAberta = (f: Pick<Cirurgia, 'fase'>) =>
  f.fase !== 'ALTA' && f.fase !== 'CANCELADA'

/** Procedimento, sala, ASA e equipe mudam no pré e no intra. */
export const fichaEditavel = (f: Pick<Cirurgia, 'fase'>) => FASES_DA_FICHA.includes(f.fase)

/** O momento do checklist que se marca agora (o PRE no pré; o POS no intra e na recuperação). */
export const momentoAberto = (f: Pick<Cirurgia, 'fase'>, momento: Momento) =>
  FASES_DO_MOMENTO[momento].includes(f.fase)

/* ---------------------------------------------------------------------------- o checklist */

export const ehJejum = (item: ItemDoChecklist) => ITENS_DE_JEJUM.includes(item)

/** O termo de consentimento como a API o vê (`sistema.termo.situacao`). */
export type SituacaoDoTermo = Cirurgia['sistema']['termo']['situacao']

/**
 * As situações que a tela oferece para um item, para quem pode o quê (guia "O checklist"):
 * - identificação, peso e alergias: só "conferido" (nunca se dispensam);
 * - o termo vem do documento, nunca da palavra de quem marca (regra D7 da API): "conferido" só com
 *   o termo aceito, "não se aplica" nunca, a dispensa só na emergência e, recusado, nada (a API
 *   recusa qualquer marcação). Sem a situação do termo, a tela não esconde o "conferir";
 * - conferir e "não se aplica" pedem `cirurgia.monitorar` (a enfermagem marca sem CRMV);
 *   dispensar, e trocar um item já dispensado, pedem também `prontuario.escrever` (a enfermagem
 *   receberia 403: a ação nem aparece).
 */
export function situacoesDoItem(
  marcacao: Pick<MarcacaoDoItem, 'item' | 'indispensavel' | 'situacao'>,
  contexto: {
    emergencia: boolean
    podeMonitorar: boolean
    podeEscrever: boolean
    termo?: SituacaoDoTermo
  },
): Situacao[] {
  if (!contexto.podeMonitorar) return []
  const podeDispensar = contexto.podeEscrever
  if (marcacao.situacao === 'DISPENSADO' && !podeDispensar) return []
  if (marcacao.indispensavel) return ['CONFERIDO']
  if (marcacao.item === 'TERMO_ACEITO') {
    if (contexto.termo === 'RECUSADO') return []
    const situacoes: Situacao[] = []
    if (!contexto.termo || contexto.termo === 'ACEITO') situacoes.push('CONFERIDO')
    if (podeDispensar && contexto.emergencia) situacoes.push('DISPENSADO')
    return situacoes
  }
  const situacoes: Situacao[] = ['CONFERIDO', 'NAO_SE_APLICA']
  if (podeDispensar) situacoes.push('DISPENSADO')
  return situacoes
}

/**
 * O que a linha do termo oferece para chegar ao aceite, sem sair da ficha: sem termo, emitir um
 * (a gaveta do documento já com o termo de consentimento); emitido e esperando, registrar o aceite
 * no balcão. Aceito, nada (a linha volta a ter o "conferir"); recusado, também nada aqui: o caminho
 * é anular o recusado nos documentos do atendimento e emitir outro.
 */
export function acaoDoTermo(termo: SituacaoDoTermo): 'EMITIR' | 'ACEITE' | null {
  if (termo === 'AUSENTE') return 'EMITIR'
  if (termo === 'PENDENTE') return 'ACEITE'
  return null
}

/* ------------------------------------------------------------------- o que o iniciar confere */

/** A API trata como divergente o peso a mais de 10% do conferido (`PESO_DIVERGENTE_FRACAO`). */
export const PESO_DIVERGENTE_FRACAO = 0.1

/** O peso que o checklist conferiu (o que o sistema viu na marcação), se o item foi conferido. */
export function pesoConferidoNoChecklist(f: Pick<Cirurgia, 'checklist'>) {
  const m = f.checklist.pre.find((x) => x.item === 'PESO_CONFERIDO')
  if (m?.situacao !== 'CONFERIDO') return null
  const kg = Number((m.vistoPeloSistema ?? {}).pesoKg)
  return Number.isFinite(kg) && kg > 0 ? { kg, em: m.em } : null
}

/**
 * O peso da ficha anestésica contra o conferido no checklist, na regra do iniciar da API
 * (`pesoDaFichaConferido`): confere quando fica a até 10% do conferido ou quando a divergência foi
 * confirmada depois da conferência. Sem ficha anestésica, o iniciar não olha o peso.
 */
export function pesoDaAnestesia(
  f: Pick<Cirurgia, 'anestesia' | 'checklist'>,
):
  | { situacao: 'SEM_FICHA' }
  | { situacao: 'SEM_CONFERENCIA'; fichaKg: number }
  | { situacao: 'CONFERE' | 'CONFIRMADO' | 'DIVERGE'; fichaKg: number; conferidoKg: number } {
  const a = f.anestesia
  if (!a) return { situacao: 'SEM_FICHA' }
  const conferido = pesoConferidoNoChecklist(f)
  if (!conferido) return { situacao: 'SEM_CONFERENCIA', fichaKg: a.pesoKg }
  const base = { fichaKg: a.pesoKg, conferidoKg: conferido.kg }
  if (Math.abs(a.pesoKg - conferido.kg) / conferido.kg <= PESO_DIVERGENTE_FRACAO) {
    return { situacao: 'CONFERE', ...base }
  }
  const confirmado = a.pesoDivergenteConfirmadoEm ? Date.parse(a.pesoDivergenteConfirmadoEm) : NaN
  const conferidoEm = conferido.em ? Date.parse(conferido.em) : NaN
  return { situacao: confirmado >= conferidoEm ? 'CONFIRMADO' : 'DIVERGE', ...base }
}

/**
 * Uma coisa que impede (ou impediu) o iniciar, com o lugar que resolve:
 * - `CHECKLIST`: itens de antes de começar sem marca (ou que mudaram desde a marcação);
 * - `SEM_CIRURGIAO`, `SEM_ANESTESISTA` e `EQUIPE` (o CRMV, a ficha congelada): a equipe;
 * - `PESO_DIVERGENTE`: a ficha anestésica;
 * - `TERMO_AUSENTE` e `TERMO_RECUSADO`: o termo de consentimento;
 * - `OUTRA`: o que a tela não sabe apontar; vale a frase da API.
 */
export type FaltaParaIniciar =
  | { tipo: 'CHECKLIST'; itens: ItemDoChecklist[]; mudou: boolean }
  | { tipo: 'SEM_CIRURGIAO' }
  | { tipo: 'SEM_ANESTESISTA' }
  | { tipo: 'EQUIPE'; mensagem: string }
  | { tipo: 'PESO_DIVERGENTE'; fichaKg: number | null; conferidoKg: number | null }
  | { tipo: 'TERMO_AUSENTE' }
  | { tipo: 'TERMO_RECUSADO' }
  | { tipo: 'OUTRA'; mensagem: string }

/** O que se sabe antes de clicar, com a ficha que a tela tem (a API confere tudo de novo). */
export function faltasParaIniciar(
  f: Pick<Cirurgia, 'checklist' | 'equipe' | 'anestesia' | 'sistema' | 'emergencia'>,
): FaltaParaIniciar[] {
  const faltas: FaltaParaIniciar[] = []
  // Os da API (`faltamPre`) e os sem marca, na ordem do checklist.
  const itens = f.checklist.pre
    .filter((m) => !m.situacao || f.checklist.faltamPre.includes(m.item))
    .map((m) => m.item)
  if (itens.length) faltas.push({ tipo: 'CHECKLIST', itens, mudou: false })
  if (!f.equipe.some((m) => m.papel === 'CIRURGIAO')) faltas.push({ tipo: 'SEM_CIRURGIAO' })
  if (!f.equipe.some((m) => m.papel === 'ANESTESISTA')) faltas.push({ tipo: 'SEM_ANESTESISTA' })
  const termo = f.checklist.pre.find((m) => m.item === 'TERMO_ACEITO')
  if (f.sistema.termo.situacao === 'RECUSADO') faltas.push({ tipo: 'TERMO_RECUSADO' })
  else if (termo?.situacao === 'CONFERIDO' && f.sistema.termo.situacao !== 'ACEITO') {
    faltas.push({ tipo: 'TERMO_AUSENTE' })
  }
  const peso = pesoDaAnestesia(f)
  if (peso.situacao === 'DIVERGE') {
    faltas.push({ tipo: 'PESO_DIVERGENTE', fichaKg: peso.fichaKg, conferidoKg: peso.conferidoKg })
  }
  return faltas
}

/**
 * As faltas que a tela tem certeza de que a API recusaria: o checklist (a lista é a da própria API,
 * `faltamPre`) e a equipe sem cirurgião ou sem anestesista. Com elas, o "iniciar" mostra o que falta
 * sem perguntar nem chamar a API; o resto (o peso, o termo) a API confere e diz.
 */
export const faltaQueImpede = (falta: FaltaParaIniciar) =>
  falta.tipo === 'CHECKLIST' || falta.tipo === 'SEM_CIRURGIAO' || falta.tipo === 'SEM_ANESTESISTA'

const numeroOuNulo = (valor: unknown) => {
  const n = Number(valor)
  return valor === null || valor === undefined || !Number.isFinite(n) ? null : n
}

/**
 * A recusa do "iniciar" (o código e os detalhes do erro da API) no mesmo formato das faltas, para a
 * tela dizer o que falta e levar à aba que resolve. `mensagem` é a frase da API, para o que a tela
 * não sabe apontar.
 */
export function faltaDaRecusa(
  codigo: string | undefined,
  detalhes: Readonly<Record<string, unknown>>,
  reason: string | undefined,
  mensagem: string,
): FaltaParaIniciar {
  const motivo = typeof detalhes.reason === 'string' ? detalhes.reason : reason
  switch (codigo) {
    case 'CIRURGIA_CHECKLIST_INCOMPLETO':
      return {
        tipo: 'CHECKLIST',
        itens: Array.isArray(detalhes.faltam) ? (detalhes.faltam as ItemDoChecklist[]) : [],
        mudou: motivo === 'MUDOU_DESDE_A_MARCACAO',
      }
    case 'CIRURGIA_JEJUM_INSUFICIENTE':
      return { tipo: 'CHECKLIST', itens: ['JEJUM_DE_ALIMENTO', 'JEJUM_DE_AGUA'], mudou: false }
    case 'CIRURGIA_TERMO_AUSENTE':
      return { tipo: 'TERMO_AUSENTE' }
    case 'CIRURGIA_TERMO_RECUSADO':
      return { tipo: 'TERMO_RECUSADO' }
    case 'ANESTESIA_PESO_DIVERGENTE':
      return {
        tipo: 'PESO_DIVERGENTE',
        fichaKg: numeroOuNulo(detalhes.pesoDaFichaKg),
        conferidoKg: numeroOuNulo(detalhes.conferidoKg),
      }
    case 'CIRURGIA_EQUIPE_SEM_CRMV':
      return motivo === 'SEM_ANESTESISTA'
        ? { tipo: 'SEM_ANESTESISTA' }
        : { tipo: 'EQUIPE', mensagem }
    case 'CIRURGIA_EQUIPE_INVALIDA':
      return motivo === 'SEM_CIRURGIAO' ? { tipo: 'SEM_CIRURGIAO' } : { tipo: 'EQUIPE', mensagem }
    default:
      return { tipo: 'OUTRA', mensagem }
  }
}

/** A aba (ou a gaveta) que resolve cada falta. */
export function ondeResolve(falta: FaltaParaIniciar): 'CHECKLIST' | 'EQUIPE' | 'ANESTESIA' | null {
  switch (falta.tipo) {
    case 'CHECKLIST':
    case 'TERMO_AUSENTE':
    case 'TERMO_RECUSADO':
      return 'CHECKLIST'
    case 'SEM_CIRURGIAO':
    case 'SEM_ANESTESISTA':
    case 'EQUIPE':
      return 'EQUIPE'
    case 'PESO_DIVERGENTE':
      return 'ANESTESIA'
    default:
      return null
  }
}

/* ----------------------------------------------------------------- a busca do medicamento */

/** O texto sem acento, sem caixa e com um espaço só: "Dipirona Sódica" e "dipirona sodica" batem. */
export const semAcento = (texto: string | null | undefined) =>
  (texto ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()

type MedicamentoDaBusca = {
  nome: string
  principioAtivo?: string | null
  sinonimosDoPrincipio?: readonly string[] | null
}

/**
 * O filtro da gaveta do fármaco: qualquer parte do nome, do princípio ativo ou de um sinônimo
 * acha, sem diferença de acento e de caixa; com mais de uma palavra, todas precisam estar lá. Vem
 * primeiro o nome que começa com o termo, depois a palavra do nome que começa com ele, depois o
 * nome que o contém e, por último, o que só o princípio ou um sinônimo tem. Sem termo, o catálogo
 * inteiro em ordem de nome.
 */
export function filtrarMedicamentos<M extends MedicamentoDaBusca>(
  lista: readonly M[],
  termo: string,
): M[] {
  const busca = semAcento(termo)
  const porNome = (a: M, b: M) => semAcento(a.nome).localeCompare(semAcento(b.nome))
  if (!busca) return [...lista].sort(porNome)
  const palavras = busca.split(' ')
  const classe = (m: M) => {
    const nome = semAcento(m.nome)
    const resto = [m.principioAtivo, ...(m.sinonimosDoPrincipio ?? [])].map(semAcento).join(' | ')
    if (!palavras.every((p) => nome.includes(p) || resto.includes(p))) return -1
    if (nome.startsWith(busca)) return 0
    if (nome.split(/[\s\-+/(),]+/).some((parte) => parte.startsWith(palavras[0]!))) return 1
    if (nome.includes(palavras[0]!)) return 2
    return 3
  }
  return lista
    .map((m) => ({ m, c: classe(m) }))
    .filter((x) => x.c >= 0)
    .sort((a, b) => a.c - b.c || porNome(a.m, b.m))
    .map((x) => x.m)
}

/** Conta só os caracteres que a pessoa vê (a API mede a justificativa depois de aparar). */
export const tamanho = (texto: string) => [...texto.trim()].length

/* ------------------------------------------------------------------------------ as seções */

/** Os assuntos da ficha, um por vez na tela (`?secao=`). A alta e a liberação: PJ-8CW620. */
export const SECOES = ['CHECKLIST', 'ANESTESIA', 'MONITORACAO', 'INTERCORRENCIAS', 'ALTA'] as const
export type Secao = (typeof SECOES)[number]

/**
 * A seção que abre sem `?secao=`: no intraoperatório, a monitoração; depois da alta, a alta e a
 * liberação; no resto, o checklist.
 */
export const secaoPadrao = (f: Pick<Cirurgia, 'fase'> | null): Secao =>
  f?.fase === 'INTRAOPERATORIO' ? 'MONITORACAO' : f?.fase === 'ALTA' ? 'ALTA' : 'CHECKLIST'

export const ehSecao = (valor: unknown): valor is Secao =>
  typeof valor === 'string' && (SECOES as readonly string[]).includes(valor)

/** Anestesia, fármaco e intercorrência gravam até a recuperação. */
export const registroAberto = (f: Pick<Cirurgia, 'fase'>) => FASES_ABERTAS.includes(f.fase)

/** A monitoração só grava (e anula) no intraoperatório e na recuperação. */
export const monitoracaoAberta = (f: Pick<Cirurgia, 'fase'>) =>
  FASES_DA_MONITORACAO.includes(f.fase)

/* ------------------------------------------------------------------------------- os horários */

const doisDigitos = (n: number) => String(Math.trunc(Math.abs(n))).padStart(2, '0')

/** ISO com o offset do relógio de quem registra ("2026-12-10T10:07:00-03:00"). */
export function comOffset(data: Date) {
  const offset = -data.getTimezoneOffset()
  const sinal = offset >= 0 ? '+' : '-'
  return (
    `${data.getFullYear()}-${doisDigitos(data.getMonth() + 1)}-${doisDigitos(data.getDate())}` +
    `T${doisDigitos(data.getHours())}:${doisDigitos(data.getMinutes())}:00` +
    `${sinal}${doisDigitos(offset / 60)}:${doisDigitos(offset % 60)}`
  )
}

/** A hora escolhida ("mais cedo"), hoje; sem ela, agora. */
export function instanteDaHora(hora: Date | null, agora = new Date()) {
  if (!hora) return agora
  const escolhida = new Date(agora)
  escolhida.setHours(hora.getHours(), hora.getMinutes(), 0, 0)
  return escolhida
}

/** A API recusa o horário mais de 1 minuto no futuro (`CIRURGIA_HORARIO_INVALIDO`). */
export const noFuturo = (instante: Date, agora = new Date()) =>
  instante.getTime() > agora.getTime() + 60_000

/** A hora do ISO no fuso da clínica (a API já manda nele): "10:07". */
export const horaDoIso = (iso: string | null | undefined) => (iso ? iso.slice(11, 16) : '')

/** "Quando foi" na tela: agora, mais cedo (a hora, hoje) ou, no início e no fim, ainda não. */
export type ModoDoQuando = 'AGORA' | 'MAIS_CEDO' | 'AINDA_NAO'

/** O horário que não grava: mais cedo sem hora, ou no futuro. */
export const quandoInvalido = (modo: ModoDoQuando, hora: Date | null, agora = new Date()) =>
  modo === 'MAIS_CEDO' && (hora === null || noFuturo(instanteDaHora(hora, agora), agora))

/** O ISO que vai à API; "ainda não" não manda nada. */
export function isoDoQuando(modo: ModoDoQuando, hora: Date | null, agora = new Date()) {
  if (modo === 'AINDA_NAO') return undefined
  return comOffset(instanteDaHora(modo === 'MAIS_CEDO' ? hora : null, agora))
}

/* ---------------------------------------------------------------------------- a monitoração */

export type ValoresDoPonto = Partial<Record<MedidaDoPonto, number | null>>

/**
 * O que falta para o ponto gravar, antes de ir à API (que confere de novo): ao menos uma medida, e
 * cada uma dentro da faixa que a API aceita. Devolve o primeiro campo fora da faixa, ou `VAZIO`.
 */
export function problemaDoPonto(valores: ValoresDoPonto): MedidaDoPonto | 'VAZIO' | null {
  let alguma = false
  for (const { campo, min, max } of MEDIDAS_DO_PONTO) {
    const v = valores[campo]
    if (v == null) continue
    alguma = true
    if (v < min || v > max) return campo
  }
  return alguma ? null : 'VAZIO'
}

/** Só as medidas preenchidas (a API não aceita `null` no ponto). */
export function medidasDoPonto(valores: ValoresDoPonto) {
  const corpo: Partial<Record<MedidaDoPonto, number>> = {}
  for (const { campo } of MEDIDAS_DO_PONTO) {
    const v = valores[campo]
    if (v != null) corpo[campo] = v
  }
  return corpo
}

/* --------------------------------------------------------------------------- as confirmações */

/**
 * As confirmações que vão no reenvio: só as que a API pediu neste salvamento e a pessoa marcou
 * ("estou ciente"). Nunca guardadas nem mandadas por padrão (guia "Anestesia, fármacos e
 * monitoração").
 */
export function confirmacoesMarcadas<C extends string>(
  pedidas: readonly string[],
  ciente: Readonly<Record<string, boolean>>,
  campoDoAviso: Readonly<Record<string, C>>,
): Partial<Record<C, true>> {
  const corpo: Partial<Record<C, true>> = {}
  for (const aviso of pedidas) {
    const campo = campoDoAviso[aviso]
    if (campo && ciente[aviso]) corpo[campo] = true
  }
  return corpo
}

/** Os avisos de texto livre (observação, conduta) e o campo que confirma cada um. */
export const CONFIRMACAO_DO_TEXTO = {
  ALERGIA: 'alergiaConfirmada',
  ESPECIE_PROIBIDA: 'proibidoConfirmado',
} as const

/* ------------------------------------------------------------- a intercorrência grave */

/** A GRAVE sem contato: a mais recente, para a tela dizer qual e quando. */
export function graveMaisRecente(f: Pick<Cirurgia, 'intercorrencias'>) {
  return [...f.intercorrencias]
    .filter((i) => i.gravidade === 'GRAVE')
    .sort((a, b) => Date.parse(b.registradaEm) - Date.parse(a.registradaEm))[0]
}

/* ------------------------------------------------------------------ a liberação ao responsável */

/**
 * A etapa que a pessoa ainda pode liberar (a API só avança): "em recuperação" da recuperação em
 * diante, enquanto nada foi liberado; a alta só depois da alta, enquanto ela não foi liberada.
 */
export function etapaLiberavel(
  f: Pick<Cirurgia, 'fase' | 'liberacao'>,
  etapa: 'EM_RECUPERACAO' | 'ALTA',
) {
  if (etapa === 'EM_RECUPERACAO') {
    return (f.fase === 'RECUPERACAO' || f.fase === 'ALTA') && !f.liberacao
  }
  return f.fase === 'ALTA' && f.liberacao?.etapa !== 'ALTA'
}

/**
 * A linha de cada etapa na liberação ao responsável:
 * - `LIBERADA`: o app já mostra a etapa (a hora e quem vêm da ficha);
 * - `LIBERAVEL`: a etapa da vez, com o botão. Uma por vez: com a alta dada, liberar "em recuperação"
 *   não diz mais nada ao responsável (a API aceitaria, mas o caminho é a alta);
 * - `DISPENSAVEL`: "em recuperação" que não precisa mais (a alta já foi dada ou liberada);
 * - `DEPOIS`: a fase ainda não chegou.
 */
export type EstadoDaEtapa = 'LIBERADA' | 'LIBERAVEL' | 'DISPENSAVEL' | 'DEPOIS'

export function estadoDaEtapa(
  f: { fase: Cirurgia['fase']; liberacao: { etapa: 'EM_RECUPERACAO' | 'ALTA' } | null },
  etapa: 'EM_RECUPERACAO' | 'ALTA',
): EstadoDaEtapa {
  const liberada = f.liberacao?.etapa ?? null
  if (etapa === 'ALTA') {
    if (liberada === 'ALTA') return 'LIBERADA'
    return f.fase === 'ALTA' ? 'LIBERAVEL' : 'DEPOIS'
  }
  if (liberada === 'EM_RECUPERACAO') return 'LIBERADA'
  if (liberada === 'ALTA' || f.fase === 'ALTA') return 'DISPENSAVEL'
  return f.fase === 'RECUPERACAO' ? 'LIBERAVEL' : 'DEPOIS'
}

/** Houve intercorrência grave: a liberação sai sem aviso no app (a notícia é pelo telefone). */
export const teveGrave = (f: Pick<Cirurgia, 'intercorrencias'>) =>
  f.intercorrencias.some((i) => i.gravidade === 'GRAVE')

/* ------------------------------------------------- o finalizar do atendimento com a ficha */

/**
 * O que o 422 `ATENDIMENTO_INCOMPLETO` do finalizar pode cobrar da ficha cirúrgica e a seção da
 * ficha que resolve cada um (guia "Finalizar o atendimento com a ficha").
 */
export const SECAO_DA_FALTA_DA_CIRURGIA: Readonly<Record<string, Secao>> = {
  CIRURGIA_SEM_ALTA: 'ALTA',
  CIRURGIA_CHECKLIST_INCOMPLETO: 'CHECKLIST',
  ANESTESIA_SEM_FIM: 'ANESTESIA',
  CIRURGIA_GRAVE_SEM_CONTATO: 'INTERCORRENCIAS',
  CIRURGIA_OBITO_SEM_CONTATO: 'INTERCORRENCIAS',
}

/** O endereço da ficha cirúrgica do atendimento, já na seção. */
export const rotaDaFicha = (atendimentoId: string, secao?: Secao) =>
  `/clinica/atendimento/${atendimentoId}/cirurgia${secao ? `?secao=${secao}` : ''}`

/**
 * Os dias do atendimento até o retorno sugerido na alta (as duas datas civis, `AAAA-MM-DD`), para a
 * conduta oferecer "Usar esta data". Fora de 1 a `max` (o campo do retorno não aceita), `null`.
 */
export function diasAteORetorno(dataDoAtendimento: string, retornoSugeridoEm: string, max: number) {
  const dias = Math.round(
    (Date.parse(`${retornoSugeridoEm}T00:00:00Z`) - Date.parse(`${dataDoAtendimento}T00:00:00Z`)) /
      86_400_000,
  )
  return Number.isFinite(dias) && dias >= 1 && dias <= max ? dias : null
}
