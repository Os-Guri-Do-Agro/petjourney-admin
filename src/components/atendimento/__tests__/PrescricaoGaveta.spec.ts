/**
 * A busca do medicamento na receita (pedido de 20/12): ia com a espécie e só a partir de 2 letras,
 * e a "Dipirona" da clínica, sem dose por espécie, sumia. A espécie não fazia mais nada aqui (a
 * conta é do servidor, ao gravar): agora a busca vai sem ela, o catálogo pequeno vem inteiro, o sem
 * dose para a espécie aparece marcado, e o "estou ciente" da faixa diz o motivo certo.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import AutoComplete from 'primevue/autocomplete'
import PrimeVue from 'primevue/config'
import InputNumber from 'primevue/inputnumber'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { Medicamento } from '@/service/parceiro/catalogos-service'

import {
  CATALOGO_DE_EXEMPLO,
  DIPIRONA_DA_CLINICA,
  DIPIRONA_SODICA,
} from '../../catalogo/__tests__/catalogo-de-exemplo'
import PrescricaoGaveta from '../PrescricaoGaveta.vue'

type Catalogos = typeof import('@/service/parceiro/catalogos-service')
type Receitas = typeof import('@/service/parceiro/receitas-service')

const catalogos = vi.hoisted(() => ({
  buscarMedicamentos: vi.fn<Catalogos['buscarMedicamentos']>(),
}))
const receitas = vi.hoisted(() => ({
  criarPrescricao: vi.fn<Receitas['criarPrescricao']>(),
  atualizarPrescricao: vi.fn<Receitas['atualizarPrescricao']>(),
}))

vi.mock('@/service/parceiro/catalogos-service', async (importOriginal) => ({
  ...(await importOriginal<Catalogos>()),
  ...catalogos,
}))
vi.mock('@/service/parceiro/receitas-service', async (importOriginal) => ({
  ...(await importOriginal<Receitas>()),
  ...receitas,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))

i18n.global.locale.value = 'pt'

const montados: VueWrapper[] = []

async function abrir(especie = 'CACHORRO') {
  const wrapper = mount(PrescricaoGaveta, {
    props: {
      atendimentoId: 'at1',
      especie,
      prescricao: null,
      dispositivoId: 'aba-1',
      versao: () => 3,
      esperarGravar: async () => true,
      visible: false,
    },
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
const sugestoes = (w: VueWrapper) =>
  (busca(w).props('suggestions') as Medicamento[]).map((m) => m.nome)

async function escolher(w: VueWrapper, m: Medicamento) {
  busca(w).vm.$emit('update:modelValue', m)
  busca(w).vm.$emit('option-select', { originalEvent: new Event('click'), value: m })
  await flushPromises()
}

beforeEach(() => {
  catalogos.buscarMedicamentos.mockReset().mockResolvedValue(CATALOGO_DE_EXEMPLO)
  receitas.criarPrescricao.mockReset()
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
})

describe('PrescricaoGaveta: a busca do medicamento', () => {
  it('ao abrir, o catálogo vem inteiro e sem a espécie; a lista abre no foco, desde a 1ª letra', async () => {
    const w = await abrir()

    expect(catalogos.buscarMedicamentos).toHaveBeenCalledWith({ limite: 50 }, { parceiroId: 'p1' })
    for (const [filtro] of catalogos.buscarMedicamentos.mock.calls) {
      expect(filtro).not.toHaveProperty('especie')
    }
    expect(busca(w).props('completeOnFocus')).toBe(true)
    expect(busca(w).props('minLength')).toBe(1)
    expect(busca(w).props('dropdown')).toBe(true)
  })

  it('"Dipirona" acha as duas, inclusive a da clínica sem dose para a espécie', async () => {
    const w = await abrir()

    busca(w).vm.$emit('complete', { originalEvent: new Event('input'), query: 'Dipirona' })
    await flushPromises()
    expect(sugestoes(w)).toEqual(['Dipirona 400ml', 'Dipirona sódica 500 mg/mL'])

    busca(w).vm.$emit('complete', { originalEvent: new Event('input'), query: 'i' })
    await flushPromises()
    expect(sugestoes(w)).toContain('Dipirona 400ml')
    // Uma busca só: o filtro é na tela.
    expect(catalogos.buscarMedicamentos).toHaveBeenCalledTimes(1)
  })

  it('o escolhido mostra a faixa da espécie ou que o bulário não traz a espécie', async () => {
    const w = await abrir()

    await escolher(w, DIPIRONA_SODICA)
    expect(w.text()).toContain('Faixa usual da espécie: 25 a 25 mg/kg')

    await escolher(w, DIPIRONA_DA_CLINICA)
    expect(w.text()).toContain(
      'O bulário não traz dose para esta espécie: a referência é a faixa usual geral, de 1 a 2 mg/kg. Ao gravar, o sistema pede a sua confirmação.',
    )
  })

  it('o pedido ao gravar é o de antes: o medicamento, a dose e a via (a conta é do servidor)', async () => {
    receitas.criarPrescricao.mockResolvedValue({} as never)
    const w = await abrir()
    await escolher(w, DIPIRONA_SODICA)
    w.findComponent(InputNumber).vm.$emit('update:modelValue', 25)
    await flushPromises()

    await w.find('form').trigger('submit')
    await flushPromises()

    expect(receitas.criarPrescricao).toHaveBeenCalledWith(
      'at1',
      expect.objectContaining({
        medicamentoId: 'm-dipirona',
        mgPorKg: 25,
        via: 'INTRAVENOSA',
        versao: 3,
        dispositivoId: 'aba-1',
      }),
      { parceiroId: 'p1' },
    )
  })

  it('o "estou ciente" da faixa sem a dose da espécie não diz que a dose passa da faixa', async () => {
    receitas.criarPrescricao.mockRejectedValue(
      new ApiError('Confirme os avisos.', 422, undefined, undefined, {
        codigo: 'CONFIRMACAO_PENDENTE',
        detalhes: {
          avisos: ['FORA_DA_FAIXA'],
          detalhes: [
            { codigo: 'SEM_DOSE_DA_ESPECIE', bloqueante: false, cuidado: null, detalhe: null },
          ],
          faixa: { mgKgMin: 1, mgKgMax: 2, origem: 'GERAL', referencia: null },
        },
      }),
    )
    const w = await abrir()
    await escolher(w, DIPIRONA_DA_CLINICA)
    w.findComponent(InputNumber).vm.$emit('update:modelValue', 1.5)
    await flushPromises()

    await w.find('form').trigger('submit')
    await flushPromises()

    const pedido = w.find('.pg__pendencias').text()
    expect(pedido).toContain(
      'O bulário não traz dose para esta espécie: a referência é a faixa usual geral (1 a 2 mg/kg).',
    )
    expect(pedido).not.toContain('passa da faixa')
  })

  it('a dose acima da faixa da espécie continua com a frase de antes', async () => {
    receitas.criarPrescricao.mockRejectedValue(
      new ApiError('Confirme os avisos.', 422, undefined, undefined, {
        codigo: 'CONFIRMACAO_PENDENTE',
        detalhes: {
          avisos: ['FORA_DA_FAIXA'],
          detalhes: [{ codigo: 'ACIMA_DA_USUAL', bloqueante: false, cuidado: null, detalhe: null }],
          faixa: { mgKgMin: 25, mgKgMax: 25, origem: 'ESPECIE', referencia: 'REVISADA' },
        },
      }),
    )
    const w = await abrir()
    await escolher(w, DIPIRONA_SODICA)
    w.findComponent(InputNumber).vm.$emit('update:modelValue', 30)
    await flushPromises()

    await w.find('form').trigger('submit')
    await flushPromises()

    expect(w.find('.pg__pendencias').text()).toContain(
      'A dose passa da faixa usual da espécie (25 a 25 mg/kg).',
    )
  })
})
