/**
 * A opção da busca do medicamento e a linha debaixo do escolhido (pedido de 20/12): o remédio sem
 * dose para a espécie aparece marcado, em vez de sumir da busca.
 */
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import i18n from '@/i18n'

import DoseNaEspecie from '../DoseNaEspecie.vue'
import MedicamentoDaBusca from '../MedicamentoDaBusca.vue'
import { CARPROFENO, DIPIRONA_DA_CLINICA, DIPIRONA_SODICA } from './catalogo-de-exemplo'

i18n.global.locale.value = 'pt'

const opcao = (props: InstanceType<typeof MedicamentoDaBusca>['$props']) =>
  mount(MedicamentoDaBusca, { props, global: { plugins: [i18n] } })
const dica = (props: InstanceType<typeof DoseNaEspecie>['$props']) =>
  mount(DoseNaEspecie, { props, global: { plugins: [i18n] } })

describe('MedicamentoDaBusca', () => {
  it('o nome, o princípio e a apresentação; com a dose da espécie, nada mais', () => {
    const w = opcao({ medicamento: DIPIRONA_SODICA, especie: 'CACHORRO' })
    expect(w.text()).toContain('Dipirona sódica 500 mg/mL')
    expect(w.text()).toContain('Dipirona · Solução injetável 500 mg/mL')
    expect(w.find('.mdb__marca').exists()).toBe(false)
  })

  it('sem a dose da espécie, a marca diz isso', () => {
    const w = opcao({ medicamento: DIPIRONA_DA_CLINICA, especie: 'CACHORRO' })
    expect(w.find('.mdb__marca').text()).toBe('Sem dose para esta espécie')
    expect(w.find('.mdb__marca i').classes()).toContain('ph-info')
  })

  it('a espécie contraindicada, com o ícone de proibido', () => {
    const w = opcao({ medicamento: CARPROFENO, especie: 'GATO' })
    expect(w.find('.mdb__marca').text()).toBe('Contraindicado nesta espécie')
    expect(w.find('.mdb__marca--risco i').classes()).toContain('ph-prohibit')
    expect(
      opcao({ medicamento: CARPROFENO, especie: 'CACHORRO' }).find('.mdb__marca').exists(),
    ).toBe(false)
  })

  it('sem a espécie do paciente, nenhuma marca', () => {
    expect(
      opcao({ medicamento: DIPIRONA_DA_CLINICA, especie: null }).find('.mdb__marca').exists(),
    ).toBe(false)
  })
})

describe('DoseNaEspecie', () => {
  it('com a dose da espécie, a faixa dela', () => {
    expect(dica({ medicamento: DIPIRONA_SODICA, especie: 'GATO' }).text()).toBe(
      'Faixa usual da espécie: 12,5 a 25 mg/kg',
    )
  })

  it('sem a dose da espécie, a faixa geral e, na receita e na internação, a confirmação', () => {
    expect(dica({ medicamento: DIPIRONA_DA_CLINICA, especie: 'CACHORRO' }).text()).toBe(
      'O bulário não traz dose para esta espécie: a referência é a faixa usual geral, de 1 a 2 mg/kg.',
    )
    expect(
      dica({ medicamento: DIPIRONA_DA_CLINICA, especie: 'CACHORRO', pedeConfirmacao: true }).text(),
    ).toBe(
      'O bulário não traz dose para esta espécie: a referência é a faixa usual geral, de 1 a 2 mg/kg. Ao gravar, o sistema pede a sua confirmação.',
    )
    const semGeral = { ...DIPIRONA_DA_CLINICA, doseUsualMgKg: { min: 0, max: 0 } }
    expect(dica({ medicamento: semGeral, especie: 'CACHORRO' }).text()).toBe(
      'O bulário não traz dose para esta espécie nem uma faixa usual geral.',
    )
  })

  it('a espécie contraindicada, com a nota do bulário', () => {
    expect(dica({ medicamento: CARPROFENO, especie: 'GATO', pedeConfirmacao: true }).text()).toBe(
      'Contraindicado nesta espécie. Ao gravar, o sistema pede a sua confirmação.',
    )
    const comNota = {
      ...CARPROFENO,
      doses: CARPROFENO.doses.map((d) =>
        d.especie === 'GATO' ? { ...d, nota: 'Tóxico em gatos.' } : d,
      ),
    }
    expect(dica({ medicamento: comNota, especie: 'GATO' }).text()).toBe(
      'Contraindicado nesta espécie: Tóxico em gatos.',
    )
  })

  it('sem a espécie do paciente, nada', () => {
    expect(dica({ medicamento: DIPIRONA_DA_CLINICA, especie: null }).text()).toBe('')
  })
})
