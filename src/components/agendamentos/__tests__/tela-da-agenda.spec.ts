import { describe, expect, it } from 'vitest'

import {
  contasDaTelaDaAgenda,
  ESPERA_PADRAO_DA_TAXA_MS,
  esperaDaTaxa,
  taxaDaTelaExcedida,
  telaDaAgendaFaltou,
} from '@/components/agendamentos/tela-da-agenda'
import { ApiError } from '@/service/api'
import type { ContaResumo } from '@/service/parceiro/financeiro-integracoes-service'

const CONTA: ContaResumo = {
  id: 'conta-1',
  numero: 84,
  status: 'ABERTA',
  origem: 'ATENDIMENTO',
  totalCentavos: 16000,
  recebidoCentavos: 6000,
  saldoCentavos: 10000,
  itensSemPreco: 0,
} as ContaResumo

describe('contasDaTelaDaAgenda', () => {
  it('as contas que vieram na tela, por atendimento, sem pedir em lote', () => {
    const lido = contasDaTelaDaAgenda({
      contas: {
        ok: true,
        dados: {
          atendimentos: [
            { origemId: 'at-1', conta: CONTA },
            { origemId: 'at-2', conta: null },
            { origemId: 'at-3' },
          ],
          reservas: [],
        },
      },
    })

    expect(lido.emLote).toBe(false)
    expect(lido.contas).toEqual({ 'at-1': CONTA, 'at-2': null, 'at-3': null })
  })

  it('com contas.ok falso, pede em lote como antes', () => {
    expect(contasDaTelaDaAgenda({ contas: { ok: false, motivo: 'FALHOU' } })).toEqual({
      contas: {},
      emLote: true,
    })
  })

  it('sem caixa.operar a parte nem vem: nada a mostrar e nada a pedir', () => {
    expect(contasDaTelaDaAgenda({})).toEqual({ contas: {}, emLote: false })
  })
})

describe('os erros da tela', () => {
  const taxa = (detalhes: Record<string, unknown>) =>
    new ApiError('Muitas aberturas.', 429, 'Too Many Requests', undefined, {
      codigo: 'TELA_TAXA_EXCEDIDA',
      detalhes,
    })

  it('404 (API sem a rota) e 5xx caem nas rotas de sempre; o resto segue o erro de hoje', () => {
    expect(telaDaAgendaFaltou(new ApiError('Cannot GET', 404))).toBe(true)
    expect(telaDaAgendaFaltou(new ApiError('Erro interno', 502))).toBe(true)
    expect(telaDaAgendaFaltou(new ApiError('Sem permissão', 403, undefined, undefined, {}))).toBe(
      false,
    )
    expect(
      telaDaAgendaFaltou(
        new ApiError('Leitura grande', 400, undefined, undefined, {
          codigo: 'AGENDA_LEITURA_EXCEDIDA',
        }),
      ),
    ).toBe(false)
    expect(telaDaAgendaFaltou(new Error('outra coisa'))).toBe(false)
  })

  it('429 TELA_TAXA_EXCEDIDA espera o tempo que a API pediu', () => {
    const erro = taxa({ tela: 'agenda', limite: 600, tenteDeNovoEmSegundos: 42 })

    expect(taxaDaTelaExcedida(erro)).toBe(true)
    expect(esperaDaTaxa(erro)).toBe(42_000)
  })

  it('sem o tempo no 429, espera um minuto', () => {
    expect(esperaDaTaxa(taxa({}))).toBe(ESPERA_PADRAO_DA_TAXA_MS)
    expect(esperaDaTaxa(taxa({ tenteDeNovoEmSegundos: 'x' }))).toBe(ESPERA_PADRAO_DA_TAXA_MS)
  })

  it('outro 429 não é o da tela', () => {
    const outro = new ApiError('Muitas', 429, undefined, undefined, {
      codigo: 'LEITURA_APP_TAXA_EXCEDIDA',
    })
    expect(taxaDaTelaExcedida(outro)).toBe(false)
  })
})
