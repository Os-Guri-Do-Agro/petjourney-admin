<script setup lang="ts">
/**
 * Os avisos (toast) do portal: um só, montado no `App.vue`, no canto de leitura (direito; no árabe,
 * esquerdo). Enquanto uma gaveta está aberta, o aviso anda a largura dela para dentro da página e
 * nunca fica por cima do X de fechar (10/12/2026: antes cada tela do hotel tinha o seu grupo de
 * aviso, um no pé da gaveta, outro ao lado; agora todas usam este).
 *
 * A largura é medida na própria gaveta, e não lida de `--pj-side-panel-offset`: abaixo de 1280 px a
 * gaveta passa por cima da tela sem pôr essa variável (`useTelaLarga`). O aviso que ainda está na
 * tela quando uma gaveta abre (a pessoa salvou uma coisa e já abriu a próxima) anda junto com ela.
 *
 * O aviso pode trazer uma ação (`aviso-com-acao.ts`, 20/12/2026): o botão vai embaixo do texto, e o
 * clique faz a ação e tira o aviso. O texto é desenhado aqui, com as classes do PrimeVue, para o
 * `main.css` valer igual; o ícone de erro e de aviso é o do Phosphor.
 */
import Button from 'primevue/button'
import Toast from 'primevue/toast'
import type { ToastMessageOptions } from 'primevue/toast'
import { useToast } from 'primevue/usetoast'
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'

import { ehDetalheComAcao } from '@/components/ui/aviso-com-acao'
import { isRTLLocale, type Locale } from '@/i18n/locales'

const { locale } = useI18n()
const toast = useToast()

const ICONES: Partial<Record<string, string>> = {
  warn: 'ph ph-warning',
  error: 'ph ph-warning-circle',
}

function agir(mensagem: ToastMessageOptions) {
  if (!ehDetalheComAcao(mensagem.detail)) return
  toast.remove(mensagem)
  mensagem.detail.acao.executar()
}

const posicao = computed(() => (isRTLLocale(locale.value as Locale) ? 'top-left' : 'top-right'))

const LADOS = [
  { lado: 'right', variavel: '--pj-aviso-gaveta-direita' },
  { lado: 'left', variavel: '--pj-aviso-gaveta-esquerda' },
] as const

/**
 * A largura da gaveta mais larga aberta em cada lado da tela (a de cima de uma pilha cobre a de
 * baixo). O lado é medido na própria gaveta, e não lido do `position` dela: no árabe o `main.css`
 * espelha as gavetas (a "right" abre à esquerda, com o X no canto esquerdo), e o aviso precisa do
 * lado da tela para não cobrir o X.
 */
function medir() {
  const larguras = { right: 0, left: 0 }
  const meio = window.innerWidth / 2
  document
    .querySelectorAll<HTMLElement>(
      '.p-drawer-mask.p-drawer-right .p-drawer, .p-drawer-mask.p-drawer-left .p-drawer',
    )
    .forEach((gaveta) => {
      const caixa = gaveta.getBoundingClientRect()
      const lado = caixa.left + caixa.width / 2 >= meio ? 'right' : 'left'
      larguras[lado] = Math.max(larguras[lado], gaveta.offsetWidth)
    })
  const raiz = document.documentElement.style
  for (const { lado, variavel } of LADOS) {
    if (larguras[lado]) raiz.setProperty(variavel, `${larguras[lado]}px`)
    else raiz.removeProperty(variavel)
  }
}

/* A gaveta do PrimeVue entra e sai direto no <body>: basta olhar os filhos dele. */
let observador: MutationObserver | null = null

onMounted(() => {
  medir()
  observador = new MutationObserver(medir)
  observador.observe(document.body, { childList: true })
  window.addEventListener('resize', medir)
})

onBeforeUnmount(() => {
  observador?.disconnect()
  window.removeEventListener('resize', medir)
  for (const { variavel } of LADOS) document.documentElement.style.removeProperty(variavel)
})
</script>

<template>
  <Toast :position="posicao" class="ui-avisos">
    <template #message="{ message }">
      <i
        v-if="ICONES[message.severity ?? '']"
        :class="['p-toast-message-icon', ICONES[message.severity ?? '']]"
        aria-hidden="true"
      />
      <div class="p-toast-message-text">
        <span class="p-toast-summary">{{ message.summary }}</span>
        <template v-if="ehDetalheComAcao(message.detail)">
          <div v-if="message.detail.texto" class="p-toast-detail">
            {{ message.detail.texto }}
          </div>
          <Button
            type="button"
            size="small"
            class="ui-avisos__acao"
            :icon="message.detail.acao.icone"
            :label="message.detail.acao.rotulo"
            @click.stop="agir(message)"
          />
        </template>
        <div v-else-if="message.detail" class="p-toast-detail">{{ message.detail }}</div>
      </div>
    </template>
  </Toast>
</template>

<style>
/*
 * O PrimeVue escreve a posição no `style` do elemento (`right: 20px`): só o `!important` passa por
 * cima dele. Sem gaveta aberta a variável não existe e o aviso fica no canto, com a largura de
 * `main.css`. Com a gaveta, o aviso estreita até 18rem para caber ao lado dela; na tela em que nem
 * isso cabe (768 px com a gaveta larga), ele encosta na margem e cobre só o começo da gaveta, longe
 * do X, que fica no outro canto.
 */
.p-toast.ui-avisos.p-toast-top-right {
  --aviso-largura: max(
    18rem,
    min(22.5rem, calc(100vw - var(--pj-aviso-gaveta-direita, 0px) - 40px))
  );

  width: var(--aviso-largura);
  right: min(
    calc(var(--pj-aviso-gaveta-direita, 0px) + 20px),
    calc(100vw - var(--aviso-largura) - 20px)
  ) !important;
}

.p-toast.ui-avisos.p-toast-top-left {
  --aviso-largura: max(
    18rem,
    min(22.5rem, calc(100vw - var(--pj-aviso-gaveta-esquerda, 0px) - 40px))
  );

  width: var(--aviso-largura);
  left: min(
    calc(var(--pj-aviso-gaveta-esquerda, 0px) + 20px),
    calc(100vw - var(--aviso-largura) - 20px)
  ) !important;
}

/* O ícone de erro e de aviso é fonte do Phosphor: o `main.css` dá a cor e mostra só nesses dois. */
.p-toast.ui-avisos i.p-toast-message-icon {
  align-items: center;
  justify-content: center;
  font-size: 1.25rem;
  line-height: 1;
}

.p-toast.ui-avisos .ui-avisos__acao {
  justify-self: start;
  margin-top: 0.45rem;
}

@media (prefers-reduced-motion: no-preference) {
  .p-toast.ui-avisos {
    transition:
      right 200ms ease-out,
      left 200ms ease-out;
  }
}
</style>
