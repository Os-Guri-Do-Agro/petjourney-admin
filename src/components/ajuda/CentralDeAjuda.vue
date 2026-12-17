<script setup lang="ts">
/**
 * A central de ajuda (`/ajuda`, PJ-QZF82Y; guia 1.1): todos os artigos que a pessoa pode ler, na
 * ordem do CMS, e a busca. Sem `tela` e sem `busca`, a rota devolve a central inteira.
 *
 * A busca (`data-tour="ajuda-busca"`, o passo do tour do financeiro) troca a lista pelos
 * resultados enquanto há o que buscar, e a lista volta quando a busca é apagada.
 */
import Button from 'primevue/button'
import IconField from 'primevue/iconfield'
import InputIcon from 'primevue/inputicon'
import InputText from 'primevue/inputtext'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import UiLinhasCarregando from '@/components/ui/UiLinhasCarregando.vue'
import UiPagina from '@/components/ui/UiPagina.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { ApiError } from '@/service/api'
import { listarArtigosDaAjuda, type ResumoDoArtigo } from '@/service/parceiro/ajuda-service'
import { useParceiroStore } from '@/stores/parceiro'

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
  } catch (e) {
    erro.value = e instanceof ApiError ? e.message : String(e)
  } finally {
    carregando.value = false
  }
}

onMounted(() => void carregar())

const lista = computed(() => (buscaAtiva.value ? resultados.value : artigos.value))

function falarComOSuporte() {
  void router.push({ path: '/suporte/chamados', query: { novo: '1', tela: 'ajuda' } })
}
</script>

<template>
  <UiPagina
    class="central-de-ajuda"
    :titulo="t('ajudaDoPortal.central.titulo')"
    :resumo="t('ajudaDoPortal.central.resumo')"
    icone="ph ph-question"
    sem-abas
  >
    <template #acoes>
      <Button
        type="button"
        severity="secondary"
        icon="ph ph-chat-circle-text"
        :label="t('ajudaDoPortal.painel.falarComOSuporte')"
        @click="falarComOSuporte"
      />
    </template>

    <div class="cda">
      <IconField class="cda__busca" data-tour="ajuda-busca">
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
        v-if="buscaAtiva ? buscando && respondido === null : carregando"
        class="ui-folha"
        :linhas="4"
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

      <UiVazioIlustrado
        v-else-if="!lista.length"
        icone="ph ph-books"
        :titulo="t('ajudaDoPortal.central.vazioTitulo')"
        :texto="t('ajudaDoPortal.central.vazioTexto')"
      />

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
