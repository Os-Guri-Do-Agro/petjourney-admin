/**
 * A faixa dos termos do parceiro (PJ-CDAZ5T): aparece enquanto nenhum DONO aceitou a versão
 * vigente; o DONO tem o "Aceitar", os outros papéis só leem; aceito, some.
 */

import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import type { EuNoParceiro } from '@/service/parceiro/acesso-service'
import type { PortalDashboard } from '@/service/parceiro/types'
import { useParceiroStore } from '@/stores/parceiro'

import ShellTermos from '../ShellTermos.vue'

type Servico = typeof import('@/service/parceiro/acesso-service')

const servico = vi.hoisted(() => ({
  aceitarTermosDoParceiro: vi.fn<Servico['aceitarTermosDoParceiro']>(),
}))

vi.mock('@/service/parceiro/acesso-service', async (importOriginal) => ({
  ...(await importOriginal<Servico>()),
  ...servico,
}))

i18n.global.locale.value = 'pt'

const URL_DOS_TERMOS = 'https://petjourney.health/termos-do-parceiro'

function casa(papel: 'DONO' | 'OPERADOR', aceita = false) {
  const store = useParceiroStore()

  store.dashboard = { papel } as unknown as PortalDashboard
  store.eu = {
    termos: {
      versaoAtual: '2026-12-10',
      url: URL_DOS_TERMOS,
      aceita,
      aceitoEm: aceita ? '2026-12-11T09:00:00Z' : null,
    },
  } as unknown as EuNoParceiro
  store.loadState = 'ready'

  return store
}

function montar() {
  return mount(ShellTermos, { global: { plugins: [i18n, PrimeVue] } })
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  servico.aceitarTermosDoParceiro.mockReset()
})

describe('ShellTermos', () => {
  it('o DONO lê o pedido, o link dos termos em outra aba e o "Aceitar"', () => {
    casa('DONO')
    const wrapper = montar()

    expect(wrapper.text()).toContain('Leia e aceite os termos do parceiro.')
    const link = wrapper.get('a')
    expect(link.attributes('href')).toBe(URL_DOS_TERMOS)
    expect(link.attributes('target')).toBe('_blank')
    expect(link.attributes('rel')).toContain('noopener')
    expect(wrapper.find('button').text()).toContain('Aceitar')
  })

  it('aceitar faz a faixa sumir', async () => {
    casa('DONO')
    servico.aceitarTermosDoParceiro.mockResolvedValue({
      versaoAtual: '2026-12-10',
      url: URL_DOS_TERMOS,
      aceita: true,
      aceitoEm: '2026-12-15T10:00:00-04:00',
    })
    const wrapper = montar()

    await wrapper.get('button').trigger('click')
    await flushPromises()

    expect(servico.aceitarTermosDoParceiro).toHaveBeenCalledOnce()
    expect(wrapper.find('.termos').exists()).toBe(false)
  })

  it('outro papel vê que o dono precisa aceitar, sem o botão', () => {
    casa('OPERADOR')
    const wrapper = montar()

    expect(wrapper.text()).toContain('O dono da empresa precisa aceitar os termos do parceiro.')
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('termos aceitos: nada aparece', () => {
    casa('DONO', true)

    expect(montar().find('.termos').exists()).toBe(false)
  })
})
