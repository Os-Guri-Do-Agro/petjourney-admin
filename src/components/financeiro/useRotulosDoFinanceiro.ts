/**
 * Os rótulos que as telas do financeiro repetem: adquirente, bandeira, a faixa de uma taxa de
 * cartão ("Parcelado de 2 a 6 vezes"), o percentual dos pontos-base (199 = 1,99%) e o prazo D+N.
 */
import { useI18n } from 'vue-i18n'

import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { dataDoDia } from '@/components/financeiro/regras-do-financeiro'
import { useFusoDaClinica } from '@/composables/useFusoDaClinica'
import type {
  Adquirente,
  Bandeira,
  FormaDePagamento,
  TaxaDaMaquininha,
  TipoDeLancamento,
} from '@/service/parceiro/financeiro-service'

/** Pontos-base para percentual: 199 → 1,99. */
export function percentualDeBp(bp: number) {
  return bp / 100
}

/** Percentual da tela para pontos-base, sem o erro de ponto flutuante. */
export function bpDePercentual(percentual: number | null | undefined) {
  return typeof percentual === 'number' && Number.isFinite(percentual)
    ? Math.round(percentual * 100)
    : null
}

/** O ícone de cada tipo de lançamento do livro do caixa (entrada desce, saída sobe). */
export const ICONE_DO_LANCAMENTO: Partial<Record<TipoDeLancamento, string>> = {
  RECEBIMENTO: 'ph ph-arrow-down-left',
  SANGRIA: 'ph ph-arrow-up-right',
  SUPRIMENTO: 'ph ph-arrow-down-left',
  PAGAMENTO_DE_CONTA: 'ph ph-arrow-up-right',
  DEVOLUCAO_AO_CLIENTE: 'ph ph-arrow-u-up-left',
  ESTORNO: 'ph ph-arrow-counter-clockwise',
  REPASSE_PAGO: 'ph ph-hand-coins',
}

export function useRotulosDoFinanceiro() {
  const { t } = useI18n()
  const cadastro = useRotulosDoCadastro()
  const fuso = useFusoDaClinica()

  function adquirente(valor: Adquirente) {
    return t(`financeiro.adquirentes.${valor}`)
  }

  function bandeira(valor: Bandeira | null | undefined) {
    return valor ? t(`financeiro.bandeiras.${valor}`) : t('financeiro.maquininhas.todasBandeiras')
  }

  /** "Débito", "Crédito à vista", "Parcelado de 2 a 6 vezes" (ou "em 12 vezes", faixa de um só). */
  function faixa(taxa: Pick<TaxaDaMaquininha, 'modalidade' | 'parcelasDe' | 'parcelasAte'>) {
    if (taxa.modalidade !== 'CREDITO_PARCELADO')
      return t(`financeiro.modalidades.${taxa.modalidade}`)

    return taxa.parcelasDe === taxa.parcelasAte
      ? t('financeiro.maquininhas.parceladoEm', { n: taxa.parcelasDe })
      : t('financeiro.maquininhas.parceladoDeAte', { de: taxa.parcelasDe, ate: taxa.parcelasAte })
  }

  function percentual(bp: number) {
    return new Intl.NumberFormat(cadastro.intl(), {
      style: 'percent',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(bp / 10000)
  }

  /** D+0 é "no mesmo dia"; o resto, D+N com "N dias" para o leitor de tela. */
  function prazo(dias: number) {
    return dias === 0 ? t('financeiro.maquininhas.prazoMesmoDia') : `D+${dias}`
  }

  function forma(valor: FormaDePagamento) {
    return t(`financeiro.formas.${valor}`)
  }

  function tipoDeLancamento(valor: TipoDeLancamento) {
    return t(`financeiro.lancamentos.${valor}`)
  }

  /** A hora de um instante da API no fuso da clínica (quem olha pode estar em outro). */
  function hora(instante: string | null | undefined) {
    if (!instante) return ''

    return new Date(instante).toLocaleTimeString(cadastro.intl(), {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: fuso.value,
    })
  }

  /** "02/12 às 08:12": dia e hora de um instante, no fuso da clínica. */
  function diaEHora(instante: string | null | undefined) {
    if (!instante) return ''

    const data = new Date(instante)
    const dia = data.toLocaleDateString(cadastro.intl(), {
      day: '2-digit',
      month: '2-digit',
      timeZone: fuso.value,
    })

    return t('financeiro.diaEHora', { dia, hora: hora(instante) })
  }

  /** Um dia da API (`AAAA-MM-DD`) como 02/12/2026, sem o deslocamento de fuso. */
  function dia(valor: string | null | undefined) {
    if (!valor) return ''
    return dataDoDia(valor).toLocaleDateString(cadastro.intl(), {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
  }

  /** O mês de um dia da API (`AAAA-MM-DD`) ou de um mês (`AAAA-MM`): "dezembro de 2026". */
  function mes(valor: string | null | undefined) {
    if (!valor) return ''
    return dataDoDia(`${valor.slice(0, 7)}-01`).toLocaleDateString(cadastro.intl(), {
      month: 'long',
      year: 'numeric',
    })
  }

  return {
    dia,
    mes,
    adquirente,
    bandeira,
    faixa,
    percentual,
    prazo,
    forma,
    tipoDeLancamento,
    hora,
    diaEHora,
    intl: cadastro.intl,
  }
}
