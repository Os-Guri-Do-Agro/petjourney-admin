/**
 * A triagem da demonstração (guia `triagem.md`): a queixa, o sinal de atenção, o "chamar de novo" e
 * a cor, guardados por agendamento (a perna principal), na forma do `TriagemDto`.
 *
 * As regras que a tela vê seguem a API: o sinal só sobe; sem `versao`, o registro só cria; "chamar
 * de novo" no máximo a cada 10 minutos (429 `TRIAGEM_CHAMADA_RECENTE`); com cor, a queixa da
 * recepção não muda (409 `TRIAGEM_QUEIXA_DEPOIS_DA_COR`); banho não tem triagem. A cor só na sala de
 * espera, com motivo quando a prioridade baixa, e a fila ordena pela cor (o sinal sem cor vale o
 * Laranja, e quem chamou de novo depois da cor também), depois pela chegada.
 */
import type {
  ClassificacaoDaTriagem,
  CorDaTriagem,
  EscalaDaTriagem,
  HistoricoDaTriagem,
  Reavaliacao,
  RegistroDaTriagem,
  Triagem,
  TriagemNaChegada,
} from '@/service/parceiro/triagem-service'

import type { AgendamentoDaDemo } from '../base/agenda'
import { profissional, TIPOS, USUARIO_ID } from '../base/clinica'
import { agora, agoraIso, isoDe } from '../relogio'
import { ErroDaDemo } from './agenda-grade'

const DEZ_MINUTOS = 10 * 60_000
const NIVEL_COM_SINAL = 2
const NIVEL_SEM_TRIAGEM = 4
const REAVALIACOES_MAX = 20
/** Quem entra na demonstração: a Marina, veterinária com ficha. */
const QUEM_CLASSIFICA = 'demo-prof-marina'

/** A escala como a API manda (os nomes nos 6 idiomas e as metas da spec). */
export const ESCALA: EscalaDaTriagem = {
  niveis: [
    {
      nivel: 1,
      cor: 'VERMELHO',
      nomes: nomes('Imediato', 'Immediate', 'Immediate', 'Inmediato', 'Odmah', 'فوري'),
      nomesDaCor: nomes('Vermelho', 'Red', 'Red', 'Rojo', 'Crvena', 'أحمر'),
      metaMinutos: 0,
      metaAConfirmar: false,
    },
    {
      nivel: 2,
      cor: 'LARANJA',
      nomes: nomes(
        'Muito urgente',
        'Very urgent',
        'Very urgent',
        'Muy urgente',
        'Veoma hitno',
        'عاجل جدًا',
      ),
      nomesDaCor: nomes('Laranja', 'Orange', 'Orange', 'Naranja', 'Narandžasta', 'برتقالي'),
      metaMinutos: 15,
      metaAConfirmar: false,
    },
    {
      nivel: 3,
      cor: 'AMARELO',
      nomes: nomes('Urgente', 'Urgent', 'Urgent', 'Urgente', 'Hitno', 'عاجل'),
      nomesDaCor: nomes('Amarelo', 'Yellow', 'Yellow', 'Amarillo', 'Žuta', 'أصفر'),
      metaMinutos: 30,
      metaAConfirmar: false,
    },
    {
      nivel: 4,
      cor: 'VERDE',
      nomes: nomes('Padrão', 'Standard', 'Standard', 'Estándar', 'Standardno', 'عادي'),
      nomesDaCor: nomes('Verde', 'Green', 'Green', 'Verde', 'Zelena', 'أخضر'),
      metaMinutos: 120,
      metaAConfirmar: false,
    },
    {
      nivel: 5,
      cor: 'AZUL',
      nomes: nomes(
        'Não urgente',
        'Non-urgent',
        'Non-urgent',
        'No urgente',
        'Nije hitno',
        'غير عاجل',
      ),
      nomesDaCor: nomes('Azul', 'Blue', 'Blue', 'Azul', 'Plava', 'أزرق'),
      metaMinutos: 240,
      metaAConfirmar: true,
    },
  ],
  revisada: false,
  fonte: 'Ruys 2012 (PubMed 22702436), Manchester adaptado',
  nivelComSinal: NIVEL_COM_SINAL,
  nivelSemTriagem: NIVEL_SEM_TRIAGEM,
}

function nomes(pt: string, en: string, gb: string, es: string, sr: string, ar: string) {
  return { 'pt-BR': pt, 'en-US': en, 'en-GB': gb, 'es-419': es, 'sr-Latn': sr, ar }
}

function nivelDe(cor: CorDaTriagem) {
  return ESCALA.niveis.find((n) => n.cor === cor)!
}

type Guardada = {
  queixa: string | null
  sinalDeAtencao: boolean
  sinalEm: string | null
  registradaEm: string
  cor: CorDaTriagem | null
  classificadaEm: string | null
  classificadaPor: string | null
  faltaReavaliar: boolean
  reavaliacoes: Reavaliacao[]
  versao: number
  /** A emergência avulsa (PJ-0S45CJ): de onde veio, o cadastro às pressas e o telefone repetido. */
  origem: 'CHEGADA' | 'EMERGENCIA_AVULSA'
  cadastroRapido: boolean
  clienteRepetidoId: string | null
}

const TRIAGENS = new Map<string, Guardada>()

function principal(a: AgendamentoDaDemo) {
  return a.grupoId ?? a.id
}

function nova(): Guardada {
  return {
    queixa: null,
    sinalDeAtencao: false,
    sinalEm: null,
    registradaEm: agoraIso(),
    cor: null,
    classificadaEm: null,
    classificadaPor: null,
    faltaReavaliar: false,
    reavaliacoes: [],
    versao: 0,
    origem: 'CHEGADA',
    cadastroRapido: false,
    clienteRepetidoId: null,
  }
}

function exigirClinico(a: AgendamentoDaDemo) {
  if (TIPOS.find((tipo) => tipo.id === a.tipoId)?.kind === 'BANHO') {
    throw new ErroDaDemo(409, 'TRIAGEM_FORA_DA_CLINICA', 'Banho e tosa não tem triagem.', {
      kind: 'BANHO',
    })
  }
}

/** A próxima chamada: 10 minutos depois da última (a de antes da chegada conta da chegada). */
function proximaChamada(g: Guardada, chegadaEm: string | null) {
  if (!g.sinalDeAtencao || !g.sinalEm) return null
  const ultima = Math.max(Date.parse(g.sinalEm), chegadaEm ? Date.parse(chegadaEm) : 0)
  return isoDe(new Date(ultima + DEZ_MINUTOS))
}

/** O nível que ordena a fila: quem chamou de novo depois da cor e o sinal sem cor valem o Laranja. */
function nivelEfetivo(g: Guardada | undefined) {
  if (!g) return NIVEL_SEM_TRIAGEM
  if (g.faltaReavaliar) return Math.min(NIVEL_COM_SINAL, g.cor ? nivelDe(g.cor).nivel : 99)
  if (g.cor) return nivelDe(g.cor).nivel
  return g.sinalDeAtencao ? NIVEL_COM_SINAL : NIVEL_SEM_TRIAGEM
}

function esperaDe(a: AgendamentoDaDemo) {
  return a.status === 'AGUARDANDO' && a.chegadaEm
    ? Math.max(0, Math.floor((agora().getTime() - Date.parse(a.chegadaEm)) / 60_000))
    : null
}

export function triagemDto(a: AgendamentoDaDemo): Triagem {
  const id = principal(a)
  const g = TRIAGENS.get(id)
  const esperaMinutos = esperaDe(a)
  const alvoMinutos = g?.cor ? nivelDe(g.cor).metaMinutos : null
  return {
    id,
    agendamentoId: id,
    existe: Boolean(g),
    cor: g?.cor ?? null,
    nivel: g?.cor ? nivelDe(g.cor).nivel : null,
    nivelEfetivo: nivelEfetivo(g),
    queixa: g?.queixa ?? null,
    sinalDeAtencao: Boolean(g?.sinalDeAtencao),
    faltaClassificar: Boolean(g?.sinalDeAtencao && !g.cor),
    faltaReavaliar: Boolean(g?.faltaReavaliar),
    sinalEm: g?.sinalEm ?? null,
    proximaChamadaEm: g ? proximaChamada(g, a.chegadaEm) : null,
    cadastroRapido: Boolean(g?.cadastroRapido),
    clienteRepetidoId: g?.clienteRepetidoId ?? null,
    origem: g?.origem ?? null,
    registradaEm: g?.registradaEm ?? null,
    classificadaEm: g?.classificadaEm ?? null,
    classificadaPorProfissionalId: g?.classificadaPor ?? null,
    classificadaPorProfissionalNome: g?.classificadaPor
      ? (profissional(g.classificadaPor)?.nome ?? null)
      : null,
    versao: g?.versao ?? 0,
    status: a.status,
    chegadaEm: a.chegadaEm,
    esperaMinutos,
    alvoMinutos,
    acimaDoAlvo: alvoMinutos !== null && esperaMinutos !== null && esperaMinutos > alvoMinutos,
  }
}

/** Os campos da triagem que o item da sala de espera do Meu dia leva. */
export function triagemDoItemDaSala(a: AgendamentoDaDemo) {
  const t = triagemDto(a)
  return {
    cor: t.cor,
    nivelEfetivo: t.nivelEfetivo,
    sinalDeAtencao: t.sinalDeAtencao,
    faltaClassificar: t.faltaClassificar,
    faltaReavaliar: t.faltaReavaliar,
    queixa: t.queixa,
    cadastroRapido: t.cadastroRapido,
    alvoMinutos: t.alvoMinutos,
    acimaDoAlvo: t.acimaDoAlvo,
  }
}

/** A ordem da sala de espera: o nível que ordena, depois quem chegou antes. */
export function ordemDaSala(x: AgendamentoDaDemo, y: AgendamentoDaDemo) {
  return (
    nivelEfetivo(TRIAGENS.get(principal(x))) - nivelEfetivo(TRIAGENS.get(principal(y))) ||
    (x.chegadaEm ?? '').localeCompare(y.chegadaEm ?? '')
  )
}

function semNada(corpo: { queixa?: string; sinalDeAtencao?: true; chamarDeNovo?: true }) {
  if (!corpo.queixa?.trim() && !corpo.sinalDeAtencao && !corpo.chamarDeNovo) {
    throw new ErroDaDemo(400, 'TRIAGEM_SEM_QUEIXA_NEM_COR', 'Escreva a queixa ou ligue o sinal.')
  }
}

function gravar(
  a: AgendamentoDaDemo,
  corpo: { queixa?: string; sinalDeAtencao?: true; chamarDeNovo?: true },
) {
  const id = principal(a)
  const antes = TRIAGENS.get(id)
  const agoraDaDemo = agoraIso()
  const g: Guardada = antes
    ? { ...antes, reavaliacoes: [...antes.reavaliacoes], versao: antes.versao + 1 }
    : { ...nova(), versao: 1 }
  const queixa = corpo.queixa?.trim()
  if (queixa && g.cor && queixa !== g.queixa) {
    throw new ErroDaDemo(
      409,
      'TRIAGEM_QUEIXA_DEPOIS_DA_COR',
      'Com a cor dada, a queixa muda com o profissional, junto com a cor nova.',
      { cor: g.cor },
    )
  }
  if (queixa) g.queixa = queixa
  if ((corpo.sinalDeAtencao || corpo.chamarDeNovo) && !g.sinalDeAtencao) {
    g.sinalDeAtencao = true
    g.sinalEm = agoraDaDemo
  } else if (corpo.chamarDeNovo && g.sinalDeAtencao) {
    const proxima = proximaChamada(g, a.chegadaEm)
    if (proxima && Date.parse(proxima) > agora().getTime()) {
      throw new ErroDaDemo(
        429,
        'TRIAGEM_CHAMADA_RECENTE',
        'A equipe já foi chamada para este paciente. Chame de novo daqui a pouco.',
        {
          janela: 'AGENDAMENTO',
          limite: 1,
          tenteDeNovoEmSegundos: Math.ceil((Date.parse(proxima) - agora().getTime()) / 1000),
          proximaChamadaEm: proxima,
        },
      )
    }
    g.sinalEm = agoraDaDemo
  }
  if (corpo.chamarDeNovo && g.cor) g.faltaReavaliar = true
  TRIAGENS.set(id, g)
  return antes ?? null
}

/** `PUT agendamentos/:id/triagem/registro`. */
export function registrarTriagem(a: AgendamentoDaDemo, corpo: RegistroDaTriagem): Triagem {
  exigirClinico(a)
  semNada(corpo)
  if (!['AGENDADO', 'CONFIRMADO', 'AGUARDANDO'].includes(a.status)) {
    throw new ErroDaDemo(409, 'TRIAGEM_FORA_DA_ESPERA', 'O atendimento já começou.', {
      status: a.status,
    })
  }
  const atual = TRIAGENS.get(principal(a))
  if (corpo.versao === undefined ? Boolean(atual) : corpo.versao !== (atual?.versao ?? 0)) {
    throw new ErroDaDemo(409, 'TRIAGEM_ALTERADA', 'A triagem mudou enquanto você editava.', {
      versaoAtual: atual?.versao ?? 0,
    })
  }
  gravar(a, corpo)
  return triagemDto(a)
}

/**
 * A triagem que a chegada leva: grava e devolve o que o desfazer da chegada roda (volta ao que era).
 * Sem triagem no corpo, nada muda.
 */
export function triagemNaChegada(a: AgendamentoDaDemo, corpo: TriagemNaChegada | undefined) {
  if (!corpo) return undefined
  exigirClinico(a)
  semNada(corpo)
  const id = principal(a)
  const antes = gravar(a, corpo)
  return () => {
    if (antes) TRIAGENS.set(id, antes)
    else TRIAGENS.delete(id)
  }
}

/** `PUT agendamentos/:id/triagem/classificacao`: a cor, de quem está na sala de espera. */
export function classificarTriagem(
  a: AgendamentoDaDemo,
  corpo: Partial<ClassificacaoDaTriagem>,
): Triagem {
  exigirClinico(a)
  const cor = corpo.cor
  if (!cor) {
    throw new ErroDaDemo(400, 'TRIAGEM_SEM_QUEIXA_NEM_COR', 'Escolha a cor da triagem.')
  }
  if (a.status !== 'AGUARDANDO') {
    throw new ErroDaDemo(409, 'TRIAGEM_FORA_DA_ESPERA', 'A cor é dada na sala de espera.', {
      status: a.status,
    })
  }
  const id = principal(a)
  const antes = TRIAGENS.get(id)
  if (corpo.versao !== (antes?.versao ?? 0)) {
    throw new ErroDaDemo(409, 'TRIAGEM_ALTERADA', 'A triagem mudou enquanto você editava.', {
      versaoAtual: antes?.versao ?? 0,
    })
  }
  const g: Guardada = antes
    ? { ...antes, reavaliacoes: [...antes.reavaliacoes], versao: antes.versao + 1 }
    : { ...nova(), versao: 1 }
  if (g.reavaliacoes.length >= REAVALIACOES_MAX) {
    throw new ErroDaDemo(
      409,
      'TRIAGEM_REAVALIACOES_DEMAIS',
      'Este paciente já tem 20 reavaliações. Registre a evolução no prontuário.',
      { limite: REAVALIACOES_MAX },
    )
  }
  const desceu = Boolean(g.cor) && nivelDe(cor).nivel > nivelDe(g.cor!).nivel
  const motivo = corpo.motivo?.trim() ?? ''
  if (desceu && [...motivo].length < 5) {
    throw new ErroDaDemo(
      400,
      'TRIAGEM_MOTIVO_OBRIGATORIO',
      'Para baixar a prioridade, escreva o motivo (de 5 a 200 caracteres).',
    )
  }
  const queixa = corpo.queixa?.trim()
  if (queixa) g.queixa = queixa
  const em = agoraIso()
  g.reavaliacoes.push({
    id: `demo-reav-${id}-${g.reavaliacoes.length + 1}`,
    de: g.cor,
    para: cor,
    desceu,
    motivo: desceu ? motivo : null,
    queixa: g.queixa,
    porProfissionalId: QUEM_CLASSIFICA,
    porProfissionalNome: profissional(QUEM_CLASSIFICA)?.nome ?? null,
    porUsuarioId: USUARIO_ID,
    em,
  })
  g.cor = cor
  g.classificadaEm = em
  g.classificadaPor = QUEM_CLASSIFICA
  g.faltaReavaliar = false
  TRIAGENS.set(id, g)
  return triagemDto(a)
}

/** `GET agendamentos/:id/triagem/historico`. */
export function historicoDaTriagem(a: AgendamentoDaDemo): HistoricoDaTriagem {
  const id = principal(a)
  return { agendamentoId: id, reavaliacoes: TRIAGENS.get(id)?.reavaliacoes ?? [] }
}

/**
 * A triagem da emergência avulsa (`POST triagem/emergencias`): o sinal ligado desde já, a queixa
 * e, se o novo veio com o telefone de um cliente da casa, o par a mesclar.
 */
export function triagemDaEmergencia(
  a: AgendamentoDaDemo,
  extra: { queixa?: string; cadastroRapido: boolean; clienteRepetidoId: string | null },
) {
  const em = agoraIso()
  TRIAGENS.set(principal(a), {
    ...nova(),
    queixa: extra.queixa?.trim() || null,
    sinalDeAtencao: true,
    sinalEm: em,
    registradaEm: em,
    versao: 1,
    origem: 'EMERGENCIA_AVULSA',
    cadastroRapido: extra.cadastroRapido,
    clienteRepetidoId: extra.clienteRepetidoId,
  })
  return triagemDto(a)
}
