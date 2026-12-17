<script setup lang="ts">
/**
 * Os chamados de suporte (`/suporte/chamados`; guia `ajuda-tour-e-suporte.md`, 1.4): a lista dos
 * meus chamados e o "Novo chamado" (`data-tour="botao-novo-chamado"`), que abre o formulário à
 * direita (PJ-B9Z9TK).
 *
 * O "Falar com o suporte" da ajuda chega com `?novo=1&tela=<chave>`: o formulário abre sozinho, com a
 * tela de onde a pessoa veio no campo invisível. O pedido sai da URL (recarregar não reabre).
 */
import Button from 'primevue/button'
import { useToast } from 'primevue/usetoast'
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import UiLinhasCarregando from '@/components/ui/UiLinhasCarregando.vue'
import UiPagina from '@/components/ui/UiPagina.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { INTL_LOCALE, type Locale } from '@/i18n/locales'
import { ApiError } from '@/service/api'
import {
  listarChamados,
  type Chamado,
  type ResumoDoChamado,
} from '@/service/parceiro/suporte-service'
import { useParceiroStore } from '@/stores/parceiro'

import NovoChamadoGaveta from './NovoChamadoGaveta.vue'
import { useRotulosDoSuporte } from './useRotulosDoSuporte'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const toast = useToast()
const store = useParceiroStore()
const rotulos = useRotulosDoSuporte()

const itens = ref<ResumoDoChamado[]>([])
const carregando = ref(true)
const lido = ref(false)
const erro = ref('')

const novoAberto = ref(false)
const telaDoNovo = ref<string | null>(null)
const assuntoDoNovo = ref('')

function params() {
  return store.parceiroId ? { parceiroId: store.parceiroId } : undefined
}

async function carregar() {
  carregando.value = true
  erro.value = ''
  try {
    const lista = await listarChamados({ limit: 50 }, params())
    itens.value = lista?.data ?? []
    lido.value = true
  } catch (e) {
    erro.value = e instanceof ApiError ? e.message : String(e)
  } finally {
    carregando.value = false
  }
}

function abrirNovo(tela: string | null = 'suporte.chamados', assunto = '') {
  telaDoNovo.value = tela
  assuntoDoNovo.value = assunto
  novoAberto.value = true
}

onMounted(() => {
  void carregar()

  if (route.query.novo === '1') {
    const tela = typeof route.query.tela === 'string' ? route.query.tela : null
    const assunto = typeof route.query.assunto === 'string' ? route.query.assunto : ''
    abrirNovo(tela, assunto)
    void router.replace({ path: route.path })
  }
})

function aoAbrir(chamado: Chamado) {
  toast.add({
    severity: 'success',
    summary: t('suporteDoPortal.novo.abertoTitulo'),
    detail: t('suporteDoPortal.novo.abertoTexto', { protocolo: chamado.protocolo }),
    life: 9000,
  })
  void carregar()
}

function quando(iso: string) {
  const data = new Date(iso)
  const hoje = new Date()
  const intl = INTL_LOCALE[locale.value as Locale]

  if (data.toDateString() === hoje.toDateString()) {
    return data.toLocaleTimeString(intl, { hour: '2-digit', minute: '2-digit' })
  }

  return data.toLocaleDateString(intl, {
    day: 'numeric',
    month: 'short',
    year: data.getFullYear() === hoje.getFullYear() ? undefined : 'numeric',
  })
}
</script>

<template>
  <UiPagina
    class="chamados-de-suporte"
    :titulo="t('suporteDoPortal.lista.titulo')"
    :resumo="t('suporteDoPortal.lista.resumo')"
    icone="ph ph-lifebuoy"
    sem-abas
  >
    <template #acoes>
      <Button
        type="button"
        icon="ph ph-plus"
        data-tour="botao-novo-chamado"
        :label="t('suporteDoPortal.lista.novo')"
        @click="abrirNovo()"
      />
    </template>

    <div class="cds">
      <div v-if="erro" class="cds__aviso ui-folha" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          :label="t('ajudaDoPortal.tentarDeNovo')"
          @click="carregar"
        />
      </div>

      <UiLinhasCarregando v-else-if="!lido" class="ui-folha" :linhas="4" />

      <UiVazioIlustrado
        v-else-if="!itens.length"
        icone="ph ph-lifebuoy"
        :titulo="t('suporteDoPortal.lista.vazioTitulo')"
        :texto="t('suporteDoPortal.lista.vazioTexto')"
      >
        <template #acao>
          <Button
            type="button"
            icon="ph ph-plus"
            :label="t('suporteDoPortal.lista.novo')"
            @click="abrirNovo()"
          />
        </template>
      </UiVazioIlustrado>

      <ul v-else class="ui-lista ui-folha cds__lista" :aria-busy="carregando">
        <li v-for="item in itens" :key="item.id">
          <div class="ui-linha cds__linha">
            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo cds__titulo">
                <span dir="auto">{{ item.assunto }}</span>
                <span
                  class="ui-selo"
                  :class="rotulos.tom(item.status) ? `ui-selo--${rotulos.tom(item.status)}` : ''"
                  >{{ rotulos.status(item.status) }}</span
                >
              </strong>
              <span class="ui-linha__meta">
                <span class="ui-num">{{ item.protocolo }}</span>
                · {{ rotulos.categoria(item.categoria) }} · {{ quando(item.ultimaMensagemEm) }}
              </span>
            </span>
          </div>
        </li>
      </ul>
    </div>

    <template #sempre>
      <NovoChamadoGaveta
        v-model:visible="novoAberto"
        :tela="telaDoNovo"
        :assunto="assuntoDoNovo"
        @aberto="aoAbrir"
      />
    </template>
  </UiPagina>
</template>

<style scoped>
.cds {
  display: grid;
  gap: 16px;
}

.cds__aviso {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
  margin: 0;
  padding: 14px 18px;
  color: var(--tinta);
  font-size: 14px;
}

.cds__aviso span {
  flex: 1;
  min-width: 14rem;
}

.cds__aviso > i {
  color: var(--risco-tinta);
  font-size: 18px;
}

.cds__lista {
  transition: opacity 160ms ease-out;
}

.cds__lista[aria-busy='true'] {
  opacity: 0.55;
}

.cds__titulo {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
}

@media (prefers-reduced-motion: reduce) {
  .cds__lista {
    transition: none;
  }
}
</style>
