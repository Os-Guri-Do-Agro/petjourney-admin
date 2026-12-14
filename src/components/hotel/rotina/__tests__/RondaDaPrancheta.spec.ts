/**
 * A ronda em "Sem registro" (pedido do Luís, 14/12/2026: a Rotina lotou depois de dias sem uso). A
 * pendente que passou das 12 horas é só para ler: diz "Sem registro", não oferece "Feito", "Não
 * feito" nem "Marcar as N", e só o remédio leva o vermelho. Fora dessa caixa, a mesma ronda continua
 * oferecendo as marcações.
 */
import { mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { describe, expect, it } from 'vitest'

import i18n from '@/i18n'
import type { RondaDaPrancheta, TarefaDaPrancheta } from '@/service/parceiro/hotel-rotina-service'

import Ronda from '../RondaDaPrancheta.vue'

i18n.global.locale.value = 'pt'

function linha(id: string, parcial: Partial<TarefaDaPrancheta> = {}): TarefaDaPrancheta {
  return {
    id,
    hospedagemId: `h-${id}`,
    pacienteNome: id,
    especie: 'CACHORRO',
    acomodacaoId: 'a1',
    acomodacaoNome: 'Baia 1',
    blocoId: 'b1',
    kind: 'AGUA',
    descricao: 'Água',
    previstaPara: '2026-12-12T07:00:00-03:00',
    dia: '2026-12-12',
    hora: '07:00',
    status: 'PENDENTE',
    situacao: 'ATRASADA',
    tempo: 'AGORA',
    motivo: null,
    observacao: null,
    executadaEm: null,
    executadaPorId: null,
    executadaPorNome: null,
    ...parcial,
  }
}

function montar(linhas: TarefaDaPrancheta[], semRegistro: boolean) {
  const kind = linhas[0]!.kind
  const ronda: RondaDaPrancheta = {
    chave: `2026-12-12|07:00|${kind}`,
    dia: '2026-12-12',
    hora: '07:00',
    kind,
    total: linhas.length,
    pendentes: linhas.length,
    aceitaLote: kind !== 'MEDICACAO',
    grupos: [{ blocoId: 'b1', nome: 'Canil', linhas }],
  }
  return mount(Ronda, {
    props: {
      ronda,
      outroDia: '',
      podeMarcar: true,
      meuId: 'prof-1',
      agoraMs: Date.parse('2026-12-14T17:30:00-03:00'),
      ocupada: null,
      semRegistro,
    },
    global: { plugins: [i18n, PrimeVue] },
  })
}

describe('a ronda em "Sem registro"', () => {
  it('diz "Sem registro" e não oferece marcação nenhuma', () => {
    const tela = montar([linha('Thor'), linha('Mel')], true)
    expect(tela.findAll('.ui-selo').map((selo) => selo.text())).toEqual([
      'Sem registro',
      'Sem registro',
    ])
    expect(tela.findAll('button')).toHaveLength(0)
    expect(tela.find('.ui-marca').exists()).toBe(false)
  })

  it('o remédio sem registro leva o vermelho', () => {
    const tela = montar([linha('Belinha', { kind: 'MEDICACAO', descricao: 'Enalapril' })], true)
    expect(tela.find('.ui-selo').classes()).toContain('ui-selo--risco')
    expect(tela.find('.rd__linha').classes()).toContain('ui-marca--risco')
  })

  it('fora de "Sem registro", a mesma ronda continua com as marcações', () => {
    const tela = montar([linha('Thor'), linha('Mel')], false)
    expect(tela.find('.ui-selo').text()).toBe('Atrasada')
    const rotulos = tela.findAll('button').map((botao) => botao.text())
    expect(rotulos).toContain('Marcar as 2')
    expect(rotulos.filter((rotulo) => rotulo === 'Feito')).toHaveLength(2)
  })
})
