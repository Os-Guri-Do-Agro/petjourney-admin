/**
 * O menu que a API devolve (`GET /parceiro/portal/menu`, PJ-1DOHZZ) aplicado ao mapa do portal.
 *
 * O mapa (`espacos.ts`) continua sendo quem sabe o que a pessoa abre: módulo, permissão e as regras do
 * portal por cima (Programas, Carteira, Estabelecimento, o Financeiro em teste). A API diz o que o menu
 * mostra, em que ordem, o que a pessoa escondeu e o que fixou no topo. A regra do guia: **o portal
 * nunca mostra o que a API não lista, e pode esconder mais**. Sem resposta da API (erro, rede, conta
 * antiga), o menu é o de sempre.
 *
 * Cada destino tem uma chave estável (`ChaveDoMenu`): o espaço da API e o id do destino. O espaço da
 * API nem sempre é o do portal: o dinheiro da casa (`clinica.caixa`, `clinica.financeiro`...) mora no
 * espaço Financeiro desde 14/12/2026, e Pacientes mora no Hotel quando a casa não tem a Clínica
 * (lacuna D3). A chave não muda; o lugar dela no portal é o desta tabela.
 */
import type {
  AreaDoPortal,
  ChaveDoMenu,
  DestinoDoMenuDto,
  EspacoInicialDoMenu,
  MenuDoParceiroDto,
  OnboardingNoEuDto,
  PendenciaDto,
} from '@/service/contrato/openapi'

import {
  tomMaisGrave,
  type Destino,
  type Espaco,
  type IdDoEspaco,
  type SecaoDoEspaco,
} from './espacos'

type LugarDaChave = {
  /** Os espaços do portal onde o destino pode morar (Pacientes: na Clínica ou, sem ela, no Hotel). */
  espacos: readonly IdDoEspaco[]
  /** O `id` do destino no espaço (no Portal, a rota da tela). */
  destino: string
}

/**
 * Onde cada chave do catálogo mora no portal. `null`: a chave já existe na API, mas o portal ainda
 * não tem a tela dela. São o plano de acompanhamento crônico e o encaminhamento entre clínicas (cards
 * próprios) e o Banho e tosa (sem tela no portal e fora da produção). O `Record` obriga a tabela a
 * acompanhar o enum do contrato: chave nova no catálogo quebra o `vue-tsc` até ganhar lugar aqui.
 */
export const LUGAR_DA_CHAVE: Record<ChaveDoMenu, LugarDaChave | null> = {
  'clinica.hoje': { espacos: ['clinica'], destino: 'hoje' },
  'clinica.agenda': { espacos: ['clinica'], destino: 'agenda' },
  'clinica.pendencias': { espacos: ['clinica'], destino: 'pendencias' },
  'clinica.caixa': { espacos: ['financeiro'], destino: 'caixa' },
  'clinica.pacientes': { espacos: ['clinica', 'hotel'], destino: 'pacientes' },
  'clinica.prontuarios': { espacos: ['clinica'], destino: 'prontuarios' },
  'clinica.internacao': { espacos: ['clinica'], destino: 'internacao' },
  'clinica.vacinas': { espacos: ['clinica'], destino: 'vacinas' },
  'clinica.financeiro': { espacos: ['financeiro'], destino: 'financeiro' },
  'clinica.repasses': { espacos: ['financeiro'], destino: 'repasses' },
  'clinica.recebiveis': { espacos: ['financeiro'], destino: 'recebiveis' },
  'clinica.notas-fiscais': { espacos: ['financeiro'], destino: 'notas-fiscais' },
  'clinica.relatorios': { espacos: ['clinica'], destino: 'relatorios' },
  'clinica.configuracao': { espacos: ['clinica'], destino: 'configuracao' },
  'clinica.planos': null,
  /* Os modelos de plano viraram aba da Biblioteca clínica (20/12/2026): a chave passou a ser dela. */
  'clinica.planos-modelo': { espacos: ['clinica'], destino: 'biblioteca' },
  'clinica.encaminhamentos': null,
  'clinica.encaminhamentos-recebidos': null,
  'hotel.hoje': { espacos: ['hotel'], destino: 'hoje' },
  'hotel.reservas': { espacos: ['hotel'], destino: 'reservas' },
  'hotel.casa': { espacos: ['hotel'], destino: 'casa' },
  'hotel.relatorios': { espacos: ['hotel'], destino: 'relatorios' },
  'banho.hoje': null,
  'banho.agenda': null,
  'banho.fichas': null,
  'banho.pendencias': null,
  'banho.relatorios': null,
  'banho.configuracao': null,
  'ong.animais': { espacos: ['ong'], destino: 'animais' },
  'ong.entregas': { espacos: ['ong'], destino: 'entregas' },
  'ong.perfil': { espacos: ['ong'], destino: 'perfil' },
  'portal.programas': { espacos: ['portal'], destino: '/parceiro/programas' },
  'portal.acessos': { espacos: ['portal'], destino: '/parceiro/acessos' },
  'portal.divulgacao': { espacos: ['portal'], destino: '/parceiro/divulgacao' },
  'portal.carteira': { espacos: ['portal'], destino: '/parceiro/carteira' },
  'portal.equipe': { espacos: ['portal'], destino: '/parceiro/equipe' },
  'portal.estabelecimento': { espacos: ['portal'], destino: '/parceiro/estabelecimento' },
}

const CHAVE_POR_LUGAR = new Map<string, ChaveDoMenu>(
  (Object.entries(LUGAR_DA_CHAVE) as [ChaveDoMenu, LugarDaChave | null][]).flatMap(
    ([chave, lugar]) =>
      lugar ? lugar.espacos.map((espaco) => [`${espaco}|${lugar.destino}`, chave] as const) : [],
  ),
)

/** A chave do destino que mora neste espaço do portal; `null` para o que não é do catálogo. */
export function chaveDoDestino(espaco: IdDoEspaco, destino: string): ChaveDoMenu | null {
  return CHAVE_POR_LUGAR.get(`${espaco}|${destino}`) ?? null
}

/**
 * A chave de reserva de um destino que juntou abas de mais de uma chave do catálogo, para quem a API
 * não lista a dele. A Biblioteca clínica (20/12/2026) leva a chave de Modelos de plano, que a API só
 * lista para quem gere o catálogo ou escreve prontuário; o bulário, que veio de Prontuários, também
 * abre para quem só lê (a enfermagem). Sem a de Modelos de plano, a Biblioteca segue a de Prontuários:
 * aparece e some com ela, sem fixar e sem linha própria em "Personalizar menu". Quando a API ganhar a
 * chave da Biblioteca, isto sai.
 */
const CHAVE_DE_RESERVA: Readonly<Record<string, ChaveDoMenu>> = {
  'clinica|biblioteca': 'clinica.prontuarios',
}

/** O destino da API que vale para este destino do portal: o da chave dele ou, sem ele, o da reserva. */
function destinoNaApi(
  espaco: IdDoEspaco,
  destino: string,
  daApi: ReadonlyMap<ChaveDoMenu, DestinoDoMenuDto>,
): { chave: ChaveDoMenu; naApi: DestinoDoMenuDto | undefined; reserva: boolean } | null {
  const chave = chaveDoDestino(espaco, destino)

  if (!chave) return null

  const naApi = daApi.get(chave)
  const reserva = CHAVE_DE_RESERVA[`${espaco}|${destino}`]

  if (!naApi && reserva && daApi.has(reserva)) {
    return { chave, naApi: daApi.get(reserva), reserva: true }
  }

  return { chave, naApi, reserva: false }
}

/** Um destino do menu fora do espaço dele (o grupo "Precisa de atenção", os fixados). */
export type DestinoNoMenu = { destino: Destino; espaco: Espaco; chave: ChaveDoMenu }

export type MenuNaTela = {
  /** Escondidos pela pessoa com selo de atenção ou risco aceso: o topo do menu, até zerar. */
  atencao: DestinoNoMenu[]
  /** O topo do menu, na ordem da pessoa (até 8). */
  fixados: DestinoNoMenu[]
  /** Os espaços com o resto: sem os escondidos e sem os fixados, na ordem da pessoa. */
  espacos: Espaco[]
  /** A arrumação veio da API (ou do último menu dela guardado neste navegador). */
  daApi: boolean
}

/** O que a montagem lê do menu: o mesmo no menu da pessoa e no padrão do estabelecimento. */
export type MenuLido = Pick<
  MenuDoParceiroDto,
  'espacos' | 'fixados' | 'ocultos' | 'foraDasAreas' | 'precisaDeAtencao' | 'espacoInicial'
>

/** Os destinos da resposta, na ordem dela (espaço, seção e a ordem da pessoa). */
export function destinosEmOrdem(menu: Pick<MenuLido, 'espacos'>): DestinoDoMenuDto[] {
  return menu.espacos.flatMap((espaco) => espaco.secoes.flatMap((secao) => secao.destinos))
}

/**
 * As chaves que um selo de `GET /pendencias` acende agora: contador acima de zero em tom de atenção
 * ou de risco. O neutro (acessos ativos, convites esperando resposta) não levanta nada.
 */
export function chavesAcesas(pendencias: readonly PendenciaDto[]): Set<ChaveDoMenu> {
  const acesas = new Set<ChaveDoMenu>()

  for (const item of pendencias) {
    if ((item.valor ?? 0) > 0 && (item.tom === 'ATENCAO' || item.tom === 'RISCO')) {
      for (const chave of item.destinosDoMenu ?? []) acesas.add(chave)
    }
  }

  return acesas
}

function somaDosSelos(destinos: Destino[]) {
  const total = destinos.reduce((soma, destino) => soma + (destino.selo ?? 0), 0)

  return total > 0 ? total : undefined
}

/** O espaço com as seções que sobraram: a lista plana, a porta e o selo seguem o que ficou. */
function refazerEspaco(espaco: Espaco, secoes: SecaoDoEspaco[]): Espaco {
  const destinos = secoes.flatMap((secao) => secao.destinos)
  const selo = somaDosSelos(destinos)

  return {
    ...espaco,
    secoes,
    destinos,
    to: destinos[0]?.to ?? espaco.to,
    selo,
    tom: selo
      ? tomMaisGrave(destinos.map((destino) => (destino.selo ? destino.tom : undefined)))
      : undefined,
  }
}

/**
 * As áreas que o dono escolheu no assistente (PJ-YI5IA3, guia `onboarding-do-parceiro.md`), e o nome
 * da seção que junta o que tem dado fora delas. Sem área escolhida, o menu é o de sempre.
 */
export type AreasDoMenu = {
  escolhidas: readonly AreaDoPortal[]
  rotuloDeMaisAreas: string
}

/**
 * O destino listado pela API é de área que o dono não escolheu: a API só o lista porque tem dado
 * (o que não tem vem em `foraDasAreas`). Destino sem área (Portal, Pacientes) nunca é de fora.
 */
function foraDasEscolhidas(destino: DestinoDoMenuDto, escolhidas: ReadonlySet<AreaDoPortal>) {
  return (
    escolhidas.size > 0 &&
    destino.areas.length > 0 &&
    !destino.areas.some((area) => escolhidas.has(area))
  )
}

/** As áreas que o dono escolheu, do `/eu`. Sem o onboarding lido (`indisponivel`), nenhuma. */
export function areasEscolhidas(
  onboarding: Pick<OnboardingNoEuDto, 'areas' | 'indisponivel'> | null | undefined,
): AreaDoPortal[] {
  return onboarding && !onboarding.indisponivel ? [...onboarding.areas] : []
}

/* ------------------------------------------------------- o recorte das áreas que não veio */

/**
 * A resposta veio sem o recorte das áreas (PJ-YI5IA3, 21/12/2026). A API lê "o que tem dado" junto
 * com as pendências, num prazo de 600 ms; com o cache das pendências frio (o primeiro pedido depois
 * do login), o prazo estoura e ela lista tudo, como se toda área tivesse dado: `foraDasAreas` vazio
 * e Prontuários e Internação em "Mais áreas" numa conta sem atendimento nem internação. O mesmo GET,
 * um segundo depois, vem recortado. A resposta não diz qual dos dois casos é (lacuna da API), e o
 * sinal é este: há área escolhida, nada veio em `foraDasAreas` e a lista tem destino só de área de
 * fora. Uma conta com dado em todas as áreas de fora dá o mesmo sinal; para ela, a releitura vem
 * igual e vale.
 */
export function recorteDasAreasFaltou(
  menu: Pick<MenuLido, 'espacos' | 'foraDasAreas'>,
  escolhidas: readonly AreaDoPortal[],
): boolean {
  const naConta = new Set(escolhidas)

  return (
    naConta.size > 0 &&
    menu.foraDasAreas.length === 0 &&
    destinosEmOrdem(menu).some((destino) => foraDasEscolhidas(destino, naConta))
  )
}

/** Os destinos de fora das áreas que o menu lista: a API só os lista porque têm dado. */
export function chavesComDadoForaDasAreas(
  menu: Pick<MenuLido, 'espacos'> | null,
  escolhidas: readonly AreaDoPortal[],
): Set<ChaveDoMenu> {
  const naConta = new Set(escolhidas)

  return new Set(
    menu
      ? destinosEmOrdem(menu)
          .filter((destino) => foraDasEscolhidas(destino, naConta))
          .map((destino) => destino.chave)
      : [],
  )
}

/**
 * O recorte que a API não fez, feito aqui enquanto a releitura não volta: o destino de fora das
 * áreas sai do menu (vai para `foraDasAreas`), menos os que o último menu recortado já mostrava em
 * "Mais áreas" (`comDado`), que ficam onde estavam, sem piscar. Na dúvida o portal esconde: quem
 * escolheu as áreas pediu um menu sem o resto, e o que tem dado volta com a releitura.
 */
export function recortarAsAreas<M extends MenuLido>(
  menu: M,
  escolhidas: readonly AreaDoPortal[],
  comDado: ReadonlySet<ChaveDoMenu>,
): M {
  const naConta = new Set(escolhidas)
  const saem = new Set(
    destinosEmOrdem(menu)
      .filter((destino) => foraDasEscolhidas(destino, naConta) && !comDado.has(destino.chave))
      .map((destino) => destino.chave),
  )

  if (!saem.size) return menu

  const espacos = menu.espacos
    .map((espaco) => ({
      ...espaco,
      secoes: espaco.secoes
        .map((secao) => ({
          ...secao,
          destinos: secao.destinos.filter((destino) => !saem.has(destino.chave)),
        }))
        .filter((secao) => secao.destinos.length > 0),
    }))
    .filter((espaco) => espaco.secoes.length > 0)
  const ficam = (chave: ChaveDoMenu) => !saem.has(chave)

  return {
    ...menu,
    espacos,
    fixados: menu.fixados.filter(ficam),
    ocultos: menu.ocultos.filter(ficam),
    precisaDeAtencao: menu.precisaDeAtencao.filter(ficam),
    foraDasAreas: [...menu.foraDasAreas, ...saem],
  }
}

/**
 * O menu da tela: o mapa do portal recortado e arrumado pela resposta da API.
 *
 * `acesas` são as chaves que os selos de agora acendem (`chavesAcesas`, do polling de pendências);
 * `null` enquanto as pendências não chegaram, e aí vale o `precisaDeAtencao` que veio no GET.
 *
 * Com áreas escolhidas (PJ-YI5IA3), o que a API lista fora delas (tem dado, e o que tem dado nunca
 * some) vai para a seção "Mais áreas", a última do espaço; o espaço que só tem dela vai para o fim
 * do menu. Fixados e escondidos seguem a escolha da pessoa. Sem a resposta da API, nada muda: a
 * área nunca esconde nada sozinha.
 */
export function montarMenuNaTela(
  espacos: Espaco[],
  menu: MenuLido | null,
  acesas: ReadonlySet<ChaveDoMenu> | null,
  areas: AreasDoMenu | null = null,
): MenuNaTela {
  if (!menu) {
    return { atencao: [], fixados: [], espacos, daApi: false }
  }

  const escolhidas = new Set(areas?.escolhidas ?? [])

  const daApi = new Map<ChaveDoMenu, DestinoDoMenuDto>()
  const posicao = new Map<ChaveDoMenu, number>()

  for (const destino of destinosEmOrdem(menu)) {
    posicao.set(destino.chave, posicao.size)
    daApi.set(destino.chave, destino)
  }

  const fixadas = new Set(menu.fixados)
  const pedemAtencao = acesas ?? new Set(menu.precisaDeAtencao)
  const atencao: DestinoNoMenu[] = []
  const fixadosAchados = new Map<ChaveDoMenu, DestinoNoMenu>()
  const ordemDe = (destino: Destino, espaco: Espaco) => {
    const chave = chaveDoDestino(espaco.id, destino.id)

    return chave ? (posicao.get(chave) ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER
  }

  const espacosDoMenu = espacos.flatMap((espaco) => {
    const deFora: Destino[] = []
    const secoes = espaco.secoes.flatMap((secao) => {
      const ficam = secao.destinos.filter((destino) => {
        const lido = destinoNaApi(espaco.id, destino.id, daApi)

        /* Fora do catálogo (o protótipo da Saúde pública): fica como está. */
        if (!lido) return true

        const { chave, naApi, reserva } = lido

        /* A API não lista: fora das áreas do dono e sem dado, ou um recorte que o portal não fez. */
        if (!naApi) return false

        /* Pela chave de reserva, o destino some junto com ela; fixar é da chave do outro destino. */
        if (reserva && naApi.oculto) return false

        if (!reserva && (naApi.fixado || fixadas.has(chave))) {
          fixadosAchados.set(chave, { destino, espaco, chave })
          return false
        }

        if (naApi.oculto) {
          if (pedemAtencao.has(chave)) atencao.push({ destino, espaco, chave })
          return false
        }

        if (foraDasEscolhidas(naApi, escolhidas)) {
          deFora.push(destino)
          return false
        }

        return true
      })

      /* A ordem da pessoa dentro da seção; o que não tem posição fica no fim, na ordem de antes. */
      const ordenados = ficam
        .map((destino, indice) => ({ destino, indice, ordem: ordemDe(destino, espaco) }))
        .sort((a, b) => a.ordem - b.ordem || a.indice - b.indice)
        .map(({ destino }) => destino)

      return ordenados.length ? [{ ...secao, destinos: ordenados }] : []
    })

    if (deFora.length && areas) {
      const emOrdem = [...deFora].sort((a, b) => ordemDe(a, espaco) - ordemDe(b, espaco))

      secoes.push({ id: 'maisAreas', rotulo: areas.rotuloDeMaisAreas, destinos: emOrdem })
    }

    return secoes.length ? [refazerEspaco(espaco, secoes)] : []
  })

  /* O espaço que ficou só com "Mais áreas" (o Hotel de quem escolheu só a agenda) desce para o fim. */
  const soDeFora = (espaco: Espaco) => espaco.secoes.every((secao) => secao.id === 'maisAreas')
  const espacosEmOrdem = [
    ...espacosDoMenu.filter((espaco) => !soDeFora(espaco)),
    ...espacosDoMenu.filter(soDeFora),
  ]

  const fixados = menu.fixados.flatMap((chave) => fixadosAchados.get(chave) ?? [])

  for (const [chave, achado] of fixadosAchados) {
    if (!menu.fixados.includes(chave)) fixados.push(achado)
  }

  atencao.sort((a, b) => (posicao.get(a.chave) ?? 0) - (posicao.get(b.chave) ?? 0))

  return { atencao, fixados, espacos: espacosEmOrdem, daApi: true }
}

/* ------------------------------------------------------------------- a tela de personalizar */

/** Uma linha da tela "Personalizar menu". */
export type LinhaDoMenu = {
  chave: ChaveDoMenu
  destino: Destino
  oculto: boolean
  fixado: boolean
  /** Fora das áreas que o dono escolheu e sem dado: aparece apagada, sem ação. */
  foraDasAreas: boolean
}

export type SecaoParaPersonalizar = {
  /** `clinica-dia`: único na tela. */
  id: string
  espaco: Espaco
  secao: SecaoDoEspaco
  linhas: LinhaDoMenu[]
}

/**
 * O que a pessoa arruma: escondidas, fixadas (na ordem) e a ordem de todas as chaves. As listas
 * levam também as chaves que esta tela não mostra (as que o portal ainda não tem), para o que a API
 * guardou delas ficar como estava.
 */
export type Rascunho = {
  ocultos: ChaveDoMenu[]
  fixados: ChaveDoMenu[]
  ordem: ChaveDoMenu[]
  espacoInicial: EspacoInicialDoMenu | null
}

export const MAXIMO_DE_FIXADOS = 8

export function rascunhoDe(menu: MenuLido): Rascunho {
  return {
    ocultos: [...menu.ocultos],
    fixados: [...menu.fixados],
    ordem: destinosEmOrdem(menu).map((destino) => destino.chave),
    espacoInicial: menu.espacoInicial,
  }
}

/**
 * As seções da tela de personalizar, no desenho do portal: cada espaço e cada seção dele, com os
 * destinos que o menu pode mostrar (os que a API lista e o portal abre) na ordem do rascunho. Os de
 * fora das áreas vêm no fim, apagados. Seção sem linha some.
 */
export function secoesParaPersonalizar(
  espacos: Espaco[],
  menu: MenuLido,
  rascunho: Rascunho,
): SecaoParaPersonalizar[] {
  const listadas = new Set(destinosEmOrdem(menu).map((destino) => destino.chave))
  const fora = new Set(menu.foraDasAreas)
  const posicao = new Map(rascunho.ordem.map((chave, indice) => [chave, indice]))
  const ocultas = new Set(rascunho.ocultos)
  const fixadas = new Set(rascunho.fixados)

  return espacos.flatMap((espaco) =>
    espaco.secoes.flatMap((secao) => {
      const linhas = secao.destinos.flatMap((destino, indice) => {
        const chave = chaveDoDestino(espaco.id, destino.id)

        if (!chave || (!listadas.has(chave) && !fora.has(chave))) return []

        return [
          {
            linha: {
              chave,
              destino,
              oculto: ocultas.has(chave) && !fixadas.has(chave),
              fixado: fixadas.has(chave),
              foraDasAreas: !listadas.has(chave),
            } satisfies LinhaDoMenu,
            ordem:
              fora.has(chave) && !listadas.has(chave) ? Infinity : (posicao.get(chave) ?? Infinity),
            indice,
          },
        ]
      })

      const ordenadas = linhas
        .sort((a, b) => a.ordem - b.ordem || a.indice - b.indice)
        .map(({ linha }) => linha)

      return ordenadas.length
        ? [{ id: `${espaco.id}-${secao.id}`, espaco, secao, linhas: ordenadas }]
        : []
    }),
  )
}

/** Esconder tira do topo (fixado e escondido não convivem); mostrar de novo só tira dos escondidos. */
export function alternarOculto(rascunho: Rascunho, chave: ChaveDoMenu): Rascunho {
  const oculto = rascunho.ocultos.includes(chave)

  return {
    ...rascunho,
    ocultos: oculto
      ? rascunho.ocultos.filter((item) => item !== chave)
      : [...rascunho.ocultos, chave],
    fixados: oculto ? rascunho.fixados : rascunho.fixados.filter((item) => item !== chave),
  }
}

/** Fixar põe no fim do topo e tira dos escondidos (a regra da API); acima de 8, não muda nada. */
export function alternarFixado(rascunho: Rascunho, chave: ChaveDoMenu): Rascunho {
  if (rascunho.fixados.includes(chave)) {
    return { ...rascunho, fixados: rascunho.fixados.filter((item) => item !== chave) }
  }

  if (rascunho.fixados.length >= MAXIMO_DE_FIXADOS) {
    return rascunho
  }

  return {
    ...rascunho,
    fixados: [...rascunho.fixados, chave],
    ocultos: rascunho.ocultos.filter((item) => item !== chave),
  }
}

/**
 * A ordem nova de uma seção da tela. As chaves dela trocam de lugar entre si, nas mesmas posições da
 * lista inteira: as outras seções (e as chaves que a tela não mostra) não se mexem.
 */
export function reordenarSecao(rascunho: Rascunho, novaOrdem: readonly ChaveDoMenu[]): Rascunho {
  const naSecao = new Set(novaOrdem)
  const ordem = [...rascunho.ordem]
  const faltam = novaOrdem.filter((chave) => !ordem.includes(chave))

  ordem.push(...faltam)

  const posicoes = ordem.flatMap((chave, indice) => (naSecao.has(chave) ? [indice] : []))

  posicoes.forEach((posicao, indice) => {
    ordem[posicao] = novaOrdem[indice]!
  })

  return { ...rascunho, ordem }
}

/** Os fixados na ordem nova (arrastar dentro do grupo do topo). */
export function reordenarFixados(rascunho: Rascunho, novaOrdem: readonly ChaveDoMenu[]): Rascunho {
  return { ...rascunho, fixados: novaOrdem.filter((chave) => rascunho.fixados.includes(chave)) }
}

/**
 * O menu como a API vai devolver depois de salvar, montado já no navegador: a barra muda na hora,
 * enquanto o PUT vai e volta. A resposta da API substitui isto quando chega.
 */
export function aplicarRascunho<M extends MenuLido>(menu: M, rascunho: Rascunho): M {
  const posicao = new Map(rascunho.ordem.map((chave, indice) => [chave, indice]))
  const fixadas = new Set(rascunho.fixados)
  const ocultas = new Set(rascunho.ocultos.filter((chave) => !fixadas.has(chave)))
  const pediam = new Set(menu.precisaDeAtencao)

  const espacos = menu.espacos.map((espaco) => ({
    ...espaco,
    secoes: espaco.secoes.map((secao) => ({
      ...secao,
      destinos: secao.destinos
        .map((destino, indice) => ({ destino, indice }))
        .sort(
          (a, b) =>
            (posicao.get(a.destino.chave) ?? Number.MAX_SAFE_INTEGER) -
              (posicao.get(b.destino.chave) ?? Number.MAX_SAFE_INTEGER) || a.indice - b.indice,
        )
        .map(({ destino }) => ({
          ...destino,
          fixado: fixadas.has(destino.chave),
          oculto: ocultas.has(destino.chave),
          precisaDeAtencao: ocultas.has(destino.chave) && pediam.has(destino.chave),
        })),
    })),
  }))

  const listadas = destinosEmOrdem({ espacos }).map((destino) => destino.chave)

  return {
    ...menu,
    espacos,
    fixados: rascunho.fixados.filter((chave) => listadas.includes(chave)),
    ocultos: listadas.filter((chave) => ocultas.has(chave)),
    precisaDeAtencao: listadas.filter((chave) => ocultas.has(chave) && pediam.has(chave)),
    espacoInicial: rascunho.espacoInicial,
  }
}

/** Os espaços que a pessoa pode escolher para abrir o portal: os do catálogo que o portal tem. */
export const ESPACOS_DE_ABERTURA = [
  'clinica',
  'hotel',
  'ong',
  'portal',
] as const satisfies readonly (IdDoEspaco | EspacoInicialDoMenu)[]

/**
 * Onde o portal abre: o primeiro destino do espaço escolhido no menu da pessoa (o que ela vê no
 * alto dele). Sem escolha, com o Início, ou com um espaço que o menu não mostra, o Início.
 */
export function caminhoDeAbertura(
  menu: MenuNaTela,
  espacoInicial: EspacoInicialDoMenu | null | undefined,
): string {
  if (!espacoInicial || espacoInicial === 'inicio') return '/inicio'

  const espaco = menu.espacos.find((item) => item.id === espacoInicial)
  const fixado = menu.fixados.find((item) => item.espaco.id === espacoInicial)

  return espaco?.to ?? fixado?.destino.to ?? '/inicio'
}
