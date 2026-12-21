/**
 * A frase de cada passo no editor do modelo de plano (teste de 18/12/2026): o passo recolhido se lê
 * por ela, então ela não pode inventar número (dias em branco viram "dias a definir"), nem mostrar
 * repetição ou exames que o passo não tem.
 */
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { defineComponent, h } from 'vue'

import i18n from '@/i18n'

import { useRotulosDoPlano, type PassoNoEditor } from '../useRotulosDoPlano'

i18n.global.locale.value = 'pt'

function rotulos() {
  let resultado: ReturnType<typeof useRotulosDoPlano> | null = null
  mount(
    defineComponent({
      setup() {
        resultado = useRotulosDoPlano()
        return () => h('div')
      },
    }),
    { global: { plugins: [i18n] } },
  )
  return resultado!
}

const retorno: PassoNoEditor = {
  kind: 'RETORNO',
  ancora: 'INICIO_DO_PLANO',
  diasApos: 15,
  toleranciaDias: 7,
  repeteACadaDias: null,
  repeticoes: null,
  exameIds: [],
}

describe('frase do passo no editor do modelo', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('o retorno do exemplo: quando e a tolerância', () => {
    expect(rotulos().resumoDoPasso(retorno)).toBe('15 dias depois do início · tolerância de 7 dias')
  })

  it('dias em branco não viram número', () => {
    expect(rotulos().resumoDoPasso({ ...retorno, diasApos: null })).toBe(
      'dias a definir · tolerância de 7 dias',
    )
  })

  it('tolerância zero, um dia e em branco', () => {
    const r = rotulos()
    expect(r.resumoDoPasso({ ...retorno, toleranciaDias: 0 })).toBe(
      '15 dias depois do início · sem tolerância',
    )
    expect(r.resumoDoPasso({ ...retorno, toleranciaDias: 1 })).toBe(
      '15 dias depois do início · tolerância de 1 dia',
    )
    expect(r.resumoDoPasso({ ...retorno, toleranciaDias: null })).toBe('15 dias depois do início')
  })

  it('do passo anterior, com repetição', () => {
    expect(
      rotulos().resumoDoPasso({
        ...retorno,
        kind: 'PESAGEM',
        ancora: 'PASSO_ANTERIOR',
        diasApos: 30,
        repeteACadaDias: 30,
        repeticoes: 6,
      }),
    ).toBe('30 dias depois do passo anterior · tolerância de 7 dias · a cada 30 dias, 6 vezes')
  })

  it('no dia zero, a frase do começo', () => {
    expect(rotulos().resumoDoPasso({ ...retorno, diasApos: 0 })).toBe(
      'no início do plano · tolerância de 7 dias',
    )
  })

  it('os exames só contam no exame de controle', () => {
    const r = rotulos()
    expect(r.resumoDoPasso({ ...retorno, kind: 'EXAME_DE_CONTROLE', exameIds: ['a', 'b'] })).toBe(
      '15 dias depois do início · tolerância de 7 dias · 2 exames',
    )
    expect(r.resumoDoPasso({ ...retorno, kind: 'EXAME_DE_CONTROLE', exameIds: ['a'] })).toBe(
      '15 dias depois do início · tolerância de 7 dias · 1 exame',
    )
    expect(r.resumoDoPasso({ ...retorno, exameIds: ['a', 'b'] })).toBe(
      '15 dias depois do início · tolerância de 7 dias',
    )
  })
})
