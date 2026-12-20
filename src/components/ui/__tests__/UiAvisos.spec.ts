/**
 * Os avisos do portal (`UiAvisos`): o texto de sempre e, desde 20/12/2026, o aviso que traz um botão
 * para resolver o que conta (`aviso-com-acao.ts`). O clique faz a ação e tira o aviso.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import { useToast } from 'primevue/usetoast'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'

import i18n from '@/i18n'

import { detalheComAcao, ehDetalheComAcao } from '../aviso-com-acao'
import UiAvisos from '../UiAvisos.vue'

type Toast = ReturnType<typeof useToast>

let montado: VueWrapper | null = null

/** Monta os avisos com um botão de fora que lança o aviso, como faz uma tela. */
async function montar(lancar: (toast: Toast) => void) {
  const Tela = defineComponent({
    setup() {
      const toast = useToast()

      return () => h('div', [h(UiAvisos), h('i', { onClick: () => lancar(toast), id: 'lancar' })])
    },
  })
  montado = mount(Tela, {
    attachTo: document.body,
    global: { plugins: [i18n, PrimeVue, ToastService] },
  })
  await montado.find('#lancar').trigger('click')
  await flushPromises()
}

const mensagens = () => [...document.body.querySelectorAll('.p-toast-message')]

afterEach(() => {
  montado?.unmount()
  montado = null
  document.body.innerHTML = ''
})

describe('aviso-com-acao', () => {
  it('reconhece só o detalhe com uma ação de verdade', () => {
    const acao = { rotulo: 'Avisar', executar: () => undefined }

    expect(ehDetalheComAcao(detalheComAcao('Juçara', acao))).toBe(true)
    expect(ehDetalheComAcao('Juçara · (67) 99999-0000')).toBe(false)
    expect(ehDetalheComAcao(undefined)).toBe(false)
    expect(ehDetalheComAcao({ acao: { rotulo: 'Avisar' } })).toBe(false)
    expect(detalheComAcao('', acao).texto).toBeUndefined()
  })
})

describe('UiAvisos', () => {
  it('o aviso comum mostra título e detalhe, sem botão', async () => {
    await montar((toast) =>
      toast.add({ severity: 'success', summary: 'Salvo', detail: 'A ficha foi atualizada.' }),
    )

    const [aviso] = mensagens()
    expect(aviso?.querySelector('.p-toast-summary')?.textContent).toBe('Salvo')
    expect(aviso?.querySelector('.p-toast-detail')?.textContent).toBe('A ficha foi atualizada.')
    expect(aviso?.querySelector('.ui-avisos__acao')).toBeNull()
  })

  it('aviso e erro levam o ícone do Phosphor; sucesso, não', async () => {
    await montar((toast) => {
      toast.add({ severity: 'warn', summary: 'Atenção' })
      toast.add({ severity: 'error', summary: 'Não salvou' })
      toast.add({ severity: 'success', summary: 'Salvo' })
    })

    const icones = mensagens().map(
      (m) => m.querySelector('i.p-toast-message-icon')?.className ?? '',
    )
    expect(icones).toEqual([
      'p-toast-message-icon ph ph-warning',
      'p-toast-message-icon ph ph-warning-circle',
      '',
    ])
  })

  it('com ação: o botão faz a ação e tira o aviso', async () => {
    const executar = vi.fn<() => void>()
    await montar((toast) =>
      toast.add({
        severity: 'warn',
        summary: 'Sem canal no app: o aviso não chegou ao responsável',
        detail: detalheComAcao('Juçara · (67) 99999-0000', {
          rotulo: 'Avisar o responsável',
          icone: 'ph ph-chat-circle-text',
          executar,
        }),
        life: 20000,
      }),
    )

    const [aviso] = mensagens()
    expect(aviso?.querySelector('.p-toast-detail')?.textContent?.trim()).toBe(
      'Juçara · (67) 99999-0000',
    )
    const botao = aviso?.querySelector<HTMLButtonElement>('button.ui-avisos__acao')
    expect(botao?.textContent).toContain('Avisar o responsável')

    botao?.click()
    await flushPromises()

    expect(executar).toHaveBeenCalledOnce()
    await vi.waitFor(() => expect(mensagens()).toHaveLength(0))
  })
})
