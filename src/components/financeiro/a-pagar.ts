/**
 * As contas da prévia do lançamento a pagar (PJ-9RZ3XY), as mesmas regras da API: o total dividido
 * em partes iguais com o centavo que sobra na última; as parcelas no mesmo dia dos meses seguintes
 * (mês sem o dia: o último dia, e o mês seguinte volta ao dia); e o fim de semana avisado, sem mudar
 * o vencimento. Depois de lançada, a tela usa o que a API devolve (que também sabe dos feriados).
 */
import { useI18n } from 'vue-i18n'

/** 100000 em 3 = 33333, 33333, 33334. */
export function dividirEmParcelas(totalCentavos: number, quantidade: number): number[] {
  if (quantidade < 1 || totalCentavos < 1) return []
  const parte = Math.floor(totalCentavos / quantidade)
  const partes = Array.from({ length: quantidade }, () => parte)
  partes[quantidade - 1] = totalCentavos - parte * (quantidade - 1)
  return partes
}

function partes(dia: string) {
  const [ano, mes, dd] = dia.split('-').map(Number)
  return { ano: ano!, mes: mes!, dia: dd! }
}

function doisDigitos(n: number) {
  return String(n).padStart(2, '0')
}

function ultimoDiaDoMes(ano: number, mes: number) {
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate()
}

/** O primeiro e os seguintes, no mesmo dia de cada mês (31 em fevereiro vira 28 ou 29). */
export function vencimentosMensais(primeiro: string, quantidade: number): string[] {
  const base = partes(primeiro)
  return Array.from({ length: Math.max(quantidade, 0) }, (_, i) => {
    const total = base.mes - 1 + i
    const ano = base.ano + Math.floor(total / 12)
    const mes = (total % 12) + 1
    const dia = Math.min(base.dia, ultimoDiaDoMes(ano, mes))
    return `${ano}-${doisDigitos(mes)}-${doisDigitos(dia)}`
  })
}

/** 0 é domingo, 6 é sábado (a data é do calendário, sem fuso). */
export function diaDaSemana(dia: string) {
  const { ano, mes, dia: dd } = partes(dia)
  return new Date(Date.UTC(ano, mes - 1, dd)).getUTCDay()
}

export function somarDias(dia: string, dias: number) {
  const { ano, mes, dia: dd } = partes(dia)
  const data = new Date(Date.UTC(ano, mes - 1, dd + dias))
  return `${data.getUTCFullYear()}-${doisDigitos(data.getUTCMonth() + 1)}-${doisDigitos(data.getUTCDate())}`
}

/** O sábado e o domingo empurram para a segunda; o resto é dia útil (o feriado só a API sabe). */
export function proximoDiaUtilSemFeriado(dia: string) {
  const semana = diaDaSemana(dia)
  if (semana === 6) return somarDias(dia, 2)
  if (semana === 0) return somarDias(dia, 1)
  return dia
}

/**
 * O aviso do vencimento que cai fora do dia útil: "Vence no sábado; o banco costuma aceitar até
 * segunda (14/12)." Na prévia, só o fim de semana; da API, também o feriado (`venceEmDiaUtil`).
 */
export function useAvisoDoVencimento() {
  const { t, locale } = useI18n()

  function diaEMes(dia: string) {
    const { ano, mes, dia: dd } = partes(dia)
    return new Intl.DateTimeFormat(locale.value, {
      day: '2-digit',
      month: '2-digit',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(ano, mes - 1, dd)))
  }

  return function aviso(
    vencimento: string,
    daApi?: { venceEmDiaUtil: boolean; proximoDiaUtil: string },
  ): string {
    const semana = diaDaSemana(vencimento)
    const fimDeSemana = semana === 0 || semana === 6
    if (daApi ? daApi.venceEmDiaUtil : !fimDeSemana) return ''
    const proximo = daApi?.proximoDiaUtil ?? proximoDiaUtilSemFeriado(vencimento)
    const ate = t(`financeiro.aPagar.semana.${diaDaSemana(proximo)}`)
    return fimDeSemana
      ? t('financeiro.aPagar.fimDeSemana', {
          dia: t(`financeiro.aPagar.semana.${semana}`),
          ate,
          data: diaEMes(proximo),
        })
      : t('financeiro.aPagar.feriado', { ate, data: diaEMes(proximo) })
  }
}

/* ----------------------------------------------------------------------- as recorrentes */

/** `AAAA-MM` mais N meses. */
export function somarMeses(mes: string, n: number) {
  const [ano, mm] = mes.split('-').map(Number)
  const total = mm! - 1 + n
  const novoAno = ano! + Math.floor(total / 12)
  const novoMes = ((total % 12) + 12) % 12
  return `${novoAno}-${doisDigitos(novoMes + 1)}`
}

/** O vencimento da recorrente no mês: o dia dela, ou o último dia do mês curto (31 em fevereiro). */
export function vencimentoNoMes(mes: string, diaDoVencimento: number) {
  const [ano, mm] = mes.split('-').map(Number)
  const dia = Math.min(diaDoVencimento, ultimoDiaDoMes(ano!, mm!))
  return `${mes}-${doisDigitos(dia)}`
}

/**
 * O que a recorrente gera (a regra da API): ao criar, os meses do horizonte (o corrente e o
 * seguinte) que estão entre o início e o fim já nascem; os outros aparecem um mês antes, um por mês.
 * Volta os meses de agora e o primeiro dos que vêm depois (se houver).
 */
export function mesesDaRecorrencia(inicio: string, fim: string | null, mesAtual: string) {
  const horizonte = somarMeses(mesAtual, 1)
  const limite = fim && fim < horizonte ? fim : horizonte
  const agora: string[] = []
  for (let mes = inicio; mes <= limite && agora.length < 2; mes = somarMeses(mes, 1)) {
    agora.push(mes)
  }
  const primeiroDepois = agora.length ? somarMeses(agora[agora.length - 1]!, 1) : inicio
  const depois = fim && primeiroDepois > fim ? null : primeiroDepois
  return { agora, depois }
}
