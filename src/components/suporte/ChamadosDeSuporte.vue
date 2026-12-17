<script setup lang="ts">
/**
 * Os chamados de suporte (`/suporte/chamados`; guia `ajuda-tour-e-suporte.md`, 1.4): a lista dos
 * meus chamados e o "Novo chamado" (`data-tour="botao-novo-chamado"`), que abre o formulário à
 * direita (PJ-B9Z9TK).
 *
 * O "Falar com o suporte" da ajuda chega com `?novo=1&tela=<chave>`: o formulário abre sozinho, com a
 * tela de onde a pessoa veio no campo invisível. O pedido sai da URL (recarregar não reabre).
 *
 * Os filtros (PJ-8ZNMEC): "Toda a clínica" só para quem tem `suporte.gerir` (DONO e GESTOR); se a
 * API recusar (403 `SEM_PERMISSAO`), o filtro some e a lista volta aos meus. O status filtra pelo
 * que vale agora; "Em andamento" junta aberto, em atendimento e esperando a clínica. Cada linha abre
 * a conversa.
 */
import Button from 'primevue/button'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import { useToast } from 'primevue/usetoast'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import UiLinhasCarregando from '@/components/ui/UiLinhasCarregando.vue'
import UiPagina from '@/components/ui/UiPagina.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { INTL_LOCALE, type Locale } from '@/i18n/locales'
import { ApiError } from '@/service/api'
import {
  listarChamados,
  type Chamado,
  type ResumoDoChamado,
  type StatusDoChamado,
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

type Escopo = 'meus' | 'clinica'
type FiltroDeStatus = StatusDoChamado | 'EM_ANDAMENTO' | null

const escopo = ref<Escopo>('meus')
const status = ref<FiltroDeStatus>(null)
/** A API recusou "Toda a clínica" (403 `SEM_PERMISSAO`): o filtro some. */
const escopoNegado = ref(false)
let leitura = 0

const podeVerClinica = computed(() => store.temPermissao('suporte.gerir') && !escopoNegado.value)

const opcoesDeEscopo = computed(() => [
  { valor: 'meus', rotulo: t('suporteDoPortal.lista.meus') },
  { valor: 'clinica', rotulo: t('suporteDoPortal.lista.clinica') },
])

const STATUS_DO_FILTRO: StatusDoChamado[] = [
  'ABERTO',
  'EM_ATENDIMENTO',
  'AGUARDANDO_CLINICA',
  'RESOLVIDO',
  'FECHADO',
]

const opcoesDeStatus = computed(() => [
  { valor: null, rotulo: t('suporteDoPortal.lista.todos') },
  { valor: 'EM_ANDAMENTO', rotulo: t('suporteDoPortal.lista.emAndamento') },
  ...STATUS_DO_FILTRO.map((valor) => ({ valor, rotulo: rotulos.status(valor) })),
])

const filtrando = computed(() => status.value !== null)

function params() {
  return store.parceiroId ? { parceiroId: store.parceiroId } : undefined
}

async function carregar() {
  const minha = ++leitura
  carregando.value = true
  erro.value = ''
  try {
    const lista = await listarChamados(
      {
        escopo: escopo.value === 'clinica' ? 'clinica' : undefined,
        status: status.value,
        limit: 50,
      },
      params(),
    )
    if (minha !== leitura) return
    itens.value = lista?.data ?? []
    lido.value = true
  } catch (e) {
    if (minha !== leitura) return
    if (e instanceof ApiError && e.codigo === 'SEM_PERMISSAO' && escopo.value === 'clinica') {
      escopoNegado.value = true
      escopo.value = 'meus'
      void carregar()
      return
    }
    erro.value = e instanceof ApiError ? e.message : String(e)
  } finally {
    if (minha === leitura) carregando.value = false
  }
}

function trocarEscopo(valor: Escopo) {
  escopo.value = valor
  void carregar()
}

function trocarStatus(valor: FiltroDeStatus) {
  status.value = valor
  void carregar()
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
      <div v-if="lido || filtrando" class="cds__filtros">
        <SelectButton
          v-if="podeVerClinica"
          data-tour="chamados-da-clinica"
          :model-value="escopo"
          :options="opcoesDeEscopo"
          option-label="rotulo"
          option-value="valor"
          :allow-empty="false"
          :aria-label="t('suporteDoPortal.lista.filtroDeQuem')"
          @update:model-value="trocarEscopo"
        />
        <Select
          :model-value="status"
          :options="opcoesDeStatus"
          option-label="rotulo"
          option-value="valor"
          class="cds__status"
          :aria-label="t('suporteDoPortal.lista.filtroDeStatus')"
          @update:model-value="trocarStatus"
        />
      </div>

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
        v-else-if="!itens.length && (filtrando || escopo === 'clinica')"
        icone="ph ph-funnel"
        :titulo="t('suporteDoPortal.lista.vazioDoFiltro')"
        :texto="t('suporteDoPortal.lista.vazioDoFiltroTexto')"
      />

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
          <RouterLink
            class="ui-linha ui-linha--clicavel cds__linha"
            :to="`/suporte/chamados/${item.id}`"
          >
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
                · {{ rotulos.categoria(item.categoria) }}
                <template v-if="escopo === 'clinica' && !item.souAutor && item.autorNome">
                  · {{ item.autorNome }}</template
                >
                · {{ quando(item.ultimaMensagemEm) }}
              </span>
            </span>
            <i class="ph ph-caret-right ui-linha__seta" aria-hidden="true" />
          </RouterLink>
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

.cds__filtros {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 16px;
}

.cds__status {
  min-width: 15rem;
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
