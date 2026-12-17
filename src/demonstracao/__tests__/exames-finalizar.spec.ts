/**
 * O modo demonstração responde finalizar, retificar, contato e liberar como a API (PJ-9SZOMI): o
 * valor ganha a marca congelada, a retificação guarda o antigo e não tira a marca de crítico, e a
 * versão nova não herda a liberação.
 */
import { describe, expect, it } from 'vitest'

import {
  criarPedido,
  finalizar,
  gravarRascunho,
  liberar,
  onde,
  pedido,
  registrarColeta,
  registrarContatoDoResultado,
  retificar,
} from '../dados/exames'

const QUEM = { nome: 'Dra. Marina', crmv: '21847-SP' }

function resultadoFinalCritico() {
  const novo = criarPedido(
    {
      atendimentoId: 'at-1',
      pacienteId: 'pac-1',
      pacienteNome: 'Paçoca',
      solicitadoPor: 'Dra. Marina',
      exames: [{ nome: 'Função renal' }],
    },
    null,
  )
  const p = pedido(novo.id)!
  registrarColeta(p, null)
  const exame = p.exames[0]!
  const rascunho = gravarRascunho(p, exame, {
    versao: 0,
    criticoManual: true,
    valores: [
      {
        nome: 'Creatinina',
        tipoValor: 'NUMERICO',
        valorNumero: 2.4,
        faixaMin: 0.8,
        faixaMax: 1.8,
      },
    ],
  })
  return { p, exame, r: finalizar(rascunho, p, exame, QUEM) }
}

describe('demonstração: o resultado finalizado', () => {
  it('finaliza com a marca do valor, a assinatura e o pedido concluído', () => {
    const { p, r } = resultadoFinalCritico()

    expect(r.status).toBe('FINAL')
    expect(r.valores[0]?.flag).toBe('ACIMA')
    expect(r.temCritico).toBe(true)
    expect(r.finalizadoPorCrmv).toBe('21847-SP')
    expect(p.status).toBe('CONCLUIDO')
  })

  it('o contato e a liberação gravam uma vez', () => {
    const { r } = resultadoFinalCritico()

    registrarContatoDoResultado(r, 'TELEFONE')
    const depoisDoContato = r.versao
    registrarContatoDoResultado(r, 'MENSAGEM')
    expect(r.contatoCanal).toBe('TELEFONE')
    expect(r.versao).toBe(depoisDoContato)

    liberar(r)
    const liberadoEm = r.liberadoEm
    liberar(r)
    expect(r.liberadoEm).toBe(liberadoEm)
  })

  it('a retificação guarda o antigo, continua crítica e precisa ser liberada de novo', () => {
    const { p, exame, r } = resultadoFinalCritico()
    registrarContatoDoResultado(r, 'TELEFONE')
    liberar(r)

    const novo = retificar(
      r,
      p,
      exame,
      {
        versao: r.versao,
        motivo: '  Creatinina digitada errada ',
        criticoManual: false,
        valores: [{ nome: 'Creatinina', tipoValor: 'NUMERICO', valorNumero: 2.2 }],
      },
      QUEM,
    )

    expect(r.status).toBe('RETIFICADO')
    expect(r.retificadoPorId).toBe(novo.id)
    expect(novo).toMatchObject({
      status: 'FINAL',
      retificaId: r.id,
      motivoRetificacao: 'Creatinina digitada errada',
      temCritico: true,
      contatoRegistradoEm: null,
      liberadoEm: null,
    })
    expect(onde(novo.id)?.exame.resultadoId).toBe(novo.id)
  })
})
