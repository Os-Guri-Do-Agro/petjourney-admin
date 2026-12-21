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
  SituacaoDoPasso,
  StatusDoPlano,
} from '@/service/parceiro/planos-service'
import { useFusoDaClinica } from '@/composables/useFusoDaClinica'
import { formatarNaParede, intlDe } from '@/utils/format/parede'

/** O ícone de cada tipo de passo (Phosphor, peso regular). */
export const ICONE_DO_KIND: Record<KindDoPasso, string> = {
  RETORNO: 'ph ph-calendar-check',
  EXAME_DE_CONTROLE: 'ph ph-test-tube',
  PESAGEM: 'ph ph-scales',
  REAVALIACAO_DE_MEDICACAO: 'ph ph-pill',
}

/** O selo do status do plano: ativo em verde, pausado em atenção, o resto sem cor. */
export const TOM_DO_STATUS: Record<StatusDoPlano, string> = {
  RASCUNHO: 'ui-selo--contorno',
  ATIVO: 'ui-selo--ok',
  PAUSADO: 'ui-selo--atencao',
  CONCLUIDO: '',
  CANCELADO: 'ui-selo--contorno',
}

/** O selo da situação do passo: o atraso em risco, o prazo correndo em atenção. */
export const TOM_DA_SITUACAO: Record<SituacaoDoPasso, string> = {
  PROXIMO: '',
  NO_PRAZO: 'ui-selo--atencao',
  ATRASADO: 'ui-selo--risco',
  AGENDADO: 'ui-selo--lugar',
  FEITO: 'ui-selo--ok',
  DISPENSADO: 'ui-selo--contorno',
}

type PassoNaFrase = Pick<
  PassoDefinicao,
  'kind' | 'ancora' | 'diasApos' | 'repeteACadaDias' | 'repeticoes'
>

/** O passo como está no editor: os dias e a tolerância podem estar em branco. */
export type PassoNoEditor = Pick<
  PassoDefinicao,
  'kind' | 'ancora' | 'repeteACadaDias' | 'repeticoes' | 'exameIds'
> & { diasApos: number | null; toleranciaDias: number | null }

const COM_OFFSET = /[+-]\d{2}:\d{2}$/

export function useRotulosDoPlano() {
  const { t, locale } = useI18n()
  const fuso = useFusoDaClinica()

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

  /**
   * A frase do passo no editor do modelo, sem o tipo (ele vai no título da linha): "15 dias depois
   * do início · tolerância de 7 dias · a cada 30 dias, 6 vezes". O passo recolhido se lê por ela, e
   * o aberto a atualiza enquanto a pessoa digita. O que ainda falta não vira número inventado.
   */
  function resumoDoPasso(valor: PassoNoEditor) {
    const partes = [
      valor.diasApos === null
        ? t('planoCronico.modelo.resumo.semDias')
        : quando({ ancora: valor.ancora, diasApos: valor.diasApos }),
      valor.toleranciaDias === null
        ? ''
        : valor.toleranciaDias === 0
          ? t('planoCronico.modelo.resumo.semTolerancia')
          : t(
              'planoCronico.modelo.resumo.tolerancia',
              { total: valor.toleranciaDias },
              valor.toleranciaDias,
            ),
      repeticao(valor),
      valor.kind === 'EXAME_DE_CONTROLE' && valor.exameIds?.length
        ? t(
            'planoCronico.modelo.resumo.exames',
            { total: valor.exameIds.length },
            valor.exameIds.length,
          )
        : '',
    ]

    return partes.filter(Boolean).join(' · ')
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

  function status(valor: StatusDoPlano) {
    return t(`planoCronico.status.${valor}`)
  }

  function situacao(valor: SituacaoDoPasso) {
    return t(`planoCronico.situacao.${valor}`)
  }

  /** A data civil da clínica (`2027-01-15`): "15 de jan.", com o ano quando não é o de `hoje`. */
  function dia(data: string, hoje?: string) {
    const comAno = !hoje || hoje.slice(0, 4) !== data.slice(0, 4)
    return new Intl.DateTimeFormat(intlDe(locale.value), {
      day: 'numeric',
      month: 'short',
      ...(comAno ? { year: 'numeric' } : {}),
      timeZone: 'UTC',
    }).format(new Date(`${data.slice(0, 10)}T12:00:00Z`))
  }

  /**
   * O instante na parede da clínica. Com offset no texto, os números já são os dela; em UTC (`Z`,
   * como os `concluidoEm` e `reabrirAte` do plano chegam), pelo fuso da clínica.
   */
  function naClinica(iso: string, opcoes: Intl.DateTimeFormatOptions, intl = intlDe(locale.value)) {
    if (COM_OFFSET.test(iso)) return formatarNaParede(iso, intl, opcoes)
    return new Intl.DateTimeFormat(intl, { ...opcoes, timeZone: fuso.value }).format(new Date(iso))
  }

  /** "15 de jan. de 2027, 10:40". */
  function instante(iso: string) {
    return naClinica(iso, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  /** O horário da agenda, que vem com o offset da clínica: "sex., 18 de dez., 09:00". */
  function horario(iso: string) {
    return naClinica(iso, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  /** O dia de um instante na clínica ("15 de jan."): o `concluidoEm` das 22h não vira o dia seguinte. */
  function diaDoInstante(iso: string, hoje?: string) {
    const civil = naClinica(iso, { year: 'numeric', month: '2-digit', day: '2-digit' }, 'en-CA')
    return dia(civil, hoje)
  }

  return {
    kind,
    status,
    situacao,
    dia,
    diaDoInstante,
    horario,
    instante,
    especie,
    especies,
    quando,
    repeticao,
    passo,
    passoCurto,
    resumoDoPasso,
    passosNoPlano,
    resumoDosPassos,
  }
}
