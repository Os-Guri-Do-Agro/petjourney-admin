/**
 * O bloco do modelo inserido, na pergunta de número (PJ-22G29Q, 21/12/2026): fora dos limites, só a
 * recusa ("não foi salva"), sem o selo da referência ao lado (ele parecia dizer que o valor valia);
 * dentro dos limites e fora da referência, o selo. E o bloco diz "Inserido por", o mesmo verbo do
 * botão "Inserir modelo pronto" (PJ-IK2J56).
 */
import { mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, describe, expect, it } from 'vitest'

import i18n from '@/i18n'
import type {
  CampoAplicado,
  ModeloAplicado,
  ValorDoCampo,
} from '@/service/parceiro/modelos-no-atendimento-service'

import ModelosAplicados from '../ModelosAplicados.vue'
import type { Recusa } from '../useModelosNoAtendimento'

i18n.global.locale.value = 'pt'

const TEMPERATURA = {
  id: 'c-temp',
  ordem: 0,
  rotulo: 'Temperatura',
  tipo: 'NUMERO',
  obrigatorio: true,
  ajuda: null,
  unidade: '°C',
  minimo: 30,
  maximo: 45,
  referenciaMinima: 37.5,
  referenciaMaxima: 39.2,
  casasDecimais: 1,
  opcoes: [],
  valor: null,
  referencia: null,
} as unknown as CampoAplicado

const BLOCO = {
  id: 'ap-ex',
  secao: 'EXAME_FISICO',
  modeloId: 'mod-1',
  modeloNome: 'Exame QA',
  modeloVersao: 1,
  modeloEscopo: 'CLINICA',
  textoAnexado: null,
  ordem: 0,
  aplicadoEm: '2026-12-17T12:13:00-03:00',
  aplicadoPor: { profissionalId: 'p1', nome: 'Portal Demo' },
  campos: [TEMPERATURA],
} as unknown as ModeloAplicado

const montados: VueWrapper[] = []

function montar(valor: ValorDoCampo, recusas: Record<string, Recusa> = {}) {
  const wrapper = mount(ModelosAplicados, {
    props: {
      secao: 'EXAME_FISICO',
      aplicacoes: [BLOCO],
      somenteLeitura: false,
      removendo: null,
      valorDe: () => valor,
      recusas,
      faltando: new Set<string>(),
      destacarFaltas: false,
    },
    global: { plugins: [i18n, PrimeVue] },
  })
  montados.push(wrapper)
  return wrapper
}

afterEach(() => {
  montados.splice(0).forEach((w) => w.unmount())
})

describe('ModelosAplicados: a pergunta de número', () => {
  it('fora dos limites: só a recusa, sem o selo da referência', () => {
    const wrapper = montar(50, {
      'c-temp': { valor: '50', motivo: 'FORA_DOS_LIMITES', mensagem: '' },
    })

    expect(wrapper.get('[data-recusa]').text()).toBe(
      'Valor fora do permitido: aceita de 30,0 a 45,0. A resposta não foi salva.',
    )
    expect(wrapper.find('[data-referencia]').exists()).toBe(false)
  })

  it('dentro dos limites e acima da referência: o selo, sem recusa', () => {
    const wrapper = montar(40.5)

    expect(wrapper.get('[data-referencia]').text()).toBe('Acima da referência')
    expect(wrapper.find('[data-recusa]').exists()).toBe(false)
  })

  it('o bloco diz quem inseriu', () => {
    expect(montar(null).text()).toContain('Inserido por Portal Demo às 12:13')
  })
})
