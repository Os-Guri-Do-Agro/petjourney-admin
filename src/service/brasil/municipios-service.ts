/**
 * Os municípios de uma UF com o código do IBGE (7 dígitos), pelo serviço de localidades do próprio
 * IBGE: público, gratuito e sem chave. Só ajuda a preencher o formulário (a nota fiscal pede o
 * código do município); quem grava é a rota do portal. A lista de cada UF fica guardada na sessão.
 */

const LOCALIDADES = 'https://servicodados.ibge.gov.br/api/v1/localidades'

export const UFS = [
  'AC',
  'AL',
  'AM',
  'AP',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MG',
  'MS',
  'MT',
  'PA',
  'PB',
  'PE',
  'PI',
  'PR',
  'RJ',
  'RN',
  'RO',
  'RR',
  'RS',
  'SC',
  'SE',
  'SP',
  'TO',
] as const

export type Municipio = { codigo: string; nome: string; uf: string }

type RespostaDoIbge = { id: number | string; nome: string }[]

const guardadas = new Map<string, Promise<Municipio[]>>()

/** Por nome. Falha de rede lança, para a tela oferecer escrever o código à mão. */
export function listarMunicipios(uf: string): Promise<Municipio[]> {
  const sigla = uf.toUpperCase()
  const guardada = guardadas.get(sigla)
  if (guardada) return guardada

  const pedido = fetch(
    `${LOCALIDADES}/estados/${encodeURIComponent(sigla)}/municipios?orderBy=nome`,
  )
    .then(async (resposta) => {
      if (!resposta.ok) throw new Error(`IBGE respondeu ${resposta.status}`)
      const lista = (await resposta.json()) as RespostaDoIbge
      return lista.map((m) => ({ codigo: String(m.id), nome: m.nome, uf: sigla }))
    })
    .catch((err: unknown) => {
      guardadas.delete(sigla)
      throw err
    })
  guardadas.set(sigla, pedido)
  return pedido
}

/** Sem acento e em minúsculas, para a busca achar "sao paulo" em "São Paulo". */
export function semAcento(texto: string) {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}
