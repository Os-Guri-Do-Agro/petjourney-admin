import { describe, expect, it } from 'vitest'

import type { AppNavigationSection } from '@/composables/useAppNavigation'

import {
  localizar,
  lugarDaRota,
  montarEspacos,
  nomeDoLugar,
  telaMaeDe,
  tomMaisGrave,
} from '../espacos'

const t = (chave: string) => chave

const item = (to: string, extra: Partial<AppNavigationSection['items'][number]> = {}) => ({
  label: to,
  to,
  icon: 'ph ph-circle',
  ...extra,
})

const secoes: AppNavigationSection[] = [
  {
    id: 'portal',
    label: 'Portal',
    icon: 'ph ph-briefcase',
    items: [item('/parceiro/programas'), item('/parceiro/acessos')],
  },
  {
    id: 'clinical',
    label: 'Clínica',
    icon: 'ph ph-calendar-blank',
    items: [
      item('/clinica/meu-dia'),
      item('/clinica/agenda'),
      item('/clinica/pedidos', { badge: 4, badgeTom: 'atencao' }),
      item('/clinica/fila', { badge: 2, badgeTom: 'neutro' }),
      item('/clinica/atendimentos'),
      item('/clinica/internacao', { badge: 2, badgeTom: 'risco' }),
      item('/clinica/atividades'),
      item('/clinica/faltas'),
      item('/clinica/vacinas'),
      item('/clinica/estoque'),
      item('/clinica/tratamentos'),
      item('/clinica/resumo'),
    ],
  },
  {
    id: 'patients',
    label: 'Pets',
    icon: 'ph ph-heart',
    items: [item('/clinica/pacientes'), item('/clinica/bulario')],
  },
  { id: 'account', label: 'Conta', icon: 'ph ph-user', items: [item('/settings')] },
]

describe('montarEspacos', () => {
  const espacos = montarEspacos(secoes, t)

  it('junta clínica e pets num espaço só e põe o portal depois', () => {
    expect(espacos.map((espaco) => espaco.id)).toEqual(['clinica', 'portal'])
  })

  it('agrupa as telas irmãs como abas de um destino', () => {
    const clinica = espacos[0]!

    expect(clinica.destinos.map((destino) => destino.id)).toEqual([
      'hoje',
      'agenda',
      'pendencias',
      'pacientes',
      'prontuarios',
      'internacao',
      'vacinas',
      'relatorios',
      'biblioteca',
    ])
    expect(clinica.destinos[1]!.abas.map((aba) => aba.to)).toEqual([
      '/clinica/agenda',
      '/clinica/pedidos',
      '/clinica/fila',
    ])
  })

  it('agrupa os destinos em seções com título: dia a dia, atendimento e gestão', () => {
    const clinica = espacos[0]!

    expect(
      clinica.secoes.map((secao) => [secao.rotulo, secao.destinos.map((destino) => destino.id)]),
    ).toEqual([
      ['espacos.secoes.dia', ['hoje', 'agenda', 'pendencias']],
      ['espacos.secoes.atendimento', ['pacientes', 'prontuarios', 'internacao', 'vacinas']],
      ['espacos.secoes.gestao', ['relatorios', 'biblioteca']],
    ])
  })

  it('separa o portal em clientes e empresa, com clientes primeiro', () => {
    const portal = espacos.find((espaco) => espaco.id === 'portal')!

    expect(portal.secoes.map((secao) => secao.id)).toEqual(['clientes', 'empresa'])
    expect(portal.to).toBe('/parceiro/acessos')
  })

  it('agrupa por trabalho: prontuário fora de Pacientes, vacinas e estoque fora de Pendências', () => {
    const abasDe = (id: string) =>
      espacos[0]!.destinos.find((destino) => destino.id === id)!.abas.map((aba) => aba.to)

    expect(abasDe('pacientes')).toEqual(['/clinica/pacientes'])
    expect(abasDe('prontuarios')).toEqual(['/clinica/atendimentos'])
    /* O bulário é consulta, não trabalho do dia: mora na Biblioteca clínica, na Gestão (20/12/2026). */
    expect(abasDe('biblioteca')).toEqual(['/clinica/bulario'])
    expect(abasDe('vacinas')).toEqual(['/clinica/vacinas', '/clinica/estoque'])
    expect(abasDe('pendencias')).toEqual([
      '/clinica/atividades',
      '/clinica/faltas',
      '/clinica/tratamentos',
    ])
  })

  it('nenhum destino da clínica passa de quatro abas', () => {
    const tudo: AppNavigationSection[] = [
      {
        ...secoes[1]!,
        items: [
          ...secoes[1]!.items,
          item('/clinica/internacao/plantao'),
          item('/clinica/internacao/boletins-pendentes'),
          item('/clinica/internacao/vagas'),
          item('/clinica/retornos-pendentes'),
          item('/clinica/configuracao'),
        ],
      },
      {
        ...secoes[2]!,
        items: [
          ...secoes[2]!.items,
          item('/clinica/correcoes'),
          item('/clinica/historico-liberado'),
          item('/clinica/copias-do-prontuario'),
        ],
      },
    ]

    const passaram = montarEspacos(tudo, t)[0]!
      .destinos.filter((destino) => destino.abas.length > 4)
      .map((destino) => destino.id)

    expect(passaram).toEqual([])
  })

  it('soma os selos das abas no destino e no espaço, com o tom mais grave', () => {
    const [clinica] = espacos
    const agenda = clinica!.destinos.find((destino) => destino.id === 'agenda')!

    expect(agenda.selo).toBe(6)
    expect(agenda.tom).toBe('atencao')
    expect(clinica!.selo).toBe(8)
    expect(clinica!.tom).toBe('risco')
  })

  it('abre as Reservas do hotel na lista, com o mapa e os pedidos depois (10/12/2026)', () => {
    const comHotel: AppNavigationSection[] = [
      {
        id: 'hotel',
        label: 'Hotel',
        icon: 'ph ph-bed',
        /* A ordem do menu não decide: quem decide é a receita do destino. */
        items: [item('/hotel/mapa'), item('/hotel/pedidos'), item('/hotel/reservas')],
      },
    ]
    const reservas = montarEspacos(comHotel, t)[0]!.destinos.find(
      (destino) => destino.id === 'reservas',
    )!

    expect(reservas.abas.map((aba) => aba.to)).toEqual([
      '/hotel/reservas',
      '/hotel/mapa',
      '/hotel/pedidos',
    ])
    expect(reservas.to).toBe('/hotel/reservas')
  })

  it('abre o Hoje do hotel no painel do dia, com a rotina e os hóspedes depois (16/12/2026)', () => {
    const doHoje = (rotas: string[]) =>
      montarEspacos(
        [
          {
            id: 'hotel',
            label: 'Hotel',
            icon: 'ph ph-bed',
            items: rotas.map((rota) => item(rota)),
          },
        ],
        t,
      )[0]!.destinos.find((destino) => destino.id === 'hoje')!

    const comPainel = doHoje(['/hotel/hospedes', '/hotel/rotina', '/hotel/painel'])
    expect(comPainel.abas.map((aba) => aba.to)).toEqual([
      '/hotel/painel',
      '/hotel/rotina',
      '/hotel/hospedes',
    ])
    expect(comPainel.to).toBe('/hotel/painel')

    /* Sem o painel no menu (a área desligada nas escolhas), o Hoje abre na rotina. */
    const semPainel = doHoje(['/hotel/hospedes', '/hotel/rotina'])
    expect(semPainel.abas.map((aba) => aba.to)).toEqual(['/hotel/rotina', '/hotel/hospedes'])
    expect(semPainel.to).toBe('/hotel/rotina')
  })

  it('deixa de fora o destino cujas telas o menu não oferece', () => {
    const semHotel = montarEspacos(secoes, t)

    expect(semHotel.some((espaco) => espaco.id === 'hotel')).toBe(false)
  })

  it('dá ao destino a frase do selo quando só uma aba tem selo', () => {
    const comEquipe: AppNavigationSection[] = [
      {
        ...secoes[0]!,
        items: [
          item('/parceiro/equipe', {
            badge: 1,
            badgeTom: 'neutro',
            badgeTitulo: '1 convite esperando resposta',
          }),
          item('/parceiro/profissionais'),
        ],
      },
    ]
    const equipe = montarEspacos(comEquipe, t)[0]!.destinos.find(
      (destino) => destino.id === '/parceiro/equipe',
    )!

    expect(equipe.abas).toHaveLength(2)
    expect(equipe.tituloDoSelo).toBe('1 convite esperando resposta')

    const agenda = espacos[0]!.destinos.find((destino) => destino.id === 'agenda')!
    expect(agenda.tituloDoSelo).toBeUndefined()
  })
})

describe('localizar', () => {
  const espacos = montarEspacos(secoes, t)

  it('acha o destino e a aba de uma rota de aba', () => {
    const aqui = localizar(espacos, '/clinica/pedidos')

    expect(aqui.espaco?.id).toBe('clinica')
    expect(aqui.destino?.id).toBe('agenda')
    expect(aqui.aba?.to).toBe('/clinica/pedidos')
  })

  it('põe as telas de detalhe no destino delas, sem aba acesa', () => {
    const ficha = localizar(espacos, '/clinica/paciente/pet-mel/resumo')
    const leito = localizar(espacos, '/clinica/internacao/int-bento')

    expect(ficha.destino?.id).toBe('pacientes')
    expect(ficha.aba).toBeNull()
    expect(leito.destino?.id).toBe('internacao')
    expect(leito.aba).toBeNull()
  })

  it('o prontuário aberto acende Prontuários, não Pacientes', () => {
    const atendimento = localizar(espacos, '/clinica/atendimento/at-1')

    expect(atendimento.destino?.id).toBe('prontuarios')
    expect(atendimento.aba).toBeNull()
  })

  it('acende a aba de caminho mais longo: o plantão, não o mapa da internação', () => {
    const comPlantao = montarEspacos(
      [
        {
          ...secoes[1]!,
          items: [...secoes[1]!.items, item('/clinica/internacao/plantao')],
        },
      ],
      t,
    )

    expect(localizar(comPlantao, '/clinica/internacao/plantao').aba?.to).toBe(
      '/clinica/internacao/plantao',
    )
    expect(localizar(comPlantao, '/clinica/internacao').aba?.to).toBe('/clinica/internacao')
  })

  it('não acha nada fora do mapa', () => {
    expect(localizar(espacos, '/inicio').destino).toBeNull()
  })
})

describe('tomMaisGrave e lugarDaRota', () => {
  it('escolhe o pior tom', () => {
    expect(tomMaisGrave(['neutro', 'risco', 'atencao'])).toBe('risco')
    expect(tomMaisGrave([undefined])).toBeUndefined()
  })

  it('dá a cor do lugar pela rota', () => {
    expect(lugarDaRota('/clinica/agenda')).toBe('clinica')
    /* O dinheiro mora em `/clinica/...`, mas é do espaço Financeiro (14/12/2026). */
    expect(lugarDaRota('/clinica/financeiro/a-pagar')).toBe('pets')
    expect(lugarDaRota('/clinica/caixa/sessao')).toBe('pets')
    expect(lugarDaRota('/clinica/notas-fiscais')).toBe('pets')
    expect(lugarDaRota('/hotel/mapa')).toBe('hotel')
    expect(lugarDaRota('/parceiro/carteira')).toBe('portal')
    expect(lugarDaRota('/settings')).toBe('conta')
    expect(lugarDaRota('/inicio')).toBe('inicio')
  })
})

/*
 * Prontuários com o trabalho de cada caso e a Biblioteca clínica com o que se prepara antes da
 * consulta (20/12/2026, "itens demais nas tabs"): a faixa de Prontuários chegou a dez abas.
 */
describe('Prontuários e a Biblioteca clínica', () => {
  const comTudo: AppNavigationSection[] = [
    {
      ...secoes[1]!,
      items: [
        ...secoes[1]!.items,
        item('/clinica/exames'),
        item('/clinica/orcamentos'),
        item('/clinica/documentos', {
          badge: 1,
          badgeTom: 'neutro',
          badgeTitulo: '1 documento esperando aceite',
        }),
        item('/clinica/copias-do-prontuario', {
          badge: 2,
          badgeTom: 'atencao',
          badgeTitulo: '2 pedidos de cópia',
        }),
        item('/clinica/kits'),
        item('/clinica/meus-kits'),
        item('/clinica/modelos-de-prontuario'),
        item('/clinica/meus-modelos-de-prontuario'),
        item('/clinica/planos-modelo'),
        item('/clinica/meus-planos-modelo'),
      ],
    },
    secoes[2]!,
  ]
  const espacos = montarEspacos(comTudo, t)
  const destino = (id: string) => espacos[0]!.destinos.find((um) => um.id === id)!

  it('Prontuários fica com quatro abas, e as cópias moram dentro de Documentos', () => {
    const prontuarios = destino('prontuarios')

    expect(prontuarios.abas.map((aba) => aba.to)).toEqual([
      '/clinica/atendimentos',
      '/clinica/exames',
      '/clinica/orcamentos',
      '/clinica/documentos',
    ])

    const documentos = prontuarios.abas[3]!
    expect(documentos.rotulo).toBe('espacos.abas.documentos')
    expect(documentos.variantes?.map((variante) => [variante.rotulo, variante.to])).toEqual([
      ['espacos.abas.documentos', '/clinica/documentos'],
      ['copias.titulo', '/clinica/copias-do-prontuario'],
    ])
    /* A aba soma os selos das duas e fica com o tom mais grave e as duas frases. */
    expect(documentos.selo).toBe(3)
    expect(documentos.tom).toBe('atencao')
    expect(documentos.tituloDoSelo).toBe('1 documento esperando aceite · 2 pedidos de cópia')
  })

  it('a Biblioteca, na Gestão, junta modelos, kits, planos e bulário, com "da clínica" e "meus"', () => {
    const biblioteca = destino('biblioteca')
    const variantes = ['espacos.variantes.daClinica', 'espacos.variantes.meus']

    expect(
      biblioteca.abas.map((aba) => [
        aba.rotulo,
        aba.to,
        aba.variantes?.map((variante) => variante.rotulo),
      ]),
    ).toEqual([
      ['modelosProntuario.menu.titulo', '/clinica/modelos-de-prontuario', variantes],
      ['kits.menu.titulo', '/clinica/kits', variantes],
      ['planoCronico.menu.modelos', '/clinica/planos-modelo', variantes],
      ['espacos.abas.bulario', '/clinica/bulario', undefined],
    ])
    expect(biblioteca.to).toBe('/clinica/modelos-de-prontuario')
    expect(
      espacos[0]!.secoes.find((secao) => secao.id === 'gestao')!.destinos.map((d) => d.id),
    ).toEqual(['relatorios', 'biblioteca'])
    /* O destino "Modelos de plano" se fundiu na Biblioteca. */
    expect(espacos[0]!.destinos.some((um) => um.id === 'planos-modelo')).toBe(false)
  })

  it('com uma variante só (quem não gere o catálogo), a aba é ela, sem pílula', () => {
    const soOsMeus = montarEspacos(
      [{ ...secoes[1]!, items: [item('/clinica/meus-kits')] }, secoes[2]!],
      t,
    )[0]!.destinos.find((um) => um.id === 'biblioteca')!

    expect(soOsMeus.abas.map((aba) => [aba.rotulo, aba.to, aba.variantes])).toEqual([
      ['kits.menu.titulo', '/clinica/meus-kits', undefined],
      ['espacos.abas.bulario', '/clinica/bulario', undefined],
    ])
  })

  it('acende a aba em qualquer das variantes, e os endereços antigos continuam valendo', () => {
    const meusKits = localizar(espacos, '/clinica/meus-kits')
    const copias = localizar(espacos, '/clinica/copias-do-prontuario')
    const meusPlanos = localizar(espacos, '/clinica/meus-planos-modelo')

    expect(meusKits.destino?.id).toBe('biblioteca')
    expect(meusKits.aba?.rotulo).toBe('kits.menu.titulo')
    expect(copias.destino?.id).toBe('prontuarios')
    expect(copias.aba?.rotulo).toBe('espacos.abas.documentos')
    expect(meusPlanos.destino?.id).toBe('biblioteca')
    expect(meusPlanos.aba?.rotulo).toBe('planoCronico.menu.modelos')
  })
})

/* O voltar das telas de detalhe (20/12/2026): para onde vai e o nome que mostra. */
describe('telaMaeDe e nomeDoLugar', () => {
  const espacos = montarEspacos(
    [
      {
        ...secoes[1]!,
        items: [...secoes[1]!.items, item('/clinica/exames'), item('/clinica/orcamentos')],
      },
      secoes[2]!,
    ],
    t,
  )
  const destino = (id: string) => espacos[0]!.destinos.find((um) => um.id === id)!

  it('a ficha volta para a porta de Pacientes, com o nome do destino', () => {
    expect(telaMaeDe(destino('pacientes'), '/clinica/ficha/pet-1')).toEqual({
      to: '/clinica/pacientes',
      rotulo: 'espacos.clinica.pacientes',
    })
  })

  it('o resultado de um exame volta para a fila de Exames, não para Atendimentos', () => {
    expect(telaMaeDe(destino('prontuarios'), '/clinica/resultados/r-1')).toEqual({
      to: '/clinica/exames',
      rotulo: 'espacos.abas.exames',
    })
  })

  it('o detalhe que mora embaixo da lista acha a lista pelo caminho', () => {
    expect(telaMaeDe(destino('prontuarios'), '/clinica/orcamentos/o-1')).toEqual({
      to: '/clinica/orcamentos',
      rotulo: 'orcamento.menu',
    })
  })

  it('dá o nome do lugar de uma aba, e nada para detalhe ou fora do mapa', () => {
    expect(nomeDoLugar(espacos, '/clinica/agenda')).toBe('espacos.clinica.agenda')
    expect(nomeDoLugar(espacos, '/clinica/pedidos')).toBe('espacos.abas.pedidos')
    expect(nomeDoLugar(espacos, '/clinica/ficha/pet-1')).toBeNull()
    expect(nomeDoLugar(espacos, '/inicio')).toBeNull()
  })
})
