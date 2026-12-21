/**
 * A busca do medicamento na prescrição da internação (pedido de 20/12): ia com a espécie, e o
 * remédio sem dose cadastrada para ela sumia. A espécie não fazia mais nada aqui (a conta é do
 * servidor, sobre o peso de entrada): agora a busca vai sem ela, o catálogo pequeno vem inteiro, o
 * sem dose para a espécie aparece marcado, e o "estou ciente" da faixa diz o motivo certo.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import AutoComplete from 'primevue/autocomplete'
import PrimeVue from 'primevue/config'
import InputNumber from 'primevue/inputnumber'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n from '@/i18n'
import { ApiError } from '@/service/api'
import type { Medicamento } from '@/service/parceiro/catalogos-service'
import type { PrescricaoDaInternacao } from '@/service/parceiro/plantao-da-internacao-service'

import { CATALOGO_DE_EXEMPLO, METRONIDAZOL_QA } from '../../catalogo/__tests__/catalogo-de-exemplo'
import PrescricaoNaInternacaoGaveta from '../PrescricaoNaInternacaoGaveta.vue'

type Catalogos = typeof import('@/service/parceiro/catalogos-service')
type Plantao = typeof import('@/service/parceiro/plantao-da-internacao-service')

const catalogos = vi.hoisted(() => ({
  buscarMedicamentos: vi.fn<Catalogos['buscarMedicamentos']>(),
}))
const plantao = vi.hoisted(() => ({
  prescreverNaInternacao: vi.fn<Plantao['prescreverNaInternacao']>(),
}))

vi.mock('@/service/parceiro/catalogos-service', async (importOriginal) => ({
  ...(await importOriginal<Catalogos>()),
  ...catalogos,
}))
vi.mock('@/service/parceiro/plantao-da-internacao-service', async (importOriginal) => ({
  ...(await importOriginal<Plantao>()),
  ...plantao,
}))
vi.mock('@/composables/useParceiroPortal', () => ({
  useParceiroPortal: () => ({ parceiroQuery: () => ({ parceiroId: 'p1' }) }),
}))
vi.mock('@/composables/useSeloDeAssinatura', () => ({
  useSeloDeAssinatura: () => ({ atoAguarda: () => false, motivo: { value: null } }),
  motivoDaRecusa: () => null,
}))

i18n.global.locale.value = 'pt'

const montados: VueWrapper[] = []

async function abrir(substitui: PrescricaoDaInternacao | null = null) {
  const wrapper = mount(PrescricaoNaInternacaoGaveta, {
    props: {
      internacaoId: 'int1',
      especie: 'CACHORRO',
      peso: { pesoBaseKg: 10, aferidoHaDias: 0 } as never,
      substitui,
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

beforeEach(() => {
  catalogos.buscarMedicamentos.mockReset().mockResolvedValue(CATALOGO_DE_EXEMPLO)
  plantao.prescreverNaInternacao.mockReset()
})

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
})

describe('PrescricaoNaInternacaoGaveta: a busca do medicamento', () => {
  it('ao abrir, o catálogo vem inteiro e sem a espécie; "metro" acha o da clínica sem dose', async () => {
    const w = await abrir()

    expect(catalogos.buscarMedicamentos).toHaveBeenCalledWith({ limite: 50 }, { parceiroId: 'p1' })
    expect(busca(w).props('completeOnFocus')).toBe(true)
    busca(w).vm.$emit('complete', { originalEvent: new Event('input'), query: 'metro' })
    await flushPromises()
    expect((busca(w).props('suggestions') as Medicamento[]).map((m) => m.nome)).toEqual([
      'Metronidazol 250 mg QA 17/12',
    ])
  })

  it('a troca da dose fica no mesmo medicamento: nem busca o catálogo', async () => {
    await abrir({
      id: 'pr1',
      kind: 'MEDICAMENTO',
      medicamentoId: 'm-metro-qa',
      descricao: 'Metronidazol 250 mg QA 17/12',
      via: 'ORAL',
      dose: { mgPorKg: 15 },
      frequenciaHoras: 12,
      observacao: null,
    } as unknown as PrescricaoDaInternacao)

    expect(catalogos.buscarMedicamentos).not.toHaveBeenCalled()
  })

  it('escolhido sem dose da espécie: a tela avisa antes, e o "estou ciente" diz o motivo certo', async () => {
    plantao.prescreverNaInternacao.mockRejectedValue(
      new ApiError('Confirme os avisos.', 422, undefined, undefined, {
        codigo: 'CONFIRMACAO_PENDENTE',
        detalhes: {
          avisos: ['FORA_DA_FAIXA'],
          detalhes: [
            { codigo: 'SEM_DOSE_DA_ESPECIE', bloqueante: false, cuidado: null, detalhe: null },
          ],
          faixa: { mgKgMin: 10, mgKgMax: 25, origem: 'GERAL', referencia: null },
        },
      }),
    )
    const w = await abrir()
    busca(w).vm.$emit('update:modelValue', METRONIDAZOL_QA)
    await flushPromises()
    expect(w.text()).toContain(
      'O bulário não traz dose para esta espécie: a referência é a faixa usual geral, de 10 a 25 mg/kg. Ao gravar, o sistema pede a sua confirmação.',
    )

    w.findComponent(InputNumber).vm.$emit('update:modelValue', 15)
    await flushPromises()
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(plantao.prescreverNaInternacao).toHaveBeenCalledWith(
      'int1',
      expect.objectContaining({ medicamentoId: 'm-metro-qa', via: 'ORAL', mgPorKg: 15 }),
      expect.any(String),
      { parceiroId: 'p1' },
    )
    expect(w.find('.pi__pendencias').text()).toContain(
      'O bulário não traz dose para esta espécie: a referência é a faixa usual geral (10 a 25 mg/kg).',
    )
  })
})
