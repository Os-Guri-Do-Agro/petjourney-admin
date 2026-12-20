/**
 * O WhatsApp do responsável sem canal no app (pedido de 20/12/2026): o aviso do horário não chegou,
 * e a recepção manda a mensagem pronta pelo WhatsApp. Sem botão de ligar: o `wa.me` abre a conversa,
 * não disca.
 */

/** O número no formato do `wa.me`: só dígitos, com o 55 do Brasil na frente; curto demais, vazio. */
export function numeroDoWhatsApp(telefone: string | null | undefined): string {
  const digitos = (telefone ?? '').replace(/\D/g, '')
  if (digitos.length < 10) return ''

  return digitos.startsWith('55') && digitos.length >= 12 ? digitos : `55${digitos}`
}

/** A conversa com a mensagem pronta; sem número, o WhatsApp pede para escolher o contato. */
export function linkDoWhatsApp(telefone: string | null | undefined, texto: string): string {
  return `https://wa.me/${numeroDoWhatsApp(telefone)}?text=${encodeURIComponent(texto)}`
}

/** "Juçara Alves Lima" -> "Juçara", para a saudação. */
export function primeiroNome(nome: string | null | undefined): string {
  return (nome ?? '').trim().split(/\s+/)[0] ?? ''
}
