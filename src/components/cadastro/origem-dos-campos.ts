/**
 * De onde veio cada campo da ficha (PJ-6FF6S8; guia "o cadastro do pet no app preenche a ficha da
 * clínica", seções 1.1 e 1.2 e "O que mudou na 0.5").
 *
 * - Na ficha: o selo "do app" ao lado do valor que o cadastro do pet no app trouxe (`camposDoApp`)
 *   e, no peso, "de casa, 25/11" (`pesoDoAppEm`) no lugar do selo. Campo do app vazio (o
 *   responsável limpou no app) fica sem selo, com o "Não informado" de sempre.
 * - Na trilha: a linha do `DADOS_DO_APP` com o antes e o depois de cada campo, nos rótulos que a
 *   ficha já usa; o peso que o responsável retirou ao desligar a chave `peso` vira "valor retirado
 *   pelo responsável"; sem `mudancas` (apagadas na anonimização), só os nomes dos campos.
 *
 * A marca é decidida pela API: a tela só lê. Funções puras, com o `t` e o idioma por parâmetro.
 */
import type { Locale } from '@/i18n/locales'
import type { EventoTrilhaDto, MudancaDoAppDto } from '@/service/contrato/openapi'
import type { CampoDaFicha, Paciente } from '@/service/parceiro/pacientes-service'
import { formatarNaParede, intlDe } from '@/utils/format/parede'

import { diaPorExtenso, pesoNaTela } from './useRotulosDoCadastro'

type Traduzir = (chave: string, params?: Record<string, unknown>) => string

/** O rótulo de cada campo na ficha (`cadastro.campos.*`). */
const ROTULO_DO_CAMPO: Record<CampoDaFicha, string> = {
  nascimento: 'nascimento',
  sexo: 'sexo',
  raca: 'raca',
  castrado: 'castrado',
  porte: 'porte',
  pelagem: 'pelagem',
  microchip: 'microchip',
  pesoKg: 'peso',
}

/** "do app", "de casa" (o peso com a data do registro) ou nenhuma marca. */
export type OrigemDoCampo = { tipo: 'app' } | { tipo: 'casa'; em: string } | null

/**
 * A marca de um campo da ficha. Só com valor: o campo do app vazio fica sem selo. O peso de casa
 * mostra a data (`pesoDoAppEm`) em vez do selo; sem a data, fica o selo.
 */
export function origemDoCampo(
  paciente: Pick<Paciente, 'camposDoApp' | 'pesoDoAppEm'>,
  campo: CampoDaFicha,
  temValor: boolean,
): OrigemDoCampo {
  if (!temValor || !(paciente.camposDoApp ?? []).includes(campo)) return null
  if (campo === 'pesoKg' && paciente.pesoDoAppEm) return { tipo: 'casa', em: paciente.pesoDoAppEm }

  return { tipo: 'app' }
}

/**
 * Dia e mês curtos no dia da clínica: "25/11". Em inglês o mês vai pelo nome ("25 Nov", "Nov 25"):
 * 11/25 e 25/11 se confundem entre os dois lados do Atlântico.
 *
 * Com o `fuso` da clínica (`useFusoDaClinica`), o instante sai nele: a API manda o peso de casa em
 * UTC (`2026-11-26T02:06:57Z` é 25/11 em São Paulo). Sem o fuso (lendo, ou a leitura falhou), cai
 * na parede do texto (`utils/format/parede`): o offset que vier nele, ou o fuso do computador.
 */
export function diaCurtoNaParede(iso: string, locale: Locale | string, fuso?: string): string {
  const ingles = locale === 'en' || locale === 'en-GB'
  const opcoes: Intl.DateTimeFormatOptions = ingles
    ? { day: 'numeric', month: 'short' }
    : { day: '2-digit', month: '2-digit' }

  if (fuso) {
    try {
      return new Intl.DateTimeFormat(intlDe(locale), { ...opcoes, timeZone: fuso }).format(
        new Date(iso),
      )
    } catch {
      /* Fuso que o navegador não conhece: segue a parede. */
    }
  }

  return formatarNaParede(iso, intlDe(locale), opcoes)
}

/** "de casa, 25/11"; sem a data, só "de casa". */
export function textoDeCasa(
  em: string | null,
  t: Traduzir,
  locale: Locale | string,
  fuso?: string,
): string {
  return em
    ? t('cadastro.origem.deCasa', { data: diaCurtoNaParede(em, locale, fuso) })
    : t('cadastro.origem.deCasaSemData')
}

/**
 * Sem o ponto final, para o texto que entra num modelo que já pontua depois dele: a data curta em
 * sérvio termina em ponto ("30.11.") e "…, kod kuće, 30.11.. Ne ulazi…" ficava com dois.
 */
export function semPontoFinal(texto: string): string {
  return texto.replace(/\.\s*$/, '')
}

/* ---------------------------------------------------------------------------------- a trilha */

/** A primeira letra em minúscula: os rótulos da ficha entram no meio da frase. */
function noMeioDaFrase(texto: string, intl: string) {
  return texto ? texto.charAt(0).toLocaleLowerCase(intl) + texto.slice(1) : texto
}

function ehCampoDaFicha(campo: string): campo is CampoDaFicha {
  return campo in ROTULO_DO_CAMPO
}

/** "castrado", "porte", "peso": o rótulo da ficha; campo novo, sem rótulo ainda, sai como veio. */
export function nomeDoCampo(campo: string, t: Traduzir, locale: Locale | string): string {
  if (!ehCampoDaFicha(campo)) return campo

  return noMeioDaFrase(t(`cadastro.campos.${ROTULO_DO_CAMPO[campo]}`), intlDe(locale))
}

/**
 * Um valor do antes ou do depois, como a ficha mostra: data em `AAAA-MM-DD`, peso em kg, castrado
 * em sim ou não, sexo e porte pelo nome; o resto é o texto que veio. `null` é "não informado".
 */
export function valorDaMudanca(
  campo: string,
  valor: MudancaDoAppDto['antes'],
  t: Traduzir,
  locale: Locale | string,
): string {
  const intl = intlDe(locale)

  if (valor === null || valor === undefined || valor === '') {
    return noMeioDaFrase(t('cadastro.naoInformado'), intl)
  }

  switch (campo) {
    case 'nascimento':
      return typeof valor === 'string' ? diaPorExtenso(valor, intl) : String(valor)
    case 'pesoKg':
      return typeof valor === 'number' ? pesoNaTela(valor, intl, t) : String(valor)
    case 'castrado':
      return typeof valor === 'boolean'
        ? noMeioDaFrase(t(valor ? 'cadastro.sim' : 'cadastro.nao'), intl)
        : String(valor)
    case 'sexo':
    case 'porte': {
      const chave = `cadastro.${campo}.${String(valor)}`
      const rotulo = t(chave)

      /* Valor que a ficha não conhece sai como veio, nunca a chave crua. */
      return rotulo === chave ? String(valor) : noMeioDaFrase(rotulo, intl)
    }
    default:
      return String(valor)
  }
}

/**
 * "castrado (não informado para sim)"; o peso de casa que o responsável retirou, "peso (valor
 * retirado pelo responsável)", sem número (o antes e o depois vêm `null`).
 */
export function textoDaMudanca(
  mudanca: MudancaDoAppDto,
  t: Traduzir,
  locale: Locale | string,
): string {
  const campo = nomeDoCampo(mudanca.campo, t, locale)

  if (mudanca.retirado) return t('parceiro.auditoria.dadosDoApp.retirado', { campo })

  return t('parceiro.auditoria.dadosDoApp.mudanca', {
    campo,
    antes: valorDaMudanca(mudanca.campo, mudanca.antes, t, locale),
    depois: valorDaMudanca(mudanca.campo, mudanca.depois, t, locale),
  })
}

/**
 * O que o app do responsável mudou, para a linha da trilha: cada campo com o antes e o depois.
 * Sem `mudancas` (a anonimização apagou o detalhe), só os nomes de `campos`.
 */
export function mudancasDoApp(
  evento: Pick<EventoTrilhaDto, 'campos' | 'mudancas'>,
  t: Traduzir,
  locale: Locale | string,
): string {
  if (evento.mudancas?.length) {
    return evento.mudancas.map((mudanca) => textoDaMudanca(mudanca, t, locale)).join(', ')
  }

  return evento.campos.map((campo) => nomeDoCampo(campo, t, locale)).join(', ')
}
