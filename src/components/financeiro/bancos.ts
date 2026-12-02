/**
 * Os bancos que as clínicas mais usam, pelo código COMPE (o que a API guarda em `banco`). Nome de
 * banco é nome próprio: não se traduz. Banco fora da lista entra pelo código, em "Outro banco".
 */
export const BANCOS: readonly { codigo: string; nome: string }[] = [
  { codigo: '001', nome: 'Banco do Brasil' },
  { codigo: '237', nome: 'Bradesco' },
  { codigo: '104', nome: 'Caixa Econômica Federal' },
  { codigo: '341', nome: 'Itaú Unibanco' },
  { codigo: '033', nome: 'Santander' },
  { codigo: '260', nome: 'Nubank' },
  { codigo: '077', nome: 'Banco Inter' },
  { codigo: '336', nome: 'C6 Bank' },
  { codigo: '756', nome: 'Sicoob' },
  { codigo: '748', nome: 'Sicredi' },
  { codigo: '208', nome: 'BTG Pactual' },
  { codigo: '212', nome: 'Banco Original' },
  { codigo: '422', nome: 'Banco Safra' },
  { codigo: '041', nome: 'Banrisul' },
  { codigo: '070', nome: 'BRB' },
  { codigo: '197', nome: 'Stone' },
  { codigo: '290', nome: 'PagBank' },
  { codigo: '323', nome: 'Mercado Pago' },
  { codigo: '380', nome: 'PicPay' },
  { codigo: '403', nome: 'Cora' },
]

/** "341 · Itaú Unibanco"; código fora da lista sai só com o número. */
export function nomeDoBanco(codigo: string | null | undefined) {
  if (!codigo) return ''

  const banco = BANCOS.find((b) => b.codigo === codigo)

  return banco ? `${banco.codigo} · ${banco.nome}` : codigo
}

/** O código COMPE tem 3 dígitos. */
export function codigoDeBancoValido(codigo: string) {
  return /^\d{3}$/.test(codigo)
}
