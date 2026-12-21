/**
 * A confirmação no padrão da casa (20/12/2026): as sete severidades do PrimeVue viram quatro tons,
 * nada do verde padrão (a ficha cirúrgica pedia `success`), o foco abre no "Cancelar" e fechar pelo X
 * ou pelo Esc é cancelar.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, describe, expect, it } from 'vitest'

import i18n from '@/i18n'

import { aparenciaDaConfirmacao, tomDaSeveridade } from '../confirmacao'
import ConfirmActionDialog from '../ConfirmActionDialog.vue'

i18n.global.locale.value = 'pt'

describe('aparenciaDaConfirmacao', () => {
  it('leva as severidades do PrimeVue a quatro tons', () => {
    expect(tomDaSeveridade('danger')).toBe('perigo')
    expect(tomDaSeveridade('warn')).toBe('atencao')
    expect(tomDaSeveridade('success')).toBe('positivo')
    for (const neutra of ['secondary', 'info', 'help', 'contrast'] as const) {
      expect(tomDaSeveridade(neutra)).toBe('neutro')
    }
  })

  it('perigo e atenção pintam o botão; positivo e neutro ficam no botão principal da casa', () => {
    expect(aparenciaDaConfirmacao('danger')).toEqual({
      tom: 'perigo',
      icone: 'ph ph-warning',
      botao: 'danger',
    })
    expect(aparenciaDaConfirmacao('warn').botao).toBe('warn')
    /* O `success` não chega ao botão: era ele que saía no verde padrão do PrimeVue. */
    expect(aparenciaDaConfirmacao('success')).toEqual({
      tom: 'positivo',
      icone: 'ph ph-check-circle',
      botao: undefined,
    })
    expect(aparenciaDaConfirmacao('secondary').botao).toBeUndefined()
  })

  it('o ícone que a tela passa vale no lugar do ícone do tom', () => {
    expect(aparenciaDaConfirmacao('success', 'ph ph-flag-checkered').icone).toBe(
      'ph ph-flag-checkered',
    )
    expect(aparenciaDaConfirmacao('danger', '').icone).toBe('ph ph-warning')
  })
})

const montados: VueWrapper[] = []

async function abrir(props: Record<string, unknown>, slots: Record<string, string> = {}) {
  const wrapper = mount(ConfirmActionDialog, {
    props: { visible: true, title: 'Terminar a cirurgia?', ...props },
    slots,
    attachTo: document.body,
    global: { plugins: [i18n, PrimeVue] },
  })
  montados.push(wrapper)
  await flushPromises()

  return wrapper
}

const dialogo = () => document.body.querySelector<HTMLElement>('.confirm-dialog')
const botoes = () => [
  ...(dialogo()?.querySelectorAll<HTMLButtonElement>('.p-dialog-footer button') ?? []),
]

afterEach(() => {
  while (montados.length) montados.pop()?.unmount()
  document.body.innerHTML = ''
})

describe('ConfirmActionDialog', () => {
  it('mostra o disco do tom, o título e a frase, com o nome e a descrição ligados', async () => {
    await abrir({ message: 'A fase não volta.', severity: 'success', confirmLabel: 'Terminar' })
    const raiz = dialogo()!

    expect(raiz.classList).toContain('confirm-dialog--positivo')
    expect(raiz.getAttribute('role')).toBe('alertdialog')
    expect(raiz.querySelector('.confirm-dialog__selo i')?.className).toBe('ph ph-check-circle')
    expect(
      document.getElementById(raiz.getAttribute('aria-labelledby')!)?.textContent?.trim(),
    ).toBe('Terminar a cirurgia?')
    expect(
      document.getElementById(raiz.getAttribute('aria-describedby')!)?.textContent?.trim(),
    ).toBe('A fase não volta.')
  })

  it('o confirmar de success é o botão principal, sem o verde do PrimeVue', async () => {
    await abrir({ severity: 'success', confirmLabel: 'Terminar' })
    const confirmar = botoes()[botoes().length - 1]!

    expect(confirmar.textContent).toContain('Terminar')
    expect(confirmar.className).not.toMatch(/p-button-success/)
  })

  it('o de perigo pinta o botão na escala de risco', async () => {
    await abrir({ severity: 'danger', confirmLabel: 'Sair' })

    expect(botoes()[botoes().length - 1]!.className).toMatch(/p-button-danger/)
  })

  it('o cancelar vem primeiro, contornado e com o foco', async () => {
    await abrir({ cancelLabel: 'Continuar no painel' })
    const [cancelar] = botoes()

    expect(cancelar!.textContent).toContain('Continuar no painel')
    expect(cancelar!.className).toMatch(/p-button-outlined/)
    expect(cancelar!.hasAttribute('autofocus')).toBe(true)
  })

  it('sem textos, usa os do idioma', async () => {
    await abrir({ title: '' })

    expect(dialogo()!.querySelector('.confirm-dialog__titulo')?.textContent?.trim()).toBe(
      'Confirmar',
    )
    expect(botoes().map((botao) => botao.textContent?.trim())).toEqual(['Cancelar', 'Confirmar'])
  })

  it('confirmar e cancelar emitem e fecham', async () => {
    const wrapper = await abrir({})

    botoes()[botoes().length - 1]!.click()
    expect(wrapper.emitted('confirm')).toHaveLength(1)
    const emitidos = wrapper.emitted('update:visible') ?? []
    expect(emitidos[emitidos.length - 1]).toEqual([false])

    botoes()[0]!.click()
    expect(wrapper.emitted('cancel')).toHaveLength(1)
  })

  it('o X do cabeçalho vale como cancelar', async () => {
    const wrapper = await abrir({})

    dialogo()!.querySelector<HTMLButtonElement>('.p-dialog-close-button')!.click()
    await flushPromises()

    expect(wrapper.emitted('cancel')).toHaveLength(1)
    expect(wrapper.emitted('confirm')).toBeUndefined()
  })

  it('sem slot, o corpo some; com slot, o corpo é o do slot', async () => {
    await abrir({ message: 'Uma frase.' })
    expect(dialogo()!.classList).toContain('confirm-dialog--sem-corpo')

    montados.pop()?.unmount()
    document.body.innerHTML = ''

    await abrir({}, { default: '<p class="corpo">O que muda ao desligar.</p>' })
    expect(dialogo()!.classList).not.toContain('confirm-dialog--sem-corpo')
    expect(dialogo()!.querySelector('.p-dialog-content .corpo')?.textContent).toBe(
      'O que muda ao desligar.',
    )
  })
})
