/**
 * Os rótulos dos kits de prescrição (PJ-4F5HPF): espécies, via, de quantas em quantas horas, o ponto
 * da faixa e o tipo de item. A via, a frequência e a espécie usam as frases que a receita e o cadastro
 * já usam, para o kit falar como a receita que ele vira.
 */
import { useI18n } from 'vue-i18n'

import type {
  EspecieDoKit,
  PontoDaFaixa,
  TipoDoItemDoKit,
  ViaDoKit,
} from '@/service/parceiro/protocolos-service'

export const ICONE_DO_TIPO: Record<TipoDoItemDoKit, string> = {
  MEDICAMENTO: 'ph ph-pill',
  EXAME: 'ph ph-flask',
  ORIENTACAO: 'ph ph-chat-text',
}

/** As frequências que a receita oferece; o kit aceita de 1 a 720 horas (a que veio fica). */
export const FREQUENCIAS_DO_KIT = [4, 6, 8, 12, 24, 48, 72, 168] as const

export function useRotulosDoKit() {
  const { t } = useI18n()

  function especie(valor: EspecieDoKit) {
    return t(`cadastro.especie.${valor}`)
  }

  /** "Cachorro e Gato"; vazio é "Todas as espécies". */
  function especies(lista: readonly EspecieDoKit[]) {
    if (!lista.length) return t('kits.todasAsEspecies')
    const nomes = lista.map(especie)
    if (nomes.length === 1) return nomes[0]!

    return t('kits.listaDeEspecies', {
      primeiras: nomes.slice(0, -1).join(', '),
      ultima: nomes[nomes.length - 1],
    })
  }

  function via(valor: ViaDoKit) {
    return t(`clinico.bulario.api.via.${valor}`)
  }

  /** "a cada 12 horas", "uma vez ao dia", "a cada 2 dias". */
  function frequencia(horas: number) {
    if (horas === 24) return t('atendimento.receita.frequencia.dia')
    if (horas % 24 === 0) return t('atendimento.receita.frequencia.dias', { n: horas / 24 })
    return t('atendimento.receita.frequencia.horas', { n: horas })
  }

  function ponto(valor: PontoDaFaixa) {
    return t(`kits.ponto.${valor}`)
  }

  function tipo(valor: TipoDoItemDoKit) {
    return t(`kits.tipo.${valor}`)
  }

  return { especie, especies, via, frequencia, ponto, tipo }
}
