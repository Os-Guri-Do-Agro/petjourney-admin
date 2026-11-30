/**
 * De onde veio cada campo da ficha (PJ-6FF6S8): o selo "do app" só no campo do app com valor, o
 * peso de casa com a data no lugar do selo e a linha da trilha com o antes e o depois, o "valor
 * retirado pelo responsável" (0.5) e só os nomes quando o detalhe foi apagado. Os textos são os
 * dos locales de verdade, em pt e en-GB.
 */
import { afterEach, describe, expect, it } from 'vitest'

import i18n from '@/i18n'
import type { MudancaDoAppDto } from '@/service/contrato/openapi'
import type { Paciente } from '@/service/parceiro/pacientes-service'

import {
  diaCurtoNaParede,
  mudancasDoApp,
  origemDoCampo,
  semPontoFinal,
  textoDaMudanca,
  textoDeCasa,
  valorDaMudanca,
} from '../origem-dos-campos'

const t = (chave: string, params?: Record<string, unknown>) => i18n.global.t(chave, params ?? {})

/* 25/11 às 23h06 em Brasília; em UTC já é 26/11. Com o offset no texto, a parede não depende da máquina. */
const PESO_EM = '2026-11-25T23:06:57-03:00'

const mudanca = (
  m: Partial<MudancaDoAppDto> & Pick<MudancaDoAppDto, 'campo'>,
): MudancaDoAppDto => ({
  antes: null,
  depois: null,
  retirado: false,
  ...m,
})

afterEach(() => {
  i18n.global.locale.value = 'pt'
})

describe('origemDoCampo', () => {
  /* O Thor do roteiro: seis campos do app, pelagem e microchip vazios. */
  const paciente: Pick<Paciente, 'camposDoApp' | 'pesoDoAppEm'> = {
    camposDoApp: ['nascimento', 'sexo', 'raca', 'castrado', 'porte', 'pesoKg'],
    pesoDoAppEm: PESO_EM,
  }

  it('marca "do app" o campo que veio do app e tem valor', () => {
    expect(origemDoCampo(paciente, 'castrado', true)).toEqual({ tipo: 'app' })
    expect(origemDoCampo(paciente, 'raca', true)).toEqual({ tipo: 'app' })
  })

  it('não marca o campo da clínica nem o campo do app vazio (o responsável limpou no app)', () => {
    expect(origemDoCampo(paciente, 'microchip', true)).toBeNull()
    expect(origemDoCampo({ ...paciente, camposDoApp: ['pelagem'] }, 'pelagem', false)).toBeNull()
    expect(origemDoCampo({ camposDoApp: [], pesoDoAppEm: null }, 'castrado', true)).toBeNull()
  })

  it('o peso de casa leva a data no lugar do selo; sem a data, fica o selo', () => {
    expect(origemDoCampo(paciente, 'pesoKg', true)).toEqual({ tipo: 'casa', em: PESO_EM })
    expect(origemDoCampo({ ...paciente, pesoDoAppEm: null }, 'pesoKg', true)).toEqual({
      tipo: 'app',
    })
  })

  it('o selo some quando a clínica edita o campo (a resposta do PATCH vem sem ele)', () => {
    const depoisDoPatch = {
      ...paciente,
      camposDoApp: paciente.camposDoApp.filter((c) => c !== 'castrado'),
    }

    expect(origemDoCampo(depoisDoPatch, 'castrado', true)).toBeNull()
    expect(origemDoCampo(depoisDoPatch, 'porte', true)).toEqual({ tipo: 'app' })
  })
})

describe('"de casa, 25/11"', () => {
  it('em pt, dia e mês em números, na parede da clínica', () => {
    expect(diaCurtoNaParede(PESO_EM, 'pt')).toBe('25/11')
    expect(textoDeCasa(PESO_EM, t, 'pt')).toBe('de casa, 25/11')
  })

  it('em en-GB, o mês pelo nome: "at home, 25 Nov"', () => {
    i18n.global.locale.value = 'en-GB'

    expect(diaCurtoNaParede(PESO_EM, 'en-GB')).toBe('25 Nov')
    expect(textoDeCasa(PESO_EM, t, 'en-GB')).toBe('at home, 25 Nov')
  })

  it('sem a data, só "de casa"', () => {
    expect(textoDeCasa(null, t, 'pt')).toBe('de casa')
  })
})

describe('o dia do peso de casa no fuso da clínica', () => {
  /* Como a API manda: em UTC. 23h06 de 25/11 em São Paulo; 11h06 de 26/11 em Tóquio. */
  const EM_UTC = '2026-11-26T02:06:57.253Z'

  it('com o fuso da clínica, o dia é o dela, qualquer que seja o computador', () => {
    expect(diaCurtoNaParede(EM_UTC, 'pt', 'America/Sao_Paulo')).toBe('25/11')
    expect(diaCurtoNaParede(EM_UTC, 'pt', 'America/Cuiaba')).toBe('25/11')
    expect(diaCurtoNaParede(EM_UTC, 'pt', 'Asia/Tokyo')).toBe('26/11')
    expect(textoDeCasa(EM_UTC, t, 'pt', 'America/Sao_Paulo')).toBe('de casa, 25/11')
  })

  it('em en-GB: "at home, 25 Nov"', () => {
    i18n.global.locale.value = 'en-GB'

    expect(textoDeCasa(EM_UTC, t, 'en-GB', 'America/Sao_Paulo')).toBe('at home, 25 Nov')
  })

  it('fuso que o navegador não conhece: segue a parede do texto', () => {
    expect(diaCurtoNaParede(PESO_EM, 'pt', 'Lugar/Nenhum')).toBe('25/11')
  })
})

describe('semPontoFinal', () => {
  it('tira o ponto da data sérvia antes de um modelo que já pontua', () => {
    i18n.global.locale.value = 'sr'
    const deCasa = textoDeCasa('2026-11-26T02:06:57.253Z', t, 'sr', 'America/Sao_Paulo')

    expect(deCasa).toBe('kod kuće, 25.11.')
    expect(semPontoFinal(deCasa)).toBe('kod kuće, 25.11')
    expect(semPontoFinal('de casa, 25/11')).toBe('de casa, 25/11')
  })
})

describe('a linha do DADOS_DO_APP na trilha', () => {
  it('cada campo com o antes e o depois, nos rótulos da ficha', () => {
    expect(
      mudancasDoApp(
        {
          campos: ['castrado', 'porte'],
          mudancas: [
            mudanca({ campo: 'castrado', antes: null, depois: true }),
            mudanca({ campo: 'porte', antes: 'MEDIO', depois: 'GRANDE' }),
          ],
        },
        t,
        'pt',
      ),
    ).toBe('castrado (não informado para sim), porte (médio para grande)')
  })

  it('data, peso, sexo e texto como a ficha mostra', () => {
    expect(valorDaMudanca('nascimento', '2021-05-20', t, 'pt')).toBe('20 de mai. de 2021')
    expect(valorDaMudanca('pesoKg', 19.2, t, 'pt')).toBe('19,2 kg')
    expect(valorDaMudanca('sexo', 'MACHO', t, 'pt')).toBe('macho')
    expect(valorDaMudanca('castrado', false, t, 'pt')).toBe('não')
    expect(valorDaMudanca('raca', 'SRD', t, 'pt')).toBe('SRD')
    expect(valorDaMudanca('pelagem', null, t, 'pt')).toBe('não informado')
    /* Valor que a ficha não conhece sai como veio, nunca a chave crua. */
    expect(valorDaMudanca('porte', 'XL', t, 'pt')).toBe('XL')
  })

  it('o peso retirado pelo responsável (0.5): sem número, "valor retirado pelo responsável"', () => {
    const retirado = mudanca({ campo: 'pesoKg', retirado: true })

    expect(textoDaMudanca(retirado, t, 'pt')).toBe('peso (valor retirado pelo responsável)')
    expect(
      mudancasDoApp(
        {
          campos: ['nascimento', 'pesoKg'],
          mudancas: [mudanca({ campo: 'nascimento', depois: '2021-05-20' }), retirado],
        },
        t,
        'pt',
      ),
    ).toBe(
      'nascimento (não informado para 20 de mai. de 2021), peso (valor retirado pelo responsável)',
    )
  })

  it('em en-GB: "value removed by the owner" e o antes e o depois em inglês', () => {
    i18n.global.locale.value = 'en-GB'

    expect(textoDaMudanca(mudanca({ campo: 'pesoKg', retirado: true }), t, 'en-GB')).toBe(
      'weight (value removed by the owner)',
    )
    expect(
      textoDaMudanca(mudanca({ campo: 'castrado', antes: null, depois: true }), t, 'en-GB'),
    ).toBe('neutered (from not provided to yes)')
  })

  it('sem `mudancas` (o detalhe apagado na anonimização), só os nomes dos campos', () => {
    expect(mudancasDoApp({ campos: ['castrado', 'porte'], mudancas: null }, t, 'pt')).toBe(
      'castrado, porte',
    )
    expect(mudancasDoApp({ campos: ['pesoKg'], mudancas: [] }, t, 'pt')).toBe('peso')
  })
})
