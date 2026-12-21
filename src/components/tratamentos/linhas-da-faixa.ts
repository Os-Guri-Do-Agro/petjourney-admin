/**
 * As linhas da faixa de doses (FaixaDaAdesao): cada dia é uma coluna e cada dose do dia, uma
 * linha dela. Todas as colunas têm o mesmo número de linhas, o do dia com mais doses, para as
 * datas embaixo ficarem na mesma altura (no teste de 18/12/2026, o primeiro dia do Otomax "a cada
 * 12 horas" tinha uma dose só, a coluna saía mais baixa e o "09/11" caía em cima da segunda linha).
 *
 * Com horário fixo (o que a receita dá: 08:00 e 20:00), a linha é a do horário: a dose das 18:00
 * do primeiro dia fica na linha das 18:00, e não em cima, onde se leria como a da manhã. Quando os
 * horários não fecham com as linhas (a cada 5 horas, que anda pelo relógio, ou a cada 36 horas),
 * as doses do dia descem na ordem, de cima para baixo.
 */
import type { DoseNaFaixa } from '@/service/parceiro/adesao-service'

export type DiaDaFaixa = { dia: number; doses: DoseNaFaixa[] }

export type DoseNaLinha = DoseNaFaixa & { linha: number }

export type LinhasDaFaixa = {
  /** Quantas linhas cada coluna tem (no mínimo 1, para o dia sem dose não sumir). */
  linhas: number
  dias: { dia: number; doses: DoseNaLinha[] }[]
}

export function linhasDaFaixa(dias: DiaDaFaixa[]): LinhasDaFaixa {
  const linhas = Math.max(1, ...dias.map((item) => item.doses.length))
  const horarios = [...new Set(dias.flatMap((item) => item.doses.map((d) => d.minutoDoDia)))].sort(
    (a, b) => a - b,
  )
  /* Duas doses no mesmo minuto do mesmo dia cairiam na mesma linha, uma por cima da outra. */
  const umaPorHorario = dias.every(
    (item) => new Set(item.doses.map((d) => d.minutoDoDia)).size === item.doses.length,
  )
  const porHorario = umaPorHorario && horarios.length === linhas

  return {
    linhas,
    dias: dias.map((item) => ({
      dia: item.dia,
      doses: [...item.doses]
        .sort((a, b) => a.minutoDoDia - b.minutoDoDia || a.indice - b.indice)
        .map((dose, posicao) => ({
          ...dose,
          linha: porHorario ? horarios.indexOf(dose.minutoDoDia) + 1 : posicao + 1,
        })),
    })),
  }
}
