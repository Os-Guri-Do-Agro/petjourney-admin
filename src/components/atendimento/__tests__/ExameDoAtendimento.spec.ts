/**
 * O peso de casa da ficha no exame (PJ-6FF6S8, guia "Atendimento"): `paciente.pesoDeCasa` aparece
 * como "de casa, 25/11" ao lado do campo de peso, e o campo do exame continua vazio. Sem o peso de
 * casa, nada aparece. A data, que a API manda em UTC, sai no fuso da clínica, e a frase pontua uma
 * vez só nos 6 idiomas (a data sérvia termina em ponto).
 *
 * O selo de cada vital sai da faixa que o servidor mandou, na hora; o valor fora do que a API
 * aceita diz que não salvou (PJ-22G29Q, 21/12/2026).
 */
import { mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import i18n from '@/i18n'
import type { Atendimento } from '@/service/parceiro/atendimentos-service'

import ExameDoAtendimento from '../ExameDoAtendimento.vue'
import { CHAVES_DOS_VITAIS, type ExameNaTela } from '../rascunho-do-atendimento'

/* O fuso da clínica, como `GET /parceiro/portal/estabelecimento` devolve. */
const fuso = vi.hoisted(() => ({ atual: 'America/Sao_Paulo' as string | undefined }))
vi.mock('@/composables/useFusoDaClinica', () => ({ useFusoDaClinica: () => ref(fuso.atual) }))

/* Como a API manda: em UTC. 23h06 de 25/11 em São Paulo. */
const EM_UTC = '2026-11-26T02:06:57.253Z'

i18n.global.locale.value = 'pt'

function vazio() {
  return { valor: null, naoAferido: false }
}

const SERVIDOR = {
  vitais: Object.fromEntries(
    CHAVES_DOS_VITAIS.map((chave) => [
      chave,
      { vital: chave, valor: null, naoAferido: false, status: 'SEM_REFERENCIA', faixa: null },
    ]),
  ),
  mucosas: null,
  hidratacao: null,
  observacao: null,
  sistemas: [],
  porte: null,
  faixaEtaria: null,
} as unknown as Atendimento['exameFisico']

function exame(): ExameNaTela {
  return {
    vitais: Object.fromEntries(CHAVES_DOS_VITAIS.map((chave) => [chave, vazio()])) as never,
    mucosas: null,
    hidratacao: null,
    observacao: null,
    sistemas: [],
  }
}

const montados: VueWrapper[] = []

function montar(pesoDaFicha: Atendimento['paciente']['pesoDeCasa']) {
  const wrapper = mount(ExameDoAtendimento, {
    props: {
      somenteLeitura: false,
      servidor: SERVIDOR,
      pesoDeCasa: null,
      pesoDaFicha,
      modelValue: exame(),
    },
    global: { plugins: [i18n, PrimeVue] },
  })
  montados.push(wrapper)

  return wrapper
}

afterEach(() => {
  montados.splice(0).forEach((w) => w.unmount())
  i18n.global.locale.value = 'pt'
  fuso.atual = 'America/Sao_Paulo'
})

describe('ExameDoAtendimento: o peso de casa da ficha', () => {
  it('aparece ao lado do peso como "de casa", sem preencher o exame', () => {
    const wrapper = montar({ pesoKg: 19.2, em: '2026-11-25T23:06:57-03:00' })

    expect(wrapper.get('[data-peso="da-ficha"]').text()).toBe(
      'Na ficha: 19,2 kg, de casa, 25/11. Não entra nos vitais nem na dose.',
    )
    expect((wrapper.get('#ex-peso').element as HTMLInputElement).value).toBe('')
    expect(wrapper.props('modelValue').vitais.peso).toEqual({ valor: null, naoAferido: false })
  })

  it('em en-GB: "at home, 25 Nov"', () => {
    i18n.global.locale.value = 'en-GB'
    const wrapper = montar({ pesoKg: 19.2, em: '2026-11-25T23:06:57-03:00' })

    expect(wrapper.get('[data-peso="da-ficha"]').text()).toBe(
      'On the record: 19.2 kg, at home, 25 Nov. Not used for vitals or doses.',
    )
  })

  it('a data em UTC sai no dia da clínica, nos 6 idiomas, com um ponto só', () => {
    const esperado: Record<string, string> = {
      pt: 'Na ficha: 19,2 kg, de casa, 25/11. Não entra nos vitais nem na dose.',
      en: 'On the record: 19.2 kg, at home, Nov 25. Not used for vitals or doses.',
      'en-GB': 'On the record: 19.2 kg, at home, 25 Nov. Not used for vitals or doses.',
      es: 'En la ficha: 19,2 kg, en casa, 25/11. No entra en los signos vitales ni en la dosis.',
      sr: 'U kartonu: 19,2 kg, kod kuće, 25.11. Ne ulazi u vitalne znake ni u dozu.',
      ar: 'في الملف: 19.2 كغ، في المنزل، 25\u200f/11. لا يدخل في العلامات الحيوية ولا في الجرعة.',
    }

    for (const [idioma, frase] of Object.entries(esperado)) {
      i18n.global.locale.value = idioma as typeof i18n.global.locale.value
      const texto = montar({ pesoKg: 19.2, em: EM_UTC }).get('[data-peso="da-ficha"]').text()

      /* O idioma junto, para a falha dizer qual. */
      expect({ idioma, texto }).toEqual({ idioma, texto: frase })
      expect({ idioma, pontoDuplo: texto.includes('..') }).toEqual({ idioma, pontoDuplo: false })
    }
  })

  it('sem o fuso da clínica (lendo ou falhou), o dia sai como antes', () => {
    fuso.atual = undefined

    expect(
      montar({ pesoKg: 19.2, em: '2026-11-25T23:06:57-03:00' })
        .get('[data-peso="da-ficha"]')
        .text(),
    ).toContain('de casa, 25/11.')
  })

  it('sem a data, só "de casa"; sem o peso de casa, nada', () => {
    expect(montar({ pesoKg: 19.2, em: null }).get('[data-peso="da-ficha"]').text()).toContain(
      '19,2 kg, de casa.',
    )
    expect(montar(null).find('[data-peso="da-ficha"]').exists()).toBe(false)
  })
})

/* -------------------------------------------- o selo do vital e o valor fora do aceito */

/** A faixa da temperatura do cão, como o `GET` do atendimento traz (mesmo sem valor). */
const FAIXA_DA_TEMPERATURA = { min: 37.5, max: 39.2, unidade: '°C', fonte: null }

function servidorCom(peso: number | null = 18) {
  return {
    ...SERVIDOR,
    vitais: {
      ...SERVIDOR.vitais,
      peso: {
        vital: 'PESO',
        valor: peso,
        naoAferido: false,
        status: 'SEM_REFERENCIA',
        faixa: null,
      },
      temperatura: {
        vital: 'TEMPERATURA',
        valor: null,
        naoAferido: false,
        status: 'NAO_AFERIDO',
        faixa: FAIXA_DA_TEMPERATURA,
      },
    },
  } as unknown as Atendimento['exameFisico']
}

function montarVitais(temperatura: number | null, { pesoNaTela = 18 as number | null } = {}) {
  const modelo = exame()
  modelo.vitais.peso = { valor: pesoNaTela, naoAferido: false }
  modelo.vitais.temperatura = { valor: temperatura, naoAferido: false }
  const wrapper = mount(ExameDoAtendimento, {
    props: { somenteLeitura: false, servidor: servidorCom(), pesoDeCasa: null, modelValue: modelo },
    global: { plugins: [i18n, PrimeVue] },
  })
  montados.push(wrapper)
  return wrapper
}

/** O selo e a faixa embaixo do campo da temperatura (`null` sem selo). */
function statusDaTemperatura(wrapper: VueWrapper) {
  const status = wrapper
    .get('#ex-temperatura')
    .element.closest('.eg__secao')!
    .querySelector('.ex__status')
  return status ? [...status.children].map((filho) => filho.textContent!.trim()).join(' ') : null
}

describe('ExameDoAtendimento: o selo do vital sai na hora (PJ-22G29Q)', () => {
  it('pela faixa que o servidor mandou, sem esperar gravar e reler', () => {
    expect(statusDaTemperatura(montarVitais(50))).toBe('Acima ref. 37,5 a 39,2 °C')
    expect(statusDaTemperatura(montarVitais(36))).toBe('Abaixo ref. 37,5 a 39,2 °C')
    /* O valor igual ao limite é "dentro", como no servidor. */
    expect(statusDaTemperatura(montarVitais(39.2))).toBe('Dentro ref. 37,5 a 39,2 °C')
  })

  it('com o peso da tela diferente do servidor, a faixa pode mudar: o selo espera a releitura', () => {
    expect(statusDaTemperatura(montarVitais(50, { pesoNaTela: 40 }))).toBeNull()
  })

  it('fora do que a API aceita: diz que não salvou, sem selo e sem prender o número no limite', () => {
    const wrapper = montarVitais(55)

    expect(wrapper.get('[data-fora-do-aceito]').text()).toBe(
      'Valor fora do permitido: aceita de 20,0 a 50,0 °C. Não foi salvo.',
    )
    expect(statusDaTemperatura(wrapper)).toBeNull()
    expect(wrapper.props('modelValue').vitais.temperatura.valor).toBe(55)
  })

  it('50 °C é aceito pela API: selo de acima, sem aviso de não salvo', () => {
    const wrapper = montarVitais(50)
    expect(wrapper.find('[data-fora-do-aceito]').exists()).toBe(false)
    expect(statusDaTemperatura(wrapper)).toBe('Acima ref. 37,5 a 39,2 °C')
  })
})
