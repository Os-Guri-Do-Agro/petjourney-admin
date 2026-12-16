/**
 * Os itens do preparo em palavras: o ícone de cada um, o rótulo da tela (a API manda o código) e o
 * resumo em uma linha ("Jejum de alimento de 8 h · Caixa de transporte"), na ordem da clínica.
 */
import { useI18n } from 'vue-i18n'

import type { KindDePreparo } from '@/service/contrato/openapi'
import { KIND_LIVRE, pedeHoras } from '@/service/parceiro/acompanhamento-service'

export const ICONE_DO_PREPARO: Record<KindDePreparo, string> = {
  JEJUM_ALIMENTO: 'ph ph-bowl-food',
  JEJUM_AGUA: 'ph ph-drop',
  TRAZER_EXAMES: 'ph ph-files',
  TRAZER_AMOSTRA: 'ph ph-test-tube',
  TRANSPORTE: 'ph ph-package',
  SUSPENDER_MEDICACAO: 'ph ph-pill',
  OUTRO: 'ph ph-note-pencil',
}

type ItemQualquer = { kind: KindDePreparo; horas?: number | null; texto?: string | null }

export function useResumoDoPreparo() {
  const { t } = useI18n()

  function rotuloDoItem(item: ItemQualquer) {
    return t(`acompanhamento.preparo.kind.${item.kind}`)
  }

  /** Um item numa frase curta: o jejum com as horas; a orientação livre pelo texto dela. */
  function fraseDoItem(item: ItemQualquer) {
    if (pedeHoras(item.kind) && typeof item.horas === 'number') {
      return t('acompanhamento.preparo.comHoras', { item: rotuloDoItem(item), horas: item.horas })
    }
    if (item.kind === KIND_LIVRE && item.texto?.trim()) return item.texto.trim()
    return rotuloDoItem(item)
  }

  function resumoDoPreparo(itens: readonly ItemQualquer[]) {
    return itens.map(fraseDoItem).join(' · ')
  }

  return { rotuloDoItem, fraseDoItem, resumoDoPreparo }
}
