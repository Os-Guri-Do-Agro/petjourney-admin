/**
 * A geometria do gráfico de um parâmetro na ficha (PJ-SIA2RA), em porcentagem da área: a tela desenha
 * em HTML e numa `polyline` que estica com a área (o Apex deste portal perde as funções das opções, e
 * o número sairia sem a vírgula do idioma).
 *
 * - Um parâmetro por gráfico: dois parâmetros nunca dividem o mesmo eixo.
 * - O eixo do tempo é proporcional (20/12/2026, "melhorar a demonstração das evoluções"): três meses
 *   entre dois resultados ocupam mais largura que três dias. Pontos muito juntos se afastam até
 *   `PASSO_MIN` px, para cada um ter o seu alvo de toque; quando nem assim cabem, vão em passos
 *   iguais. Antes os pontos iam sempre em passos iguais, e dois resultados do mesmo dia ficavam um em
 *   cada ponta, com a mesma data embaixo dos dois, como se houvesse um intervalo entre eles.
 * - Resultados do mesmo dia continuam pontos separados, na ordem da finalização (a da API), com a
 *   data uma vez só embaixo do grupo. A série traz só o dia (`AAAA-MM-DD`), sem a hora: a ordem no
 *   dia ("resultado 2 de 2 do dia") é o que distingue um do outro. Buscar a hora em cada resultado
 *   não serve: a leitura do resultado grava trilha de acesso ao prontuário.
 * - A faixa é a do ponto mais recente que tem faixa (a do laboratório, quando digitada, ou a nossa);
 *   a de cada ponto aparece no detalhe dele.
 * - O eixo do valor cobre os valores e a faixa, com folga em cima (para o rótulo do ponto mais alto)
 *   e embaixo (nunca abaixo de zero quando tudo é positivo).
 * - O valor escrito ao lado do ponto vai só em poucos: o mais recente, o maior e o menor, sem
 *   encavalar. Os outros se leem no detalhe, pelo toque, pelo teclado ou pela tabela.
 */
import type { PontoDaSerie } from '@/service/parceiro/exames-service'

export type PontoNoGrafico = PontoDaSerie & {
  x: number
  y: number
  /** A posição do resultado entre os do mesmo dia (1 é o primeiro) e quantos o dia tem. */
  ordemNoDia: number
  doDia: number
}

/** A data no eixo do tempo, no meio dos pontos daquele dia (`x` em porcentagem). */
export type DataNoEixo = { data: string; x: number }

/** O valor escrito ao lado de um ponto: em cima ou embaixo dele, e para que lado o texto cresce. */
export type RotuloDoPonto = {
  indice: number
  lado: 'cima' | 'baixo'
  ancora: 'inicio' | 'meio' | 'fim'
}

/** Uma marca do eixo do valor (`topo` em porcentagem da altura). */
export type MarcaDoEixo = { valor: number; topo: number }

export type GraficoDaSerie = {
  pontos: PontoNoGrafico[]
  /** `topo` e `altura` em porcentagem da área; nulo sem faixa. */
  faixa: { min: number; max: number; topo: number; altura: number } | null
  /** Os pontos da linha no `viewBox` 0 0 100 100. */
  linha: string
  eixo: { min: number; max: number }
  /** As pontas da faixa (ou, sem ela, o maior e o menor valor), afastadas quando encavalariam. */
  marcas: MarcaDoEixo[]
  /** Uma data por dia; as que encavalariam saem (a mais recente sempre fica). */
  datas: DataNoEixo[]
  rotulos: RotuloDoPonto[]
}

/** O tamanho do plano em px: a geometria precisa dele para afastar o que encavalaria. */
export type Medidas = { largura: number; altura: number }

/** A menor distância entre dois pontos: o alvo de toque de cada um tem 32 px. */
export const PASSO_MIN = 32
/** Num gráfico de um dia só, o passo entre os resultados (não há tempo a respeitar). */
const PASSO_NUM_DIA = 120
/** A menor distância entre duas datas do eixo (a data curta tem uns 36 px). */
const DATA_MIN = 56
/** Dois rótulos de valor encavalam abaixo disto (largura e altura do texto, com folga). */
const ROTULO_MIN = { x: 48, y: 22 }
/** Perto da borda do lado, o rótulo cresce para dentro do plano em vez de centrar no ponto. */
const BORDA = 22
/**
 * O texto embaixo do ponto ocupa ~29 px; mais perto da base que isto ele cairia em cima da data,
 * e vai em cima. O de cima pode passar um pouco do plano: o vão até o título absorve.
 */
const BORDA_EM_CIMA = 22
const BORDA_EMBAIXO = 24
/** As duas marcas do eixo do valor se afastam até esta distância. */
const MARCA_MIN = 14

/** A folga do eixo do valor: um quarto em cima e embaixo, o lugar do texto do ponto mais alto. */
const FOLGA_EM_CIMA = 1 / 4
const FOLGA_EMBAIXO = 1 / 4

const DIA_EM_MS = 86_400_000

export function faixaDaSerie(pontos: readonly PontoDaSerie[]) {
  for (let i = pontos.length - 1; i >= 0; i -= 1) {
    const ponto = pontos[i]!
    if (ponto.faixaMin !== null && ponto.faixaMax !== null) {
      return { min: ponto.faixaMin, max: ponto.faixaMax }
    }
  }
  return null
}

/** O número do dia (`AAAA-MM-DD`), para medir o intervalo entre dois resultados. */
function numeroDoDia(data: string) {
  const [ano, mes, dia] = data.split('-').map(Number)
  return Math.round(Date.UTC(ano!, (mes ?? 1) - 1, dia ?? 1) / DIA_EM_MS)
}

/** A posição de cada ponto em px, do mais antigo (0) ao mais recente (`largura`). */
export function posicoesNoTempo(datas: readonly string[], largura: number): number[] {
  const n = datas.length
  if (n === 0) return []
  if (n === 1) return [largura / 2]
  const iguais = () => datas.map((_, i) => (i / (n - 1)) * largura)
  if ((n - 1) * PASSO_MIN > largura) return iguais()

  const dias = datas.map(numeroDoDia)
  const intervalo = dias[n - 1]! - dias[0]!
  if (intervalo <= 0) {
    /* Um dia só: os resultados lado a lado, no meio do plano, na ordem do dia. */
    const passo = Math.min(PASSO_NUM_DIA, largura / (n - 1))
    const inicio = (largura - passo * (n - 1)) / 2
    return datas.map((_, i) => inicio + i * passo)
  }

  /* Proporcional ao tempo; depois, quem ficou perto demais do vizinho anda até o passo mínimo. */
  const x = dias.map((d) => ((d - dias[0]!) / intervalo) * largura)
  for (let i = 1; i < n; i += 1) x[i] = Math.max(x[i]!, x[i - 1]! + PASSO_MIN)
  x[n - 1] = Math.min(x[n - 1]!, largura)
  for (let i = n - 2; i >= 0; i -= 1) x[i] = Math.min(x[i]!, x[i + 1]! - PASSO_MIN)
  return x[0]! < 0 ? iguais() : x
}

export function graficoDaSerie(
  pontos: readonly PontoDaSerie[],
  medidas: Medidas = { largura: 640, altura: 160 },
): GraficoDaSerie {
  const largura = Math.max(medidas.largura, 1)
  const altura = Math.max(medidas.altura, 1)

  const faixa = faixaDaSerie(pontos)
  const numeros = [...pontos.map((p) => p.valor), ...(faixa ? [faixa.min, faixa.max] : [])]
  let menor = numeros.length ? Math.min(...numeros) : 0
  let maior = numeros.length ? Math.max(...numeros) : 1
  if (menor === maior) {
    const meio = Math.max(Math.abs(menor) * 0.1, 1)
    menor -= meio
    maior += meio
  }
  const amplitude = maior - menor
  const min =
    menor >= 0 ? Math.max(0, menor - amplitude * FOLGA_EMBAIXO) : menor - amplitude * FOLGA_EMBAIXO
  const max = maior + amplitude * FOLGA_EM_CIMA

  const y = (valor: number) => ((max - valor) / (max - min)) * 100
  const emPx = posicoesNoTempo(
    pontos.map((p) => p.data),
    largura,
  )
  const pct = (px: number) => (px / largura) * 100

  /* A ordem de cada resultado no dia dele (a série vem do mais antigo, e no dia pela finalização). */
  const noGrafico: PontoNoGrafico[] = []
  pontos.forEach((ponto, indice) => {
    const anterior = noGrafico[indice - 1]
    const ordemNoDia = anterior && anterior.data === ponto.data ? anterior.ordemNoDia + 1 : 1
    noGrafico.push({ ...ponto, x: pct(emPx[indice]!), y: y(ponto.valor), ordemNoDia, doDia: 1 })
  })
  for (let i = noGrafico.length - 1; i >= 0; i -= 1) {
    const ponto = noGrafico[i]!
    const seguinte = noGrafico[i + 1]
    ponto.doDia = seguinte && seguinte.data === ponto.data ? seguinte.doDia : ponto.ordemNoDia
  }

  return {
    pontos: noGrafico,
    faixa: faixa
      ? { ...faixa, topo: y(faixa.max), altura: Math.max(y(faixa.min) - y(faixa.max), 0.5) }
      : null,
    linha: noGrafico.map((p) => `${round(p.x)},${round(p.y)}`).join(' '),
    eixo: { min, max },
    marcas: marcasDoEixo(noGrafico, faixa, y, altura),
    datas: datasDoEixo(noGrafico, emPx, largura),
    rotulos: rotulosDosPontos(noGrafico, emPx, largura, altura),
  }
}

function marcasDoEixo(
  pontos: readonly PontoNoGrafico[],
  faixa: { min: number; max: number } | null,
  y: (valor: number) => number,
  altura: number,
): MarcaDoEixo[] {
  const valores = pontos.map((p) => p.valor)
  const [alto, baixo] = faixa
    ? [faixa.max, faixa.min]
    : valores.length
      ? [Math.max(...valores), Math.min(...valores)]
      : [null, null]
  if (alto === null || baixo === null) return []
  if (alto === baixo) return [{ valor: alto, topo: y(alto) }]
  /* Faixa estreita num eixo largo: as duas pontas se afastam do meio até não encavalar. */
  let topoAlto = y(alto)
  let topoBaixo = y(baixo)
  const minimo = (MARCA_MIN / altura) * 100
  if (topoBaixo - topoAlto < minimo) {
    const meio = (topoAlto + topoBaixo) / 2
    topoAlto = meio - minimo / 2
    topoBaixo = meio + minimo / 2
  }
  return [
    { valor: alto, topo: topoAlto },
    { valor: baixo, topo: topoBaixo },
  ]
}

function datasDoEixo(
  pontos: readonly PontoNoGrafico[],
  emPx: readonly number[],
  largura: number,
): DataNoEixo[] {
  /* Uma data por dia, no meio dos pontos daquele dia. */
  const dias: { data: string; px: number }[] = []
  let soma = 0
  let quantos = 0
  pontos.forEach((ponto, i) => {
    soma += emPx[i]!
    quantos += 1
    if (pontos[i + 1]?.data !== ponto.data) {
      dias.push({ data: ponto.data, px: soma / quantos })
      soma = 0
      quantos = 0
    }
  })
  const ultimo = dias[dias.length - 1]
  if (!ultimo) return []
  const ficam: typeof dias = []
  for (const dia of dias.slice(0, -1)) {
    const antes = ficam[ficam.length - 1]
    if (antes && dia.px - antes.px < DATA_MIN) continue
    if (ultimo.px - dia.px < DATA_MIN) continue
    ficam.push(dia)
  }
  ficam.push(ultimo)
  return ficam.map((dia) => ({ data: dia.data, x: (dia.px / largura) * 100 }))
}

function rotulosDosPontos(
  pontos: readonly PontoNoGrafico[],
  emPx: readonly number[],
  largura: number,
  altura: number,
): RotuloDoPonto[] {
  if (!pontos.length) return []
  const ultimo = pontos.length - 1
  /* O maior e o menor: no empate, o mais recente. */
  let maior = ultimo
  let menor = ultimo
  pontos.forEach((p, i) => {
    if (p.valor > pontos[maior]!.valor) maior = i
    if (p.valor < pontos[menor]!.valor) menor = i
  })
  const candidatos = [...new Set([ultimo, maior, menor])]

  const rotulos: RotuloDoPonto[] = []
  for (const indice of candidatos) {
    const px = emPx[indice]!
    const py = (pontos[indice]!.y / 100) * altura
    const encavala = rotulos.some(
      (r) =>
        Math.abs(emPx[r.indice]! - px) < ROTULO_MIN.x &&
        Math.abs((pontos[r.indice]!.y / 100) * altura - py) < ROTULO_MIN.y,
    )
    if (encavala) continue
    /* No vale da curva o texto vai embaixo, para não cair em cima da linha que desce até ele. */
    const vizinhos = [pontos[indice - 1], pontos[indice + 1]].filter((p) => p !== undefined)
    const media = vizinhos.length
      ? vizinhos.reduce((soma, p) => soma + p.y, 0) / vizinhos.length
      : pontos[indice]!.y
    let lado: RotuloDoPonto['lado'] = pontos[indice]!.y > media + 0.5 ? 'baixo' : 'cima'
    if (py < BORDA_EM_CIMA) lado = 'baixo'
    else if (py > altura - BORDA_EMBAIXO) lado = 'cima'
    const ancora: RotuloDoPonto['ancora'] =
      px < BORDA ? 'inicio' : px > largura - BORDA ? 'fim' : 'meio'
    rotulos.push({ indice, lado, ancora })
  }
  return rotulos
}

const round = (n: number) => Math.round(n * 100) / 100
