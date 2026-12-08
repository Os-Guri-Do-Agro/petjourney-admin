/**
 * As regras do guia "Preparar o hotel" (pedido do Luís, 08/12/2026: "um tutorial guiado rápido
 * ajudando ele a configurar o hotel assim que ele acessa pela primeira vez ou recebe"), sem tela:
 * o que já está feito, o nome das acomodações criadas de uma vez e o que se sugere exigir.
 *
 * Tudo sai da leitura da casa (`GET /catalogos`): o guia não guarda passo nenhum. Feito é o que a
 * casa já tem, venha do guia ou das telas de A casa.
 */
import type {
  AcomodacaoDaCasa,
  CasaDoHotel,
  EspecieDaCasa,
  IconeDaCasa,
  KindDeExigencia,
  NovaExigencia,
} from '@/service/parceiro/hotel-casa-service'
import { KINDS_DE_EXIGENCIA, NOME_MAX } from '@/service/parceiro/hotel-casa-service'

export type IdDoPasso = 'regras' | 'preco' | 'acomodacoes' | 'exigencias'

/** A ordem segue a dependência: a acomodação pede uma tabela de preço. */
export const PASSOS_DO_GUIA: readonly IdDoPasso[] = ['regras', 'preco', 'acomodacoes', 'exigencias']

/** Quantas acomodações o guia cria de uma vez (as ações da casa são 200 por hora). */
export const QUANTIDADE_MAX = 30

/** O nome-base deixa lugar para " 30" dentro do limite de nome da API. */
export const NOME_BASE_MAX = NOME_MAX - 3

/** Ativa e com hóspede possível: a casa recebe reserva a partir da primeira. */
function ativas(casa: CasaDoHotel): AcomodacaoDaCasa[] {
  return casa.acomodacoes.filter((acomodacao) => acomodacao.ativa)
}

/**
 * O hotel recebe hóspede quando tem uma acomodação ativa. Ela já exige corredor, tipo e tabela de
 * preço; a política e as exigências têm o padrão do sistema e podem ficar para depois.
 */
export function hotelPronto(casa: CasaDoHotel): boolean {
  return ativas(casa).length > 0
}

/**
 * O que cada passo já tem. As exigências contam como feitas também quando a casa escolheu não
 * exigir nada agora: nenhuma exigência é um estado legítimo, e o guia não deve insistir nele.
 */
export function passosFeitos(
  casa: CasaDoHotel,
  semExigenciasPorEscolha = false,
): Record<IdDoPasso, boolean> {
  return {
    regras: !casa.politica.padrao,
    preco: (casa.tarifas?.length ?? 0) > 0,
    acomodacoes: hotelPronto(casa),
    exigencias: casa.exigencias.length > 0 || semExigenciasPorEscolha,
  }
}

export function primeiroPorFazer(feitos: Record<IdDoPasso, boolean>): IdDoPasso | null {
  return PASSOS_DO_GUIA.find((passo) => !feitos[passo]) ?? null
}

export function quantosFeitos(feitos: Record<IdDoPasso, boolean>): number {
  return PASSOS_DO_GUIA.filter((passo) => feitos[passo]).length
}

/**
 * O nome como a API compara (guia e7, seção 3): sem caixa, sem acento e sem espaço nas pontas ou
 * repetido. "Suíte", "suite " e "SUITE" são o mesmo nome.
 */
export function nomeComparavel(nome: string): string {
  return nome
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('pt-BR')
}

/** O nome como a pessoa escreveu, sem espaço sobrando. */
export function nomeLimpo(nome: string): string {
  return nome.trim().replace(/\s+/g, ' ')
}

/** O item da lista com o mesmo nome (pela regra da API), para usar em vez de criar outro. */
export function comOMesmoNome<T extends { nome: string }>(lista: readonly T[], nome: string) {
  const procurado = nomeComparavel(nome)

  return lista.find((item) => nomeComparavel(item.nome) === procurado) ?? null
}

/**
 * Os nomes das acomodações novas: "Suíte 1", "Suíte 2"… pulando os que a casa já usa. Um segundo
 * grupo do mesmo tipo continua a numeração ("Suíte 4", "Suíte 5"), em vez de dar nome repetido.
 */
export function nomesDasAcomodacoes(
  base: string,
  quantidade: number,
  usados: readonly string[],
): string[] {
  const limpo = nomeLimpo(base)
  const ocupados = new Set(usados.map(nomeComparavel))
  const nomes: string[] = []

  for (let numero = 1; nomes.length < quantidade && numero <= 1000; numero++) {
    const nome = `${limpo} ${numero}`

    if (!ocupados.has(nomeComparavel(nome))) {
      nomes.push(nome)
    }
  }

  return nomes
}

/** O desenho do corredor e do tipo pelas espécies: uma só ganha o dela; misturadas, a casa. */
export function desenhoPelasEspecies(especies: readonly EspecieDaCasa[]): IconeDaCasa {
  if (especies.length !== 1) return 'CASA'

  const desenhos: Partial<Record<EspecieDaCasa, IconeDaCasa>> = {
    CACHORRO: 'CAO',
    GATO: 'GATO',
    AVE: 'PASSARO',
    COELHO: 'COELHO',
  }

  return desenhos[especies[0]!] ?? 'CASA'
}

/**
 * As espécies de cada vacina. A polivalente e a antirrábica existem para cão e gato; a da tosse dos
 * canis e a da giárdia, só para cão. O resto (vermífugo, antipulgas, exame, termo) vale para
 * todas, que na API é a lista vazia (o contrário da acomodação, guia e7 seção 10).
 */
export const ESPECIES_DA_EXIGENCIA: Partial<Record<KindDeExigencia, EspecieDaCasa[]>> = {
  VACINA_POLIVALENTE: ['CACHORRO', 'GATO'],
  VACINA_ANTIRRABICA: ['CACHORRO', 'GATO'],
  VACINA_TOSSE_CANIS: ['CACHORRO'],
  VACINA_GIARDIA: ['CACHORRO'],
}

/** As que vêm marcadas: as mais pedidas na entrada de um hotel. A pessoa desmarca o que não pede. */
export const EXIGENCIAS_SUGERIDAS: readonly KindDeExigencia[] = [
  'VACINA_POLIVALENTE',
  'VACINA_ANTIRRABICA',
  'VERMIFUGO',
]

/** As espécies que a casa recebe hoje, somadas das acomodações ativas. */
export function especiesDaCasa(casa: CasaDoHotel): Set<EspecieDaCasa> {
  return new Set(ativas(casa).flatMap((acomodacao) => acomodacao.especiesAceitas))
}

/**
 * As exigências que fazem sentido para a casa: a vacina de cão some de um gatil. Sem acomodação
 * ainda, todas aparecem.
 */
export function exigenciasParaACasa(casa: CasaDoHotel): KindDeExigencia[] {
  const recebe = especiesDaCasa(casa)

  if (recebe.size === 0) return [...KINDS_DE_EXIGENCIA]

  return KINDS_DE_EXIGENCIA.filter((kind) => {
    const daVacina = ESPECIES_DA_EXIGENCIA[kind]

    return !daVacina || daVacina.some((especie) => recebe.has(especie))
  })
}

/**
 * O corpo de uma exigência criada pelo guia: o padrão da gaveta de A casa (vale 12 meses), menos o
 * termo de responsabilidade, que nasce sem vencer (guia e7, seção 10).
 */
export function exigenciaDoGuia(kind: KindDeExigencia, bloqueia: boolean): NovaExigencia {
  return {
    kind,
    bloqueia,
    especies: ESPECIES_DA_EXIGENCIA[kind] ?? [],
    validadeMeses: kind === 'TERMO_RESPONSABILIDADE' ? null : 12,
  }
}
