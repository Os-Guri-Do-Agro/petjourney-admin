/**
 * Das planilhas do histórico, lidas no navegador, para o que a API recebe (guia
 * `importacao-historico-clinico.md`, "campos").
 *
 * Uma planilha por tipo (vacinas, consultas, pesos, alergias e o manifesto dos anexos). O portal
 * liga as colunas pelo título e manda cada célula **como está**: a API lê de novo a data, o peso e
 * o nome da vacina, e acha o animal pelo código do sistema anterior, pelo microchip ou pelo nome do
 * animal com o do responsável. As linhas em branco também vão (a API as conta como `LINHA_EM_BRANCO`).
 */
import {
  normalizarRotulo,
  ordemDasDatas,
  reconhecerOrigem,
} from '@/features/clinico/domain/migracao'
import { linhaNaPlanilha, type PlanilhaLida } from '@/features/clinico/domain/planilha'
import {
  BYTES_POR_CHAMADA,
  LINHAS_POR_CHAMADA,
  type CampoDoHistorico,
  type CamposDoHistorico,
  type LinhaDeHistoricoEnviada,
  type OrdemDasDatas,
  type OrigemDoHistorico,
  type TipoDeHistorico,
} from '@/service/parceiro/importacao-historico-service'

/** A ordem das planilhas na tela e no envio. */
export const TIPOS_DE_PLANILHA: readonly TipoDeHistorico[] = [
  'VACINA',
  'CONSULTA',
  'PESO',
  'ALERGIA',
  'ANEXO',
]

/** Como achar o animal: em toda planilha. */
export const CAMPOS_DO_ANIMAL: readonly CampoDoHistorico[] = [
  'codigoAnimal',
  'microchip',
  'animal',
  'responsavel',
]

/** O registro em si, por tipo (a data, a hora e o profissional valem para todos). */
export const CAMPOS_DO_REGISTRO: Readonly<Record<TipoDeHistorico, readonly CampoDoHistorico[]>> = {
  VACINA: ['data', 'hora', 'vacina', 'lote', 'observacao', 'profissional'],
  CONSULTA: ['data', 'hora', 'titulo', 'texto', 'profissional'],
  PESO: ['data', 'hora', 'peso', 'profissional'],
  ALERGIA: ['alergia', 'gravidade', 'data', 'profissional'],
  ANEXO: ['arquivo', 'tipoDoAnexo', 'descricao', 'data', 'hora', 'profissional'],
}

/** O campo sem o qual a planilha do tipo não diz nada. A data é obrigatória fora da alergia. */
export const CAMPO_PRINCIPAL: Readonly<Record<TipoDeHistorico, CampoDoHistorico>> = {
  VACINA: 'vacina',
  CONSULTA: 'texto',
  PESO: 'peso',
  ALERGIA: 'alergia',
  ANEXO: 'arquivo',
}

export function camposDoTipo(tipo: TipoDeHistorico): CampoDoHistorico[] {
  return [...CAMPOS_DO_ANIMAL, ...CAMPOS_DO_REGISTRO[tipo]]
}

export type ColunaDoHistorico = {
  coluna: number
  campo: CampoDoHistorico | null
  /** `sozinho`: o palpite pelo título; `pessoa`: alguém escolheu. */
  como: 'sozinho' | 'pessoa'
}

/*
 * O palpite pelo título (já sem acento, minúsculo, com espaço no lugar da pontuação). A ordem conta:
 * o primeiro que casa e ainda está livre leva a coluna; "Responsável técnico" é profissional, não o
 * dono, e "Data de nascimento" não é a data do registro.
 */
const PALPITES: ReadonlyArray<readonly [CampoDoHistorico, RegExp]> = [
  [
    'codigoAnimal',
    /^(cod|codigo|id)( (do|de))? (animal|pet|paciente)$|^(cod|codigo|id)$|^cod animal$/,
  ],
  ['microchip', /\b(microchip|chip)\b/],
  [
    'profissional',
    /\b(profissional|veterinari[oa]|medic[oa]|vet|aplicador|aplicad[oa] por|atendid[oa] por|responsavel tecnico)\b/,
  ],
  ['responsavel', /\b(responsavel|tutor|tutora|proprietari[oa]|dono|dona|cliente)\b/],
  ['animal', /^(animal|pet|paciente|nome|nome (do|da) (animal|pet|paciente))$/],
  ['hora', /^(hora|horario)\b/],
  ['data', /\b(data|dt|dia)\b/],
  ['vacina', /\b(vacina|vacinas|imunizante|produto)\b/],
  ['lote', /\blote\b/],
  ['observacao', /\b(obs|observacao|observacoes)\b/],
  ['peso', /\b(peso|kg)\b/],
  ['gravidade', /\b(gravidade|severidade|intensidade)\b/],
  ['alergia', /\b(alergia|alergias|alergeno|alergico a)\b/],
  ['arquivo', /\b(arquivo|caminho|file|anexo)\b/],
  ['tipoDoAnexo', /\btipo\b/],
  ['titulo', /\b(titulo|tipo|motivo)\b/],
  ['texto', /\b(texto|anotacao|anotacoes|anamnese|evolucao|historico|relato|descricao)\b/],
  ['descricao', /\b(descricao|titulo|nome do exame|exame)\b/],
]

const NAO_E_DATA_DO_REGISTRO = /\bnasc/

function palpite(
  cabecalho: string,
  tipo: TipoDeHistorico,
  usados: ReadonlySet<CampoDoHistorico>,
): CampoDoHistorico | null {
  const rotulo = normalizarRotulo(cabecalho)
  if (!rotulo) return null
  const doTipo = new Set(camposDoTipo(tipo))

  for (const [campo, padrao] of PALPITES) {
    if (!doTipo.has(campo) || usados.has(campo) || !padrao.test(rotulo)) continue
    if (campo === 'data' && NAO_E_DATA_DO_REGISTRO.test(rotulo)) continue
    return campo
  }
  return null
}

/** O palpite de cada coluna, pelo título. Um campo vai para uma coluna só. */
export function ligarColunasDoHistorico(
  planilha: PlanilhaLida,
  tipo: TipoDeHistorico,
): ColunaDoHistorico[] {
  const usados = new Set<CampoDoHistorico>()

  return planilha.cabecalhos.map((cabecalho, coluna) => {
    const campo = palpite(cabecalho, tipo, usados)
    if (campo) usados.add(campo)
    return { coluna, campo, como: 'sozinho' }
  })
}

/** Escolher um campo numa coluna tira o mesmo campo da outra. */
export function ligarColunaDoHistorico(
  colunas: readonly ColunaDoHistorico[],
  coluna: number,
  campo: CampoDoHistorico | null,
): ColunaDoHistorico[] {
  return colunas.map((item) => {
    if (item.coluna === coluna) return { ...item, campo, como: 'pessoa' }
    if (campo && item.campo === campo) return { ...item, campo: null, como: 'pessoa' }
    return item
  })
}

export function colunaDoCampo(colunas: readonly ColunaDoHistorico[], campo: CampoDoHistorico) {
  return colunas.find((item) => item.campo === campo)?.coluna
}

export type FaltaNaPlanilha = 'animal' | CampoDoHistorico

/**
 * O que falta ligar para a planilha servir: um jeito de achar o animal (o código, o microchip ou o
 * nome com o responsável), o campo principal do tipo e, fora da alergia, a data.
 */
export function faltasDaPlanilha(
  tipo: TipoDeHistorico,
  colunas: readonly ColunaDoHistorico[],
): FaltaNaPlanilha[] {
  const tem = (campo: CampoDoHistorico) => colunaDoCampo(colunas, campo) !== undefined
  const faltas: FaltaNaPlanilha[] = []

  const achaOAnimal =
    tem('codigoAnimal') || tem('microchip') || (tem('animal') && tem('responsavel'))
  if (!achaOAnimal) faltas.push('animal')
  if (!tem(CAMPO_PRINCIPAL[tipo])) faltas.push(CAMPO_PRINCIPAL[tipo])
  if (tipo !== 'ALERGIA' && !tem('data')) faltas.push('data')

  return faltas
}

/** Todas as linhas da planilha, as em branco também, cada célula ligada como está. */
export function linhasDoHistorico(
  tipo: TipoDeHistorico,
  planilha: PlanilhaLida,
  colunas: readonly ColunaDoHistorico[],
): LinhaDeHistoricoEnviada[] {
  return planilha.linhas.map((celulas, indice) => {
    const campos: CamposDoHistorico = {}
    for (const { coluna, campo } of colunas) {
      if (!campo) continue
      const valor = celulas[coluna] ?? ''
      if (valor !== '') campos[campo] = valor
    }
    return { tipo, numeroLinha: linhaNaPlanilha(planilha, indice), campos }
  })
}

/**
 * A linha em poucas palavras, para a lista do resultado (o servidor devolve só tipo e número): o
 * animal (nome, código ou microchip), o dado principal e a data, como vieram da planilha.
 */
export function resumoDaLinha(linha: LinhaDeHistoricoEnviada): string {
  const { campos } = linha
  const animal = campos.animal ?? campos.codigoAnimal ?? campos.microchip
  const principal = campos[CAMPO_PRINCIPAL[linha.tipo]]
  const curto = principal && principal.length > 60 ? `${principal.slice(0, 59)}…` : principal
  return [animal, curto, campos.data]
    .map((parte) => parte?.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' · ')
}

const codificador = new TextEncoder()

/** O tamanho da linha no corpo JSON, com a vírgula que a separa da próxima. */
export function bytesDaLinha(linha: LinhaDeHistoricoEnviada): number {
  return codificador.encode(JSON.stringify(linha)).length + 1
}

/**
 * Lotes de até `maxLinhas` linhas e `maxBytes` bytes de corpo: a consulta longa (8.000 caracteres,
 * com acento) manda menos linhas por chamada. Uma linha sozinha nunca passa do teto (a API corta o
 * texto em 8.000), mas, se passar, vai sozinha.
 */
export function emLotesDoHistorico(
  linhas: readonly LinhaDeHistoricoEnviada[],
  maxLinhas = LINHAS_POR_CHAMADA,
  maxBytes = BYTES_POR_CHAMADA,
): LinhaDeHistoricoEnviada[][] {
  const lotes: LinhaDeHistoricoEnviada[][] = []
  let atual: LinhaDeHistoricoEnviada[] = []
  let bytes = 0

  for (const linha of linhas) {
    const tamanho = bytesDaLinha(linha)
    if (atual.length && (atual.length >= maxLinhas || bytes + tamanho > maxBytes)) {
      lotes.push(atual)
      atual = []
      bytes = 0
    }
    atual.push(linha)
    bytes += tamanho
  }
  if (atual.length) lotes.push(atual)

  return lotes
}

/** As planilhas escolhidas, na ordem dos tipos. */
export type PlanilhasDoHistorico = Partial<Record<TipoDeHistorico, PlanilhaLida>>

/**
 * A ordem das datas pelas colunas de data de todas as planilhas juntas: um `04/23/2019` diz que é
 * americana (o mesmo critério do migrador do cadastro).
 */
export function ordemDasDatasDoHistorico(
  planilhas: PlanilhasDoHistorico,
  colunas: Partial<Record<TipoDeHistorico, readonly ColunaDoHistorico[]>>,
): OrdemDasDatas {
  const valores: string[] = []
  for (const tipo of TIPOS_DE_PLANILHA) {
    const planilha = planilhas[tipo]
    const coluna = colunaDoCampo(colunas[tipo] ?? [], 'data')
    if (!planilha || coluna === undefined) continue
    for (const celulas of planilha.linhas) valores.push(celulas[coluna] ?? '')
  }
  return ordemDasDatas(valores) === 'mdy' ? 'MDY' : 'DMY'
}

/** SimplesVet ou Vetus quando todas as planilhas reconhecidas dizem o mesmo; senão, planilha. */
export function origemDoHistorico(planilhas: PlanilhasDoHistorico): OrigemDoHistorico {
  const origens = new Set<OrigemDoHistorico>()
  for (const tipo of TIPOS_DE_PLANILHA) {
    const planilha = planilhas[tipo]
    if (!planilha) continue
    const origem = reconhecerOrigem(planilha.cabecalhos)
    origens.add(
      origem?.id === 'simplesvet' ? 'SIMPLESVET' : origem?.id === 'vetus' ? 'VETUS' : 'PLANILHA',
    )
  }
  return origens.size === 1 ? [...origens][0]! : 'PLANILHA'
}

/** "vacinas.xlsx + pesos.csv": o nome do conjunto, como a clínica escolheu os arquivos. */
export function nomeDoConjunto(planilhas: PlanilhasDoHistorico): string {
  const nomes = TIPOS_DE_PLANILHA.flatMap((tipo) => {
    const planilha = planilhas[tipo]
    return planilha ? [planilha.arquivo] : []
  })
  const nome = nomes.join(' + ')
  return nome.length > 200 ? `${nome.slice(0, 197)}...` : nome
}

/**
 * O sha256 do conjunto: o de cada planilha, com o tipo, na ordem dos tipos. O mesmo conjunto dá o
 * mesmo hash (a API avisa `jaImportadoEm`); trocar uma planilha muda o hash.
 */
export async function hashDoConjunto(
  hashes: Partial<Record<TipoDeHistorico, string>>,
): Promise<string> {
  const partes = TIPOS_DE_PLANILHA.flatMap((tipo) =>
    hashes[tipo] ? [`${tipo}:${hashes[tipo]}`] : [],
  )
  return hashDeBytes(codificador.encode(partes.join('\n')))
}

/** sha256 em hexadecimal minúsculo. */
export async function hashDeBytes(bytes: BufferSource): Promise<string> {
  const resumo = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(resumo)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}
