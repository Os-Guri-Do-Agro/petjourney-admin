/**
 * O menu personalizável na demonstração (PJ-1DOHZZ, guia `menu-personalizavel.md`): o menu da dona
 * da clínica de exemplo, guardado em memória enquanto a aba está aberta (recarregar volta ao de
 * fábrica, como o resto da demonstração).
 *
 * A clínica de exemplo tem só a Clínica: o catálogo daqui são as telas dela e as do Portal, nas
 * seções da API. O padrão do estabelecimento é o do catálogo (nada escondido, nada fixado) até a
 * dona salvar um (PJ-00PEYS, `GET` e `PUT /menu/padrao`): quem segue o padrão passa a ver o dela.
 */
import type {
  AreaDoPortal,
  ChaveDoMenu,
  EspacoDoMenu,
  EspacoInicialDoMenu,
  LayoutDoMenuDto,
  MenuDoParceiroDto,
  MenuNoEuDto,
  PadraoDoMenuDto,
  PadraoDoMenuRespostaDto,
  PreferenciasDoMenuDto,
  SecaoDoMenu,
} from '@/service/contrato/openapi'

import { erro, ok, rota } from '../roteador'

/** A versão do catálogo da API de 15/12/2026. */
const VERSAO_DO_CATALOGO = 5
const MAXIMO_DE_FIXADOS = 8

type ItemDoCatalogo = {
  chave: ChaveDoMenu
  espaco: EspacoDoMenu
  secao: SecaoDoMenu
  areas: AreaDoPortal[]
}

const CATALOGO: ItemDoCatalogo[] = [
  { chave: 'clinica.hoje', espaco: 'clinica', secao: 'dia', areas: ['AGENDA'] },
  { chave: 'clinica.agenda', espaco: 'clinica', secao: 'dia', areas: ['AGENDA'] },
  { chave: 'clinica.pendencias', espaco: 'clinica', secao: 'dia', areas: ['AGENDA', 'PRONTUARIO'] },
  { chave: 'clinica.caixa', espaco: 'clinica', secao: 'dia', areas: ['FINANCEIRO'] },
  { chave: 'clinica.pacientes', espaco: 'clinica', secao: 'atendimento', areas: [] },
  { chave: 'clinica.prontuarios', espaco: 'clinica', secao: 'atendimento', areas: ['PRONTUARIO'] },
  { chave: 'clinica.internacao', espaco: 'clinica', secao: 'atendimento', areas: ['INTERNACAO'] },
  {
    chave: 'clinica.vacinas',
    espaco: 'clinica',
    secao: 'atendimento',
    areas: ['VACINACAO', 'ESTOQUE'],
  },
  { chave: 'clinica.financeiro', espaco: 'clinica', secao: 'gestao', areas: ['FINANCEIRO'] },
  { chave: 'clinica.repasses', espaco: 'clinica', secao: 'gestao', areas: ['FINANCEIRO'] },
  { chave: 'clinica.recebiveis', espaco: 'clinica', secao: 'gestao', areas: ['FINANCEIRO'] },
  { chave: 'clinica.notas-fiscais', espaco: 'clinica', secao: 'gestao', areas: ['FINANCEIRO'] },
  { chave: 'clinica.relatorios', espaco: 'clinica', secao: 'gestao', areas: ['AGENDA'] },
  { chave: 'clinica.configuracao', espaco: 'clinica', secao: 'gestao', areas: ['AGENDA'] },
  /* Os modelos de plano de acompanhamento (PJ-VQD00P). */
  { chave: 'clinica.planos-modelo', espaco: 'clinica', secao: 'gestao', areas: ['PRONTUARIO'] },
  { chave: 'portal.acessos', espaco: 'portal', secao: 'clientes', areas: [] },
  { chave: 'portal.divulgacao', espaco: 'portal', secao: 'clientes', areas: [] },
  { chave: 'portal.programas', espaco: 'portal', secao: 'empresa', areas: [] },
  { chave: 'portal.carteira', espaco: 'portal', secao: 'empresa', areas: [] },
  { chave: 'portal.equipe', espaco: 'portal', secao: 'empresa', areas: [] },
  { chave: 'portal.estabelecimento', espaco: 'portal', secao: 'empresa', areas: [] },
]

const CHAVES = new Set<string>(CATALOGO.map((item) => item.chave))

type Arrumacao = {
  ocultos: ChaveDoMenu[]
  fixados: ChaveDoMenu[]
  ordem: ChaveDoMenu[]
  espacoInicial: EspacoInicialDoMenu | null
}

const DE_FABRICA: Arrumacao = { ocultos: [], fixados: [], ordem: [], espacoInicial: null }

const estado = {
  /** O padrão do estabelecimento (o da dona). */
  padrao: { ...DE_FABRICA },
  /** A versão do padrão: 0 enquanto a dona não salvou um. */
  versaoDoPadrao: 0,
  /** O menu da pessoa: `null` enquanto ela segue o padrão. */
  pessoa: null as Arrumacao | null,
  versao: 0,
  layout: null as LayoutDoMenuDto | null,
}

function montar(
  arrumacao: Arrumacao,
): Omit<MenuDoParceiroDto, 'versao' | 'layout' | 'personalizado'> {
  const posicao = new Map(arrumacao.ordem.map((chave, indice) => [chave, indice]))
  const fixadas = new Set(arrumacao.fixados)
  const ocultas = new Set(arrumacao.ocultos.filter((chave) => !fixadas.has(chave)))
  const espacos: MenuDoParceiroDto['espacos'] = []

  for (const item of CATALOGO) {
    let espaco = espacos.find((existente) => existente.espaco === item.espaco)

    if (!espaco) {
      espaco = { espaco: item.espaco, secoes: [] }
      espacos.push(espaco)
    }

    let secao = espaco.secoes.find((existente) => existente.secao === item.secao)

    if (!secao) {
      secao = { secao: item.secao, destinos: [] }
      espaco.secoes.push(secao)
    }

    secao.destinos.push({
      chave: item.chave,
      fixado: fixadas.has(item.chave),
      oculto: ocultas.has(item.chave),
      areas: item.areas,
      precisaDeAtencao: false,
    })
  }

  /* A ordem da pessoa dentro de cada seção; o que ela não ordenou fica no fim, na do catálogo. */
  for (const espaco of espacos) {
    for (const secao of espaco.secoes) {
      secao.destinos = secao.destinos
        .map((destino, indice) => ({ destino, indice }))
        .sort(
          (a, b) =>
            (posicao.get(a.destino.chave) ?? Number.MAX_SAFE_INTEGER) -
              (posicao.get(b.destino.chave) ?? Number.MAX_SAFE_INTEGER) || a.indice - b.indice,
        )
        .map(({ destino }) => destino)
    }
  }

  return {
    versaoDoCatalogo: VERSAO_DO_CATALOGO,
    superficie: 'PORTAL',
    espacos,
    fixados: arrumacao.fixados.filter((chave) => CHAVES.has(chave)),
    foraDasAreas: [],
    ocultos: CATALOGO.map((item) => item.chave).filter((chave) => ocultas.has(chave)),
    precisaDeAtencao: [],
    espacoInicial: arrumacao.espacoInicial,
    padraoDoEstabelecimento: estado.versaoDoPadrao > 0,
  }
}

function menuDaPessoa(): MenuDoParceiroDto {
  return {
    ...montar(estado.pessoa ?? estado.padrao),
    versao: estado.versao,
    layout: estado.layout,
    personalizado: estado.pessoa !== null,
  }
}

/** O padrão do estabelecimento; a pessoa da demonstração é a dona, então pode editar. */
function padraoDoEstabelecimento(): PadraoDoMenuRespostaDto {
  return { ...montar(estado.padrao), versao: estado.versaoDoPadrao, podeEditar: true }
}

/** O resumo que o `/eu` da demonstração devolve (`menu`). */
export function resumoDoMenuNaDemonstracao(): MenuNoEuDto {
  return { versaoDoCatalogo: VERSAO_DO_CATALOGO, personalizado: estado.pessoa !== null }
}

const soDoCatalogo = (lista: unknown): ChaveDoMenu[] =>
  Array.isArray(lista) ? lista.filter((chave): chave is ChaveDoMenu => CHAVES.has(chave)) : []

type PedidoDeArrumacao = Partial<
  Pick<PadraoDoMenuDto, 'ocultos' | 'ordem' | 'fixados' | 'espacoInicial'>
>

/** O que o pedido muda sobre a arrumação de agora: o campo ausente fica como está. */
function arrumar(base: Arrumacao, pedido: PedidoDeArrumacao): Arrumacao {
  const fixados = pedido.fixados !== undefined ? soDoCatalogo(pedido.fixados) : base.fixados

  return {
    fixados,
    /* Fixar tira dos escondidos. */
    ocultos: (pedido.ocultos !== undefined ? soDoCatalogo(pedido.ocultos) : base.ocultos).filter(
      (chave) => !fixados.includes(chave),
    ),
    ordem: pedido.ordem !== undefined ? soDoCatalogo(pedido.ordem) : base.ordem,
    espacoInicial: pedido.espacoInicial !== undefined ? pedido.espacoInicial : base.espacoInicial,
  }
}

function fixadosDemais(pedido: PedidoDeArrumacao) {
  if (!Array.isArray(pedido.fixados) || pedido.fixados.length <= MAXIMO_DE_FIXADOS) return null

  return erro(400, 'MENU_FIXADOS_DEMAIS', 'Cabem 8 itens fixados no topo do menu.', {
    limite: MAXIMO_DE_FIXADOS,
    fixados: pedido.fixados.length,
  })
}

export function registrarMenu() {
  rota('GET', '/parceiro/portal/menu', () => ok(menuDaPessoa()))

  rota('PUT', '/parceiro/portal/menu/preferencias', ({ corpo }) => {
    const pedido = (corpo ?? {}) as Partial<PreferenciasDoMenuDto>

    if (pedido.versao !== estado.versao) {
      return erro(
        409,
        'MENU_VERSAO_MUDOU',
        'O seu menu foi mudado em outro aparelho. Confira o menu de agora.',
        { versaoAtual: estado.versao },
      )
    }

    const demais = fixadosDemais(pedido)

    if (demais) return demais

    /* Só o formato não personaliza: a pessoa continua seguindo o padrão. */
    const arruma =
      pedido.ocultos !== undefined ||
      pedido.ordem !== undefined ||
      pedido.fixados !== undefined ||
      pedido.espacoInicial !== undefined

    if (arruma) estado.pessoa = arrumar(estado.pessoa ?? estado.padrao, pedido)

    if (pedido.layout !== undefined) estado.layout = pedido.layout

    estado.versao += 1

    return ok(menuDaPessoa())
  })

  /* "Restaurar o padrão": volta ao do estabelecimento; o formato fica. 200 com o menu. */
  rota('DELETE', '/parceiro/portal/menu/preferencias', () => {
    estado.pessoa = null
    estado.versao += 1

    return ok(menuDaPessoa())
  })

  /* O padrão da equipe: quem segue o padrão (`pessoa` nula) passa a ver o novo; quem arrumou, não. */
  rota('GET', '/parceiro/portal/menu/padrao', () => ok(padraoDoEstabelecimento()))

  rota('PUT', '/parceiro/portal/menu/padrao', ({ corpo }) => {
    const pedido = (corpo ?? {}) as Partial<PadraoDoMenuDto>

    if (pedido.versao !== estado.versaoDoPadrao) {
      return erro(
        409,
        'MENU_VERSAO_MUDOU',
        'O menu padrão foi mudado em outro aparelho. Confira o menu de agora.',
        { versaoAtual: estado.versaoDoPadrao },
      )
    }

    const demais = fixadosDemais(pedido)

    if (demais) return demais

    estado.padrao = arrumar(estado.padrao, pedido)
    estado.versaoDoPadrao += 1

    return ok(padraoDoEstabelecimento())
  })
}
