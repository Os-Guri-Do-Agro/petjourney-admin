/**
 * Onde o balão do tour fica em volta do elemento do passo (PJ-1R0O6T): no primeiro lado da
 * preferência em que ele cabe inteiro; sem nenhum, no lado com mais espaço, empurrado para dentro da
 * tela. `fim` e `inicio` seguem o sentido da leitura: no árabe, o fim é a esquerda.
 */
export type LadoDoBalao = 'baixo' | 'cima' | 'fim' | 'inicio'

export type Caixa = { top: number; left: number; width: number; height: number }

export type PosicaoDoBalao = { top: number; left: number; lado: LadoDoBalao }

const FOLGA = 14
const MARGEM = 12

export function posicionarBalao(
  alvo: Caixa,
  balao: { width: number; height: number },
  tela: { width: number; height: number },
  preferencia: readonly LadoDoBalao[],
  rtl = false,
): PosicaoDoBalao {
  const direita = alvo.left + alvo.width
  const embaixo = alvo.top + alvo.height
  const espacoDireita = tela.width - direita - FOLGA - MARGEM
  const espacoEsquerda = alvo.left - FOLGA - MARGEM
  const espaco: Record<LadoDoBalao, number> = {
    baixo: tela.height - embaixo - FOLGA - MARGEM,
    cima: alvo.top - FOLGA - MARGEM,
    fim: rtl ? espacoEsquerda : espacoDireita,
    inicio: rtl ? espacoDireita : espacoEsquerda,
  }
  const precisa = (lado: LadoDoBalao) =>
    lado === 'baixo' || lado === 'cima' ? balao.height : balao.width

  const lado =
    preferencia.find((l) => espaco[l] >= precisa(l)) ??
    [...preferencia].sort((a, b) => espaco[b] - precisa(b) - (espaco[a] - precisa(a)))[0] ??
    'baixo'

  let top: number
  let left: number

  if (lado === 'baixo' || lado === 'cima') {
    top = lado === 'baixo' ? embaixo + FOLGA : alvo.top - FOLGA - balao.height
    /* Alinhado ao começo do elemento, no sentido da leitura. */
    left = rtl ? direita - balao.width : alvo.left
  } else {
    const paraDireita = (lado === 'fim') !== rtl
    left = paraDireita ? direita + FOLGA : alvo.left - FOLGA - balao.width
    /* Alvo baixo: no meio dele; alvo alto (o menu inteiro), rente ao topo dele. */
    top =
      alvo.height > balao.height * 1.5 ? alvo.top : alvo.top + alvo.height / 2 - balao.height / 2
  }

  return {
    top: limitar(top, MARGEM, tela.height - balao.height - MARGEM),
    left: limitar(left, MARGEM, tela.width - balao.width - MARGEM),
    lado,
  }
}

function limitar(valor: number, minimo: number, maximo: number) {
  return Math.max(minimo, Math.min(valor, Math.max(minimo, maximo)))
}
