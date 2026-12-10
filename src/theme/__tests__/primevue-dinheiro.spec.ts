import { mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import InputNumber from 'primevue/inputnumber'
import { describe, expect, it } from 'vitest'

import { dinheiroQueAceitaDigitar } from '../primevue-dinheiro'
import { aceitarPontoComoDecimal } from '../primevue-ponto-decimal'

function montarCampo(valor: number | null, props: Record<string, unknown> = {}) {
  const wrapper: VueWrapper = mount(InputNumber, {
    attachTo: document.body,
    global: { plugins: [PrimeVue] },
    props: {
      locale: 'pt-BR',
      mode: 'currency',
      currency: 'BRL',
      modelValue: valor,
      'onUpdate:modelValue': (novo: unknown) => wrapper.setProps({ modelValue: novo }),
      ...props,
    },
  })

  return wrapper
}

/** O cursor no fim do campo, onde o Luís clicou, e uma tecla por vez. */
async function digitarNoFim(wrapper: VueWrapper, texto: string) {
  const campo = wrapper.find('input')
  const elemento = campo.element as HTMLInputElement
  elemento.focus()
  await wrapper.vm.$nextTick()
  elemento.setSelectionRange(elemento.value.length, elemento.value.length)

  for (const tecla of texto) {
    await campo.trigger('keypress', { key: tecla })
  }

  await campo.trigger('blur')
}

function valor(wrapper: VueWrapper) {
  return (wrapper.props() as { modelValue?: unknown }).modelValue
}

describe('Dinheiro que aceita digitar', () => {
  it('com R$ 0,00 e o cursor no fim, 36 vira R$ 36,00', async () => {
    aceitarPontoComoDecimal()
    dinheiroQueAceitaDigitar()
    const wrapper = montarCampo(0)

    await digitarNoFim(wrapper, '36')

    expect(valor(wrapper)).toBe(36)
    expect((wrapper.find('input').element as HTMLInputElement).value).toMatch(/36,00/)
    wrapper.unmount()
  })

  it('entrar no campo seleciona o valor inteiro', async () => {
    dinheiroQueAceitaDigitar()
    const wrapper = montarCampo(120)
    const elemento = wrapper.find('input').element as HTMLInputElement

    await wrapper.find('input').trigger('focus')

    expect(elemento.selectionStart).toBe(0)
    expect(elemento.selectionEnd).toBe(elemento.value.length)
    wrapper.unmount()
  })

  it('campo que não é dinheiro continua como antes', async () => {
    dinheiroQueAceitaDigitar()
    const wrapper = montarCampo(18, { mode: 'decimal', maxFractionDigits: 1, currency: undefined })
    const elemento = wrapper.find('input').element as HTMLInputElement

    await wrapper.find('input').trigger('focus')

    expect(elemento.selectionStart).toBe(elemento.selectionEnd)
    wrapper.unmount()
  })

  it('chamar duas vezes não embrulha o campo duas vezes', () => {
    dinheiroQueAceitaDigitar()
    const antes = (InputNumber as unknown as { methods: { onInputKeyPress: unknown } }).methods
      .onInputKeyPress
    dinheiroQueAceitaDigitar()
    const depois = (InputNumber as unknown as { methods: { onInputKeyPress: unknown } }).methods
      .onInputKeyPress

    expect(depois).toBe(antes)
  })
})
