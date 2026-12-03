/**
 * Os rótulos da parcela do cartão e do convênio (agenda de recebíveis e conciliação): a conta e a
 * parcela, a origem com a bandeira, o NSU e a autorização (para achar no extrato) e o bruto menos a
 * taxa (no convênio, a glosa prevista).
 */
import { useI18n } from 'vue-i18n'

import { useDinheiro } from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import type { ParcelaDoRecebivel } from '@/service/parceiro/financeiro-recebiveis-service'

export function useRotulosDaParcela() {
  const { t } = useI18n()
  const { reais } = useDinheiro()
  const rotulos = useRotulosDoFinanceiro()

  /** "Conta nº 92 · parcela 1 de 3" (ou só a conta, na parcela única). */
  function nome(p: ParcelaDoRecebivel) {
    const conta = p.comanda
      ? t('financeiro.notas.contaNumero', { numero: p.comanda.numero })
      : t('financeiro.recebiveis.parcela.semConta')
    return p.deTotal > 1
      ? t('financeiro.recebiveis.parcela.nome', { conta, numero: p.numero, de: p.deTotal })
      : conta
  }

  /** "Stone balcão · Mastercard" ou "PetPlano (convênio)". */
  function origem(p: ParcelaDoRecebivel) {
    if (p.tipo === 'CONVENIO') {
      return t('financeiro.recebiveis.origem.convenio', {
        nome: p.convenio?.nome ?? t('financeiro.recebiveis.convenio'),
      })
    }
    const partes = [p.maquininha?.nome ?? t('financeiro.recebiveis.cartao')]
    if (p.bandeira) partes.push(rotulos.bandeira(p.bandeira))
    return partes.join(' · ')
  }

  /** NSU e autorização para achar no extrato da adquirente (só no cartão). */
  function rastro(p: ParcelaDoRecebivel) {
    if (p.tipo !== 'CARTAO') return ''
    if (!p.nsu && !p.autorizacao) return t('financeiro.recebiveis.parcela.semNsu')
    return [
      p.nsu ? t('financeiro.recebiveis.parcela.nsu', { nsu: p.nsu }) : '',
      p.autorizacao
        ? t('financeiro.recebiveis.parcela.autorizacao', { autorizacao: p.autorizacao })
        : '',
    ]
      .filter(Boolean)
      .join(' · ')
  }

  /** "R$ 53,34 menos R$ 2,66 de taxa" (no convênio, "de glosa prevista"). */
  function desconto(p: ParcelaDoRecebivel) {
    return t(
      p.tipo === 'CONVENIO'
        ? 'financeiro.recebiveis.parcela.brutoMenosGlosa'
        : 'financeiro.recebiveis.parcela.brutoMenosTaxa',
      { bruto: reais(p.valorCentavos), taxa: reais(p.taxaCentavos) },
    )
  }

  return { nome, origem, rastro, desconto }
}
