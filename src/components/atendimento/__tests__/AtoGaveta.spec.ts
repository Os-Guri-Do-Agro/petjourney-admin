/**
 * A busca do medicamento no ato (pedido de 20/12): aqui a espécie só escondia o remédio sem dose
 * cadastrada para ela (o ato não tem conta; a dose é texto). Agora a busca vai sem a espécie, o
 * catálogo pequeno vem inteiro e o sem dose para a espécie aparece marcado.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import AutoComplete from 'primevue/autocomplete'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import type { Medicamento } from '@/service/parceiro/catalogos-service'

import {
  CARPROFENO,
  CATALOGO_DE_EXEMPLO,
  DIPIRONA_DA_CLINICA,
} from '../../catalogo/__tests__/catalogo-de-exemplo'
import AtoGaveta from '../AtoGaveta.vue'

type Catalogos = typeof import('@/service/parceiro/catalogos-service')
type Atendimentos = typeof import('@/service/parceiro/atendimentos-service')

const catalogos = vi.hoisted(() => ({
  buscarMedicamentos: vi.fn<Catalogos['buscarMedicamentos']>(),
}))
const atendimentos = vi.hoisted(() => ({ registrarAto: vi.fn<Atendimentos['registrarAto']>() }))

vi.mock('@/service/parceiro/catalogos-service', async (importOriginal) => ({
  ...(await importOriginal<Catalogos>()),
  ...catalogos,
}))
vi.mock('@/service/parceiro/atendimentos-service', async (importOriginal) => ({
  ...(await importOriginal<Atendimentos>()),
  ...atendimentos,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))

i18n.global.locale.value = 'pt'

const montados: VueWrapper[] = []

async function abrir(especie = 'CACHORRO') {
  const wrapper = mount(AtoGaveta, {
    props: { atendimentoId: 'at1', especie, visible: false },
    global: {
      plugins: [i18n, PrimeVue],
      stubs: { CadastroGaveta: { template: '<div><slot /><slot name="pe" /></div>' } },
    },
  })
  montados.push(wrapper)
  await wrapper.setProps({ visible: true })
  await flushPromises()
  return wrapper
}

const busca = (w: VueWrapper) => w.findComponent(AutoComplete)

async function escolher(w: VueWrapper, m: Medicamento) {
  busca(w).vm.$emit('update:modelValue', m)
  busca(w).vm.$emit('option-select', { originalEvent: new Event('click'), value: m })
  await flushPromises()
}

beforeEach(() => {
  catalogos.buscarMedicamentos.mockReset().mockResolvedValue(CATALOGO_DE_EXEMPLO)
  atendimentos.registrarAto.mockReset()
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
})

describe('AtoGaveta: a busca do medicamento', () => {
  it('ao abrir, o catálogo vem inteiro e sem a espécie; a lista abre no foco', async () => {
    const w = await abrir()

    expect(catalogos.buscarMedicamentos).toHaveBeenCalledWith({ limite: 50 }, { parceiroId: 'p1' })
    expect(busca(w).props('completeOnFocus')).toBe(true)
    expect(busca(w).props('minLength')).toBe(1)

    busca(w).vm.$emit('complete', { originalEvent: new Event('focus'), query: '' })
    await flushPromises()
    expect((busca(w).props('suggestions') as Medicamento[]).length).toBe(CATALOGO_DE_EXEMPLO.length)
  })

  it('"dip" acha a Dipirona da clínica, sem dose para a espécie', async () => {
    const w = await abrir()

    busca(w).vm.$emit('complete', { originalEvent: new Event('input'), query: 'dip' })
    await flushPromises()
    expect((busca(w).props('suggestions') as Medicamento[]).map((m) => m.nome)).toEqual([
      'Dipirona 400ml',
      'Dipirona sódica 500 mg/mL',
    ])
  })

  it('o escolhido diz o que o bulário traz para a espécie, sem prometer confirmação', async () => {
    const w = await abrir()
    await escolher(w, DIPIRONA_DA_CLINICA)
    expect(w.text()).toContain(
      'O bulário não traz dose para esta espécie: a referência é a faixa usual geral, de 1 a 2 mg/kg.',
    )
    expect(w.text()).not.toContain('Ao gravar')

    const gato = await abrir('GATO')
    await escolher(gato, CARPROFENO)
    expect(gato.text()).toContain('Contraindicado nesta espécie.')
  })

  it('o ato leva o medicamento escolhido, como antes', async () => {
    atendimentos.registrarAto.mockResolvedValue({} as never)
    const w = await abrir()
    await escolher(w, DIPIRONA_DA_CLINICA)

    await w.find('form').trigger('submit')
    await flushPromises()

    expect(atendimentos.registrarAto).toHaveBeenCalledWith(
      'at1',
      expect.objectContaining({
        kind: 'MEDICAMENTO',
        medicamentoId: 'm-dipirona-400',
        descricao: 'Dipirona 400ml',
        via: 'ORAL',
      }),
      expect.any(String),
      { parceiroId: 'p1' },
    )
  })
})
