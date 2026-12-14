/**
 * Os espaços pelo que o `GET /parceiro/portal/eu` diz (14/12/2026).
 *
 * A casa só de Hotel via um espaço Clínica feito de Caixa, Pacientes e do financeiro, porque essas
 * telas abrem com a Clínica ou com o Hotel (`QUALQUER`). Agora a Clínica só existe com o módulo
 * clínico, o dinheiro da casa tem o espaço Financeiro e, sem Clínica, Pacientes mora no Hotel.
 */

import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'

import { useAppNavigation } from '@/composables/useAppNavigation'
import i18n from '@/i18n'
import type { EuNoParceiro, ModuloDoPortal, Permissao } from '@/service/parceiro/acesso-service'
import { useParceiroStore } from '@/stores/parceiro'

import { localizar, montarEspacos, type Espaco } from '../espacos'

i18n.global.locale.value = 'pt'

const montados: VueWrapper[] = []

/** A dona: lê a agenda, o prontuário, os pacientes, o hotel e o dinheiro. */
const PERMISSOES: Permissao[] = [
  'agenda.ler',
  'prontuario.ler',
  'paciente.ler',
  'paciente.escrever',
  'hotel.ler',
  'hotel.reserva',
  'financeiro.ler',
  'caixa.operar',
  'precos.gerir',
  'fiscal.emitir',
  'repasse.proprio',
]

function modulo(nome: ModuloDoPortal['modulo'], ligado: boolean) {
  return {
    modulo: nome,
    status: ligado ? 'ATIVO' : null,
    ativoAte: null,
    podeLer: ligado,
    podeEscrever: ligado,
    motivoSomenteLeitura: null,
    podeSolicitar: !ligado,
    origem: ligado ? 'PLANO' : null,
    desligadoPeloDono: false,
    podeLigar: false,
    ligarVira: null,
    bloqueioAoLigar: ligado ? 'MODULO_JA_ATIVO' : 'MODULO_FORA_DA_CATEGORIA',
    podeDesligar: false,
  } satisfies ModuloDoPortal
}

function menuDa(casa: { clinica: boolean; hotel: boolean }) {
  const store = useParceiroStore()

  store.eu = {
    papel: 'DONO',
    permissoes: PERMISSOES,
    modulos: [modulo('CLINICA', casa.clinica), modulo('HOTEL', casa.hotel)],
    elegiveis: [],
  } as unknown as EuNoParceiro

  let navegacao: ReturnType<typeof useAppNavigation> | undefined

  montados.push(
    mount(
      defineComponent({
        setup() {
          navegacao = useAppNavigation()
          return () => null
        },
      }),
      { global: { plugins: [i18n] } },
    ),
  )

  const secoes = navegacao!.navigationSections.value
  const espacos = montarEspacos(secoes, (chave) => i18n.global.t(chave))

  return { secoes, espacos }
}

function espaco(espacos: Espaco[], id: string) {
  const achado = espacos.find((item) => item.id === id)

  if (!achado) {
    throw new Error(`sem o espaço ${id}`)
  }

  return achado
}

const DINHEIRO = ['caixa', 'financeiro', 'repasses', 'recebiveis', 'notas-fiscais']

beforeEach(() => {
  setActivePinia(createPinia())
  window.localStorage.clear()
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('rede desligada no teste'))),
  )
})

afterEach(() => {
  while (montados.length) {
    montados.pop()?.unmount()
  }

  vi.unstubAllGlobals()
})

describe('casa só de Hotel', () => {
  it('não tem espaço Clínica: Hotel, Financeiro e Portal', () => {
    const { secoes, espacos } = menuDa({ clinica: false, hotel: true })

    expect(secoes.some((secao) => secao.id === 'clinical')).toBe(false)
    expect(espacos.map((item) => item.id)).toEqual(['hotel', 'financeiro', 'portal'])
  })

  it('põe Pacientes no Dia a dia do Hotel, com a ficha junto', () => {
    const { espacos } = menuDa({ clinica: false, hotel: true })
    const hotel = espaco(espacos, 'hotel')

    expect(hotel.secoes.find((secao) => secao.id === 'dia')?.destinos.map((d) => d.id)).toEqual([
      'hoje',
      'reservas',
      'pacientes',
    ])
    expect(hotel.destinos.find((d) => d.id === 'pacientes')?.rotulo).toBe('Pacientes')

    const ficha = localizar(espacos, '/clinica/paciente/pet-mel/resumo')
    expect(ficha.espaco?.id).toBe('hotel')
    expect(ficha.destino?.id).toBe('pacientes')
  })

  it('leva o dinheiro para o espaço Financeiro, no verde da casa', () => {
    const { espacos } = menuDa({ clinica: false, hotel: true })
    const financeiro = espaco(espacos, 'financeiro')

    expect(financeiro.rotulo).toBe('Financeiro')
    expect(financeiro.lugar).toBe('pets')
    expect(
      financeiro.secoes.map((secao) => [secao.rotulo, secao.destinos.map((d) => d.id)]),
    ).toEqual([
      ['Dia a dia', ['caixa']],
      ['Gestão', ['financeiro', 'repasses', 'recebiveis', 'notas-fiscais']],
    ])
    expect(localizar(espacos, '/clinica/financeiro/a-pagar').espaco?.id).toBe('financeiro')
  })
})

describe('casa com Clínica e Hotel', () => {
  it('Clínica, Hotel, Financeiro e Portal, nesta ordem', () => {
    const { espacos } = menuDa({ clinica: true, hotel: true })

    expect(espacos.map((item) => item.id)).toEqual(['clinica', 'hotel', 'financeiro', 'portal'])
  })

  it('a Clínica fica sem o dinheiro e com Pacientes; o Hotel, sem Pacientes', () => {
    const { espacos } = menuDa({ clinica: true, hotel: true })
    const clinica = espaco(espacos, 'clinica').destinos.map((d) => d.id)
    const hotel = espaco(espacos, 'hotel').destinos.map((d) => d.id)

    expect(clinica).toContain('pacientes')
    expect(clinica.filter((id) => DINHEIRO.includes(id))).toEqual([])
    expect(hotel).not.toContain('pacientes')
    expect(localizar(espacos, '/clinica/paciente/pet-mel/resumo').espaco?.id).toBe('clinica')
  })
})

describe('casa só de Clínica', () => {
  it('Clínica com Pacientes, o Financeiro à parte e nenhum Hotel', () => {
    const { espacos } = menuDa({ clinica: true, hotel: false })

    expect(espacos.map((item) => item.id)).toEqual(['clinica', 'financeiro', 'portal'])
    expect(espaco(espacos, 'clinica').destinos.map((d) => d.id)).toContain('pacientes')
  })
})

describe('casa sem Clínica nem Hotel', () => {
  it('só o Portal: o dinheiro e Pacientes abrem com um dos dois módulos', () => {
    const { espacos } = menuDa({ clinica: false, hotel: false })

    expect(espacos.map((item) => item.id)).toEqual(['portal'])
  })
})
