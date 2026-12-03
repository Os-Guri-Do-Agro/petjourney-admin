/**
 * A situação da conta numa linha de lista (PJ-X9AUVP), em texto: o selo da agenda e o rótulo que o
 * leitor de tela lê no cartão dizem a mesma coisa.
 */
import { useI18n } from 'vue-i18n'

import { useDinheiro } from '@/components/financeiro/regras-do-financeiro'
import type { ContaResumo } from '@/service/parceiro/financeiro-integracoes-service'

export type SituacaoDaConta = {
  /** As classes do selo (`ui-selo--*`). */
  classe: string
  icone: string
  /** O que cabe no selo. */
  texto: string
  /** A frase inteira, com o número da conta (dica e leitor de tela). */
  titulo: string
}

export function useSituacaoDaConta() {
  const { t } = useI18n()
  const { reais } = useDinheiro()

  return function situacao(conta: ContaResumo | null): SituacaoDaConta {
    if (!conta) {
      return {
        classe: 'ui-selo--contorno',
        icone: '',
        texto: '–',
        titulo: t('financeiro.contaNaLinha.semConta'),
      }
    }
    const comNumero = (texto: string) =>
      `${t('financeiro.contaNaLinha.numero', { numero: conta.numero })}: ${texto}`
    const montar = (classe: string, icone: string, texto: string) => ({
      classe,
      icone,
      texto,
      titulo: comNumero(texto),
    })

    if (conta.status === 'CANCELADA') {
      return montar(
        'ui-selo--contorno cnl--riscada',
        'ph ph-prohibit',
        t('financeiro.contaNaLinha.cancelada'),
      )
    }
    if (conta.itensSemPreco > 0) {
      return montar('ui-selo--atencao', 'ph ph-tag', t('financeiro.contaNaLinha.aDefinir'))
    }
    if (conta.saldoCentavos > 0) {
      return montar(
        'ui-selo--atencao',
        'ph ph-receipt',
        t('financeiro.contaNaLinha.falta', { valor: reais(conta.saldoCentavos) }),
      )
    }
    if (conta.totalCentavos > 0) {
      return montar('ui-selo--ok', 'ph ph-check', t('financeiro.contaNaLinha.paga'))
    }
    return montar('ui-selo--contorno', 'ph ph-receipt', reais(0))
  }
}
