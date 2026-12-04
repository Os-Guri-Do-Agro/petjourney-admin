/**
 * A forma do pagamento que entra junto com outra ação (PJ-OJJOMM): só os campos da forma
 * escolhida, nunca nulos; o que falta escolher; o troco; e a chave que nunca usa os prefixos que a
 * API guarda para si (`hotel-` e `pix-`).
 */
import { describe, expect, it } from 'vitest'

import {
  escolhaVazia,
  faltaNaEscolha,
  FORMAS_JUNTO,
  novaChaveDoPagamento,
  pagamentoDaEscolha,
  trocoDaEscolha,
  type EscolhaDaForma,
} from '../forma-do-pagamento'

const com = (extra: Partial<EscolhaDaForma>): EscolhaDaForma => ({ ...escolhaVazia(), ...extra })

describe('forma do pagamento', () => {
  it('dinheiro leva o valor entregue só quando há', () => {
    expect(pagamentoDaEscolha(com({ entregue: 200 }), 'k1')).toEqual({
      forma: 'DINHEIRO',
      chaveIdempotencia: 'k1',
      valorEntregueCentavos: 20000,
    })
    expect(pagamentoDaEscolha(com({}), 'k1')).toEqual({
      forma: 'DINHEIRO',
      chaveIdempotencia: 'k1',
    })
  })

  it('cartão de crédito leva a maquininha, as parcelas e o que foi preenchido', () => {
    const corpo = pagamentoDaEscolha(
      com({
        forma: 'CARTAO_CREDITO',
        maquininhaId: 'm1',
        bandeira: 'VISA',
        parcelas: 3,
        nsu: ' 123 ',
        contaFinanceiraId: 'b1',
      }),
      'k2',
    )
    expect(corpo).toEqual({
      forma: 'CARTAO_CREDITO',
      chaveIdempotencia: 'k2',
      maquininhaId: 'm1',
      bandeira: 'VISA',
      parcelas: 3,
      nsu: '123',
    })
  })

  it('Pix leva a conta onde cai; o débito não leva parcelas', () => {
    expect(
      pagamentoDaEscolha(com({ forma: 'PIX', contaFinanceiraId: 'b1', maquininhaId: 'm1' }), 'k3'),
    ).toEqual({ forma: 'PIX', chaveIdempotencia: 'k3', contaFinanceiraId: 'b1' })
    expect(
      pagamentoDaEscolha(com({ forma: 'CARTAO_DEBITO', maquininhaId: 'm1', parcelas: 4 }), 'k4'),
    ).toEqual({ forma: 'CARTAO_DEBITO', chaveIdempotencia: 'k4', maquininhaId: 'm1' })
  })

  it('o que falta: dinheiro entregue a menos, cartão sem maquininha, convênio sem qual', () => {
    expect(faltaNaEscolha(com({ entregue: 50 }), 10000)).toBe('ENTREGUE_CURTO')
    expect(faltaNaEscolha(com({ entregue: 100 }), 10000)).toBe('')
    expect(faltaNaEscolha(com({ forma: 'CARTAO_CREDITO' }), 10000)).toBe('SEM_MAQUININHA')
    expect(faltaNaEscolha(com({ forma: 'CONVENIO' }), 10000)).toBe('SEM_CONVENIO')
    expect(faltaNaEscolha(com({ forma: 'PIX' }), 10000)).toBe('')
  })

  it('o troco é o que passa do que entra, só no dinheiro', () => {
    expect(trocoDaEscolha(com({ entregue: 200 }), 15000)).toBe(5000)
    expect(trocoDaEscolha(com({ entregue: 100 }), 15000)).toBe(0)
    expect(trocoDaEscolha(com({ forma: 'PIX', entregue: 200 }), 15000)).toBe(0)
  })

  it('a chave nunca começa com hotel- nem pix- e cabe no formato da API', () => {
    for (let i = 0; i < 50; i++) {
      const chave = novaChaveDoPagamento()
      expect(chave).toMatch(/^[A-Za-z0-9_-]{8,80}$/)
      expect(chave.startsWith('hotel-') || chave.startsWith('pix-')).toBe(false)
    }
  })

  it('o crédito do cliente não entra junto (o haver se usa na conta)', () => {
    expect(FORMAS_JUNTO).not.toContain('CREDITO_DO_CLIENTE')
    expect(FORMAS_JUNTO).toContain('PIX')
  })
})
