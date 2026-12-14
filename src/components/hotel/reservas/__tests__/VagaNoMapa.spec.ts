/**
 * O ladrilho do mapa do hotel com o aviso no lugar do que ele não tem (pedido do Luís, 14/12/2026:
 * "os cards do mesmo tamanho; mantém as informações, mas se não tem, põe aviso no lugar, que assim
 * não fica espaço em branco"). A livre diz que não há reserva e leva o "Reservar aqui" dentro do
 * aviso; a que tem uma ou duas reservas diz que não há outra; com três, o teto da API, não há
 * aviso, porque pode haver mais.
 */
import { mount, RouterLinkStub } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { describe, expect, it } from 'vitest'

import i18n from '@/i18n'
import type { VagaDoMapa } from '@/service/parceiro/hotel-reservas-service'

import VagaNoMapa from '../VagaNoMapa.vue'

i18n.global.locale.value = 'pt'

type Conflito = VagaDoMapa['conflitos'][number]

const conflito = (n: number): Conflito =>
  ({
    reservaId: `r${n}`,
    status: 'CONFIRMADA',
    entrada: `2026-12-1${n}T11:00:00.000Z`,
    saida: `2026-12-1${n + 1}T15:00:00.000Z`,
    atrasada: false,
    soHigienizacao: false,
  }) as Conflito

function ladrilho(vaga: Partial<VagaDoMapa>, podeReservar = true) {
  return mount(VagaNoMapa, {
    props: {
      vaga: {
        acomodacaoId: 'a1',
        nome: 'Suíte 2',
        blocoId: 'canil',
        tipoId: 't',
        situacao: 'LIVRE',
        impedimentos: [],
        conflitos: [],
        ...vaga,
      } as VagaDoMapa,
      acomodacao: null,
      hoje: '2026-12-14',
      nomes: null,
      contas: null,
      podeReservar,
    },
    global: { plugins: [i18n, PrimeVue], stubs: { RouterLink: RouterLinkStub } },
  })
}

describe('VagaNoMapa: o aviso no lugar do que falta', () => {
  it('a livre diz que não há reserva e leva o "Reservar aqui" dentro do aviso', async () => {
    const w = ladrilho({})
    const aviso = w.get('.vm__aviso')
    expect(aviso.text()).toContain('Nenhuma reserva no período')

    const reservar = aviso.get('button')
    expect(reservar.attributes('aria-label')).toBe('Reservar Suíte 2')
    await reservar.trigger('click')
    expect(w.emitted('reservar')).toHaveLength(1)
  })

  it('sem poder reservar, o aviso fica, sem o botão', () => {
    const w = ladrilho({}, false)
    expect(w.get('.vm__aviso').text()).toContain('Nenhuma reserva no período')
    expect(w.find('.vm__aviso button').exists()).toBe(false)
  })

  it('com uma ou duas reservas, diz que não há outra no período', () => {
    for (const conflitos of [[conflito(1)], [conflito(1), conflito(3)]]) {
      const w = ladrilho({ situacao: 'RESERVADA', impedimentos: ['OCUPADA'], conflitos })
      expect(w.findAll('.vm__estadias li')).toHaveLength(conflitos.length)
      expect(w.get('.vm__aviso').text()).toContain('Nenhuma outra reserva no período')
      expect(w.find('.vm__aviso button').exists()).toBe(false)
    }
  })

  it('com três reservas, o teto da API, não há aviso: pode haver mais', () => {
    const w = ladrilho({
      situacao: 'RESERVADA',
      impedimentos: ['OCUPADA'],
      conflitos: [conflito(1), conflito(3), conflito(5)],
    })
    expect(w.findAll('.vm__estadias li')).toHaveLength(3)
    expect(w.find('.vm__aviso').exists()).toBe(false)
  })

  it('fora de operação, sem reserva: não aceita reservas no período', () => {
    const w = ladrilho({ situacao: 'FORA_DE_OPERACAO', impedimentos: ['INATIVA'] })
    expect(w.get('.vm__aviso').text()).toContain('Não aceita reservas no período')
    expect(w.find('.vm__aviso button').exists()).toBe(false)
  })
})
