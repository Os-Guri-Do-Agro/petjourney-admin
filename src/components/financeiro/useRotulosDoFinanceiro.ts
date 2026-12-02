/**
 * Os rótulos que as telas do financeiro repetem: adquirente, bandeira, a faixa de uma taxa de
 * cartão ("Parcelado de 2 a 6 vezes"), o percentual dos pontos-base (199 = 1,99%) e o prazo D+N.
 */
import { useI18n } from 'vue-i18n'

import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import type { Adquirente, Bandeira, TaxaDaMaquininha } from '@/service/parceiro/financeiro-service'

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

export function useRotulosDoFinanceiro() {
  const { t } = useI18n()
  const cadastro = useRotulosDoCadastro()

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

  return { adquirente, bandeira, faixa, percentual, prazo, intl: cadastro.intl }
}
