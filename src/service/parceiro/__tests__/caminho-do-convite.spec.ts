/**
 * O caminho do app na mensagem do convite (pedido de 20/12/2026): a API ainda manda "Minhas
 * clínicas > Tenho um código da clínica", e o app de hoje tem "Serviços pet > Tenho um código".
 */
import { describe, expect, it } from 'vitest'

import { comCaminhoAtualDoApp, whatsappComCaminhoAtual } from '../caminho-do-convite'

const MENSAGEM =
  'Olá, Marina! A Clínica Demo convida você a acompanhar o Bolota no app PetJourney: https://petjourney.health/clinica/vinculo/tok\n\n' +
  'Ainda não tem o app? Baixe, crie sua conta e toque no link de novo. Ou, no app, abra Minhas clínicas > Tenho um código da clínica e digite K7MQ-X3PA. Vale até 24/11/2026.'

describe('caminho-do-convite', () => {
  it('troca o caminho antigo pelo de hoje, nos cinco idiomas da API', () => {
    expect(comCaminhoAtualDoApp(MENSAGEM)).toContain(
      'Ou, no app, abra Serviços pet > Tenho um código e digite K7MQ-X3PA.',
    )
    expect(comCaminhoAtualDoApp(MENSAGEM)).not.toContain('Minhas clínicas')
    expect(comCaminhoAtualDoApp('open My clinics > I have a code from the clinic and enter')).toBe(
      'open Pet services > I have a code and enter',
    )
    expect(comCaminhoAtualDoApp('abre Mis clínicas > Tengo un código de la clínica e')).toBe(
      'abre Servicios pet > Tengo un código e',
    )
    expect(comCaminhoAtualDoApp('otvorite Moje klinike > Imam kod od klinike i')).toBe(
      'otvorite Usluge za ljubimce > Imam kod i',
    )
    expect(comCaminhoAtualDoApp('افتح في التطبيق عياداتي > لدي رمز من العيادة وأدخل')).toBe(
      'افتح في التطبيق خدمات الحيوانات الأليفة > لدي رمز وأدخل',
    )
  })

  it('texto que já vem com o caminho de hoje segue como veio', () => {
    const novo = comCaminhoAtualDoApp(MENSAGEM)

    expect(comCaminhoAtualDoApp(novo)).toBe(novo)
  })

  it('no link do WhatsApp, só o texto muda: o telefone fica', () => {
    const url = `https://wa.me/5511988887701?text=${encodeURIComponent(MENSAGEM)}`
    const trocado = whatsappComCaminhoAtual(url)

    expect(trocado.startsWith('https://wa.me/5511988887701?text=')).toBe(true)
    expect(new URL(trocado).searchParams.get('text')).toBe(comCaminhoAtualDoApp(MENSAGEM))
    /* Espaço vira %20, não "+": é o que o WhatsApp lê em qualquer aparelho. */
    expect(trocado).not.toContain('+')
  })

  it('link sem texto, ou com o texto já novo, fica igual ao da API', () => {
    expect(whatsappComCaminhoAtual('https://wa.me/5511988887701')).toBe(
      'https://wa.me/5511988887701',
    )
    const jaNovo = `https://wa.me/?text=${encodeURIComponent(comCaminhoAtualDoApp(MENSAGEM))}`

    expect(whatsappComCaminhoAtual(jaNovo)).toBe(jaNovo)
  })
})
