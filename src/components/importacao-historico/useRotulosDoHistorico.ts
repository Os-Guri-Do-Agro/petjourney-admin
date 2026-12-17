/**
 * As frases da importação do histórico pelos códigos da API (a frase é do portal, nos 6 idiomas):
 * o tipo da planilha, o campo da coluna, o destino da linha e o motivo.
 */
import { useI18n } from 'vue-i18n'

import type {
  CampoDoHistorico,
  DestinoDoHistorico,
  MotivoDoHistorico,
  TipoDeHistorico,
} from '@/service/parceiro/importacao-historico-service'

/** O ícone de cada planilha (Phosphor, peso regular). */
export const ICONE_DO_TIPO: Readonly<Record<TipoDeHistorico, string>> = {
  VACINA: 'ph ph-syringe',
  CONSULTA: 'ph ph-stethoscope',
  PESO: 'ph ph-scales',
  ALERGIA: 'ph ph-warning-diamond',
  ANEXO: 'ph ph-paperclip',
}

/** O tom do selo do destino: entra em ordem, não entra em atenção, a dúvida em aviso. */
export const TOM_DO_DESTINO: Readonly<Record<DestinoDoHistorico, string>> = {
  ENTRA: 'ui-selo--ok',
  DUPLICADO: '',
  FORA: 'ui-selo--risco',
  DUVIDA: 'ui-selo--atencao',
}

export function useRotulosDoHistorico() {
  const { t, te } = useI18n()

  function tipo(valor: TipoDeHistorico) {
    return t(`importacaoHistorico.tipo.${valor}`)
  }

  function campo(valor: CampoDoHistorico) {
    return t(`importacaoHistorico.campo.${valor}`)
  }

  function destino(valor: DestinoDoHistorico) {
    return t(`importacaoHistorico.destino.${valor}`)
  }

  /** Código novo que a API mande antes da tradução: aparece o próprio código, nunca a chave crua. */
  function motivo(valor: MotivoDoHistorico | string) {
    const chave = `importacaoHistorico.motivo.${valor}`
    return te(chave) ? t(chave) : valor
  }

  return { tipo, campo, destino, motivo }
}
