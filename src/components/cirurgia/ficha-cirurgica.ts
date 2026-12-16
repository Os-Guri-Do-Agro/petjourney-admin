/**
 * As regras da ficha cirúrgica que a tela usa, sem tela (testáveis). Quem decide é a API: aqui só
 * mora o que a tela precisa saber antes de mostrar um botão (a fase em que cada coisa vale, quem
 * pode marcar o quê) e o resumo do que mudou quando a ficha volta relida depois de um 409
 * `CIRURGIA_ALTERADA` (guia "Rotas": "a tela relê e mostra o que mudou").
 */
import {
  FASES,
  FASES_DA_FICHA,
  FASES_DO_MOMENTO,
  ITENS_DE_JEJUM,
  type Cirurgia,
  type FaseDaFicha,
  type ItemDoChecklist,
  type MarcacaoDoItem,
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

/**
 * As situações que a tela oferece para um item, para quem pode o quê (guia "O checklist"):
 * - identificação, peso e alergias: só "conferido" (nunca se dispensam);
 * - o termo só se dispensa na emergência;
 * - conferir e "não se aplica" pedem `cirurgia.monitorar` (a enfermagem marca sem CRMV);
 *   dispensar, e trocar um item já dispensado, pedem também `prontuario.escrever` (a enfermagem
 *   receberia 403: a ação nem aparece).
 */
export function situacoesDoItem(
  marcacao: Pick<MarcacaoDoItem, 'item' | 'indispensavel' | 'situacao'>,
  contexto: { emergencia: boolean; podeMonitorar: boolean; podeEscrever: boolean },
): Situacao[] {
  if (!contexto.podeMonitorar) return []
  const podeDispensar = contexto.podeEscrever
  if (marcacao.situacao === 'DISPENSADO' && !podeDispensar) return []
  if (marcacao.indispensavel) return ['CONFERIDO']
  const situacoes: Situacao[] = ['CONFERIDO', 'NAO_SE_APLICA']
  const termoSemEmergencia = marcacao.item === 'TERMO_ACEITO' && !contexto.emergencia
  if (podeDispensar && !termoSemEmergencia) situacoes.push('DISPENSADO')
  return situacoes
}

/** Conta só os caracteres que a pessoa vê (a API mede a justificativa depois de aparar). */
export const tamanho = (texto: string) => [...texto.trim()].length
