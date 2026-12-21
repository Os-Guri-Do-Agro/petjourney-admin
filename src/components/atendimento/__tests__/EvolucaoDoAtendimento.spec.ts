/**
 * A nota de evolução ao abrir o atendimento (PJ-XE1763, 21/12/2026): o texto vem de outra leitura
 * (`GET .../modelos`). Enquanto ela não chega, um esqueleto no lugar da caixa, e não a caixa vazia
 * (que parecia uma evolução em branco); chegou, o texto aparece sem precisar tocar na caixa. Se a
 * leitura falhar, a caixa fica travada com o aviso e "Tentar de novo".
 */
import { mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, describe, expect, it } from 'vitest'

import i18n from '@/i18n'

import EvolucaoDoAtendimento from '../EvolucaoDoAtendimento.vue'

i18n.global.locale.value = 'pt'

const montados: VueWrapper[] = []

function montar(props: Partial<InstanceType<typeof EvolucaoDoAtendimento>['$props']> = {}) {
  const wrapper = mount(EvolucaoDoAtendimento, {
    props: { texto: '', somenteLeitura: false, semLeitura: true, erroDaLeitura: false, ...props },
    global: { plugins: [i18n, PrimeVue] },
  })
  montados.push(wrapper)
  return wrapper
}

afterEach(() => {
  montados.splice(0).forEach((w) => w.unmount())
})

describe('EvolucaoDoAtendimento: ao abrir', () => {
  it('lendo: o esqueleto no lugar da caixa, sem caixa vazia', () => {
    const wrapper = montar()

    expect(wrapper.get('[data-evolucao-lendo]').attributes('aria-busy')).toBe('true')
    expect(wrapper.get('[data-evolucao-lendo]').text()).toBe('Carregando a evolução')
    expect(wrapper.find('[data-evolucao]').exists()).toBe(false)
  })

  it('a leitura chegou: o texto aparece na caixa, sem tocar nela', async () => {
    const wrapper = montar()

    await wrapper.setProps({ semLeitura: false, texto: 'Comendo bem, mais ativo.' })

    expect(wrapper.find('[data-evolucao-lendo]').exists()).toBe(false)
    const caixa = wrapper.get('[data-evolucao]').element as HTMLTextAreaElement
    expect(caixa.value).toBe('Comendo bem, mais ativo.')
    expect(caixa.disabled).toBe(false)
  })

  it('a leitura falhou: a caixa travada, com o aviso e "Tentar de novo"', async () => {
    const wrapper = montar({ erroDaLeitura: true })

    expect(wrapper.find('[data-evolucao-lendo]').exists()).toBe(false)
    expect((wrapper.get('[data-evolucao]').element as HTMLTextAreaElement).disabled).toBe(true)
    await wrapper.get('[data-tentar-evolucao]').trigger('click')
    expect(wrapper.emitted('tentar')).toHaveLength(1)
  })
})
