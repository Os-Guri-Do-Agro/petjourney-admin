/**
 * As regras do assistente de configuração (PJ-JIZWGB): quando ele abre sozinho, em que passo, para
 * onde vai depois de salvar e quanto já foi feito.
 */
import { describe, expect, it } from 'vitest'

import type {
  AreaDoPortal,
  ChaveDoPasso,
  EstadoDoOnboarding,
  OnboardingNoEu,
  OpcaoDeArea,
  PassoDoOnboarding,
} from '@/service/parceiro/onboarding-service'

import {
  andamento,
  areasQueAparecem,
  deveAbrirOAssistente,
  estadoParaQuemVe,
  itemDoMenuDoAssistente,
  nenhumaAreaDisponivel,
  passoAnterior,
  passoDepoisDeSalvar,
  passoParaAbrir,
  passoSeguinte,
} from '../passos'

function passo(
  chave: ChaveDoPasso,
  estado: PassoDoOnboarding['estado'] = 'PENDENTE',
  extra: Partial<PassoDoOnboarding> = {},
): PassoDoOnboarding {
  return {
    chave,
    ordem: 0,
    obrigatorio: ['TIPO', 'AREAS', 'ESTABELECIMENTO'].includes(chave),
    confirmavel: chave === 'AREAS' || chave === 'FINANCEIRO',
    pulavel: !['TIPO', 'AREAS', 'ESTABELECIMENTO', 'REVISAO'].includes(chave),
    estado,
    disponivel: true,
    motivoIndisponivel: null,
    podeEditar: true,
    rotasDeDominio: [],
    errosDeDominio: [],
    ...extra,
  }
}

function estadoCom(
  passos: PassoDoOnboarding[],
  passoAtual: ChaveDoPasso | null = null,
): Pick<EstadoDoOnboarding, 'passos' | 'passoAtual'> {
  return { passos, passoAtual }
}

function noEu(extra: Partial<OnboardingNoEu> = {}): OnboardingNoEu {
  return {
    estado: 'EM_ANDAMENTO',
    concluido: false,
    passoAtual: 'AREAS',
    pendentes: ['AREAS'],
    areas: [],
    podeGerir: true,
    ...extra,
  }
}

describe('deveAbrirOAssistente', () => {
  it('abre para o dono enquanto a configuração não foi concluída', () => {
    expect(deveAbrirOAssistente(noEu())).toBe(true)
    expect(deveAbrirOAssistente(noEu({ estado: 'NAO_INICIADO', passoAtual: 'TIPO' }))).toBe(true)
  })

  it('não abre para quem já usava o portal (concluída), nem para quem não é o dono', () => {
    expect(deveAbrirOAssistente(noEu({ estado: 'CONCLUIDO', concluido: true }))).toBe(false)
    expect(deveAbrirOAssistente(noEu({ podeGerir: false }))).toBe(false)
  })

  it('sem leitura do onboarding (indisponivel) ou sem o bloco no /eu, o portal segue como antes', () => {
    expect(deveAbrirOAssistente(noEu({ indisponivel: true }))).toBe(false)
    expect(deveAbrirOAssistente(null)).toBe(false)
    expect(deveAbrirOAssistente(undefined)).toBe(false)
  })
})

describe('passoParaAbrir', () => {
  const passos = [
    passo('TIPO', 'FEITO'),
    passo('AREAS'),
    passo('ESTABELECIMENTO'),
    passo('REVISAO'),
  ]

  it('abre o passo do endereço quando ele aparece', () => {
    expect(passoParaAbrir(estadoCom(passos, 'AREAS'), 'ESTABELECIMENTO')).toBe('ESTABELECIMENTO')
  })

  it('passo do endereço que não aparece (área não escolhida) cai no passoAtual', () => {
    expect(passoParaAbrir(estadoCom(passos, 'AREAS'), 'SERVICOS')).toBe('AREAS')
    expect(passoParaAbrir(estadoCom(passos, 'AREAS'), 'qualquer')).toBe('AREAS')
  })

  it('sem nada faltando, abre a revisão', () => {
    expect(passoParaAbrir(estadoCom(passos, null))).toBe('REVISAO')
  })
})

describe('passoSeguinte e passoAnterior', () => {
  const estado = estadoCom([passo('TIPO'), passo('AREAS'), passo('REVISAO')])

  it('andam na ordem da tela', () => {
    expect(passoSeguinte(estado, 'TIPO')).toBe('AREAS')
    expect(passoSeguinte(estado, 'REVISAO')).toBeNull()
    expect(passoAnterior(estado, 'AREAS')).toBe('TIPO')
    expect(passoAnterior(estado, 'TIPO')).toBeNull()
  })
})

describe('passoDepoisDeSalvar', () => {
  it('segue para o próximo que falta à frente, pulando os feitos e os indisponíveis', () => {
    const estado = estadoCom(
      [
        passo('TIPO', 'FEITO'),
        passo('AREAS', 'FEITO'),
        passo('ESTABELECIMENTO', 'FEITO'),
        passo('EXPEDIENTE', 'PULADO'),
        passo('SERVICOS', 'PENDENTE', { disponivel: false, motivoIndisponivel: 'SEM_MODULO' }),
        passo('EQUIPE'),
        passo('REVISAO'),
      ],
      'EQUIPE',
    )

    expect(passoDepoisDeSalvar(estado, 'AREAS')).toBe('EQUIPE')
  })

  it('quem volta para arrumar um passo feito segue em frente, não volta ao começo', () => {
    const estado = estadoCom(
      [passo('TIPO'), passo('AREAS', 'FEITO'), passo('ESTABELECIMENTO'), passo('REVISAO')],
      'TIPO',
    )

    expect(passoDepoisDeSalvar(estado, 'AREAS')).toBe('ESTABELECIMENTO')
  })

  it('sem nada faltando à frente, vai ao passoAtual da API; sem ele, à revisão', () => {
    const comAtual = estadoCom(
      [passo('TIPO'), passo('AREAS', 'FEITO'), passo('EQUIPE', 'FEITO'), passo('REVISAO')],
      'TIPO',
    )
    const semAtual = estadoCom(
      [passo('TIPO', 'FEITO'), passo('AREAS', 'FEITO'), passo('REVISAO')],
      null,
    )

    expect(passoDepoisDeSalvar(comAtual, 'EQUIPE')).toBe('TIPO')
    expect(passoDepoisDeSalvar(semAtual, 'AREAS')).toBe('REVISAO')
  })
})

describe('andamento', () => {
  it('conta feitos e pulados, sem a revisão', () => {
    const estado = estadoCom([
      passo('TIPO', 'FEITO'),
      passo('AREAS', 'FEITO'),
      passo('ESTABELECIMENTO'),
      passo('EXPEDIENTE', 'PULADO'),
      passo('REVISAO'),
    ])

    expect(andamento(estado)).toEqual({ feitos: 3, total: 4 })
  })
})

describe('o item do menu (PJ-7ARC8U)', () => {
  it('"Configuração inicial" enquanto falta, "Reabrir configuração" depois, só para quem gere', () => {
    expect(itemDoMenuDoAssistente(noEu())).toBe('inicial')
    expect(itemDoMenuDoAssistente(noEu({ estado: 'CONCLUIDO', concluido: true }))).toBe('reabrir')
    expect(itemDoMenuDoAssistente(noEu({ concluido: true, podeGerir: false }))).toBeNull()
    expect(itemDoMenuDoAssistente(noEu({ podeGerir: false }))).toBeNull()
  })

  it('sem leitura do onboarding (indisponivel) ou sem /eu, nenhum item', () => {
    expect(
      itemDoMenuDoAssistente(noEu({ estado: 'CONCLUIDO', concluido: true, indisponivel: true })),
    ).toBeNull()
    expect(itemDoMenuDoAssistente(null)).toBeNull()
    expect(itemDoMenuDoAssistente(undefined)).toBeNull()
  })
})

describe('o assistente para quem não é o dono (PJ-7ARC8U)', () => {
  const passos = [
    passo('TIPO', 'FEITO', { podeEditar: false }),
    passo('AREAS', 'PENDENTE', { podeEditar: false }),
    passo('ESTABELECIMENTO', 'PENDENTE', { podeEditar: false }),
    passo('SERVICOS', 'FEITO'),
    passo('ESPACOS', 'PENDENTE'),
    passo('FINANCEIRO', 'PENDENTE'),
    passo('REVISAO', 'PENDENTE', { podeEditar: false }),
  ]

  it('o gestor vê só os passos que ele salva, e abre no primeiro deles que falta', () => {
    const visto = estadoParaQuemVe(estadoCom(passos, 'AREAS'), false)

    expect(visto.passos.map((item) => item.chave)).toEqual(['SERVICOS', 'ESPACOS', 'FINANCEIRO'])
    expect(visto.passoAtual).toBe('ESPACOS')
    expect(passoParaAbrir(visto)).toBe('ESPACOS')
  })

  it('o gestor com tudo feito abre no primeiro passo dele, nunca na revisão', () => {
    const feitos = passos.map((item) => ({ ...item, estado: 'FEITO' as const }))
    const visto = estadoParaQuemVe(estadoCom(feitos, null), false)

    expect(visto.passoAtual).toBeNull()
    expect(passoParaAbrir(visto)).toBe('SERVICOS')
  })

  it('o dono vê tudo, como veio', () => {
    const lido = estadoCom(passos, 'AREAS')

    expect(estadoParaQuemVe(lido, true)).toBe(lido)
  })
})

describe('as áreas sem módulo (PJ-7ARC8U)', () => {
  function opcao(
    area: AreaDoPortal,
    disponivel: boolean,
    comoResolver: OpcaoDeArea['comoResolver'] = null,
  ): OpcaoDeArea {
    return {
      area,
      modulos: [],
      disponivel,
      situacao: disponivel ? 'MODULO_LIGADO' : null,
      comoResolver: disponivel ? null : comoResolver,
    }
  }

  it('banho e tosa só aparece com o módulo ligado (a tela não promete agenda de banho)', () => {
    const semBanho = [opcao('AGENDA', true), opcao('BANHO_TOSA', false, 'CATEGORIA')]
    const comBanho = [opcao('AGENDA', true), opcao('BANHO_TOSA', true)]

    expect(areasQueAparecem(semBanho).map((item) => item.area)).toEqual(['AGENDA'])
    expect(areasQueAparecem(comBanho).map((item) => item.area)).toEqual(['AGENDA', 'BANHO_TOSA'])
  })

  it('sem nenhuma área possível (banho e tosa, pet shop), a tela oferece só o portal comercial', () => {
    const banhoETosa = [
      opcao('AGENDA', false, 'CATEGORIA'),
      opcao('HOTEL', false, 'CATEGORIA'),
      opcao('ONG', false, 'SUPORTE'),
    ]

    expect(nenhumaAreaDisponivel(banhoETosa)).toBe(true)
    expect(nenhumaAreaDisponivel([...banhoETosa, opcao('FINANCEIRO', true)])).toBe(false)
    expect(nenhumaAreaDisponivel([])).toBe(false)
  })
})
