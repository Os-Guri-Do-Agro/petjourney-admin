/**
 * O menu da API aplicado ao mapa do portal (PJ-1DOHZZ, guia `menu-personalizavel.md`).
 *
 * - O espelho: toda chave do catálogo tem lugar no portal (ou está na lista das que ainda não têm
 *   tela), e todo destino do mapa tem chave.
 * - A montagem: o portal nunca mostra o que a API não lista; escondido sai, e volta no "Precisa de
 *   atenção" enquanto o selo estiver aceso; fixado vai para o topo, na ordem da pessoa.
 * - A tela de personalizar: esconder, fixar (até 8) e reordenar dentro da seção.
 */

import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'

import { useAppNavigation } from '@/composables/useAppNavigation'
import i18n from '@/i18n'
import type {
  AreaDoPortal,
  ChaveDoMenu,
  DestinoDoMenuDto,
  MenuDoParceiroDto,
  PendenciaDto,
} from '@/service/contrato/openapi'
import type { EuNoParceiro, ModuloDoPortal, Permissao } from '@/service/parceiro/acesso-service'
import { useParceiroStore } from '@/stores/parceiro'

import { montarEspacos, type Destino, type Espaco } from '../espacos'
import {
  aplicarRascunho,
  alternarFixado,
  alternarOculto,
  areasEscolhidas,
  caminhoDeAbertura,
  chaveDoDestino,
  chavesAcesas,
  chavesComDadoForaDasAreas,
  LUGAR_DA_CHAVE,
  MAXIMO_DE_FIXADOS,
  montarMenuNaTela,
  rascunhoDe,
  recortarAsAreas,
  recorteDasAreasFaltou,
  reordenarFixados,
  reordenarSecao,
  secoesParaPersonalizar,
} from '../menu-da-api'

i18n.global.locale.value = 'pt'

/* ------------------------------------------------------------------------------- o espelho */

describe('o espelho entre o catálogo da API e o mapa do portal', () => {
  const montados: VueWrapper[] = []

  const PERMISSOES: Permissao[] = [
    'agenda.ler',
    'prontuario.ler',
    'paciente.ler',
    'paciente.escrever',
    'hotel.ler',
    'hotel.reserva',
    'financeiro.ler',
    'caixa.operar',
    'precos.gerir',
    'fiscal.emitir',
    'repasse.proprio',
    'vacina.ler',
    'internacao.ler',
    'relatorio.ler',
    /* Os modelos de plano (PJ-VQD00P): o dono gere o catálogo e escreve prontuário. */
    'catalogo.gerir',
    'prontuario.escrever',
  ] as Permissao[]

  function modulo(nome: ModuloDoPortal['modulo']) {
    return {
      modulo: nome,
      status: 'ATIVO',
      ativoAte: null,
      podeLer: true,
      podeEscrever: true,
      motivoSomenteLeitura: null,
      podeSolicitar: false,
      origem: 'PLANO',
      desligadoPeloDono: false,
      podeLigar: false,
      ligarVira: null,
      bloqueioAoLigar: 'MODULO_JA_ATIVO',
      podeDesligar: false,
    } satisfies ModuloDoPortal
  }

  function mapaDaDona(): Espaco[] {
    const store = useParceiroStore()

    store.eu = {
      papel: 'DONO',
      permissoes: PERMISSOES,
      modulos: [modulo('CLINICA'), modulo('HOTEL')],
      elegiveis: [],
    } as unknown as EuNoParceiro
    /* Afiliado ativo e participativo pedido: a Carteira e os Programas aparecem no Portal. */
    store.status = {
      statusAuditoria: 'APROVADO',
      afiliado: { status: 'ATIVO' },
      participativo: { status: 'SOLICITADO' },
    } as unknown as typeof store.status

    let navegacao: ReturnType<typeof useAppNavigation> | undefined

    montados.push(
      mount(
        defineComponent({
          setup() {
            navegacao = useAppNavigation()
            return () => null
          },
        }),
        { global: { plugins: [i18n] } },
      ),
    )

    return montarEspacos(navegacao!.navigationSections.value, (chave) => i18n.global.t(chave))
  }

  beforeEach(() => {
    setActivePinia(createPinia())
    window.localStorage.clear()
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('rede desligada no teste'))),
    )
  })

  afterEach(() => {
    while (montados.length) montados.pop()?.unmount()
    vi.unstubAllGlobals()
  })

  it('todo destino do mapa (fora o protótipo da Saúde pública) tem chave no catálogo', () => {
    const semChave = mapaDaDona()
      .filter((espaco) => espaco.id !== 'saude')
      .flatMap((espaco) =>
        espaco.destinos
          .filter((destino) => !chaveDoDestino(espaco.id, destino.id))
          .map((destino) => `${espaco.id}|${destino.id}`),
      )

    expect(semChave).toEqual([])
  })

  it('toda chave com lugar aponta para um destino que o mapa tem', () => {
    const mapa = mapaDaDona()
    const existentes = new Set(
      mapa.flatMap((espaco) => espaco.destinos.map((destino) => `${espaco.id}|${destino.id}`)),
    )
    const espacosNoMapa = new Set(mapa.map((espaco) => espaco.id))

    const perdidas = Object.entries(LUGAR_DA_CHAVE).flatMap(([chave, lugar]) => {
      if (!lugar) return []

      /* Só o que esta casa abre (a ONG é de outra categoria); Pacientes mora num dos dois espaços. */
      const naCasa = lugar.espacos.filter((espaco) => espacosNoMapa.has(espaco))

      if (!naCasa.length) return []

      return naCasa.some((espaco) => existentes.has(`${espaco}|${lugar.destino}`)) ? [] : [chave]
    })

    expect(perdidas).toEqual([])
  })

  it('as chaves sem tela no portal são só as dos cards próprios e as do Banho e tosa', () => {
    const semTela = Object.entries(LUGAR_DA_CHAVE)
      .filter(([, lugar]) => lugar === null)
      .map(([chave]) => chave)
      .sort()

    expect(semTela).toEqual(
      [
        'banho.agenda',
        'banho.configuracao',
        'banho.fichas',
        'banho.hoje',
        'banho.pendencias',
        'banho.relatorios',
        'clinica.encaminhamentos',
        'clinica.encaminhamentos-recebidos',
        'clinica.planos',
      ].sort(),
    )
  })

  it('o dinheiro da casa mora no Financeiro e Pacientes na Clínica ou no Hotel', () => {
    expect(chaveDoDestino('financeiro', 'caixa')).toBe('clinica.caixa')
    expect(chaveDoDestino('clinica', 'caixa')).toBeNull()
    expect(chaveDoDestino('clinica', 'pacientes')).toBe('clinica.pacientes')
    expect(chaveDoDestino('hotel', 'pacientes')).toBe('clinica.pacientes')
    expect(chaveDoDestino('portal', '/parceiro/equipe')).toBe('portal.equipe')
  })
})

/* ------------------------------------------------------------------------------ a montagem */

function destino(id: string, extra: Partial<Destino> = {}): Destino {
  return { id, rotulo: id, icone: 'ph ph-circle', to: `/${id}`, abas: [], prefixos: [], ...extra }
}

function espacoDe(id: Espaco['id'], secoes: Record<string, Destino[]>): Espaco {
  const lista = Object.entries(secoes).map(([secao, destinos]) => ({
    id: secao as Espaco['secoes'][number]['id'],
    rotulo: secao,
    destinos,
  }))
  const destinos = lista.flatMap((secao) => secao.destinos)

  return {
    id,
    rotulo: id,
    icone: 'ph ph-circle',
    lugar: 'clinica',
    to: destinos[0]?.to ?? '/',
    destinos,
    secoes: lista,
  }
}

/** O mapa de teste: Clínica com duas seções, Financeiro e Portal. */
function mapa(): Espaco[] {
  return [
    espacoDe('clinica', {
      dia: [destino('hoje'), destino('agenda'), destino('pendencias', { selo: 3, tom: 'atencao' })],
      atendimento: [destino('pacientes'), destino('prontuarios')],
    }),
    espacoDe('financeiro', { dia: [destino('caixa')], gestao: [destino('financeiro')] }),
    espacoDe('portal', {
      empresa: [destino('/parceiro/equipe'), destino('/parceiro/estabelecimento')],
    }),
  ]
}

type Arrumacao = {
  oculto?: boolean
  fixado?: boolean
  precisaDeAtencao?: boolean
  areas?: AreaDoPortal[]
}

function menuDaApi(
  chaves: Array<ChaveDoMenu | [ChaveDoMenu, Arrumacao]>,
  extra: Partial<MenuDoParceiroDto> = {},
): MenuDoParceiroDto {
  const destinos: DestinoDoMenuDto[] = chaves.map((item) => {
    const [chave, arrumacao] = Array.isArray(item) ? item : [item, {}]

    return {
      chave,
      fixado: arrumacao.fixado ?? false,
      oculto: arrumacao.oculto ?? false,
      areas: arrumacao.areas ?? [],
      precisaDeAtencao: arrumacao.precisaDeAtencao ?? false,
    }
  })

  return {
    versaoDoCatalogo: 5,
    superficie: 'PORTAL',
    espacos: [{ espaco: 'clinica', secoes: [{ secao: 'dia', destinos }] }],
    fixados: destinos.filter((d) => d.fixado).map((d) => d.chave),
    foraDasAreas: [],
    ocultos: destinos.filter((d) => d.oculto).map((d) => d.chave),
    precisaDeAtencao: destinos.filter((d) => d.precisaDeAtencao).map((d) => d.chave),
    espacoInicial: null,
    versao: 1,
    padraoDoEstabelecimento: true,
    layout: null,
    personalizado: false,
    ...extra,
  }
}

const TODAS: ChaveDoMenu[] = [
  'clinica.hoje',
  'clinica.agenda',
  'clinica.pendencias',
  'clinica.pacientes',
  'clinica.prontuarios',
  'clinica.caixa',
  'clinica.financeiro',
  'portal.equipe',
  'portal.estabelecimento',
]

const ids = (espaco: Espaco | undefined) => espaco?.destinos.map((d) => d.id)

describe('montarMenuNaTela', () => {
  it('sem resposta da API, o menu é o de sempre', () => {
    const espacos = mapa()
    const naTela = montarMenuNaTela(espacos, null, null)

    expect(naTela.espacos).toBe(espacos)
    expect(naTela.daApi).toBe(false)
    expect(naTela.fixados).toEqual([])
  })

  it('nunca mostra o que a API não lista, e o espaço que esvazia sai', () => {
    const naTela = montarMenuNaTela(
      mapa(),
      menuDaApi(['clinica.hoje', 'clinica.pacientes', 'portal.equipe']),
      null,
    )

    expect(naTela.espacos.map((e) => e.id)).toEqual(['clinica', 'portal'])
    expect(ids(naTela.espacos[0])).toEqual(['hoje', 'pacientes'])
    expect(ids(naTela.espacos[1])).toEqual(['/parceiro/equipe'])
  })

  it('destino fora do catálogo (o protótipo) fica como está', () => {
    const espacos = [...mapa(), espacoDe('saude', { acompanhamento: [destino('painel')] })]
    const naTela = montarMenuNaTela(espacos, menuDaApi(TODAS), null)

    expect(ids(naTela.espacos.find((e) => e.id === 'saude'))).toEqual(['painel'])
  })

  it('segue a ordem da pessoa dentro de cada seção', () => {
    const naTela = montarMenuNaTela(
      mapa(),
      menuDaApi(['clinica.pendencias', 'clinica.hoje', 'clinica.agenda', ...TODAS.slice(3)]),
      null,
    )
    const clinica = naTela.espacos[0]!

    expect(clinica.secoes[0]!.destinos.map((d) => d.id)).toEqual(['pendencias', 'hoje', 'agenda'])
    expect(clinica.to).toBe('/pendencias')
  })

  it('escondido sai do espaço, e o selo dele sai da soma', () => {
    const naTela = montarMenuNaTela(
      mapa(),
      menuDaApi(TODAS.map((c) => (c === 'clinica.pendencias' ? [c, { oculto: true }] : c))),
      new Set(),
    )
    const clinica = naTela.espacos[0]!

    expect(ids(clinica)).not.toContain('pendencias')
    expect(clinica.selo).toBeUndefined()
    expect(naTela.atencao).toEqual([])
  })

  it('escondido com selo de atenção aceso volta no "Precisa de atenção"', () => {
    const menu = menuDaApi(
      TODAS.map((c) => (c === 'clinica.pendencias' ? [c, { oculto: true }] : c)),
    )
    const naTela = montarMenuNaTela(mapa(), menu, new Set<ChaveDoMenu>(['clinica.pendencias']))

    expect(naTela.atencao.map((item) => item.chave)).toEqual(['clinica.pendencias'])
    expect(naTela.atencao[0]!.espaco.id).toBe('clinica')
    expect(ids(naTela.espacos[0])).not.toContain('pendencias')
  })

  it('sem as pendências ainda, vale o precisaDeAtencao do GET', () => {
    const menu = menuDaApi(
      TODAS.map((c) =>
        c === 'clinica.pendencias' ? [c, { oculto: true, precisaDeAtencao: true }] : c,
      ),
    )

    expect(montarMenuNaTela(mapa(), menu, null).atencao.map((i) => i.chave)).toEqual([
      'clinica.pendencias',
    ])
    /* O polling chegou e o selo zerou: sai do grupo. */
    expect(montarMenuNaTela(mapa(), menu, new Set()).atencao).toEqual([])
  })

  it('fixado vai para o topo, na ordem da pessoa, e sai da seção dele', () => {
    const menu = menuDaApi(
      TODAS.map((c) =>
        c === 'clinica.agenda' || c === 'portal.equipe' ? [c, { fixado: true }] : c,
      ),
      { fixados: ['portal.equipe', 'clinica.agenda'] },
    )
    const naTela = montarMenuNaTela(mapa(), menu, null)

    expect(naTela.fixados.map((item) => item.chave)).toEqual(['portal.equipe', 'clinica.agenda'])
    expect(naTela.fixados[0]!.espaco.id).toBe('portal')
    expect(ids(naTela.espacos[0])).not.toContain('agenda')
  })
  describe('com as áreas do assistente (PJ-YI5IA3)', () => {
    const AREAS = {
      escolhidas: ['AGENDA', 'FINANCEIRO'] as AreaDoPortal[],
      rotuloDeMaisAreas: 'Mais áreas',
    }

    /* A API lista o que está nas áreas e o que tem dado fora delas (o resto vem em foraDasAreas). */
    const listado = () =>
      menuDaApi([
        ['clinica.hoje', { areas: ['AGENDA'] }],
        ['clinica.agenda', { areas: ['AGENDA'] }],
        ['clinica.pendencias', { areas: ['AGENDA', 'PRONTUARIO'] }],
        'clinica.pacientes',
        ['clinica.prontuarios', { areas: ['PRONTUARIO'] }],
        ['clinica.caixa', { areas: ['FINANCEIRO'] }],
        ['clinica.financeiro', { areas: ['FINANCEIRO'] }],
        'portal.equipe',
        'portal.estabelecimento',
      ])

    it('o que tem dado fora das áreas vai para "Mais áreas", a última seção do espaço', () => {
      const naTela = montarMenuNaTela(mapa(), listado(), null, AREAS)
      const clinica = naTela.espacos.find((e) => e.id === 'clinica')!

      expect(clinica.secoes.map((s) => s.id)).toEqual(['dia', 'atendimento', 'maisAreas'])
      expect(clinica.secoes[clinica.secoes.length - 1]).toMatchObject({ rotulo: 'Mais áreas' })
      expect(clinica.secoes[2]!.destinos.map((d) => d.id)).toEqual(['prontuarios'])
      /* De mais de uma área, basta uma escolhida; sem área (Pacientes, Portal), fica onde está. */
      expect(clinica.secoes[0]!.destinos.map((d) => d.id)).toEqual(['hoje', 'agenda', 'pendencias'])
      expect(clinica.secoes[1]!.destinos.map((d) => d.id)).toEqual(['pacientes'])
      expect(ids(naTela.espacos.find((e) => e.id === 'portal'))).toEqual([
        '/parceiro/equipe',
        '/parceiro/estabelecimento',
      ])
    })

    it('nada com dado some: todo destino listado continua no menu', () => {
      const naTela = montarMenuNaTela(mapa(), listado(), null, AREAS)
      const antes = montarMenuNaTela(mapa(), listado(), null, null)
      const todos = (espacos: Espaco[]) =>
        espacos.flatMap((e) => e.destinos.map((d) => d.id)).sort()

      expect(todos(naTela.espacos)).toEqual(todos(antes.espacos))
    })

    it('o espaço que só tem "Mais áreas" desce para o fim do menu', () => {
      const naTela = montarMenuNaTela(mapa(), listado(), null, {
        ...AREAS,
        escolhidas: ['PRONTUARIO'],
      })

      expect(naTela.espacos.map((e) => e.id)).toEqual(['clinica', 'portal', 'financeiro'])
      expect(naTela.espacos[naTela.espacos.length - 1]!.secoes.map((s) => s.id)).toEqual([
        'maisAreas',
      ])
    })

    it('fixado e escondido seguem a escolha da pessoa, mesmo fora das áreas', () => {
      const naTela = montarMenuNaTela(
        mapa(),
        menuDaApi([
          'clinica.hoje',
          ['clinica.prontuarios', { areas: ['PRONTUARIO'], fixado: true }],
          ['clinica.caixa', { areas: ['FINANCEIRO'], oculto: true }],
          'clinica.financeiro',
        ]),
        null,
        { ...AREAS, escolhidas: ['AGENDA'] },
      )

      expect(naTela.fixados.map((f) => f.chave)).toEqual(['clinica.prontuarios'])
      expect(naTela.espacos.flatMap((e) => e.destinos.map((d) => d.id))).not.toContain('caixa')
    })

    it('sem área escolhida, ou sem a resposta da API, o menu é o de sempre', () => {
      const semAreas = montarMenuNaTela(mapa(), listado(), null, { ...AREAS, escolhidas: [] })
      const semApi = montarMenuNaTela(mapa(), null, null, AREAS)

      expect(semAreas.espacos.flatMap((e) => e.secoes.map((s) => s.id))).not.toContain('maisAreas')
      expect(semApi.espacos).toEqual(mapa())
    })
  })
})

/*
 * O primeiro GET do menu depois do login (21/12/2026) veio sem o recorte das áreas: o prazo das
 * pendências estourou na API e ela listou tudo, com `foraDasAreas` vazio. O mesmo GET, um segundo
 * depois, veio recortado.
 */
describe('a resposta sem o recorte das áreas (PJ-YI5IA3)', () => {
  const ESCOLHIDAS: AreaDoPortal[] = ['AGENDA', 'FINANCEIRO']

  /* A resposta com o prazo estourado: tudo listado, nada em foraDasAreas. */
  const semRecorte = () =>
    menuDaApi([
      ['clinica.agenda', { areas: ['AGENDA'] }],
      'clinica.pacientes',
      ['clinica.prontuarios', { areas: ['PRONTUARIO'], fixado: true }],
      ['clinica.internacao', { areas: ['INTERNACAO'] }],
      ['clinica.vacinas', { areas: ['VACINACAO', 'ESTOQUE'] }],
      ['clinica.caixa', { areas: ['FINANCEIRO'] }],
    ])

  /* A mesma conta, recortada: só Vacinas tem dado (o estoque). */
  const recortada = () =>
    menuDaApi(
      [
        ['clinica.agenda', { areas: ['AGENDA'] }],
        'clinica.pacientes',
        ['clinica.vacinas', { areas: ['VACINACAO', 'ESTOQUE'] }],
        ['clinica.caixa', { areas: ['FINANCEIRO'] }],
      ],
      { foraDasAreas: ['clinica.prontuarios', 'clinica.internacao'] },
    )

  const chaves = (menu: MenuDoParceiroDto) =>
    menu.espacos.flatMap((e) => e.secoes.flatMap((s) => s.destinos.map((d) => d.chave)))

  it('reconhece a resposta sem o recorte, e só ela', () => {
    expect(recorteDasAreasFaltou(semRecorte(), ESCOLHIDAS)).toBe(true)
    expect(recorteDasAreasFaltou(recortada(), ESCOLHIDAS)).toBe(false)
    /* Sem área escolhida não há recorte a fazer. */
    expect(recorteDasAreasFaltou(semRecorte(), [])).toBe(false)
    /* Tudo listado dentro das áreas: nada a desconfiar. */
    expect(
      recorteDasAreasFaltou(menuDaApi([['clinica.agenda', { areas: ['AGENDA'] }]]), ESCOLHIDAS),
    ).toBe(false)
  })

  it('o recorte do portal tira o que é só de fora das áreas, e o fixado dele', () => {
    const feito = recortarAsAreas(semRecorte(), ESCOLHIDAS, new Set())

    expect(chaves(feito)).toEqual(['clinica.agenda', 'clinica.pacientes', 'clinica.caixa'])
    expect(feito.foraDasAreas).toEqual([
      'clinica.prontuarios',
      'clinica.internacao',
      'clinica.vacinas',
    ])
    expect(feito.fixados).toEqual([])
    expect(recorteDasAreasFaltou(feito, ESCOLHIDAS)).toBe(false)
  })

  it('o que o último menu recortado mostrava em "Mais áreas" fica, sem piscar', () => {
    const comDado = chavesComDadoForaDasAreas(recortada(), ESCOLHIDAS)

    expect([...comDado]).toEqual(['clinica.vacinas'])
    expect(chaves(recortarAsAreas(semRecorte(), ESCOLHIDAS, comDado))).toEqual([
      'clinica.agenda',
      'clinica.pacientes',
      'clinica.vacinas',
      'clinica.caixa',
    ])
  })

  it('sem nada a tirar, devolve o mesmo menu', () => {
    const menu = recortada()

    expect(recortarAsAreas(menu, ESCOLHIDAS, chavesComDadoForaDasAreas(menu, ESCOLHIDAS))).toBe(
      menu,
    )
  })

  it('as áreas do /eu: nenhuma sem o onboarding lido', () => {
    expect(areasEscolhidas({ areas: ['AGENDA'] })).toEqual(['AGENDA'])
    expect(areasEscolhidas({ areas: ['AGENDA'], indisponivel: true })).toEqual([])
    expect(areasEscolhidas(null)).toEqual([])
  })
})

describe('chavesAcesas', () => {
  const pendencia = (extra: Partial<PendenciaDto>) =>
    ({ valor: 1, tom: 'ATENCAO', destinosDoMenu: ['clinica.pacientes'], ...extra }) as PendenciaDto

  it('acende com número acima de zero em atenção ou risco', () => {
    expect([...chavesAcesas([pendencia({})])]).toEqual(['clinica.pacientes'])
    expect([...chavesAcesas([pendencia({ tom: 'RISCO' })])]).toEqual(['clinica.pacientes'])
  })

  it('selo neutro e número zero não levantam nada', () => {
    expect(chavesAcesas([pendencia({ tom: 'NEUTRO' })]).size).toBe(0)
    expect(chavesAcesas([pendencia({ valor: 0 })]).size).toBe(0)
  })
})

/* ----------------------------------------------------------------- a tela de personalizar */

describe('o rascunho da tela de personalizar', () => {
  const base = () => rascunhoDe(menuDaApi(TODAS))

  it('esconder tira do topo; mostrar de novo não fixa', () => {
    const fixado = alternarFixado(base(), 'clinica.agenda')
    const escondido = alternarOculto(fixado, 'clinica.agenda')

    expect(escondido.ocultos).toEqual(['clinica.agenda'])
    expect(escondido.fixados).toEqual([])
    expect(alternarOculto(escondido, 'clinica.agenda').fixados).toEqual([])
  })

  it('fixar tira dos escondidos, e acima de 8 não muda nada', () => {
    const escondido = alternarOculto(base(), 'clinica.hoje')

    expect(alternarFixado(escondido, 'clinica.hoje').ocultos).toEqual([])

    const cheio = { ...base(), fixados: TODAS.slice(0, MAXIMO_DE_FIXADOS) }

    expect(alternarFixado(cheio, 'portal.estabelecimento')).toBe(cheio)
    expect(alternarFixado(cheio, 'clinica.hoje').fixados).toHaveLength(MAXIMO_DE_FIXADOS - 1)
  })

  it('reordenar uma seção não mexe nas outras chaves da lista inteira', () => {
    const rascunho = base()
    const novo = reordenarSecao(rascunho, ['clinica.pendencias', 'clinica.hoje', 'clinica.agenda'])

    expect(novo.ordem).toEqual([
      'clinica.pendencias',
      'clinica.hoje',
      'clinica.agenda',
      ...TODAS.slice(3),
    ])
  })

  it('reordenar os fixados só troca a ordem deles', () => {
    const rascunho = { ...base(), fixados: ['clinica.agenda', 'portal.equipe'] as ChaveDoMenu[] }

    expect(reordenarFixados(rascunho, ['portal.equipe', 'clinica.agenda']).fixados).toEqual([
      'portal.equipe',
      'clinica.agenda',
    ])
  })

  it('a prévia marca o menu como a API vai devolver', () => {
    const menu = menuDaApi(TODAS)
    const rascunho = alternarFixado(
      alternarOculto(rascunhoDe(menu), 'clinica.hoje'),
      'portal.equipe',
    )
    const previa = aplicarRascunho(menu, rascunho)

    expect(previa.ocultos).toEqual(['clinica.hoje'])
    expect(previa.fixados).toEqual(['portal.equipe'])
    expect(montarMenuNaTela(mapa(), previa, null).fixados.map((i) => i.chave)).toEqual([
      'portal.equipe',
    ])
  })

  it('a tela mostra só o que a API lista e o que está fora das áreas, apagado no fim', () => {
    const menu = menuDaApi(['clinica.hoje', 'clinica.pendencias'], {
      foraDasAreas: ['clinica.agenda'],
    })
    const secoes = secoesParaPersonalizar(mapa(), menu, rascunhoDe(menu))

    expect(secoes.map((s) => s.id)).toEqual(['clinica-dia'])
    expect(secoes[0]!.linhas.map((l) => [l.chave, l.foraDasAreas])).toEqual([
      ['clinica.hoje', false],
      ['clinica.pendencias', false],
      ['clinica.agenda', true],
    ])
  })
})

describe('caminhoDeAbertura', () => {
  it('abre no primeiro destino do espaço escolhido, na ordem da pessoa', () => {
    const menu = menuDaApi(['clinica.agenda', 'clinica.hoje', ...TODAS.slice(2)])
    const naTela = montarMenuNaTela(mapa(), menu, null)

    expect(caminhoDeAbertura(naTela, 'clinica')).toBe('/agenda')
  })

  it('Início, nada escolhido ou espaço que o menu não mostra: o Início', () => {
    const naTela = montarMenuNaTela(mapa(), menuDaApi(TODAS), null)

    expect(caminhoDeAbertura(naTela, 'inicio')).toBe('/inicio')
    expect(caminhoDeAbertura(naTela, null)).toBe('/inicio')
    expect(caminhoDeAbertura(naTela, 'hotel')).toBe('/inicio')
  })
})

/* ------------------------------------------------------------------- a Biblioteca clínica */

/*
 * A Biblioteca clínica (20/12/2026) juntou os modelos de plano (que tinham destino próprio) com os
 * kits, os modelos de prontuário e o bulário (que eram abas de Prontuários). Ela leva a chave dos
 * modelos de plano; a de Prontuários é a reserva, para quem só lê prontuário (a enfermagem) não
 * perder o bulário.
 */
describe('a Biblioteca clínica no menu da API', () => {
  const comBiblioteca = () => [
    espacoDe('clinica', {
      atendimento: [destino('pacientes'), destino('prontuarios')],
      gestao: [destino('biblioteca')],
    }),
  ]

  it('leva a chave dos modelos de plano', () => {
    expect(chaveDoDestino('clinica', 'biblioteca')).toBe('clinica.planos-modelo')
    expect(chaveDoDestino('clinica', 'planos-modelo')).toBeNull()
  })

  it('aparece quando a API lista os modelos de plano', () => {
    const naTela = montarMenuNaTela(
      comBiblioteca(),
      menuDaApi(['clinica.pacientes', 'clinica.prontuarios', 'clinica.planos-modelo']),
      null,
    )

    expect(ids(naTela.espacos[0])).toEqual(['pacientes', 'prontuarios', 'biblioteca'])
  })

  it('sem eles (a enfermagem), aparece pela chave de Prontuários', () => {
    const naTela = montarMenuNaTela(
      comBiblioteca(),
      menuDaApi(['clinica.pacientes', 'clinica.prontuarios']),
      null,
    )

    expect(ids(naTela.espacos[0])).toEqual(['pacientes', 'prontuarios', 'biblioteca'])
  })

  it('pela reserva, some com Prontuários escondido e não sobe ao topo com ele fixado', () => {
    const escondido = montarMenuNaTela(
      comBiblioteca(),
      menuDaApi(['clinica.pacientes', ['clinica.prontuarios', { oculto: true }]]),
      null,
    )

    expect(ids(escondido.espacos[0])).toEqual(['pacientes'])

    const fixado = montarMenuNaTela(
      comBiblioteca(),
      menuDaApi(['clinica.pacientes', ['clinica.prontuarios', { fixado: true }]], {
        fixados: ['clinica.prontuarios'],
      }),
      null,
    )

    expect(fixado.fixados.map((item) => item.chave)).toEqual(['clinica.prontuarios'])
    expect(ids(fixado.espacos[0])).toEqual(['pacientes', 'biblioteca'])
  })

  it('sem nenhuma das duas chaves, não aparece', () => {
    const naTela = montarMenuNaTela(comBiblioteca(), menuDaApi(['clinica.pacientes']), null)

    expect(ids(naTela.espacos[0])).toEqual(['pacientes'])
  })
})
