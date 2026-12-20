/**
 * O WhatsApp do responsável sem canal no app (pedido de 20/12/2026): o número no formato do `wa.me`
 * e a mensagem pronta do horário, nos 6 idiomas.
 */
import { describe, expect, it } from 'vitest'

import i18n from '@/i18n'
import { LOCALES } from '@/i18n/locales'

import { linkDoWhatsApp, numeroDoWhatsApp, primeiroNome } from '../whatsapp-do-responsavel'

describe('whatsapp-do-responsavel', () => {
  it('o número vai só com dígitos e o 55 na frente', () => {
    expect(numeroDoWhatsApp('(67) 99999-0000')).toBe('5567999990000')
    expect(numeroDoWhatsApp('67 3333-0000')).toBe('556733330000')
    expect(numeroDoWhatsApp('+55 67 99999-0000')).toBe('5567999990000')
    expect(numeroDoWhatsApp('99999-0000')).toBe('')
    expect(numeroDoWhatsApp(null)).toBe('')
  })

  it('o link abre a conversa com a mensagem; sem número, o WhatsApp pede o contato', () => {
    const texto = 'Olá, Juçara! Aqui é da Clínica Demo.'

    expect(linkDoWhatsApp('(67) 99999-0000', texto)).toBe(
      `https://wa.me/5567999990000?text=${encodeURIComponent(texto)}`,
    )
    expect(linkDoWhatsApp('', texto)).toBe(`https://wa.me/?text=${encodeURIComponent(texto)}`)
  })

  it('a saudação usa o primeiro nome', () => {
    expect(primeiroNome('  Juçara Alves Lima ')).toBe('Juçara')
    expect(primeiroNome('')).toBe('')
    expect(primeiroNome(null)).toBe('')
  })

  it.each(LOCALES)('a mensagem pronta (%s) leva o pet, o tipo, o dia e a hora', (locale) => {
    const { t } = i18n.global
    const dados = {
      ola: t('agendamentos.aviso.resolver.olaComNome', { nome: 'Juçara' }, { locale }),
      clinica: 'Clínica Demo',
      pet: 'Lili',
      tipo: 'Consulta',
      dia: '22/12',
      hora: '09:30',
    }

    for (const chave of ['marcado', 'cancelado']) {
      const texto = t(`agendamentos.aviso.resolver.${chave}`, dados, { locale })
      for (const valor of ['Juçara', 'Clínica Demo', 'Lili', 'Consulta', '22/12', '09:30']) {
        expect(texto).toContain(valor)
      }
      expect(texto).not.toMatch(/[{}]/)
    }
  })

  it('cada idioma tem a sua mensagem (não cai no português)', () => {
    const { t } = i18n.global
    const textos = LOCALES.map((locale) => t('agendamentos.aviso.resolver.ola', {}, { locale }))

    expect(textos).toEqual(['Olá!', 'Hello!', 'Hello!', '¡Hola!', 'Zdravo!', 'مرحبًا!'])
  })
})
