/**
 * As frases do plano de acompanhamento crônico (guia `plano-cronico.md`): o nome e o ícone de cada
 * tipo de passo, a frase de quando o passo acontece ("15 dias depois do início", "a cada 30 dias,
 * 6 vezes") e o resumo de um modelo na lista. Os textos do guia: "Retorno", "Exame de controle",
 * "Pesagem", "Reavaliação da medicação".
 */
import { useI18n } from 'vue-i18n'

import type {
  EspecieDoModelo,
  KindDoPasso,
  ModeloDePlano,
  PassoDefinicao,
} from '@/service/parceiro/planos-service'

/** O ícone de cada tipo de passo (Phosphor, peso regular). */
export const ICONE_DO_KIND: Record<KindDoPasso, string> = {
  RETORNO: 'ph ph-calendar-check',
  EXAME_DE_CONTROLE: 'ph ph-test-tube',
  PESAGEM: 'ph ph-scales',
  REAVALIACAO_DE_MEDICACAO: 'ph ph-pill',
}

type PassoNaFrase = Pick<
  PassoDefinicao,
  'kind' | 'ancora' | 'diasApos' | 'repeteACadaDias' | 'repeticoes'
>

export function useRotulosDoPlano() {
  const { t } = useI18n()

  function kind(valor: KindDoPasso) {
    return t(`planoCronico.kind.${valor}`)
  }

  function especie(valor: EspecieDoModelo) {
    return t(`cadastro.especie.${valor}`)
  }

  /** "Cachorro e Gato"; vazio é "Todas as espécies". */
  function especies(lista: readonly EspecieDoModelo[]) {
    if (!lista.length) return t('planoCronico.modelos.todasAsEspecies')
    const nomes = lista.map(especie)
    if (nomes.length === 1) return nomes[0]!

    return t('planoCronico.modelos.listaDeEspecies', {
      primeiras: nomes.slice(0, -1).join(', '),
      ultima: nomes[nomes.length - 1],
    })
  }

  /** "15 dias depois do início", "30 dias depois do passo anterior", "no início do plano". */
  function quando(passo: Pick<PassoNaFrase, 'ancora' | 'diasApos'>) {
    const ancora = passo.ancora ?? 'INICIO_DO_PLANO'
    if (passo.diasApos === 0) return t(`planoCronico.passo.quando.zero.${ancora}`)

    return t(`planoCronico.passo.quando.${ancora}`, { total: passo.diasApos }, passo.diasApos)
  }

  /** "a cada 30 dias, 6 vezes"; sem repetição, vazio. */
  function repeticao(passo: Pick<PassoNaFrase, 'repeteACadaDias' | 'repeticoes'>) {
    if (!passo.repeteACadaDias || !passo.repeticoes) return ''

    return t('planoCronico.passo.repeticao', {
      dias: t('planoCronico.passo.dias', { total: passo.repeteACadaDias }, passo.repeteACadaDias),
      vezes: t('planoCronico.passo.vezes', { total: passo.repeticoes }, passo.repeticoes),
    })
  }

  /** "Pesagem 30 dias depois do início, a cada 30 dias, 6 vezes". */
  function passo(valor: PassoNaFrase) {
    return [`${kind(valor.kind)} ${quando(valor)}`, repeticao(valor)].filter(Boolean).join(', ')
  }

  /** "9 passos no plano". */
  function passosNoPlano(total: number) {
    return t('planoCronico.modelos.passosNoPlano', { total }, total)
  }

  /** O passo curto, para a lista: "Retorno no dia 15", "Pesagem no dia 30, a cada 30 dias, 6 vezes". */
  function passoCurto(valor: PassoNaFrase) {
    const ancora = valor.ancora ?? 'INICIO_DO_PLANO'
    const quandoCurto =
      valor.diasApos === 0
        ? t(`planoCronico.passo.curto.zero.${ancora}`)
        : t(`planoCronico.passo.curto.${ancora}`, { total: valor.diasApos }, valor.diasApos)

    return [`${kind(valor.kind)} ${quandoCurto}`, repeticao(valor)].filter(Boolean).join(', ')
  }

  /** A linha de baixo do modelo na lista: os passos em ordem, numa frase só. */
  function resumoDosPassos(modelo: Pick<ModeloDePlano, 'passos'>) {
    return modelo.passos.map(passoCurto).join(' · ')
  }

  return {
    kind,
    especie,
    especies,
    quando,
    repeticao,
    passo,
    passoCurto,
    passosNoPlano,
    resumoDosPassos,
  }
}
