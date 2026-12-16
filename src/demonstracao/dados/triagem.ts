/**
 * A triagem da demonstração (guia `triagem.md`): a queixa, o sinal de atenção e o "chamar de novo",
 * guardados por agendamento (a perna principal), na forma do `TriagemDto`.
 *
 * As regras que a tela vê seguem a API: o sinal só sobe; sem `versao`, o registro só cria; "chamar
 * de novo" no máximo a cada 10 minutos (429 `TRIAGEM_CHAMADA_RECENTE`); com cor, a queixa da
 * recepção não muda (409 `TRIAGEM_QUEIXA_DEPOIS_DA_COR`); banho não tem triagem.
 */
import type {
  RegistroDaTriagem,
  Triagem,
  TriagemNaChegada,
} from '@/service/parceiro/triagem-service'

import type { AgendamentoDaDemo } from '../base/agenda'
import { TIPOS } from '../base/clinica'
import { agora, agoraIso, isoDe } from '../relogio'
import { ErroDaDemo } from './agenda-grade'

const DEZ_MINUTOS = 10 * 60_000

type Guardada = {
  queixa: string | null
  sinalDeAtencao: boolean
  sinalEm: string | null
  registradaEm: string
  versao: number
}

const TRIAGENS = new Map<string, Guardada>()

function principal(a: AgendamentoDaDemo) {
  return a.grupoId ?? a.id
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

export function triagemDto(a: AgendamentoDaDemo): Triagem {
  const id = principal(a)
  const g = TRIAGENS.get(id)
  const esperaMinutos =
    a.status === 'AGUARDANDO' && a.chegadaEm
      ? Math.max(0, Math.floor((agora().getTime() - Date.parse(a.chegadaEm)) / 60_000))
      : null
  return {
    id,
    agendamentoId: id,
    existe: Boolean(g),
    cor: null,
    nivel: null,
    nivelEfetivo: g?.sinalDeAtencao ? 2 : 4,
    queixa: g?.queixa ?? null,
    sinalDeAtencao: Boolean(g?.sinalDeAtencao),
    faltaClassificar: Boolean(g?.sinalDeAtencao),
    faltaReavaliar: false,
    sinalEm: g?.sinalEm ?? null,
    proximaChamadaEm: g ? proximaChamada(g, a.chegadaEm) : null,
    cadastroRapido: false,
    clienteRepetidoId: null,
    origem: g ? 'CHEGADA' : null,
    registradaEm: g?.registradaEm ?? null,
    classificadaEm: null,
    classificadaPorProfissionalId: null,
    classificadaPorProfissionalNome: null,
    versao: g?.versao ?? 0,
    status: a.status,
    chegadaEm: a.chegadaEm,
    esperaMinutos,
    alvoMinutos: null,
    acimaDoAlvo: false,
  }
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
    ? { ...antes, versao: antes.versao + 1 }
    : { queixa: null, sinalDeAtencao: false, sinalEm: null, registradaEm: agoraDaDemo, versao: 1 }
  const queixa = corpo.queixa?.trim()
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
