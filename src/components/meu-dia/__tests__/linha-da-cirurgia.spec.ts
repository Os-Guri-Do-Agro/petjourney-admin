/**
 * A cirurgia do bloco `cirurgiasDeHoje` na pauta do Meu dia (PJ-8CW620): a pendência pinta a linha,
 * o clique abre a ficha cirúrgica do atendimento e o detalhe não leva nada clínico.
 */
import { describe, expect, it } from 'vitest'

import { linhaDaCirurgia } from '../useMeuDiaDaClinica'

const t = (chave: string, valores?: Record<string, unknown>) =>
  valores ? `${chave} ${JSON.stringify(valores)}` : chave

describe('linhaDaCirurgia', () => {
  it('a grave sem contato é risco e abre a ficha do atendimento', () => {
    const linha = linhaDaCirurgia(
      {
        id: 'at-1',
        pacienteId: 'pet-1',
        pacienteNome: 'Pipoca',
        quando: '2026-12-17T09:30:00-03:00',
        fase: 'RECUPERACAO',
        emergencia: true,
        pendencia: 'GRAVE_SEM_CONTATO',
      },
      t,
      '2026-12-17',
      'pt-BR',
    )
    expect(linha).toMatchObject({
      id: 'cirurgia-at-1',
      to: '/clinica/atendimento/at-1/cirurgia',
      frase: 'clinico.meuDia.pautaApi.cirurgia.GRAVE_SEM_CONTATO {"pet":"Pipoca"}',
      detalhe: 'cirurgia.fase.RECUPERACAO · cirurgia.emergencia · 09:30',
      tom: 'risco',
    })
  })

  it('a recuperação sem alta é atenção; a de outro dia mostra o dia', () => {
    const linha = linhaDaCirurgia(
      {
        id: 'at-2',
        pacienteNome: 'Fubá',
        quando: '2026-12-16T08:00:00-03:00',
        fase: 'RECUPERACAO',
        pendencia: 'SEM_FECHO',
      },
      t,
      '2026-12-17',
      'pt-BR',
    )
    expect(linha.tom).toBe('atencao')
    expect(linha.detalhe).toBe('cirurgia.fase.RECUPERACAO · 16 de dez.')
  })

  it('sem pendência, a cirurgia do dia fica neutra', () => {
    const linha = linhaDaCirurgia(
      {
        id: 'at-3',
        pacienteNome: 'Rex',
        quando: '2026-12-17T14:00:00-03:00',
        fase: 'PRE_OPERATORIO',
      },
      t,
      '2026-12-17',
      'pt-BR',
    )
    expect(linha.tom).toBe('neutro')
    expect(linha.frase).toBe('clinico.meuDia.pautaApi.cirurgia.doDia {"pet":"Rex"}')
  })
})
