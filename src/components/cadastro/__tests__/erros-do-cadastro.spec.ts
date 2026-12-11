/**
 * Os erros do cadastro pelo código (E2-01): o campo de cada um e, no 409 `RESPONSAVEL_EXISTENTE`
 * da reserva com hóspede novo (10/12/2026), quem já tem o contato e se dá para confirmar o novo.
 */
import { describe, expect, it } from 'vitest'

import { ApiError } from '@/service/api'

import { lerErroDoCadastro } from '../erros-do-cadastro'

const erro = (codigo: string, detalhes: Record<string, unknown> = {}, status = 400) =>
  new ApiError(`mensagem de ${codigo}`, status, undefined, undefined, { codigo, detalhes })

describe('lerErroDoCadastro', () => {
  it('o telefone repetido aponta o campo e deixa confirmar a pessoa nova', () => {
    const lido = lerErroDoCadastro(
      erro(
        'RESPONSAVEL_EXISTENTE',
        {
          motivo: 'TELEFONE',
          clienteExistente: { id: 'c9', nome: 'Ana Souza', telefoneMascarado: '•••• 7766' },
          podeConfirmar: true,
        },
        409,
      ),
      'genérico',
    )

    expect(lido).toMatchObject({
      codigo: 'RESPONSAVEL_EXISTENTE',
      mensagem: 'mensagem de RESPONSAVEL_EXISTENTE',
      campo: 'telefone',
      responsavelExistente: {
        motivo: 'TELEFONE',
        id: 'c9',
        nome: 'Ana Souza',
        telefoneMascarado: '•••• 7766',
        podeConfirmar: true,
      },
    })
  })

  it('o CPF repetido é a mesma pessoa: não se confirma', () => {
    const lido = lerErroDoCadastro(
      erro(
        'RESPONSAVEL_EXISTENTE',
        { motivo: 'CPF', clienteExistente: { id: 'c9', nome: 'Ana Souza' }, podeConfirmar: false },
        409,
      ),
      'genérico',
    )

    expect(lido.campo).toBe('cpf')
    expect(lido.responsavelExistente).toMatchObject({
      motivo: 'CPF',
      telefoneMascarado: null,
      podeConfirmar: false,
    })
  })

  it('sem o cliente que já existe, fica só a mensagem', () => {
    const lido = lerErroDoCadastro(erro('RESPONSAVEL_EXISTENTE', {}, 409), 'genérico')

    expect(lido.responsavelExistente).toBeUndefined()
    expect(lido.campo).toBeUndefined()
  })

  it('os outros códigos seguem como antes', () => {
    expect(lerErroDoCadastro(erro('CPF_INVALIDO'), 'genérico').campo).toBe('cpf')
    expect(
      lerErroDoCadastro(erro('TELEFONE_INVALIDO', { campo: 'telefoneSecundario' }), 'genérico')
        .campo,
    ).toBe('telefoneSecundario')
    expect(
      lerErroDoCadastro(erro('CPF_JA_CADASTRADO', { clienteId: 'c3' }), 'genérico'),
    ).toMatchObject({ campo: 'cpf', clienteId: 'c3' })
    expect(lerErroDoCadastro(new Error(''), 'genérico').mensagem).toBe('genérico')
  })
})
