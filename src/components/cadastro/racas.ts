import type { Especie } from '@/service/parceiro/pacientes-service'

/**
 * As raças sugeridas no campo "Raça" do cadastro (pedido de 20/12/2026: "mostrar opções de raça ao
 * começar a digitar"). A API não tem lista de raças e o campo continua livre: a lista só poupa a
 * digitação e padroniza a grafia. Nomes como se escrevem no Brasil, as mais comuns primeiro.
 *
 * `tambem` são outros jeitos de procurar a mesma raça (quem digita "vira" acha o SRD).
 */
export interface Raca {
  nome: string
  tambem?: readonly string[]
}

const SRD: Raca = { nome: 'SRD (sem raça definida)', tambem: ['vira-lata', 'mestiço', 'srd'] }

const CACHORRO: readonly Raca[] = [
  SRD,
  { nome: 'Shih Tzu' },
  { nome: 'Poodle' },
  { nome: 'Yorkshire Terrier', tambem: ['yorkie'] },
  { nome: 'Lhasa Apso' },
  { nome: 'Spitz Alemão (Lulu da Pomerânia)', tambem: ['pomerânia', 'lulu'] },
  { nome: 'Pinscher' },
  { nome: 'Maltês' },
  { nome: 'Dachshund (Salsicha)', tambem: ['salsicha', 'teckel'] },
  { nome: 'Buldogue Francês', tambem: ['bulldog francês', 'frenchie'] },
  { nome: 'Buldogue Inglês', tambem: ['bulldog inglês'] },
  { nome: 'Pug' },
  { nome: 'Labrador Retriever', tambem: ['labrador'] },
  { nome: 'Golden Retriever', tambem: ['golden'] },
  { nome: 'Border Collie' },
  { nome: 'Beagle' },
  { nome: 'Chihuahua' },
  { nome: 'Schnauzer' },
  { nome: 'Cocker Spaniel' },
  { nome: 'Cavalier King Charles Spaniel', tambem: ['cavalier'] },
  { nome: 'Pastor Alemão', tambem: ['capa preta'] },
  { nome: 'Pastor Belga Malinois', tambem: ['malinois'] },
  { nome: 'Pastor Australiano' },
  { nome: 'Husky Siberiano', tambem: ['husky'] },
  { nome: 'Rottweiler' },
  { nome: 'Pit Bull', tambem: ['american pit bull terrier', 'pitbull'] },
  { nome: 'American Bully', tambem: ['bully'] },
  { nome: 'Staffordshire Bull Terrier', tambem: ['staffbull'] },
  { nome: 'Boxer' },
  { nome: 'Dobermann', tambem: ['doberman'] },
  { nome: 'Chow Chow' },
  { nome: 'Akita' },
  { nome: 'Shiba Inu', tambem: ['shiba'] },
  { nome: 'Bichon Frisé' },
  { nome: 'Pequinês' },
  { nome: 'Jack Russell Terrier' },
  { nome: 'West Highland White Terrier', tambem: ['westie'] },
  { nome: 'Fox Paulistinha', tambem: ['terrier brasileiro'] },
  { nome: 'Basset Hound' },
  { nome: 'Bull Terrier' },
  { nome: 'Dálmata' },
  { nome: 'Weimaraner' },
  { nome: 'Pointer' },
  { nome: 'Setter Irlandês' },
  { nome: 'Fila Brasileiro', tambem: ['fila'] },
  { nome: 'Dogo Argentino' },
  { nome: 'Dogue Alemão', tambem: ['dog alemão'] },
  { nome: 'Cane Corso' },
  { nome: 'Mastiff' },
  { nome: 'São Bernardo' },
  { nome: 'Bernese', tambem: ['boiadeiro bernês'] },
  { nome: 'Samoieda' },
  { nome: 'Galgo', tambem: ['greyhound', 'whippet'] },
  { nome: 'Sharpei', tambem: ['shar pei'] },
  { nome: 'Papillon' },
  { nome: 'Corgi', tambem: ['welsh corgi'] },
  { nome: 'Pastor de Shetland', tambem: ['sheltie'] },
  { nome: 'Collie' },
  { nome: 'Old English Sheepdog', tambem: ['bobtail'] },
  { nome: 'Terra Nova' },
  { nome: 'Boston Terrier' },
  { nome: 'Scottish Terrier' },
  { nome: 'Airedale Terrier' },
]

const GATO: readonly Raca[] = [
  SRD,
  { nome: 'Persa' },
  { nome: 'Siamês' },
  { nome: 'Maine Coon' },
  { nome: 'Angorá', tambem: ['angorá turco'] },
  { nome: 'Ragdoll' },
  { nome: 'Sphynx', tambem: ['sem pelo'] },
  { nome: 'British Shorthair', tambem: ['britânico de pelo curto'] },
  { nome: 'Bengal', tambem: ['bengali'] },
  { nome: 'Exótico', tambem: ['exotic shorthair'] },
  { nome: 'Himalaio' },
  { nome: 'Sagrado da Birmânia', tambem: ['birmanês'] },
  { nome: 'Scottish Fold' },
  { nome: 'Azul Russo', tambem: ['russian blue'] },
  { nome: 'Abissínio' },
  { nome: 'Norueguês da Floresta' },
  { nome: 'Siberiano' },
  { nome: 'Savannah' },
  { nome: 'Devon Rex' },
  { nome: 'Cornish Rex' },
  { nome: 'Chartreux' },
  { nome: 'Oriental' },
  { nome: 'Burmês' },
  { nome: 'Munchkin' },
  { nome: 'Pelo Curto Brasileiro', tambem: ['brazilian shorthair'] },
]

const COELHO: readonly Raca[] = [
  SRD,
  { nome: 'Mini Lop' },
  { nome: 'Holland Lop' },
  { nome: 'Fuzzy Lop' },
  { nome: 'Mini Rex' },
  { nome: 'Rex' },
  { nome: 'Lionhead', tambem: ['cabeça de leão'] },
  { nome: 'Angorá' },
  { nome: 'Netherland Dwarf', tambem: ['anão holandês'] },
  { nome: 'Nova Zelândia' },
  { nome: 'Gigante de Flandres' },
  { nome: 'Hotot' },
]

const ROEDOR: readonly Raca[] = [
  { nome: 'Hamster Sírio' },
  { nome: 'Hamster Anão Russo' },
  { nome: 'Hamster Chinês' },
  { nome: 'Porquinho-da-índia', tambem: ['cobaia', 'cavia'] },
  { nome: 'Porquinho-da-índia Peruano' },
  { nome: 'Porquinho-da-índia Abissínio' },
  { nome: 'Chinchila' },
  { nome: 'Gerbil', tambem: ['esquilo da mongólia'] },
  { nome: 'Twister', tambem: ['rato twister'] },
  { nome: 'Camundongo' },
  { nome: 'Degu' },
]

const AVE: readonly Raca[] = [
  { nome: 'Calopsita' },
  { nome: 'Periquito-australiano', tambem: ['periquito'] },
  { nome: 'Agapórnis', tambem: ['inseparável'] },
  { nome: 'Canário' },
  { nome: 'Papagaio-verdadeiro', tambem: ['papagaio'] },
  { nome: 'Ring Neck', tambem: ['periquito-de-colar'] },
  { nome: 'Cacatua' },
  { nome: 'Arara' },
  { nome: 'Calafate' },
  { nome: 'Manon' },
  { nome: 'Mandarim' },
  { nome: 'Diamante-de-gould', tambem: ['gould'] },
  { nome: 'Pombo' },
  { nome: 'Galinha' },
]

const REPTIL: readonly Raca[] = [
  { nome: 'Jabuti', tambem: ['jabuti-piranga', 'jabuti-tinga'] },
  { nome: 'Tartaruga Tigre-d’água', tambem: ['tigre d’água', 'tartaruga'] },
  { nome: 'Iguana' },
  { nome: 'Pogona', tambem: ['dragão barbudo'] },
  { nome: 'Gecko Leopardo', tambem: ['leopard gecko'] },
  { nome: 'Corn Snake', tambem: ['cobra do milho'] },
  { nome: 'Jiboia' },
  { nome: 'Teiú' },
]

const POR_ESPECIE: Partial<Record<Especie, readonly Raca[]>> = {
  CACHORRO,
  GATO,
  COELHO,
  ROEDOR,
  AVE,
  REPTIL,
}

/** Sem espécie escolhida, sugere de cães e gatos, que são quase todo o balcão. */
const SEM_ESPECIE: readonly Raca[] = [...CACHORRO, ...GATO.filter((raca) => raca !== SRD)]

export function racasDaEspecie(especie: Especie | null | undefined): readonly Raca[] {
  if (!especie) return SEM_ESPECIE
  return POR_ESPECIE[especie] ?? []
}

/** Sem acento e em minúsculas: "Pequinês" e "pequines" são a mesma procura. */
function normalizar(texto: string) {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
}

/**
 * As raças que respondem ao que foi digitado, em três níveis: o nome que começa com o termo ("ter"
 * acha Terra Nova), depois o outro nome ou a palavra do meio que começa com ele (Yorkshire Terrier),
 * depois o que só o contém. Uma raça entra uma vez só, e a lista tem um teto para não cobrir a gaveta.
 */
export function sugerirRacas(
  termo: string,
  especie: Especie | null | undefined,
  limite = 8,
): string[] {
  const procura = normalizar(termo)
  if (!procura) return []

  const niveis: [string[], string[], string[]] = [[], [], []]

  for (const raca of racasDaEspecie(especie)) {
    const nomes = [raca.nome, ...(raca.tambem ?? [])].map(normalizar)
    const palavras = nomes.flatMap((nome) => nome.split(/[\s()-]+/))
    const nivel = nomes[0]!.startsWith(procura)
      ? 0
      : nomes.some((nome) => nome.startsWith(procura)) ||
          palavras.some((palavra) => palavra.startsWith(procura))
        ? 1
        : nomes.some((nome) => nome.includes(procura))
          ? 2
          : null

    if (nivel !== null && !niveis.some((lista) => lista.includes(raca.nome))) {
      niveis[nivel].push(raca.nome)
    }
  }

  return niveis.flat().slice(0, limite)
}
