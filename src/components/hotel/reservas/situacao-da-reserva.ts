/**
 * O "agora" do detalhe da reserva (teste do Luís, 10/12/2026: o detalhe estava "super bagunçado").
 * O que importa neste momento, para o balcão ler de cima para baixo: o estado em uma frase, quando
 * entra ou sai, e o que falta para confirmar ou para entrar. Funções puras, para a regra ter teste.
 *
 * Os instantes da API vêm em ISO com o offset da casa: o "hoje" é o da parede da casa, tirado do
 * offset da própria reserva, nunca o do fuso do navegador.
 */
import type {
  ItemDaAdmissao,
  ReservaDetalhe,
  StatusDaReserva,
} from '@/service/parceiro/hotel-reservas-service'
import { envioDoItem } from '@/service/parceiro/hotel-envios-service'

/** Minutos do offset de um instante ISO (`-03:00` dá -180, `Z` dá 0); sem offset, `null`. */
export function offsetEmMinutos(iso: string): number | null {
  const m = /([+-])(\d{2}):?(\d{2})$/.exec(iso)
  if (m) return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]))
  return /z$/i.test(iso) ? 0 : null
}

/** `AAAA-MM-DD` de agora na parede da casa; o offset vem de um instante da própria reserva. */
export function hojeNaCasa(instanteDaCasa: string, agora: Date = new Date()): string {
  const offset = offsetEmMinutos(instanteDaCasa)
  if (offset === null) {
    const mes = String(agora.getMonth() + 1).padStart(2, '0')
    const dia = String(agora.getDate()).padStart(2, '0')
    return `${agora.getFullYear()}-${mes}-${dia}`
  }
  return new Date(agora.getTime() + offset * 60_000).toISOString().slice(0, 10)
}

/** Dias de calendário de `de` até `ate` (`AAAA-MM-DD` ou ISO); negativo quando `ate` vem antes. */
export function diasEntre(de: string, ate: string) {
  const [a1, m1, d1] = de.slice(0, 10).split('-').map(Number)
  const [a2, m2, d2] = ate.slice(0, 10).split('-').map(Number)
  return Math.round((Date.UTC(a2!, m2! - 1, d2!) - Date.UTC(a1!, m1! - 1, d1!)) / 86_400_000)
}

/** "há 5 min", "há 2 h", "há 3 dias": quanto tempo faz, no idioma da casa. */
export function haQuanto(iso: string, agoraMs: number, idioma: string) {
  const minutos = Math.max(0, Math.round((agoraMs - Date.parse(iso)) / 60_000))
  const formato = new Intl.RelativeTimeFormat(idioma, { numeric: 'always', style: 'short' })
  if (minutos < 60) return formato.format(-Math.max(1, minutos), 'minute')
  const horas = Math.round(minutos / 60)
  if (horas < 24) return formato.format(-horas, 'hour')
  return formato.format(-Math.round(horas / 24), 'day')
}

export type Pendencia =
  /** Pendente (ou confirmada que ficou abaixo do sinal): o que falta para o sinal. */
  | { tipo: 'SINAL'; faltaCentavos: number; sinalCentavos: number; pagoCentavos: number }
  /** Exigência ausente ou vencida (`item.bloqueia` diz se impede a entrada ou só avisa). */
  | { tipo: 'DOCUMENTO'; pacienteId: string; item: ItemDaAdmissao }
  /** Em dia hoje, mas vence antes da saída: só avisa, quem barra é o check-in. */
  | { tipo: 'VENCE_DURANTE'; pacienteId: string; item: ItemDaAdmissao }
  /** O responsável mandou o comprovante pelo app ou pelo link e a casa ainda não conferiu. */
  | { tipo: 'ENVIO'; pacienteId: string; item: ItemDaAdmissao }
  /** O que falta pagar depois do sinal (confirmada) ou até a saída (na casa). */
  | { tipo: 'SALDO'; saldoCentavos: number }
  /** O dia da entrada já passou e o check-in não foi feito. */
  | { tipo: 'ENTRADA_PASSOU' }

const VIVAS: readonly StatusDaReserva[] = ['PENDENTE', 'CONFIRMADA']

/**
 * O que falta, na ordem do balcão: a entrada que passou, o sinal, o que o responsável mandou, a
 * documentação que impede a entrada, o que só avisa e o saldo. Reserva que terminou não tem nada.
 *
 * O dinheiro só entra com o orçamento na resposta (quem não vê valores não vê o sinal nem o saldo).
 */
export function pendenciasDaReserva(r: ReservaDetalhe, hoje: string): Pendencia[] {
  const viva = VIVAS.includes(r.status)
  const naCasa = r.status === 'HOSPEDADO'
  if (!viva && !naCasa) return []

  const pendencias: Pendencia[] = []
  if (viva && diasEntre(hoje, r.entradaPrevista) < 0) pendencias.push({ tipo: 'ENTRADA_PASSOU' })

  const orcamento = r.orcamento
  const pago = r.pagoCentavos ?? 0
  const faltaSinal =
    Boolean(orcamento) &&
    viva &&
    (r.status === 'PENDENTE' || (r.abaixoDoSinal ?? pago < (orcamento?.sinalCentavos ?? 0)))
  if (orcamento && faltaSinal) {
    pendencias.push({
      tipo: 'SINAL',
      faltaCentavos: Math.max(0, orcamento.sinalCentavos - pago),
      sinalCentavos: orcamento.sinalCentavos,
      pagoCentavos: pago,
    })
  }

  const envios: Pendencia[] = []
  const documentos: Pendencia[] = []
  const avisos: Pendencia[] = []
  for (const animal of r.admissao) {
    for (const item of animal.itens) {
      const pacienteId = animal.pacienteId
      if (envioDoItem(item)?.status === 'EM_ANALISE') {
        envios.push({ tipo: 'ENVIO', pacienteId, item })
      } else if (!viva) {
        continue
      } else if (item.situacao === 'AUSENTE' || item.situacao === 'VENCIDO') {
        ;(item.bloqueia ? documentos : avisos).push({ tipo: 'DOCUMENTO', pacienteId, item })
      } else if (item.situacao === 'VENCE_DURANTE') {
        avisos.push({ tipo: 'VENCE_DURANTE', pacienteId, item })
      }
    }
  }
  pendencias.push(...envios, ...documentos, ...avisos)

  const saldo = r.saldoCentavos ?? 0
  if (orcamento && !faltaSinal && saldo > 0 && (r.status === 'CONFIRMADA' || naCasa)) {
    pendencias.push({ tipo: 'SALDO', saldoCentavos: saldo })
  }

  return pendencias
}

/** A ação que a reserva pede agora: a que vai em destaque no alto da tela. */
export type AcaoPrincipal = 'PAGAMENTO' | 'CHECKIN' | 'CHECKOUT' | null

export function acaoPrincipal(
  r: Pick<ReservaDetalhe, 'status' | 'orcamento'>,
  pode: { pagamento: boolean; checkIn: boolean; checkOut: boolean },
): AcaoPrincipal {
  if (r.status === 'PENDENTE') return pode.pagamento && r.orcamento ? 'PAGAMENTO' : null
  if (r.status === 'CONFIRMADA') return pode.checkIn ? 'CHECKIN' : null
  if (r.status === 'HOSPEDADO') return pode.checkOut ? 'CHECKOUT' : null
  return null
}

/** O ícone de cada estado, o mesmo em todo o detalhe. */
export const ICONE_DO_STATUS: Record<StatusDaReserva, string> = {
  PENDENTE: 'ph ph-hourglass-medium',
  CONFIRMADA: 'ph ph-calendar-check',
  HOSPEDADO: 'ph ph-house-line',
  ENCERRADA: 'ph ph-flag-checkered',
  CANCELADA: 'ph ph-x-circle',
  NAO_COMPARECEU: 'ph ph-user-minus',
}
