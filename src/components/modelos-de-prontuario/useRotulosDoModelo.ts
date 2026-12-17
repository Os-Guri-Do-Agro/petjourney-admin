/**
 * Os rótulos dos modelos de prontuário (PJ-3W5DE8): a parte do atendimento, o tipo de campo e o que
 * a linha da lista conta. A parte usa o nome que o atendimento já usa ("Anamnese", "Exame físico"); a
 * evolução é parte nova e tem o rótulo dela.
 */
import { useI18n } from 'vue-i18n'

import { useRotulosDoKit } from '@/components/kits/useRotulosDoKit'
import type {
  ResumoDoModelo,
  SecaoDoModelo,
  TipoDoCampo,
} from '@/service/parceiro/modelos-de-prontuario-service'

export const ICONE_DA_SECAO: Record<SecaoDoModelo, string> = {
  ANAMNESE: 'ph ph-chat-circle-text',
  EXAME_FISICO: 'ph ph-stethoscope',
  EVOLUCAO: 'ph ph-trend-up',
}

export const ICONE_DO_TIPO: Record<TipoDoCampo, string> = {
  TEXTO_CURTO: 'ph ph-text-t',
  TEXTO_LONGO: 'ph ph-text-align-left',
  NUMERO: 'ph ph-hash',
  SIM_NAO: 'ph ph-toggle-left',
  ESCOLHA_UNICA: 'ph ph-radio-button',
  ESCOLHA_MULTIPLA: 'ph ph-check-square',
  DATA: 'ph ph-calendar-blank',
}

export function useRotulosDoModelo() {
  const { t } = useI18n()
  const doKit = useRotulosDoKit()

  function secao(valor: SecaoDoModelo) {
    return t(`modelosProntuario.secao.${valor}`)
  }

  function tipo(valor: TipoDoCampo) {
    return t(`modelosProntuario.tipo.${valor}`)
  }

  /** "Com texto · 4 campos, 1 obrigatório · Cachorro". */
  function meta(modelo: ResumoDoModelo) {
    return [
      modelo.temTexto ? t('modelosProntuario.lista.comTexto') : '',
      modelo.totalDeCampos
        ? t('modelosProntuario.lista.campos', { n: modelo.totalDeCampos }, modelo.totalDeCampos)
        : '',
      modelo.camposObrigatorios
        ? t(
            'modelosProntuario.lista.obrigatorios',
            { n: modelo.camposObrigatorios },
            modelo.camposObrigatorios,
          )
        : '',
      doKit.especies(modelo.especies),
    ]
      .filter(Boolean)
      .join(' · ')
  }

  return { secao, tipo, meta, especie: doKit.especie, especies: doKit.especies }
}
