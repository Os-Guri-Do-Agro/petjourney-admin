/**
 * O campo que falta, achado (teste do Luís, 10/12/2026: "não escolhi o dia no calendário e cliquei
 * para registrar, mas nada acontece... o sistema não me avisa nada"). Depois que a gaveta marca o
 * erro embaixo do campo, ela rola até o primeiro que falta e põe o foco nele: quem tocou no botão
 * vê na hora o que preencher, mesmo com o campo fora da vista.
 *
 * O campo com erro leva `data-campo-com-erro` na seção dele. O foco vai no que se preenche: o campo
 * de texto, o dia do calendário (o que tem `tabindex="0"`) ou o botão de escolher arquivo.
 *
 * Gaveta que só acende a borda do campo (o `invalid` do PrimeVue, como o check-in) também serve
 * (11/12/2026): sem nenhuma seção marcada, vale o primeiro campo inválido, e o foco vai nele mesmo.
 */
import { nextTick } from 'vue'

const CAMPO_INVALIDO = '.p-invalid, [aria-invalid="true"]'
const PREENCHIVEL =
  'input:not([type="hidden"]):not([type="file"]):not(:disabled), textarea:not(:disabled)'

/** O que recebe o foco num campo inválido: ele mesmo, ou o campo de dentro do invólucro. */
function focavelDe(campo: HTMLElement) {
  if (campo.matches(PREENCHIVEL) || campo.matches('[tabindex="0"]')) return campo
  return (
    campo.querySelector<HTMLElement>(PREENCHIVEL) ??
    campo.querySelector<HTMLElement>('[tabindex="0"]')
  )
}

export async function levarAoPrimeiroErro(raiz: ParentNode | null | undefined = document) {
  await nextTick()
  const marcada = raiz?.querySelector<HTMLElement>('[data-campo-com-erro]') ?? null
  const invalido = marcada ? null : (raiz?.querySelector<HTMLElement>(CAMPO_INVALIDO) ?? null)
  const secao = marcada ?? invalido?.closest<HTMLElement>('.eg__secao') ?? invalido
  if (!secao) return
  const reduzido = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  secao.scrollIntoView?.({ block: 'center', behavior: reduzido ? 'auto' : 'smooth' })
  const campo =
    (invalido && focavelDe(invalido)) ??
    secao.querySelector<HTMLElement>(PREENCHIVEL) ??
    secao.querySelector<HTMLElement>('[tabindex="0"]') ??
    secao.querySelector<HTMLElement>('button:not(:disabled), [role="button"]') ??
    secao
  campo.focus({ preventScroll: true })
}
