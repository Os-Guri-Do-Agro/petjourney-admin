<script setup lang="ts">
/**
 * A central de ajuda (`/ajuda`, PJ-QZF82Y; guia 1.1): todos os artigos que a pessoa pode ler, na
 * ordem do CMS, e a busca. Sem `tela` e sem `busca`, a rota devolve a central inteira.
 *
 * A busca (`data-tour="ajuda-busca"`, o passo do tour do financeiro) troca a lista pelos
 * resultados enquanto há o que buscar, e a lista volta quando a busca é apagada.
 *
 * A central sem nenhum artigo (21/12/2026; a API de dev ainda não tem artigo publicado) mostra o
 * vazio de verdade: sem a busca, que só fingiria procurar, e com o "Falar com o suporte" como a
 * primeira etapa do que fazer enquanto os artigos não chegam.
 */
import Button from 'primevue/button'
import IconField from 'primevue/iconfield'
import InputIcon from 'primevue/inputicon'
import InputText from 'primevue/inputtext'
import { computed, onMounted, ref, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import UiLinhasCarregando from '@/components/ui/UiLinhasCarregando.vue'
import UiPagina from '@/components/ui/UiPagina.vue'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { ApiError } from '@/service/api'
import { listarArtigosDaAjuda, type ResumoDoArtigo } from '@/service/parceiro/ajuda-service'
import { useParceiroStore } from '@/stores/parceiro'

import { marcarCentralDaAjuda, useCentralVazia } from './central-da-ajuda'
import { useBuscaDaAjuda } from './useBuscaDaAjuda'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const store = useParceiroStore()
const {
  texto: textoDaBusca,
  termo,
  ativa: buscaAtiva,
  resultados,
  buscando,
  erro: erroDaBusca,
  respondido,
} = useBuscaDaAjuda()

/* A busca que veio do artigo indisponível (`/ajuda?busca=`) já abre buscando. */
if (typeof route.query.busca === 'string') textoDaBusca.value = route.query.busca

const artigos = ref<ResumoDoArtigo[]>([])
const carregando = ref(true)
const erro = ref('')

async function carregar() {
  carregando.value = true
  erro.value = ''
  try {
    artigos.value = await listarArtigosDaAjuda(
      { limit: 50 },
      store.parceiroId ? { parceiroId: store.parceiroId } : undefined,
    )
    /* Sem `tela` e sem `busca` vem a central inteira: vazia aqui, vazia de verdade. */
    marcarCentralDaAjuda(store.parceiroId, artigos.value.length > 0)
  } catch (e) {
    erro.value = e instanceof ApiError ? e.message : String(e)
  } finally {
    carregando.value = false
  }
}

onMounted(() => void carregar())

const vaziaNaVisita = useCentralVazia(toRef(store, 'parceiroId'))
/** A central sem nenhum artigo: a tela vira o vazio, sem busca. Erro de leitura não conta como vazio. */
const centralVazia = computed(() => !erro.value && vaziaNaVisita.value)

const lista = computed(() => (buscaAtiva.value ? resultados.value : artigos.value))

const PARA_O_SUPORTE = { path: '/suporte/chamados', query: { novo: '1', tela: 'ajuda' } }

/** O que fazer enquanto os artigos não chegam: o chamado, a resposta no sino, os artigos depois. */
const passosSemArtigo = computed<PassoDoGuia[]>(() => [
  {
    id: 'chamado',
    icone: 'ph ph-chat-circle-text',
    titulo: t('ajudaDoPortal.central.guia.chamado.titulo'),
    texto: t('ajudaDoPortal.central.guia.chamado.texto'),
    acao: {
      rotulo: t('ajudaDoPortal.painel.falarComOSuporte'),
      icone: 'ph ph-chat-circle-text',
      to: PARA_O_SUPORTE,
    },
  },
  {
    id: 'resposta',
    icone: 'ph ph-bell',
    titulo: t('ajudaDoPortal.central.guia.resposta.titulo'),
    texto: t('ajudaDoPortal.central.guia.resposta.texto'),
  },
  {
    id: 'artigos',
    icone: 'ph ph-books',
    titulo: t('ajudaDoPortal.central.guia.artigos.titulo'),
    texto: t('ajudaDoPortal.central.guia.artigos.texto'),
  },
])

function falarComOSuporte() {
  void router.push(PARA_O_SUPORTE)
}
</script>

<template>
  <UiPagina
    class="central-de-ajuda"
    :titulo="t('ajudaDoPortal.central.titulo')"
    :resumo="centralVazia ? '' : t('ajudaDoPortal.central.resumo')"
    icone="ph ph-question"
    sem-abas
  >
    <!-- Com a central vazia, o suporte é a primeira etapa do vazio: o botão não se repete aqui. -->
    <template v-if="!centralVazia" #acoes>
      <Button
        type="button"
        severity="secondary"
        icon="ph ph-chat-circle-text"
        :label="t('ajudaDoPortal.painel.falarComOSuporte')"
        @click="falarComOSuporte"
      />
    </template>

    <div class="cda">
      <IconField v-if="!centralVazia" class="cda__busca" data-tour="ajuda-busca">
        <InputIcon class="ph ph-magnifying-glass" />
        <InputText
          v-model="textoDaBusca"
          type="search"
          :maxlength="120"
          :placeholder="t('ajudaDoPortal.busca.placeholder')"
          :aria-label="t('ajudaDoPortal.busca.placeholder')"
        />
      </IconField>

      <UiLinhasCarregando
        v-if="carregando || (buscaAtiva && !centralVazia && buscando && respondido === null)"
        class="ui-folha"
        :linhas="4"
      />

      <UiVazioIlustrado
        v-else-if="centralVazia"
        icone="ph ph-books"
        :titulo="t('ajudaDoPortal.central.vazioTitulo')"
        :texto="t('ajudaDoPortal.central.vazioTexto')"
        :guia-titulo="t('ajudaDoPortal.central.guia.titulo')"
        :passos="passosSemArtigo"
      />

      <div v-else-if="buscaAtiva ? erroDaBusca : erro" class="cda__aviso ui-folha" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ buscaAtiva ? erroDaBusca : erro }}</span>
        <Button
          v-if="!buscaAtiva"
          type="button"
          size="small"
          severity="secondary"
          outlined
          :label="t('ajudaDoPortal.tentarDeNovo')"
          @click="carregar"
        />
      </div>

      <p v-else-if="buscaAtiva && !lista.length" class="cda__nada ui-folha ui-vazio">
        {{ t('ajudaDoPortal.busca.nada', { termo }) }}
      </p>

      <ul v-else class="ui-lista ui-folha cda__lista" :aria-busy="buscaAtiva && buscando">
        <li v-for="artigo in lista" :key="artigo.id">
          <RouterLink class="ui-linha ui-linha--clicavel" :to="`/ajuda/${artigo.slug}`">
            <span class="ui-ladrilho ui-ladrilho--neutro" aria-hidden="true">
              <i class="ph ph-article" />
            </span>
            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo" dir="auto">{{ artigo.titulo }}</strong>
              <span v-if="artigo.resumo" class="ui-linha__meta cda__resumo" dir="auto">{{
                artigo.resumo
              }}</span>
            </span>
            <i class="ph ph-caret-right ui-linha__seta" aria-hidden="true" />
          </RouterLink>
        </li>
      </ul>
    </div>
  </UiPagina>
</template>

<style scoped>
.cda {
  display: grid;
  gap: 16px;
}

.cda__busca {
  max-width: 34rem;
}

.cda__busca :deep(input) {
  width: 100%;
}

.cda__aviso {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
  margin: 0;
  padding: 14px 18px;
  color: var(--tinta);
  font-size: 14px;
}

.cda__aviso span {
  flex: 1;
  min-width: 14rem;
}

.cda__aviso > i {
  color: var(--risco-tinta);
  font-size: 18px;
}

.cda__nada {
  margin: 0;
  padding: 22px 24px;
  color: var(--tinta-2);
  font-size: 14px;
}

.cda__lista {
  transition: opacity 160ms ease-out;
}

.cda__lista[aria-busy='true'] {
  opacity: 0.55;
}

.cda__resumo {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

@media (prefers-reduced-motion: reduce) {
  .cda__lista {
    transition: none;
  }
}
</style>
