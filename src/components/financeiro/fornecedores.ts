/**
 * Como o fornecedor aparece na tela (PJ-687N09): a API guarda o documento só com dígitos (e as
 * letras maiúsculas do CNPJ novo) e o telefone só com dígitos; a tela põe a pontuação de volta.
 */

/** CPF `000.000.000-00`; CNPJ, também o novo com letras, `00.000.000/0000-00`. */
export function documentoNaTela(documento: string | null | undefined): string {
  if (!documento) return ''
  const so = documento.toUpperCase().replace(/[^0-9A-Z]/g, '')
  if (so.length === 11)
    return `${so.slice(0, 3)}.${so.slice(3, 6)}.${so.slice(6, 9)}-${so.slice(9)}`
  if (so.length === 14) {
    return `${so.slice(0, 2)}.${so.slice(2, 5)}.${so.slice(5, 8)}/${so.slice(8, 12)}-${so.slice(12)}`
  }
  return so
}

/** Fixo `(11) 3333-4444`, celular `(11) 98765-4321`; outro tamanho fica com os dígitos. */
export function telefoneDoFornecedorNaTela(telefone: string | null | undefined): string {
  if (!telefone) return ''
  const so = telefone.replace(/\D/g, '')
  if (so.length === 10) return `(${so.slice(0, 2)}) ${so.slice(2, 6)}-${so.slice(6)}`
  if (so.length === 11) return `(${so.slice(0, 2)}) ${so.slice(2, 7)}-${so.slice(7)}`
  return so
}
