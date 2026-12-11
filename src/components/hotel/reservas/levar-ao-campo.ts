/**
 * O campo que falta, achado (teste do Luís, 10/12/2026: "não escolhi o dia no calendário e cliquei
 * para registrar, mas nada acontece... o sistema não me avisa nada"). Depois que a gaveta marca o
 * erro embaixo do campo, ela rola até o primeiro que falta e põe o foco nele: quem tocou no botão
 * vê na hora o que preencher, mesmo com o campo fora da vista.
 *
 * O campo com erro leva `data-campo-com-erro` na seção dele. O foco vai no que se preenche: o campo
 * de texto, o dia do calendário (o que tem `tabindex="0"`) ou o botão de escolher arquivo.
 */
import { nextTick } from 'vue'

export async function levarAoPrimeiroErro(raiz: ParentNode | null | undefined = document) {
  await nextTick()
  const secao = raiz?.querySelector<HTMLElement>('[data-campo-com-erro]')
  if (!secao) return
  const reduzido = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  secao.scrollIntoView?.({ block: 'center', behavior: reduzido ? 'auto' : 'smooth' })
  const campo =
    secao.querySelector<HTMLElement>(
      'input:not([type="hidden"]):not([type="file"]):not(:disabled), textarea:not(:disabled)',
    ) ??
    secao.querySelector<HTMLElement>('[tabindex="0"]') ??
    secao.querySelector<HTMLElement>('button:not(:disabled), [role="button"]') ??
    secao
  campo.focus({ preventScroll: true })
}
