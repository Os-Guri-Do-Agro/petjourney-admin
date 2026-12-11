/**
 * Como o questionário e os termos da casa (specs B2 e B3) se escrevem na tela: o tipo da pergunta,
 * a linha de apoio da lista ("Número · Obrigatória · vezes ao dia · de 1 a 10"), a resposta do
 * pedido ("3 vezes ao dia", "Sim", "Sem resposta") e o instante de uma publicação ou de um aceite
 * ("10 de dez., 14:02", no fuso de quem olha).
 */
import { useI18n } from 'vue-i18n'

import { INTL_LOCALE, type Locale } from '@/i18n/locales'
import type {
  PerguntaDaCasa,
  RespostaDoPedido,
  TipoDePergunta,
} from '@/service/parceiro/hotel-questionario-service'

export function useRotulosDoQuestionario() {
  const { t, locale } = useI18n()

  const intl = () => INTL_LOCALE[locale.value as Locale]

  const tipo = (valor: TipoDePergunta) => t(`questionarioDoHotel.tipos.${valor}`)

  function numero(valor: number) {
    return new Intl.NumberFormat(intl(), { maximumFractionDigits: 2 }).format(valor)
  }

  /** "de 1 a 10", "a partir de 1", "até 10" ou nada. */
  function faixa(minimo: number | null, maximo: number | null) {
    if (typeof minimo === 'number' && typeof maximo === 'number')
      return t('questionarioDoHotel.faixa.entre', { min: numero(minimo), max: numero(maximo) })
    if (typeof minimo === 'number')
      return t('questionarioDoHotel.faixa.aPartirDe', { min: numero(minimo) })
    if (typeof maximo === 'number')
      return t('questionarioDoHotel.faixa.ate', { max: numero(maximo) })
    return ''
  }

  /** A linha de apoio da pergunta na lista. */
  function meta(pergunta: PerguntaDaCasa) {
    return [
      tipo(pergunta.tipo),
      pergunta.obrigatoria
        ? t('questionarioDoHotel.obrigatoria')
        : t('questionarioDoHotel.opcional'),
      pergunta.tipo === 'NUMERO' ? (pergunta.unidade ?? '') : '',
      pergunta.tipo === 'NUMERO' ? faixa(pergunta.minimo, pergunta.maximo) : '',
    ]
      .filter(Boolean)
      .join(' · ')
  }

  /** O número com a unidade, como o responsável respondeu ("3 vezes ao dia"). */
  function comUnidade(valor: number, unidade: string | null) {
    return unidade ? `${numero(valor)} ${unidade}` : numero(valor)
  }

  /** A resposta em texto (`''` quando não há): o sim e o não ganham ícone na tela. */
  function resposta(r: RespostaDoPedido) {
    if (r.valor === null || r.valor === '') return ''
    if (typeof r.valor === 'boolean')
      return r.valor ? t('questionarioDoHotel.sim') : t('questionarioDoHotel.nao')
    if (typeof r.valor === 'number') return comUnidade(r.valor, r.unidade)
    return r.valor
  }

  /** "10 de dez., 14:02": o instante no fuso de quem olha. */
  function quando(iso: string | null | undefined) {
    if (!iso) return ''
    const instante = new Date(iso)
    if (Number.isNaN(instante.getTime())) return iso
    const dia = new Intl.DateTimeFormat(intl(), { day: 'numeric', month: 'short' }).format(instante)
    const hora = new Intl.DateTimeFormat(intl(), {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(instante)
    return `${dia}, ${hora}`
  }

  return { tipo, numero, faixa, meta, comUnidade, resposta, quando, intl }
}
