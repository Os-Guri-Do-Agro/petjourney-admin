/**
 * O resultado de um exame na tela (PJ-P5V8I0): uma linha por parâmetro, com o valor digitado e a
 * faixa do laboratório, e a conta do corpo do PUT (guia `exames-estruturados.md`, "Corpos").
 *
 * - Os parâmetros do catálogo vêm na ordem dele, com a faixa que vale para o paciente; sem faixa
 *   (catálogo ainda não revisado), "sem referência".
 * - O parâmetro livre (fora do catálogo, ou o exame inteiro pedido pelo nome) leva nome, tipo e
 *   unidade digitados.
 * - A faixa do laboratório vai inteira (as duas pontas) e só no numérico; digitada, vale no lugar da
 *   nossa.
 * - O corpo só leva a linha com valor: a vazia não é "zero", é "não veio no laudo".
 */
import type {
  Parametro,
  Rascunho,
  Resultado,
  Retificacao,
  TipoDeValor,
  ValorDigitado,
  ValorDoResultado,
} from '@/service/parceiro/exames-service'

export type Faixa = { min: number; max: number }

export type LinhaDoValor = {
  /** Estável na tela: o id do parâmetro, ou `livre-N`. */
  chave: string
  parametroId: string | null
  codigo: string | null
  nome: string
  unidade: string
  tipoValor: TipoDeValor
  casas: number
  /** A faixa do catálogo que vale para o paciente; nula = sem referência. */
  faixaNossa: Faixa | null
  livre: boolean
  valorNumero: number | null
  valorTexto: string
  faixaMin: number | null
  faixaMax: number | null
}

export type ExtrasDoRascunho = {
  dataDaColeta: string | null
  dataDoResultado: string | null
  laudoId: string | null
  observacao: string
  interpretacao: string
  criticoManual: boolean
}

let sequencia = 0

export function linhaLivre(tipoValor: TipoDeValor = 'NUMERICO'): LinhaDoValor {
  sequencia += 1
  return {
    chave: `livre-${sequencia}`,
    parametroId: null,
    codigo: null,
    nome: '',
    unidade: '',
    tipoValor,
    casas: tipoValor === 'NUMERICO' ? 2 : 0,
    faixaNossa: null,
    livre: true,
    valorNumero: null,
    valorTexto: '',
    faixaMin: null,
    faixaMax: null,
  }
}

/**
 * A faixa do laboratório que o valor traz: no rascunho, `faixaMin`/`faixaMax` são a do laudo
 * digitada; no final (e no retificado), são a faixa usada, e só contam como do laboratório com
 * `faixaDoLaudo`.
 */
function faixaDigitada(valor: ValorDoResultado, status: Resultado['status']) {
  if (status !== 'RASCUNHO' && !valor.faixaDoLaudo) return { faixaMin: null, faixaMax: null }
  return { faixaMin: valor.faixaMin, faixaMax: valor.faixaMax }
}

/**
 * As linhas da tela: os parâmetros do catálogo (com o que o resultado já tem de cada um) e, depois,
 * os valores livres do resultado.
 */
export function montarLinhas(
  parametros: readonly Parametro[],
  resultado: Pick<Resultado, 'valores' | 'status'> | null,
): LinhaDoValor[] {
  const valores = resultado?.valores ?? []
  const status = resultado?.status ?? 'RASCUNHO'
  const doCatalogo = [...parametros]
    .sort((a, b) => a.ordem - b.ordem)
    .map<LinhaDoValor>((parametro) => {
      const valor = valores.find((item) => item.parametroId === parametro.id)
      return {
        chave: parametro.id,
        parametroId: parametro.id,
        codigo: parametro.codigo,
        nome: parametro.nome,
        unidade: parametro.unidade ?? '',
        tipoValor: parametro.tipoValor,
        casas: parametro.casas,
        faixaNossa: parametro.faixa ? { min: parametro.faixa.min, max: parametro.faixa.max } : null,
        livre: false,
        valorNumero: valor?.valorNumero ?? null,
        valorTexto: valor?.valorTexto ?? '',
        ...(valor ? faixaDigitada(valor, status) : { faixaMin: null, faixaMax: null }),
      }
    })

  const conhecidos = new Set(parametros.map((parametro) => parametro.id))
  const livres = valores
    .filter((valor) => !valor.parametroId || !conhecidos.has(valor.parametroId))
    .sort((a, b) => a.ordem - b.ordem)
    .map<LinhaDoValor>((valor) => ({
      ...linhaLivre(valor.tipoValor),
      nome: valor.nome,
      unidade: valor.unidade ?? '',
      casas: valor.casas,
      valorNumero: valor.valorNumero,
      valorTexto: valor.valorTexto ?? '',
      ...faixaDigitada(valor, status),
    }))

  return [...doCatalogo, ...livres]
}

/** A linha tem valor para mandar. */
export function temValor(linha: LinhaDoValor) {
  return linha.tipoValor === 'NUMERICO'
    ? typeof linha.valorNumero === 'number' && Number.isFinite(linha.valorNumero)
    : linha.valorTexto.trim().length > 0
}

/** A faixa digitada do laboratório, inteira; nula com uma ponta só ou nenhuma. */
export function faixaDoLaboratorio(linha: LinhaDoValor): Faixa | null {
  return typeof linha.faixaMin === 'number' && typeof linha.faixaMax === 'number'
    ? { min: linha.faixaMin, max: linha.faixaMax }
    : null
}

/** A faixa que vale: a do laboratório quando digitada, senão a nossa (ou nenhuma). */
export function faixaQueVale(linha: LinhaDoValor): { faixa: Faixa; doLaboratorio: boolean } | null {
  const doLaboratorio = linha.tipoValor === 'NUMERICO' ? faixaDoLaboratorio(linha) : null
  if (doLaboratorio) return { faixa: doLaboratorio, doLaboratorio: true }
  return linha.faixaNossa ? { faixa: linha.faixaNossa, doLaboratorio: false } : null
}

/** O que a tela confere antes de mandar (o mesmo que a API devolveria em 400). */
export type ProblemaDaLinha =
  | 'FAIXA_INCOMPLETA'
  | 'FAIXA_INVERTIDA'
  | 'LIVRE_SEM_NOME'
  | 'LIVRE_SEM_VALOR'

export function problemaDaLinha(linha: LinhaDoValor): ProblemaDaLinha | null {
  const temMin = typeof linha.faixaMin === 'number'
  const temMax = typeof linha.faixaMax === 'number'
  if (linha.tipoValor === 'NUMERICO' && temMin !== temMax) return 'FAIXA_INCOMPLETA'
  if (linha.tipoValor === 'NUMERICO' && temMin && temMax && linha.faixaMin! > linha.faixaMax!) {
    return 'FAIXA_INVERTIDA'
  }
  if (linha.livre) {
    const comNome = linha.nome.trim().length > 0
    if (temValor(linha) && !comNome) return 'LIVRE_SEM_NOME'
    if (comNome && !temValor(linha)) return 'LIVRE_SEM_VALOR'
  }
  return null
}

function valorDaLinha(linha: LinhaDoValor): ValorDigitado {
  const numerico = linha.tipoValor === 'NUMERICO'
  const valor: ValorDigitado = numerico
    ? { valorNumero: linha.valorNumero as number }
    : { valorTexto: linha.valorTexto.trim() }
  if (linha.livre) {
    valor.nome = linha.nome.trim()
    valor.tipoValor = linha.tipoValor
    if (linha.unidade.trim()) valor.unidade = linha.unidade.trim()
  } else {
    valor.parametroId = linha.parametroId!
  }
  const faixa = numerico ? faixaDoLaboratorio(linha) : null
  if (faixa) {
    valor.faixaMin = faixa.min
    valor.faixaMax = faixa.max
  }
  return valor
}

/**
 * O corpo do PUT e, na mesma ordem dos `valores`, a chave da linha de cada um: o 400 aponta
 * `valores[i]`, e a tela marca a linha certa.
 */
export function corpoDoRascunho(
  linhas: readonly LinhaDoValor[],
  extras: ExtrasDoRascunho,
  versao: number,
): { corpo: Rascunho; chaves: string[] } {
  const comValor = linhas.filter(temValor)
  const corpo: Rascunho = {
    versao,
    valores: comValor.map(valorDaLinha),
    criticoManual: extras.criticoManual,
  }
  if (extras.dataDaColeta) corpo.dataDaColeta = extras.dataDaColeta
  if (extras.dataDoResultado) corpo.dataDoResultado = extras.dataDoResultado
  if (extras.laudoId) corpo.laudoId = extras.laudoId
  if (extras.observacao.trim()) corpo.observacao = extras.observacao.trim()
  if (extras.interpretacao.trim()) corpo.interpretacao = extras.interpretacao.trim()
  return { corpo, chaves: comValor.map((linha) => linha.chave) }
}

/**
 * O corpo da retificação (PJ-9SZOMI): o conteúdo inteiro, como no rascunho, mais o motivo e a versão
 * do finalizado que está sendo retificado. A marca de crítico do antigo só liga: o antigo crítico
 * manda `criticoManual: true` mesmo que a tela mostre a chave desligada.
 */
export function corpoDaRetificacao(
  linhas: readonly LinhaDoValor[],
  extras: ExtrasDoRascunho,
  anterior: Pick<Resultado, 'versao' | 'criticoManual'>,
  motivo: string,
): { corpo: Retificacao; chaves: string[] } {
  const { corpo, chaves } = corpoDoRascunho(
    linhas,
    { ...extras, criticoManual: extras.criticoManual || anterior.criticoManual },
    anterior.versao,
  )
  return { corpo: { ...corpo, motivo: motivo.trim() }, chaves }
}

export function extrasDe(resultado: Resultado | null): ExtrasDoRascunho {
  return {
    dataDaColeta: resultado?.dataDaColeta ?? null,
    dataDoResultado: resultado?.dataDoResultado ?? null,
    laudoId: resultado?.laudoId ?? null,
    observacao: resultado?.observacao ?? '',
    interpretacao: resultado?.interpretacao ?? '',
    criticoManual: resultado?.criticoManual ?? false,
  }
}
