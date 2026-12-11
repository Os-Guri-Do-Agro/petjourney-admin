/**
 * Como a reserva do hotel se escreve na tela (E7-02): status, origem, motivo do cancelamento,
 * linhas do orçamento, situação das exigências e da vaga, dinheiro em centavos e os instantes da
 * API (ISO com o offset da casa: a data e a hora mostradas são as da parede da casa, nunca as do
 * navegador).
 */
import { useI18n } from 'vue-i18n'

import { useRotulosDaCasa } from '@/components/hotel/casa/useRotulosDaCasa'
import type { AcomodacaoDaCasa } from '@/service/parceiro/hotel-casa-service'
import type {
  Impedimento,
  LinhaDoOrcamento,
  MotivoDoCancelamento,
  OrigemDaReserva,
  Reserva,
  SituacaoDaExigencia,
  SituacaoDaVaga,
  StatusDaReserva,
  StatusDaEspera,
} from '@/service/parceiro/hotel-reservas-service'

export const TOM_DO_STATUS: Record<StatusDaReserva, '' | 'ok' | 'atencao' | 'contorno'> = {
  PENDENTE: 'atencao',
  CONFIRMADA: '',
  HOSPEDADO: 'ok',
  ENCERRADA: 'contorno',
  CANCELADA: 'contorno',
  NAO_COMPARECEU: 'contorno',
}

/**
 * O selo do estado na lista e no mapa (10/12/2026): o tom pastel e um ícone, para o estado se achar
 * de longe sem ler. Pendente pede ação (atenção); na casa é o que está vivo (ok); confirmada é o
 * normal (neutro); as que terminaram ficam no contorno.
 */
export const SELO_DO_STATUS: Record<
  StatusDaReserva,
  { tom: '' | 'ok' | 'atencao' | 'contorno'; icone: string }
> = {
  PENDENTE: { tom: 'atencao', icone: 'ph ph-hourglass-medium' },
  CONFIRMADA: { tom: '', icone: 'ph ph-check-circle' },
  HOSPEDADO: { tom: 'ok', icone: 'ph ph-house-line' },
  ENCERRADA: { tom: 'contorno', icone: 'ph ph-flag-checkered' },
  CANCELADA: { tom: 'contorno', icone: 'ph ph-x-circle' },
  NAO_COMPARECEU: { tom: 'contorno', icone: 'ph ph-user-minus' },
}

export const TOM_DA_SITUACAO: Record<SituacaoDaExigencia, '' | 'ok' | 'atencao' | 'risco'> = {
  OK: 'ok',
  DISPENSADO: '',
  VENCE_DURANTE: 'atencao',
  VENCIDO: 'risco',
  AUSENTE: 'risco',
}

export function useRotulosDasReservas() {
  const { t } = useI18n()
  const casa = useRotulosDaCasa()

  const status = (valor: StatusDaReserva) => t(`reservasDoHotel.status.${valor}`)
  const origem = (valor: OrigemDaReserva) => t(`reservasDoHotel.origem.${valor}`)
  const motivo = (valor: NonNullable<Reserva['motivoCancelamento']> | MotivoDoCancelamento) =>
    t(`reservasDoHotel.motivo.${valor}`)
  const situacao = (valor: SituacaoDaExigencia) => t(`reservasDoHotel.situacao.${valor}`)
  const impedimento = (valor: Impedimento) => t(`reservasDoHotel.impedimento.${valor}`)
  const vaga = (valor: SituacaoDaVaga) => t(`reservasDoHotel.vaga.${valor}`)
  const espera = (valor: StatusDaEspera) => t(`reservasDoHotel.espera.status.${valor}`)

  /**
   * Por que a acomodação não serve, com o limite dela quando é do animal ("Porte até Pequeno",
   * "Só Gato", "Cabe 1 animal"); o resto (ocupada, higienização, fora de operação) pelo nome.
   */
  function porQueNaoServe(
    impedimentos: readonly Impedimento[],
    acomodacao?: AcomodacaoDaCasa | null,
  ) {
    return impedimentos.map((i) => {
      if (i === 'PORTE' && acomodacao)
        return t('reservasDoHotel.mapa.limite.porte', { porte: casa.porte(acomodacao.porteMaximo) })
      if (i === 'ESPECIE' && acomodacao)
        return t('reservasDoHotel.mapa.limite.especie', {
          especies: acomodacao.especiesAceitas.map((e) => casa.especie(e)).join(', '),
        })
      if (i === 'CAPACIDADE' && acomodacao)
        return t(
          'reservasDoHotel.mapa.limite.capacidade',
          { n: acomodacao.capacidade },
          acomodacao.capacidade,
        )
      return impedimento(i)
    })
  }

  function linha(l: LinhaDoOrcamento) {
    if (l.tipo === 'SERVICO' && l.servico) return casa.servico(l.servico)
    if (l.tipo === 'TEMPORADA')
      return t('reservasDoHotel.orcamento.temporada', {
        nome: l.temporadaNome ?? '',
        p: l.percentual ?? 0,
      })
    if (l.tipo === 'SAIDA_TARDIA')
      return t('reservasDoHotel.orcamento.saidaTardia', { p: l.percentual ?? 0 })
    if (l.tipo === 'ACOMPANHANTE')
      return t('reservasDoHotel.orcamento.acompanhante', { p: l.percentual ?? 0 })
    return t('reservasDoHotel.orcamento.diaria')
  }

  /** "20 de dez." da parte da data do ISO (a parede da casa). */
  function dia(iso: string | null | undefined) {
    if (!iso) return ''
    const [ano, mes, d] = iso.slice(0, 10).split('-').map(Number)
    if (!ano || !mes || !d) return iso
    return new Intl.DateTimeFormat(casa.intl(), {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(ano, mes - 1, d)))
  }

  /** "20 de dez., 14:00": a hora como a casa a escreveu, sem converter fuso. */
  function quando(iso: string | null | undefined) {
    if (!iso) return ''
    const hora = iso.slice(11, 16)
    return hora ? `${dia(iso)}, ${hora}` : dia(iso)
  }

  function periodo(entrada: string, saida: string) {
    return t('reservasDoHotel.periodo', { de: quando(entrada), ate: quando(saida) })
  }

  function numero(n: number, casas = 0) {
    return new Intl.NumberFormat(casa.intl(), { maximumFractionDigits: casas }).format(n)
  }

  function diarias(n: number) {
    return t('reservasDoHotel.diarias', { n }, n)
  }

  /** `AAAA-MM-DD` como instante ao meio-dia UTC: o dia não muda com o fuso do formatador. */
  const doDia = (dia: string) => {
    const [ano, mes, d] = dia.slice(0, 10).split('-').map(Number)
    return new Date(Date.UTC(ano!, mes! - 1, d!, 12))
  }

  /**
   * O título do dia na lista (10/12/2026): "Hoje", "Amanhã" ou "sexta, 12 de dez." (com o ano
   * quando não é o de hoje). Em português o "-feira" sai: a linha é de balcão.
   */
  function tituloDoDia(dia: string, hoje: string) {
    const amanha = new Date(doDia(hoje).getTime() + 86_400_000).toISOString().slice(0, 10)
    if (dia === hoje) return t('reservasDoHotel.lista.grupo.hoje')
    if (dia === amanha) return t('reservasDoHotel.lista.grupo.amanha')
    const texto = new Intl.DateTimeFormat(casa.intl(), {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      ...(dia.slice(0, 4) !== hoje.slice(0, 4) ? { year: 'numeric' } : {}),
      timeZone: 'UTC',
    }).format(doDia(dia))
    return texto.replace(/-feira/g, '')
  }

  /** "quarta, 14 de jan.": o dia com a semana, sem "Hoje" (o resumo do período nas gavetas). */
  function diaComSemana(dia: string) {
    return new Intl.DateTimeFormat(casa.intl(), {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    })
      .format(doDia(dia))
      .replace(/-feira/g, '')
  }

  /** "Dezembro de 2026": o título do mês no histórico. */
  function tituloDoMes(mes: string) {
    const texto = new Intl.DateTimeFormat(casa.intl(), {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(doDia(`${mes}-15`))
    return texto.charAt(0).toLocaleUpperCase(casa.intl()) + texto.slice(1)
  }

  /** "08:00": a hora da parede da casa. */
  function hora(iso: string | null | undefined) {
    return iso ? iso.slice(11, 16) : ''
  }

  /** "hoje, 12:00", "amanhã, 12:00" ou "12 de dez., 12:00": a saída que se lê sem conta. */
  function quandoPerto(iso: string, hoje: string) {
    const dia = iso.slice(0, 10)
    const amanha = new Date(doDia(hoje).getTime() + 86_400_000).toISOString().slice(0, 10)
    if (dia === hoje) return t('reservasDoHotel.lista.hojeAs', { hora: hora(iso) })
    if (dia === amanha) return t('reservasDoHotel.lista.amanhaAs', { hora: hora(iso) })
    return quando(iso)
  }

  return {
    tituloDoDia,
    diaComSemana,
    tituloDoMes,
    hora,
    quandoPerto,
    ...casa,
    status,
    origem,
    motivo,
    situacao,
    impedimento,
    porQueNaoServe,
    vaga,
    espera,
    linha,
    dia,
    quando,
    periodo,
    diarias,
    numero,
  }
}
