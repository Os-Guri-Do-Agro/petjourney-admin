/**
 * As frases do orçamento do tratamento (guia `orcamento-aprovado.md`): o nome de cada situação, fase
 * e tipo de item, o selo de cada situação, o dinheiro (centavos da API, reais na tela, no jeito de
 * escrever do idioma) e as datas na parede da clínica.
 */
import { useI18n } from 'vue-i18n'

import { useDinheiro } from '@/components/financeiro/regras-do-financeiro'
import { useFusoDaClinica } from '@/composables/useFusoDaClinica'
import type {
  FaseDoOrcamento,
  KindDoItem,
  StatusDoOrcamento,
} from '@/service/parceiro/orcamentos-service'
import { formatarNaParede, intlDe } from '@/utils/format/parede'

/**
 * O selo de cada situação: o aprovado em verde, o que espera o responsável em atenção, o recusado e
 * o vencido em risco, o rascunho e o cancelado sem cor.
 */
export const TOM_DO_STATUS: Record<StatusDoOrcamento, string> = {
  RASCUNHO: 'ui-selo--contorno',
  ENVIADO: 'ui-selo--atencao',
  APROVADO: 'ui-selo--ok',
  APROVADO_PARCIAL: 'ui-selo--ok',
  RECUSADO: 'ui-selo--risco',
  VENCIDO: 'ui-selo--risco',
  CANCELADO: 'ui-selo--contorno',
}

/** O ícone de cada tipo de item (Phosphor, peso regular). */
export const ICONE_DO_KIND: Record<KindDoItem, string> = {
  ATENDIMENTO: 'ph ph-stethoscope',
  EXAME: 'ph ph-flask',
  PROCEDIMENTO: 'ph ph-first-aid',
  MEDICAMENTO: 'ph ph-pill',
  DIARIA: 'ph ph-bed',
  OUTRO: 'ph ph-tag',
}

const COM_OFFSET = /[+-]\d{2}:\d{2}$/

/** Um dia antes de `AAAA-MM-DD`, sem passar pelo fuso. */
function diaAnterior(dia: string) {
  const data = new Date(`${dia}T12:00:00Z`)
  data.setUTCDate(data.getUTCDate() - 1)
  return data.toISOString().slice(0, 10)
}

export function useRotulosDoOrcamento() {
  const { t, locale } = useI18n()
  const fuso = useFusoDaClinica()
  const { reais, intl } = useDinheiro()

  function status(valor: StatusDoOrcamento) {
    return t(`orcamento.status.${valor}`)
  }

  function fase(valor: FaseDoOrcamento) {
    return t(`orcamento.fase.${valor}`)
  }

  function kind(valor: KindDoItem) {
    return t(`orcamento.kind.${valor}`)
  }

  /** "Nº 12" e, depois da primeira revisão, "Nº 12 · versão 2". */
  function numero(orcamento: { numero: number; versao: number }) {
    return orcamento.versao > 1
      ? t('orcamento.numeroEVersao', { numero: orcamento.numero, versao: orcamento.versao })
      : t('orcamento.numero', { numero: orcamento.numero })
  }

  /** O título que a clínica deu ou, sem ele, "Orçamento Nº 12". */
  function titulo(orcamento: { numero: number; titulo: string | null }) {
    return orcamento.titulo?.trim() || t('orcamento.semTitulo', { numero: orcamento.numero })
  }

  /** A data civil (`AAAA-MM-DD`): "20 de dez. de 2026". */
  function dia(valor: string) {
    return new Intl.DateTimeFormat(intlDe(locale.value), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${valor.slice(0, 10)}T12:00:00Z`))
  }

  /** O dia civil de um instante, na parede da clínica (com offset, os números já são os dela). */
  function diaCivil(iso: string) {
    if (COM_OFFSET.test(iso)) return iso.slice(0, 10)
    return new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone: fuso.value,
    }).format(new Date(iso))
  }

  /** "17 de dez. de 2026, 10:40", na parede da clínica. */
  function instante(iso: string) {
    const opcoes: Intl.DateTimeFormatOptions = {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }
    const tag = intlDe(locale.value)
    if (COM_OFFSET.test(iso)) return formatarNaParede(iso, tag, opcoes)
    return new Intl.DateTimeFormat(tag, { ...opcoes, timeZone: fuso.value }).format(new Date(iso))
  }

  /** "17 de dez. de 2026": só o dia de um instante, na parede da clínica (a linha curta da ficha). */
  function diaDe(iso: string) {
    return dia(diaCivil(iso))
  }

  /**
   * O último dia em que o orçamento vale. A API manda `validadeAte` como o primeiro instante já
   * vencido (a meia-noite do dia seguinte, no fuso da clínica): o último dia é o anterior.
   */
  function validoAte(validadeAte: string) {
    return dia(diaAnterior(diaCivil(validadeAte)))
  }

  return { status, fase, kind, numero, titulo, dia, diaDe, instante, validoAte, reais, intl }
}
