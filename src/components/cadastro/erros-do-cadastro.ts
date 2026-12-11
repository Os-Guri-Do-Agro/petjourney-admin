/**
 * Os erros do cadastro (E2-01) pelo código: o que vai para um campo e o que vai para o aviso.
 *
 * - `TELEFONE_INVALIDO` traz `campo` (telefone, telefoneSecundario, emergenciaTelefone);
 * - `CPF_INVALIDO` é do campo CPF;
 * - `CPF_JA_CADASTRADO` traz o `clienteId` do cliente que já tem esse CPF, para "usar este";
 * - `RESPONSAVEL_EXISTENTE` (409 da reserva do hotel com hóspede novo, 10/12/2026): o responsável
 *   novo tem o telefone ou o CPF de um cliente da casa. Vem com o `motivo`, o `clienteExistente`
 *   (id, nome e o telefone só com o final) e o `podeConfirmar` (só no telefone: o casal com o mesmo
 *   celular pode ser outra pessoa; o CPF igual é a mesma);
 * - o resto mostra a `message` da API, que já vem traduzida.
 */
import { ApiError } from '@/service/api'

/** Quem já tem o telefone ou o CPF do responsável novo (`RESPONSAVEL_EXISTENTE`). */
export type ResponsavelExistente = {
  motivo: 'CPF' | 'TELEFONE'
  id: string
  nome: string
  /** Só o final, como a API manda ("•••• 4321"). */
  telefoneMascarado: string | null
  podeConfirmar: boolean
}

export type ErroDoCadastro = {
  codigo: string
  mensagem: string
  campo?: string
  /** `CPF_JA_CADASTRADO`: o cliente que já tem o CPF. */
  clienteId?: string
  /** `RESPONSAVEL_EXISTENTE`: o cliente da casa com o mesmo telefone ou CPF. */
  responsavelExistente?: ResponsavelExistente
}

function lerResponsavelExistente(
  detalhes: Readonly<Record<string, unknown>>,
): ResponsavelExistente | undefined {
  const cliente = detalhes.clienteExistente as Record<string, unknown> | null | undefined
  const motivo = detalhes.motivo

  if (!cliente || typeof cliente.id !== 'string' || (motivo !== 'CPF' && motivo !== 'TELEFONE')) {
    return undefined
  }

  return {
    motivo,
    id: cliente.id,
    nome: typeof cliente.nome === 'string' ? cliente.nome : '',
    telefoneMascarado:
      typeof cliente.telefoneMascarado === 'string' ? cliente.telefoneMascarado : null,
    podeConfirmar: detalhes.podeConfirmar === true,
  }
}

export function lerErroDoCadastro(err: unknown, generico: string): ErroDoCadastro {
  if (!(err instanceof ApiError)) {
    return { codigo: '', mensagem: err instanceof Error && err.message ? err.message : generico }
  }

  const codigo = err.codigo ?? ''
  const detalhes = err.detalhes ?? {}
  const responsavelExistente =
    codigo === 'RESPONSAVEL_EXISTENTE' ? lerResponsavelExistente(detalhes) : undefined
  const campo =
    codigo === 'CPF_INVALIDO' || codigo === 'CPF_JA_CADASTRADO'
      ? 'cpf'
      : responsavelExistente
        ? responsavelExistente.motivo === 'CPF'
          ? 'cpf'
          : 'telefone'
        : typeof detalhes.campo === 'string'
          ? detalhes.campo
          : undefined

  return {
    codigo,
    mensagem: err.message || generico,
    campo,
    clienteId: typeof detalhes.clienteId === 'string' ? detalhes.clienteId : undefined,
    responsavelExistente,
  }
}
