<script setup lang="ts">
/**
 * O artigo de ajuda (PJ-4QWZV3; guia `ajuda-tour-e-suporte.md`, 1.2): desenhado pelos blocos que a
 * API manda, cada um no seu componente, e **nunca** como HTML (nenhuma diretiva de HTML cru nesta feature):
 *
 * | bloco      | desenho                                                     |
 * |------------|-------------------------------------------------------------|
 * | titulo     | `<h2>` ou `<h3>` pelo `nivel`                               |
 * | paragrafo  | `<p>`                                                       |
 * | lista      | `<ol>` ou `<ul>`, um `<li>` por item                        |
 * | destaque   | a caixa de dica, com a lâmpada                              |
 * | imagem     | largura inteira, com zoom no clique (o `alt` da API)        |
 *
 * No fim, "Isso ajudou?" com sim e não (`PUT .../voto`; vale o último, e o `meuVoto` marca o botão
 * ao reabrir). Depois do "não", o "Falar com o suporte". O artigo despublicado (ou fora do papel,
 * ou inexistente) responde 404 `AJUDA_ARTIGO_INDISPONIVEL`: quem desenha mostra a frase da API e a
 * busca.
 */
import Button from 'primevue/button'
import Image from 'primevue/image'
import Skeleton from 'primevue/skeleton'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import { INTL_LOCALE, type Locale } from '@/i18n/locales'
import { ApiError } from '@/service/api'
import {
  lerArtigoDaAjuda,
  votarNoArtigoDaAjuda,
  type ArtigoDaAjuda,
} from '@/service/parceiro/ajuda-service'
import { useParceiroStore } from '@/stores/parceiro'

import TrechosDaAjuda from './TrechosDaAjuda'

const props = withDefaults(
  defineProps<{
    slug: string
    /** A chave da tela de onde a pessoa veio: vai no chamado do "Falar com o suporte". */
    telaDeOrigem?: string | null
  }>(),
  { telaDeOrigem: null },
)

const emit = defineEmits<{
  /** Link de outro artigo: quem desenha abre no mesmo lugar. */
  abrirArtigo: [slug: string]
  carregado: [artigo: ArtigoDaAjuda]
  /** O 404 `AJUDA_ARTIGO_INDISPONIVEL`, com a frase da API. */
  indisponivel: [mensagem: string]
  /** O "Falar com o suporte" levou aos chamados. */
  suporte: []
}>()

const { t, locale } = useI18n()
const router = useRouter()
const store = useParceiroStore()

const artigo = ref<ArtigoDaAjuda | null>(null)
const carregando = ref(false)
const erro = ref('')
const indisponivel = ref('')
const voto = ref<boolean | null>(null)
const votando = ref<boolean | null>(null)
const erroDoVoto = ref('')
let pedido = 0

function params() {
  return store.parceiroId ? { parceiroId: store.parceiroId } : undefined
}

async function carregar() {
  const meu = ++pedido
  carregando.value = true
  erro.value = ''
  indisponivel.value = ''
  erroDoVoto.value = ''

  try {
    const lido = await lerArtigoDaAjuda(props.slug, params())
    if (meu !== pedido) return
    artigo.value = lido
    voto.value = lido.meuVoto
    emit('carregado', lido)
  } catch (e) {
    if (meu !== pedido) return
    artigo.value = null
    const mensagem = e instanceof ApiError ? e.message : String(e)
    if (e instanceof ApiError && e.codigo === 'AJUDA_ARTIGO_INDISPONIVEL') {
      indisponivel.value = mensagem || t('ajudaDoPortal.artigo.indisponivel')
      emit('indisponivel', indisponivel.value)
    } else {
      erro.value = mensagem
    }
  } finally {
    if (meu === pedido) carregando.value = false
  }
}

watch(
  () => props.slug,
  () => void carregar(),
  { immediate: true },
)

const atualizado = computed(() => {
  if (!artigo.value?.atualizadoEm) return ''
  const data = new Date(artigo.value.atualizadoEm)
  if (Number.isNaN(data.getTime())) return ''
  return data.toLocaleDateString(INTL_LOCALE[locale.value as Locale], {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
})

async function votar(util: boolean) {
  if (!artigo.value || votando.value !== null) return
  votando.value = util
  erroDoVoto.value = ''
  try {
    const registrado = await votarNoArtigoDaAjuda(artigo.value.slug, util, params())
    voto.value = registrado?.util ?? util
  } catch (e) {
    erroDoVoto.value = e instanceof ApiError ? e.message : String(e)
  } finally {
    votando.value = null
  }
}

function falarComOSuporte() {
  const query: Record<string, string> = { novo: '1' }
  if (props.telaDeOrigem) query.tela = props.telaDeOrigem
  emit('suporte')
  void router.push({ path: '/suporte/chamados', query })
}
</script>

<template>
  <div class="artigo-ajuda">
    <div
      v-if="carregando && !artigo"
      class="artigo-ajuda__esqueleto"
      role="status"
      aria-busy="true"
      :aria-label="t('ajudaDoPortal.artigo.carregando')"
    >
      <Skeleton width="70%" height="1.4rem" border-radius="8px" />
      <Skeleton height="0.9rem" border-radius="6px" />
      <Skeleton height="0.9rem" border-radius="6px" />
      <Skeleton width="85%" height="0.9rem" border-radius="6px" />
    </div>

    <div v-else-if="indisponivel" class="artigo-ajuda__aviso" role="alert">
      <span class="ui-ladrilho ui-ladrilho--neutro" aria-hidden="true">
        <i class="ph ph-file-x" />
      </span>
      <div>
        <strong>{{ indisponivel }}</strong>
        <p>{{ t('ajudaDoPortal.artigo.indisponivelDica') }}</p>
      </div>
      <slot name="busca" />
    </div>

    <div v-else-if="erro" class="artigo-ajuda__aviso" role="alert">
      <i class="ph ph-warning-circle artigo-ajuda__icone-erro" aria-hidden="true" />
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

    <article v-else-if="artigo" class="artigo-ajuda__corpo" :aria-busy="carregando">
      <header class="artigo-ajuda__cabeca">
        <h2 class="artigo-ajuda__titulo" dir="auto">{{ artigo.titulo }}</h2>
        <p v-if="artigo.resumo" class="artigo-ajuda__resumo" dir="auto">{{ artigo.resumo }}</p>
        <p v-if="atualizado" class="artigo-ajuda__data">
          {{ t('ajudaDoPortal.artigo.atualizado', { data: atualizado }) }}
        </p>
      </header>

      <template v-for="(bloco, indice) in artigo.blocos" :key="indice">
        <h2 v-if="bloco.tipo === 'titulo' && bloco.nivel === 2" class="artigo-ajuda__h2" dir="auto">
          <TrechosDaAjuda :trechos="bloco.trechos" @abrir-artigo="emit('abrirArtigo', $event)" />
        </h2>
        <h3 v-else-if="bloco.tipo === 'titulo'" class="artigo-ajuda__h3" dir="auto">
          <TrechosDaAjuda :trechos="bloco.trechos" @abrir-artigo="emit('abrirArtigo', $event)" />
        </h3>
        <p v-else-if="bloco.tipo === 'paragrafo'" class="artigo-ajuda__p" dir="auto">
          <TrechosDaAjuda :trechos="bloco.trechos" @abrir-artigo="emit('abrirArtigo', $event)" />
        </p>
        <component
          :is="bloco.ordenada ? 'ol' : 'ul'"
          v-else-if="bloco.tipo === 'lista'"
          class="artigo-ajuda__lista"
          dir="auto"
        >
          <li v-for="(item, i) in bloco.itens ?? []" :key="i">
            <TrechosDaAjuda :trechos="item" @abrir-artigo="emit('abrirArtigo', $event)" />
          </li>
        </component>
        <aside v-else-if="bloco.tipo === 'destaque'" class="artigo-ajuda__destaque" dir="auto">
          <i class="ph ph-lightbulb" aria-hidden="true" />
          <p>
            <TrechosDaAjuda :trechos="bloco.trechos" @abrir-artigo="emit('abrirArtigo', $event)" />
          </p>
        </aside>
        <figure v-else-if="bloco.tipo === 'imagem' && bloco.url" class="artigo-ajuda__figura">
          <Image
            :src="bloco.url"
            :alt="bloco.alt ?? ''"
            preview
            class="artigo-ajuda__imagem"
            :pt="{ previewMask: { 'aria-label': t('ajudaDoPortal.artigo.ampliar') } }"
          />
        </figure>
      </template>

      <footer class="artigo-ajuda__voto" aria-live="polite">
        <span class="artigo-ajuda__pergunta">{{ t('ajudaDoPortal.voto.pergunta') }}</span>
        <div
          class="artigo-ajuda__botoes"
          role="group"
          :aria-label="t('ajudaDoPortal.voto.pergunta')"
        >
          <Button
            type="button"
            size="small"
            :severity="voto === true ? undefined : 'secondary'"
            :outlined="voto !== true"
            icon="ph ph-thumbs-up"
            :label="t('ajudaDoPortal.voto.sim')"
            :aria-pressed="voto === true"
            :loading="votando === true"
            :disabled="votando !== null"
            @click="votar(true)"
          />
          <Button
            type="button"
            size="small"
            :severity="voto === false ? undefined : 'secondary'"
            :outlined="voto !== false"
            icon="ph ph-thumbs-down"
            :label="t('ajudaDoPortal.voto.nao')"
            :aria-pressed="voto === false"
            :loading="votando === false"
            :disabled="votando !== null"
            @click="votar(false)"
          />
        </div>
        <p v-if="voto === true" class="artigo-ajuda__obrigado">
          {{ t('ajudaDoPortal.voto.obrigado') }}
        </p>
        <div v-else-if="voto === false" class="artigo-ajuda__nao">
          <p>{{ t('ajudaDoPortal.voto.naoAjudou') }}</p>
          <Button
            type="button"
            size="small"
            severity="secondary"
            icon="ph ph-chat-circle-text"
            :label="t('ajudaDoPortal.painel.falarComOSuporte')"
            @click="falarComOSuporte"
          />
        </div>
        <p v-if="erroDoVoto" class="artigo-ajuda__erro-do-voto" role="alert">{{ erroDoVoto }}</p>
      </footer>
    </article>
  </div>
</template>

<style scoped>
.artigo-ajuda {
  display: grid;
  min-width: 0;
}

.artigo-ajuda__esqueleto {
  display: grid;
  gap: 12px;
}

.artigo-ajuda__aviso {
  display: grid;
  gap: 12px;
  color: var(--tinta-2);
  font-size: 14px;
  line-height: 1.5;
}

.artigo-ajuda__aviso strong {
  display: block;
  color: var(--tinta);
  font-size: 15px;
  font-weight: 650;
}

.artigo-ajuda__aviso p {
  margin: 4px 0 0;
}

.artigo-ajuda__icone-erro {
  color: var(--risco-tinta);
  font-size: 20px;
}

.artigo-ajuda__corpo {
  display: grid;
  gap: 14px;
  min-width: 0;
  color: var(--tinta);
  font-size: 14.5px;
  line-height: 1.6;
  overflow-wrap: anywhere;
  transition: opacity 160ms ease-out;
}

.artigo-ajuda__corpo[aria-busy='true'] {
  opacity: 0.6;
}

.artigo-ajuda__cabeca {
  display: grid;
  gap: 4px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--linha-suave, var(--linha));
}

.artigo-ajuda__titulo {
  margin: 0;
  font-size: 19px;
  font-weight: 700;
  letter-spacing: -0.01em;
  line-height: 1.3;
}

.artigo-ajuda__resumo {
  margin: 0;
  color: var(--tinta-2);
  font-size: 14px;
}

.artigo-ajuda__data {
  margin: 2px 0 0;
  color: var(--tinta-3);
  font-size: 12.5px;
}

.artigo-ajuda__h2 {
  margin: 8px 0 0;
  font-size: 16px;
  font-weight: 700;
}

.artigo-ajuda__h3 {
  margin: 4px 0 0;
  font-size: 15px;
  font-weight: 650;
}

.artigo-ajuda__p {
  margin: 0;
}

.artigo-ajuda__lista {
  display: grid;
  gap: 6px;
  margin: 0;
  padding-inline-start: 22px;
}

/* O reset do Tailwind tira os marcadores: a lista numerada volta a contar e a solta, a ter o ponto. */
ol.artigo-ajuda__lista {
  list-style: decimal;
}

ul.artigo-ajuda__lista {
  list-style: disc;
}

.artigo-ajuda__lista li::marker {
  color: var(--tinta-2);
  font-variant-numeric: tabular-nums;
}

.artigo-ajuda__destaque {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--atencao-fundo);
  color: var(--tinta);
}

.artigo-ajuda__destaque > i {
  flex: none;
  margin-top: 2px;
  color: var(--atencao-tinta);
  font-size: 19px;
}

.artigo-ajuda__destaque p {
  margin: 0;
}

.artigo-ajuda__figura {
  margin: 0;
}

.artigo-ajuda__imagem,
.artigo-ajuda__imagem :deep(img) {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 12px;
}

.artigo-ajuda__imagem :deep(img) {
  border: 1px solid var(--linha-suave, var(--linha));
  cursor: zoom-in;
}

.artigo-ajuda__corpo :deep(code.ajuda-trecho__codigo) {
  padding: 1px 5px;
  border-radius: 6px;
  background: var(--superficie-2);
  font-family: var(--font-dados, monospace);
  font-size: 0.92em;
}

.artigo-ajuda__corpo :deep(.ajuda-trecho__link) {
  color: var(--pj-lugar-tinta, var(--musgo));
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.artigo-ajuda__corpo :deep(.ajuda-trecho__link:focus-visible) {
  border-radius: 4px;
  outline: 2px solid var(--pj-lugar, var(--musgo));
  outline-offset: 2px;
}

.artigo-ajuda__corpo :deep(.ajuda-trecho__fora) {
  margin-inline-start: 3px;
  font-size: 0.85em;
  vertical-align: -1px;
}

.artigo-ajuda__voto {
  display: grid;
  gap: 10px;
  margin-top: 8px;
  padding-top: 14px;
  border-top: 1px solid var(--linha-suave, var(--linha));
}

.artigo-ajuda__pergunta {
  font-size: 14px;
  font-weight: 650;
}

.artigo-ajuda__botoes {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.artigo-ajuda__obrigado,
.artigo-ajuda__nao p,
.artigo-ajuda__erro-do-voto {
  margin: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.artigo-ajuda__nao {
  display: grid;
  justify-items: start;
  gap: 8px;
}

.artigo-ajuda__erro-do-voto {
  color: var(--risco-tinta);
}

@media (prefers-reduced-motion: reduce) {
  .artigo-ajuda__corpo {
    transition: none;
  }
}
</style>
