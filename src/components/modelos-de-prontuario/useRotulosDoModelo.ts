/**
 * Os rótulos dos modelos de prontuário (PJ-3W5DE8): a parte do atendimento, o tipo de campo e o que
 * a linha da lista conta. A parte usa o nome que o atendimento já usa ("Anamnese", "Exame físico"); a
 * evolução é parte nova e tem o rótulo dela.
 */
import { useI18n } from 'vue-i18n'

import { useRotulosDoKit } from '@/components/kits/useRotulosDoKit'
import { INTL_LOCALE, type Locale } from '@/i18n/locales'
import type {
  CampoDoModelo,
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
  const { t, locale } = useI18n()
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

  /** O número no idioma da tela, com as casas do campo (até 3). */
  function numero(valor: number | null | undefined, casas?: number | null) {
    if (valor === null || valor === undefined || !Number.isFinite(valor)) return ''
    const maximo = Math.min(Math.max(casas ?? 3, 0), 3)
    return new Intl.NumberFormat(INTL_LOCALE[locale.value as Locale], {
      minimumFractionDigits: casas ? maximo : 0,
      maximumFractionDigits: maximo,
    }).format(valor)
  }

  /** "aceita de 30 a 45" ou "referência de 37,5 a 39,2", nas casas do campo; sem faixa, vazio. */
  function faixa(
    campo: Pick<CampoComRegra, 'casasDecimais'>,
    min: number | null,
    max: number | null,
    chave: 'aceita' | 'referencia',
  ) {
    const n = (valor: number | null) => numero(valor, campo.casasDecimais)
    return min !== null && max !== null
      ? t(`modelosNoAtendimento.regra.${chave}.entre`, { min: n(min), max: n(max) })
      : min !== null
        ? t(`modelosNoAtendimento.regra.${chave}.desde`, { min: n(min) })
        : max !== null
          ? t(`modelosNoAtendimento.regra.${chave}.ate`, { max: n(max) })
          : ''
  }

  /** As faixas do número, embaixo da resposta (PJ-22G29Q): "aceita de 30 a 45 · referência de...". */
  function faixas(campo: CampoComRegra) {
    if (campo.tipo !== 'NUMERO') return ''
    return [
      faixa(campo, campo.minimo, campo.maximo, 'aceita'),
      faixa(campo, campo.referenciaMinima, campo.referenciaMaxima, 'referencia'),
    ]
      .filter(Boolean)
      .join(' · ')
  }

  /** A data civil (AAAA-MM-DD) no idioma da tela, sem fuso. */
  function data(valor: string) {
    const [ano, mes, dia] = valor.split('-').map(Number)
    if (!ano || !mes || !dia) return valor
    return new Intl.DateTimeFormat(INTL_LOCALE[locale.value as Locale], {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(ano, mes - 1, dia)))
  }

  /** A resposta para ler (bloco em leitura): número com unidade, sim ou não, data, opções. */
  function resposta(
    campo: Pick<CampoComRegra, 'tipo' | 'unidade' | 'casasDecimais'>,
    valor: string | number | boolean | string[] | null,
  ) {
    if (valor === null || valor === '') return ''
    if (Array.isArray(valor)) return valor.join(', ')
    if (typeof valor === 'boolean')
      return t(valor ? 'modelosNoAtendimento.resposta.sim' : 'modelosNoAtendimento.resposta.nao')
    if (typeof valor === 'number') {
      return [numero(valor, campo.casasDecimais), campo.unidade ?? ''].filter(Boolean).join(' ')
    }
    return campo.tipo === 'DATA' ? data(valor) : valor
  }

  /**
   * O que a pergunta pede, numa linha (PJ-IK2J56): "Número · °C · aceita de 30 a 45 · referência
   * de 37,5 a 39,2 · Obrigatória". A escolha mostra as opções.
   */
  function regra(campo: CampoComRegra) {
    return [
      tipo(campo.tipo),
      campo.tipo === 'NUMERO' ? (campo.unidade ?? '') : '',
      campo.tipo === 'NUMERO' ? faixas(campo) : '',
      campo.tipo === 'ESCOLHA_UNICA' || campo.tipo === 'ESCOLHA_MULTIPLA'
        ? campo.opcoes.join(', ')
        : '',
      campo.obrigatorio ? t('modelosProntuario.campo.obrigatorio') : '',
    ]
      .filter(Boolean)
      .join(' · ')
  }

  return {
    secao,
    tipo,
    meta,
    numero,
    regra,
    faixas,
    data,
    resposta,
    especie: doKit.especie,
    especies: doKit.especies,
  }
}

/** O que uma pergunta tem para descrever a regra (o campo do modelo e o retrato no atendimento). */
type CampoComRegra = Pick<
  CampoDoModelo,
  | 'tipo'
  | 'obrigatorio'
  | 'unidade'
  | 'minimo'
  | 'maximo'
  | 'referenciaMinima'
  | 'referenciaMaxima'
  | 'casasDecimais'
  | 'opcoes'
>
