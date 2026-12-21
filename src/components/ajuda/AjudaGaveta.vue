<script setup lang="ts">
/**
 * O painel de ajuda (PJ-QZF82Y; guia `ajuda-tour-e-suporte.md`, 1.1): uma gaveta à direita, sem
 * cobrir a tela de trabalho, com os artigos da tela aberta, a busca e o "Falar com o suporte" já
 * com a tela preenchida. A lista vazia é normal (nem toda tela tem artigo): fica a busca e o
 * suporte, sem erro.
 *
 * Os artigos da tela são pedidos a cada abertura e a cada troca de tela com o painel aberto.
 *
 * O artigo abre dentro do painel (PJ-4QWZV3), com "Voltar" para a lista; o link de um artigo para
 * outro abre o outro ali mesmo, e o link para uma tela do portal navega com o painel aberto, para
 * a pessoa seguir o passo a passo. Digitar na busca troca o artigo pelos resultados.
 *
 * "Rever o tour" (PJ-1R0O6T) lista os tours da pessoa nesta clínica, com o estado de cada um, e roda
 * qualquer um, mesmo os já vistos.
 *
 * A central inteira sem artigo (21/12/2026; a API de dev ainda não tem nenhum publicado): o painel
 * diz isso no lugar de "Nesta tela", sem a busca (que só fingiria procurar) e sem o link para a
 * central (que diria o mesmo). Fica o "Rever o tour" e, no pé, o "Falar com o suporte".
 */
import Button from 'primevue/button'
import Drawer from 'primevue/drawer'
import IconField from 'primevue/iconfield'
import InputIcon from 'primevue/inputicon'
import InputText from 'primevue/inputtext'
import Skeleton from 'primevue/skeleton'
import { computed, ref, toRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { useSidePanelOffset } from '@/composables/useSidePanelOffset'
import { useTelaLarga } from '@/composables/useTelaLarga'
import { ApiError } from '@/service/api'
import {
  listarArtigosDaAjuda,
  type ResumoDoArtigo,
  type TourDoPortal,
} from '@/service/parceiro/ajuda-service'
import { useParceiroStore } from '@/stores/parceiro'

import { conferirCentralDaAjuda, marcarCentralDaAjuda, useCentralVazia } from './central-da-ajuda'
import { usePainelDaAjuda } from './painel-da-ajuda'
import { chaveDaTela } from './telas-da-ajuda'
import ArtigoDaAjuda from './ArtigoDaAjuda.vue'
import { rodar, useTourDoPortal } from './tour-do-portal'
import { useBuscaDaAjuda } from './useBuscaDaAjuda'

const LARGURA = '26.5rem'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const store = useParceiroStore()
const telaLarga = useTelaLarga()
const { aberta, artigo: artigoAberto, fechar, abrirArtigo, voltarAosArtigos } = usePainelDaAjuda()
const {
  texto: textoDaBusca,
  termo,
  ativa: buscaAtiva,
  resultados,
  buscando,
  erro: erroDaBusca,
  respondido,
  limpar: limparBusca,
} = useBuscaDaAjuda()

useSidePanelOffset(
  computed(() => aberta.value && telaLarga.value),
  LARGURA,
)

/* "right" é o fim da linha nos dois sentidos de leitura: o árabe espelha no `main.css`. */
const posicao = 'right'

const tela = computed(() => chaveDaTela(route.path, route.query))

const daTela = ref<ResumoDoArtigo[]>([])
const carregando = ref(false)
const erro = ref('')
/** A tela que a lista na tela responde; `undefined` antes da primeira leitura. */
const lidaPara = ref<string | null | undefined>(undefined)
let pedido = 0

const centralVazia = useCentralVazia(toRef(store, 'parceiroId'))

async function carregarDaTela() {
  const chave = tela.value
  const meu = ++pedido
  erro.value = ''
  carregando.value = true

  try {
    const [itens] = await Promise.all([
      /* Tela fora do catálogo da API: sem chave não há o que pedir (sem `tela` viria a central inteira). */
      chave
        ? listarArtigosDaAjuda(
            { tela: chave },
            store.parceiroId ? { parceiroId: store.parceiroId } : undefined,
          )
        : Promise.resolve<ResumoDoArtigo[]>([]),
      /* Junto, se a central tem algum artigo: vazia, o painel diz isso em vez de mandar buscar. */
      conferirCentralDaAjuda(store.parceiroId),
    ])
    if (meu !== pedido) return
    daTela.value = itens
    lidaPara.value = chave
    if (itens.length) marcarCentralDaAjuda(store.parceiroId, true)
  } catch (e) {
    if (meu !== pedido) return
    daTela.value = []
    erro.value = e instanceof ApiError ? e.message : String(e)
  } finally {
    if (meu === pedido) carregando.value = false
  }
}

watch(
  [aberta, tela],
  ([agora, chave], antes) => {
    if (!agora) return
    const [estava, chaveAntes] = antes ?? [false, null]
    if (!estava || chave !== chaveAntes) void carregarDaTela()
  },
  { immediate: true },
)

/** "Falar com o suporte": a lista de chamados abre o formulário com a tela de onde a pessoa veio. */
function falarComOSuporte() {
  const query: Record<string, string> = { novo: '1' }
  if (tela.value) query.tela = tela.value
  fechar()
  void router.push({ path: '/suporte/chamados', query })
}

function aoEscolher() {
  fechar()
}

/** Clique comum abre no painel; com Ctrl, Shift ou o botão do meio, o link abre a página. */
function escolher(evento: MouseEvent, slug: string) {
  if (evento.ctrlKey || evento.metaKey || evento.shiftKey) return
  evento.preventDefault()
  abrirArtigo(slug)
}

const { tours } = useTourDoPortal()

/** O estado do tour, em palavras: o que a pessoa já fez com ele. */
function estadoDoTour(tour: TourDoPortal) {
  return t(`ajudaDoPortal.tour.estado.${tour.estado ?? 'NOVO'}`)
}

/** O painel sai da frente e o tour roda do começo. */
function reverTour(tour: TourDoPortal) {
  fechar()
  rodar(tour, 'rever')
}

/* Buscar de novo com um artigo aberto: os resultados tomam o lugar dele. */
watch(buscaAtiva, (agora) => {
  if (agora) voltarAosArtigos()
})

/* A central vazia tira a busca: o que já estava digitado sai junto, sem "nenhum artigo encontrado". */
watch(centralVazia, (vazia) => {
  if (vazia) limparBusca()
})
</script>

<template>
  <Drawer
    v-model:visible="aberta"
    :position="posicao"
    :modal="false"
    :dismissable="false"
    :block-scroll="false"
    class="ajuda-gaveta"
    :style="{ width: `min(${LARGURA}, 100vw)` }"
  >
    <template #header>
      <div class="ajuda__cabeca">
        <h2 class="ajuda__titulo">
          <span class="ui-ladrilho ui-ladrilho--lugar" aria-hidden="true">
            <i class="ph ph-question" />
          </span>
          {{ t('ajudaDoPortal.painel.titulo') }}
        </h2>
        <!-- "Os artigos desta tela, a busca e o suporte": com a central vazia, o recado diz o que há. -->
        <p v-if="!centralVazia" class="ajuda__de">{{ t('ajudaDoPortal.painel.subtitulo') }}</p>
      </div>
    </template>

    <div class="ajuda">
      <IconField v-if="!centralVazia" class="ajuda__busca">
        <InputIcon class="ph ph-magnifying-glass" />
        <InputText
          v-model="textoDaBusca"
          type="search"
          :maxlength="120"
          :placeholder="t('ajudaDoPortal.busca.placeholder')"
          :aria-label="t('ajudaDoPortal.busca.placeholder')"
        />
      </IconField>

      <!-- A busca, quando há o que buscar; senão, os artigos desta tela. -->
      <section v-if="buscaAtiva && !centralVazia" class="ajuda__secao" aria-live="polite">
        <h3 class="ajuda__secao-titulo">{{ t('ajudaDoPortal.busca.titulo') }}</h3>
        <div
          v-if="buscando && respondido === null"
          class="ajuda__esqueleto"
          role="status"
          aria-busy="true"
          :aria-label="t('ajudaDoPortal.carregando')"
        >
          <Skeleton v-for="n in 3" :key="n" height="3.4rem" border-radius="12px" />
        </div>
        <p v-else-if="erroDaBusca" class="ajuda__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erroDaBusca }}</span>
        </p>
        <p v-else-if="!resultados.length" class="ajuda__nada">
          {{ t('ajudaDoPortal.busca.nada', { termo: termo }) }}
        </p>
        <ul v-else class="ajuda__lista" :aria-busy="buscando">
          <li v-for="artigo in resultados" :key="artigo.id">
            <a
              class="ajuda-artigo"
              :href="`/ajuda/${artigo.slug}`"
              @click="escolher($event, artigo.slug)"
            >
              <span class="ajuda-artigo__texto">
                <strong dir="auto">{{ artigo.titulo }}</strong>
                <small v-if="artigo.resumo" dir="auto">{{ artigo.resumo }}</small>
              </span>
              <i class="ph ph-caret-right ajuda-artigo__seta" aria-hidden="true" />
            </a>
          </li>
        </ul>
      </section>

      <section v-else-if="artigoAberto" class="ajuda__secao ajuda__secao--artigo">
        <Button
          type="button"
          size="small"
          severity="secondary"
          text
          class="ajuda__voltar"
          icon="ph ph-arrow-left"
          :label="t('ajudaDoPortal.artigo.voltar')"
          @click="voltarAosArtigos"
        />
        <ArtigoDaAjuda
          :slug="artigoAberto"
          :tela-de-origem="tela"
          @abrir-artigo="abrirArtigo"
          @suporte="fechar"
        />
      </section>

      <section v-else class="ajuda__secao">
        <h3 v-if="!centralVazia || erro" class="ajuda__secao-titulo">
          {{ t('ajudaDoPortal.painel.nestaTela') }}
        </h3>
        <div
          v-if="carregando && lidaPara !== tela"
          class="ajuda__esqueleto"
          role="status"
          aria-busy="true"
          :aria-label="t('ajudaDoPortal.carregando')"
        >
          <Skeleton v-for="n in 3" :key="n" height="3.4rem" border-radius="12px" />
        </div>
        <div v-else-if="erro" class="ajuda__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            :label="t('ajudaDoPortal.tentarDeNovo')"
            @click="carregarDaTela"
          />
        </div>
        <!-- A central inteira vazia: um recado só, no lugar de "esta tela não tem; busque acima". -->
        <div v-else-if="centralVazia" class="ajuda__sem-artigos" role="status">
          <span class="ui-ladrilho ui-ladrilho--lugar" aria-hidden="true">
            <i class="ph ph-books" />
          </span>
          <span class="ajuda__sem-artigos-texto">
            <strong>{{ t('ajudaDoPortal.central.vazioTitulo') }}</strong>
            <span>{{ t('ajudaDoPortal.painel.centralVazia') }}</span>
          </span>
        </div>
        <p v-else-if="!daTela.length" class="ajuda__nada">
          {{ t('ajudaDoPortal.painel.semArtigo') }}
        </p>
        <ul v-else class="ajuda__lista">
          <li v-for="artigo in daTela" :key="artigo.id">
            <a
              class="ajuda-artigo"
              :href="`/ajuda/${artigo.slug}`"
              @click="escolher($event, artigo.slug)"
            >
              <span class="ajuda-artigo__texto">
                <strong dir="auto">{{ artigo.titulo }}</strong>
                <small v-if="artigo.resumo" dir="auto">{{ artigo.resumo }}</small>
              </span>
              <i class="ph ph-caret-right ajuda-artigo__seta" aria-hidden="true" />
            </a>
          </li>
        </ul>
      </section>

      <RouterLink v-if="!centralVazia" class="ajuda__central" to="/ajuda" @click="aoEscolher">
        <i class="ph ph-books" aria-hidden="true" />
        <span>{{ t('ajudaDoPortal.painel.central') }}</span>
      </RouterLink>

      <section v-if="!buscaAtiva && !artigoAberto && tours?.length" class="ajuda__secao">
        <h3 class="ajuda__secao-titulo">{{ t('ajudaDoPortal.tour.rever') }}</h3>
        <ul class="ajuda__lista">
          <li v-for="tour in tours" :key="tour.chave">
            <Button unstyled type="button" class="ajuda-artigo ajuda-tour" @click="reverTour(tour)">
              <span class="ajuda-artigo__texto">
                <strong dir="auto">{{ tour.titulo }}</strong>
                <small>{{
                  t('ajudaDoPortal.tour.resumo', {
                    estado: estadoDoTour(tour),
                    total: tour.passos.length,
                  })
                }}</small>
              </span>
              <i class="ph ph-play ajuda-artigo__seta" aria-hidden="true" />
            </Button>
          </li>
        </ul>
      </section>
    </div>

    <template #footer>
      <div class="ajuda__pe">
        <p class="ajuda__pe-texto">{{ t('ajudaDoPortal.painel.suporteTexto') }}</p>
        <Button
          type="button"
          severity="secondary"
          icon="ph ph-chat-circle-text"
          :label="t('ajudaDoPortal.painel.falarComOSuporte')"
          @click="falarComOSuporte"
        />
      </div>
    </template>
  </Drawer>
</template>

<style scoped>
.ajuda__cabeca {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.ajuda__titulo {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  margin: 0;
  color: var(--tinta);
  font-size: 18px;
  font-weight: 650;
  letter-spacing: -0.01em;
}

.ajuda__de {
  margin: 0;
  color: var(--tinta-2);
  font-size: 13px;
}

.ajuda {
  display: grid;
  gap: 18px;
  padding-bottom: 8px;
}

.ajuda__busca,
.ajuda__busca :deep(input) {
  width: 100%;
}

.ajuda__secao {
  display: grid;
  gap: 8px;
}

.ajuda__secao--artigo {
  gap: 12px;
}

.ajuda__voltar {
  justify-self: start;
}

.ajuda__secao-titulo {
  margin: 0;
  padding: 0 4px 6px;
  border-bottom: 1px solid var(--linha-suave, var(--linha));
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 650;
}

.ajuda__lista {
  display: grid;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
  transition: opacity 160ms ease-out;
}

.ajuda__lista[aria-busy='true'] {
  opacity: 0.55;
}

.ajuda-artigo {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 10px 10px 12px;
  border-radius: 12px;
  color: var(--tinta);
  text-decoration: none;
  transition: background-color 150ms ease-out;
}

/* "Rever o tour": a mesma linha do artigo, num botão. */
.ajuda-tour {
  width: 100%;
  border: 0;
  background: transparent;
  cursor: pointer;
  font: inherit;
  text-align: start;
}

.ajuda-artigo:hover {
  background: var(--superficie-2);
}

.ajuda-artigo:focus-visible {
  outline: 2px solid var(--pj-lugar, var(--musgo));
  outline-offset: -2px;
}

.ajuda-artigo__texto {
  display: grid;
  flex: 1;
  gap: 2px;
  min-width: 0;
}

.ajuda-artigo__texto strong {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.35;
}

.ajuda-artigo__texto small {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.4;
}

.ajuda-artigo__seta {
  flex: none;
  color: var(--tinta-3);
  font-size: 14px;
}

.ajuda__nada {
  margin: 0;
  padding: 6px 4px;
  color: var(--tinta-2);
  font-size: 13.5px;
  line-height: 1.5;
}

/* A central vazia: o recado com o ladrilho, sem caixa (o painel já é a caixa). */
.ajuda__sem-artigos {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 2px 4px;
}

.ajuda__sem-artigos-texto {
  display: grid;
  gap: 4px;
  min-width: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
  line-height: 1.5;
}

.ajuda__sem-artigos-texto strong {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.35;
}

.ajuda__erro {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  margin: 0;
  padding: 6px 4px;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.ajuda__erro > i {
  color: var(--risco-tinta);
  font-size: 18px;
}

.ajuda__erro span {
  flex: 1;
  min-width: 12rem;
}

.ajuda__esqueleto {
  display: grid;
  gap: 8px;
}

.ajuda__central {
  display: inline-flex;
  align-items: center;
  justify-self: start;
  gap: 8px;
  padding: 4px;
  border-radius: 8px;
  color: var(--pj-lugar-tinta, var(--musgo));
  font-size: 13.5px;
  font-weight: 600;
  text-decoration: none;
}

.ajuda__central:hover {
  text-decoration: underline;
}

.ajuda__central:focus-visible {
  outline: 2px solid var(--pj-lugar, var(--musgo));
  outline-offset: 2px;
}

.ajuda__pe {
  display: grid;
  gap: 10px;
}

.ajuda__pe-texto {
  margin: 0;
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
}

@media (prefers-reduced-motion: reduce) {
  .ajuda__lista,
  .ajuda-artigo {
    transition: none;
  }
}
</style>
