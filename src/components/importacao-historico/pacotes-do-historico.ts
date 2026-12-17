/**
 * O zip dos anexos em pacotes que a API aceita (guia, "Anexos"): até 50 MB por pacote, 1.000
 * entradas e 100 MB descompactados.
 *
 * O zip exportado pela clínica costuma passar disso. Ele é dividido aqui, sem descompactar nada e
 * sem carregar o arquivo inteiro na memória: lê-se só o diretório central (o fim do arquivo), e
 * cada pacote novo é feito de fatias do original (o registro local e os dados de cada entrada,
 * copiados como estão) mais um diretório central com os deslocamentos novos. O servidor confere
 * tamanho e CRC de cada arquivo; a cópia crua não mexe em nenhum dos dois.
 *
 * ZIP64 (arquivo com mais de 4 GB ou mais de 65.535 entradas) não é dividido: a API também recusa.
 */

const ASSINATURA_DO_FIM = 0x06054b50
const ASSINATURA_DO_DIRETORIO = 0x02014b50
const ASSINATURA_DO_LOCALIZADOR_ZIP64 = 0x07064b50
const FIM_MINIMO = 22
const COMENTARIO_MAXIMO = 0xffff

const MB = 1024 * 1024

export type LimitesDoPacote = {
  /** Bytes do pacote (o arquivo do multipart), com folga para o envelope. */
  bytes: number
  entradas: number
  /** Bytes descompactados: acima, a API abre o que cabe e pede o resto (`restantes`). */
  descompactados: number
}

export const LIMITES_DO_PACOTE: LimitesDoPacote = {
  bytes: 50 * MB - 64 * 1024,
  entradas: 1_000,
  descompactados: 100 * MB,
}

export type FalhaNoZip = 'nao-e-zip' | 'zip64' | 'multidisco' | 'corrompido'

export class ZipQueNaoAbre extends Error {
  readonly motivo: FalhaNoZip
  /** O nome do arquivo escolhido, para a tela dizer qual. */
  readonly arquivo: string

  constructor(motivo: FalhaNoZip, arquivo = '') {
    super(`[historico] zip: ${motivo}`)
    this.name = 'ZipQueNaoAbre'
    this.motivo = motivo
    this.arquivo = arquivo
  }
}

export type EntradaDoZip = {
  nome: string
  /** Onde começa o registro local e onde acabam os dados (com o descritor), no arquivo original. */
  inicio: number
  fim: number
  descompactado: number
  /** O registro do diretório central, como está no original. */
  central: Uint8Array<ArrayBuffer>
}

export type PacoteDoZip = {
  nome: string
  arquivo: Blob
  entradas: number
}

export type DivisaoDoZip = {
  pacotes: PacoteDoZip[]
  /** Entradas que, sozinhas, passam do pacote: não vão (a API recusaria o arquivo de toda forma). */
  grandesDemais: string[]
}

async function bytesDe(arquivo: Blob, inicio: number, fim: number) {
  return new Uint8Array(await arquivo.slice(inicio, fim).arrayBuffer())
}

const utf8 = new TextDecoder('utf-8', { fatal: true })
const latin1 = new TextDecoder('latin1')

/** O nome da entrada: UTF-8 quando o zip diz (bit 11) ou quando decodifica; senão, como o Windows gravou. */
function nomeDaEntrada(bytes: Uint8Array, utf8Marcado: boolean) {
  try {
    return utf8.decode(bytes)
  } catch {
    return utf8Marcado ? new TextDecoder('utf-8').decode(bytes) : latin1.decode(bytes)
  }
}

/** O diretório central do zip, lido do fim do arquivo. */
export async function lerDiretorioDoZip(arquivo: Blob): Promise<EntradaDoZip[]> {
  if (arquivo.size < FIM_MINIMO) throw new ZipQueNaoAbre('nao-e-zip')

  const inicioDoFim = Math.max(0, arquivo.size - FIM_MINIMO - COMENTARIO_MAXIMO)
  const cauda = await bytesDe(arquivo, inicioDoFim, arquivo.size)
  const leitor = new DataView(cauda.buffer, cauda.byteOffset, cauda.byteLength)

  let fim = -1
  for (let posicao = cauda.length - FIM_MINIMO; posicao >= 0; posicao -= 1) {
    if (leitor.getUint32(posicao, true) === ASSINATURA_DO_FIM) {
      fim = posicao
      break
    }
  }
  if (fim < 0) throw new ZipQueNaoAbre('nao-e-zip')

  if (fim >= 20 && leitor.getUint32(fim - 20, true) === ASSINATURA_DO_LOCALIZADOR_ZIP64) {
    throw new ZipQueNaoAbre('zip64')
  }
  const noDisco = leitor.getUint16(fim + 8, true)
  const total = leitor.getUint16(fim + 10, true)
  const tamanhoDoDiretorio = leitor.getUint32(fim + 12, true)
  const inicioDoDiretorio = leitor.getUint32(fim + 16, true)
  if (total === 0xffff || tamanhoDoDiretorio === 0xffffffff || inicioDoDiretorio === 0xffffffff) {
    throw new ZipQueNaoAbre('zip64')
  }
  const discos = leitor.getUint16(fim + 4, true) + leitor.getUint16(fim + 6, true)
  if (discos !== 0 || noDisco !== total) throw new ZipQueNaoAbre('multidisco')
  if (inicioDoDiretorio + tamanhoDoDiretorio > arquivo.size) throw new ZipQueNaoAbre('corrompido')

  const diretorio = await bytesDe(
    arquivo,
    inicioDoDiretorio,
    inicioDoDiretorio + tamanhoDoDiretorio,
  )
  const dv = new DataView(diretorio.buffer, diretorio.byteOffset, diretorio.byteLength)
  const entradas: Omit<EntradaDoZip, 'fim'>[] = []

  let ponteiro = 0
  for (let indice = 0; indice < total; indice += 1) {
    if (
      ponteiro + 46 > diretorio.length ||
      dv.getUint32(ponteiro, true) !== ASSINATURA_DO_DIRETORIO
    ) {
      throw new ZipQueNaoAbre('corrompido')
    }
    const bandeiras = dv.getUint16(ponteiro + 8, true)
    const compactado = dv.getUint32(ponteiro + 20, true)
    const descompactado = dv.getUint32(ponteiro + 24, true)
    const tamanhoDoNome = dv.getUint16(ponteiro + 28, true)
    const tamanhoExtra = dv.getUint16(ponteiro + 30, true)
    const tamanhoDoComentario = dv.getUint16(ponteiro + 32, true)
    const inicio = dv.getUint32(ponteiro + 42, true)
    if (compactado === 0xffffffff || descompactado === 0xffffffff || inicio === 0xffffffff) {
      throw new ZipQueNaoAbre('zip64')
    }
    const tamanho = 46 + tamanhoDoNome + tamanhoExtra + tamanhoDoComentario
    if (ponteiro + tamanho > diretorio.length || inicio >= inicioDoDiretorio) {
      throw new ZipQueNaoAbre('corrompido')
    }

    entradas.push({
      nome: nomeDaEntrada(
        diretorio.subarray(ponteiro + 46, ponteiro + 46 + tamanhoDoNome),
        (bandeiras & 0x0800) !== 0,
      ),
      inicio,
      descompactado,
      central: diretorio.slice(ponteiro, ponteiro + tamanho),
    })
    ponteiro += tamanho
  }

  /* Cada entrada vai até onde começa a seguinte (no arquivo); a última, até o diretório central. */
  const porPosicao = [...entradas].sort((a, b) => a.inicio - b.inicio)
  return porPosicao.map((entrada, indice) => ({
    ...entrada,
    fim: porPosicao[indice + 1]?.inicio ?? inicioDoDiretorio,
  }))
}

function u16(valor: number) {
  return [valor & 0xff, (valor >>> 8) & 0xff]
}

function u32(valor: number) {
  return [valor & 0xff, (valor >>> 8) & 0xff, (valor >>> 16) & 0xff, (valor >>> 24) & 0xff]
}

/** Um zip novo com as entradas dadas, copiadas do original como estão. */
export function montarPacote(original: Blob, entradas: readonly EntradaDoZip[], nome: string) {
  const partes: BlobPart[] = []
  const centrais: Uint8Array<ArrayBuffer>[] = []
  let deslocamento = 0

  for (const entrada of entradas) {
    partes.push(original.slice(entrada.inicio, entrada.fim))
    const central = entrada.central.slice()
    new DataView(central.buffer).setUint32(42, deslocamento, true)
    centrais.push(central)
    deslocamento += entrada.fim - entrada.inicio
  }

  const tamanhoDoDiretorio = centrais.reduce((soma, central) => soma + central.length, 0)
  const fim = new Uint8Array([
    ...u32(ASSINATURA_DO_FIM),
    ...u16(0),
    ...u16(0),
    ...u16(entradas.length),
    ...u16(entradas.length),
    ...u32(tamanhoDoDiretorio),
    ...u32(deslocamento),
    ...u16(0),
  ])

  return {
    nome,
    arquivo: new Blob([...partes, ...centrais, fim], { type: 'application/zip' }),
    entradas: entradas.length,
  } satisfies PacoteDoZip
}

function tamanhoNoPacote(entrada: EntradaDoZip) {
  return entrada.fim - entrada.inicio + entrada.central.length
}

/** "exames.zip" → "exames-2.zip": o nome do pacote (sem barra: vira nome de arquivo no multipart). */
export function nomeDaParte(nome: string, parte: number) {
  const ponto = nome.toLowerCase().endsWith('.zip') ? nome.length - 4 : nome.length
  return `${nome.slice(0, ponto)}-${parte}.zip`
}

/**
 * As entradas em grupos que cabem num pacote, na ordem do arquivo. Pasta (nome terminado em "/")
 * não leva nada e fica de fora.
 */
export function dividirEntradas(
  entradas: readonly EntradaDoZip[],
  limites: LimitesDoPacote = LIMITES_DO_PACOTE,
): { grupos: EntradaDoZip[][]; grandesDemais: string[] } {
  const grupos: EntradaDoZip[][] = []
  const grandesDemais: string[] = []
  let atual: EntradaDoZip[] = []
  let bytes = FIM_MINIMO
  let descompactados = 0

  for (const entrada of entradas) {
    if (entrada.nome.endsWith('/') || entrada.nome.endsWith('\\')) continue
    const tamanho = tamanhoNoPacote(entrada)
    if (tamanho + FIM_MINIMO > limites.bytes) {
      grandesDemais.push(entrada.nome)
      continue
    }
    const naoCabe =
      atual.length >= limites.entradas ||
      bytes + tamanho > limites.bytes ||
      (atual.length > 0 && descompactados + entrada.descompactado > limites.descompactados)
    if (naoCabe) {
      grupos.push(atual)
      atual = []
      bytes = FIM_MINIMO
      descompactados = 0
    }
    atual.push(entrada)
    bytes += tamanho
    descompactados += entrada.descompactado
  }
  if (atual.length) grupos.push(atual)

  return { grupos, grandesDemais }
}

/**
 * O arquivo escolhido em pacotes. O zip que já cabe vai como está (mesmo sem abrir: o servidor diz
 * o que há de errado nele); o maior é dividido.
 */
export async function pacotesDoZip(
  arquivo: File,
  limites: LimitesDoPacote = LIMITES_DO_PACOTE,
): Promise<DivisaoDoZip> {
  let entradas: EntradaDoZip[]
  try {
    entradas = await lerDiretorioDoZip(arquivo)
  } catch (erro) {
    if (arquivo.size <= limites.bytes) {
      return { pacotes: [{ nome: arquivo.name, arquivo, entradas: 0 }], grandesDemais: [] }
    }
    if (erro instanceof ZipQueNaoAbre) throw new ZipQueNaoAbre(erro.motivo, arquivo.name)
    throw erro
  }

  const descompactados = entradas.reduce((soma, entrada) => soma + entrada.descompactado, 0)
  const cabeInteiro =
    arquivo.size <= limites.bytes &&
    entradas.length <= limites.entradas &&
    descompactados <= limites.descompactados
  if (cabeInteiro) {
    return {
      pacotes: [{ nome: arquivo.name, arquivo, entradas: entradas.length }],
      grandesDemais: [],
    }
  }

  const { grupos, grandesDemais } = dividirEntradas(entradas, limites)
  return {
    pacotes: grupos.map((grupo, indice) =>
      montarPacote(arquivo, grupo, nomeDaParte(arquivo.name, indice + 1)),
    ),
    grandesDemais,
  }
}
