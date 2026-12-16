/**
 * As regras do assistente de configuração (PJ-JIZWGB): quando ele abre sozinho, em que passo, para
 * onde vai depois de salvar e quanto já foi feito.
 */
import { describe, expect, it } from 'vitest'

import type {
  ChaveDoPasso,
  EstadoDoOnboarding,
  OnboardingNoEu,
  PassoDoOnboarding,
} from '@/service/parceiro/onboarding-service'

import {
  andamento,
  deveAbrirOAssistente,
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
