<script setup lang="ts">
/**
 * A biblioteca de kits de prescrição (PJ-4F5HPF; guia `protocolos-terapeuticos.md`, 3.1 a 3.3): os
 * da clínica (`/clinica/kits`, `catalogo.gerir`: o dono e o gestor) ou os seus (`/clinica/meus-kits`,
 * `prontuario.escrever` com CRMV). As duas telas são a aba "Kits de prescrição" da Biblioteca clínica
 * (desde 20/12/2026; antes, duas abas de Prontuários), com a pílula "Da clínica | Meus" para trocar, e
 * usam este componente com o `escopo` de cada uma.
 *
 * A ordem é a da escolha no atendimento: arrastar a linha (no computador) ou as setas (no toque e no
 * teclado) mandam a lista inteira (`PUT .../ordem`). Duplicar, "copiar para os meus" (ou "para a
 * clínica"), arquivar e desarquivar como nos modelos de plano: o arquivado sai da escolha e volta
 * para o fim da lista quando desarquivado.
 */
import Button from 'primevue/button'
import Menu from 'primevue/menu'
import type { MenuItem } from 'primevue/menuitem'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import UiPagina from '@/components/ui/UiPagina.vue'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVariantesDaAba from '@/components/ui/UiVariantesDaAba.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { novaChaveDeIdempotencia } from '@/service/idempotencia'
import {
  arquivarKit,
  desarquivarKit,
  duplicarKit,
  listarKits,
  ordenarKits,
  type EscopoDoKit,
  type Kit,
  type ListaDeKits,
  type ResumoDoKit,
} from '@/service/parceiro/protocolos-service'

import KitGaveta from './KitGaveta.vue'
import { useRotulosDoKit } from './useRotulosDoKit'

const props = defineProps<{ escopo: EscopoDoKit }>()

const { t } = useI18n()
const toast = useToast()
const route = useRoute()
const router = useRouter()
const { store, parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoKit()

const daClinica = computed(() => props.escopo === 'CLINICA')

/* ------------------------------------------------------------------------------ quem pode */

/**
 * Quem abre a tela escreve nela (a API pede a mesma permissão para ler e para mexer), com a Clínica
 * para escrever. O pessoal pede o CRMV conferido: sem ele, a API recusa.
 */
const podeMexer = computed(() => {
  if (!store.modulo('CLINICA')?.podeEscrever) return false
  return daClinica.value
    ? store.temPermissao('catalogo.gerir')
    : store.temPermissao('prontuario.escrever') && !store.aguardaCrmv('prontuario.escrever')
})

/** Copiar para o outro escopo: os seus pedem o CRMV; os da clínica, quem gere o catálogo. */
const podeCopiarParaOutro = computed(() =>
  daClinica.value
    ? store.temPermissao('prontuario.escrever') && !store.aguardaCrmv('prontuario.escrever')
    : store.temPermissao('catalogo.gerir'),
)

/* -------------------------------------------------------------------------------- o filtro */

const arquivados = computed(() => route.query.ver === 'arquivados')

const opcoesDoFiltro = computed(() => [
  { valor: false, rotulo: t('kits.lista.emUso') },
  { valor: true, rotulo: t('kits.lista.arquivados') },
])

function trocarFiltro(valor: boolean | null) {
  void router.replace({ query: valor ? { ver: 'arquivados' } : {} })
}

/* ------------------------------------------------------------------------------- a lista */

const lista = ref<ListaDeKits | null>(null)
const carregando = ref(false)
const erro = ref('')
let pedido = 0

const kits = computed(() => lista.value?.itens ?? [])
const limites = computed(() => lista.value?.limites ?? null)
const noLimite = computed(() =>
  limites.value ? limites.value.ativos >= limites.value.maximoDeAtivos : false,
)

async function carregar() {
  const meu = ++pedido
  carregando.value = true
  erro.value = ''

  try {
    const resposta = await listarKits(
      props.escopo,
      { arquivados: arquivados.value },
      parceiroQuery(),
    )
    if (meu !== pedido) return
    lista.value = resposta
  } catch (err) {
    if (meu !== pedido) return
    erro.value = lerErroDoCadastro(err, t('kits.lista.erro')).mensagem
  } finally {
    if (meu === pedido) carregando.value = false
  }
}

watch(
  () => [props.escopo, arquivados.value] as const,
  () => {
    lista.value = null
    void carregar()
  },
  { immediate: true },
)

/* ------------------------------------------------------------------------------- a gaveta */

const gavetaAberta = ref(false)
const emEdicao = ref<ResumoDoKit | null>(null)

function abrir(kit: ResumoDoKit | null) {
  emEdicao.value = kit
  gavetaAberta.value = true
}

function aoSalvar(salvo: Kit) {
  toast.add({
    severity: 'success',
    summary: emEdicao.value
      ? t('kits.lista.salvo', { nome: salvo.nome })
      : t('kits.lista.criado', { nome: salvo.nome }),
    life: 4000,
  })
  if (arquivados.value) trocarFiltro(false)
  else void carregar()
}

/* --------------------------------------------------------------------------------- ações */

const mexendo = ref<string | null>(null)
/** A frase que o leitor de tela ouve depois de mudar a ordem. */
const avisoDaOrdem = ref('')

function avisarErro(err: unknown) {
  toast.add({
    severity: 'error',
    summary: lerErroDoCadastro(err, t('cadastro.erros.salvar')).mensagem,
    life: 6000,
  })
}

/** Manda a ordem nova (a lista inteira); a tela já mostra a ordem e volta à da API se der erro. */
async function gravarOrdem(ids: string[], movido: ResumoDoKit) {
  const atual = lista.value
  if (!atual) return
  const porId = new Map(atual.itens.map((kit) => [kit.id, kit]))
  lista.value = { ...atual, itens: ids.map((id) => porId.get(id)!).filter(Boolean) }
  mexendo.value = movido.id

  try {
    lista.value = await ordenarKits(props.escopo, ids, parceiroQuery())
    avisoDaOrdem.value = t('kits.lista.ordemSalva', {
      nome: movido.nome,
      posicao: ids.indexOf(movido.id) + 1,
    })
  } catch (err) {
    avisarErro(err)
    await carregar()
  } finally {
    mexendo.value = null
  }
}

function mover(indice: number, passo: -1 | 1) {
  const ids = kits.value.map((kit) => kit.id)
  const alvo = indice + passo
  if (alvo < 0 || alvo >= ids.length) return
  ;[ids[indice], ids[alvo]] = [ids[alvo]!, ids[indice]!]
  void gravarOrdem(ids, kits.value[indice]!)
}

/* Arrastar a linha: solta antes da linha de baixo (ou no fim). */
const arrastado = ref<string | null>(null)
const alvoDoArraste = ref<number | null>(null)

const podeArrastar = computed(
  () => podeMexer.value && !arquivados.value && mexendo.value === null && kits.value.length > 1,
)

function comecarArraste(evento: DragEvent, kit: ResumoDoKit) {
  if (!podeArrastar.value) return
  arrastado.value = kit.id
  if (evento.dataTransfer) {
    evento.dataTransfer.effectAllowed = 'move'
    evento.dataTransfer.setData('text/plain', kit.id)
  }
}

function passarPor(indice: number) {
  if (arrastado.value) alvoDoArraste.value = indice
}

function soltar(indice: number) {
  const id = arrastado.value
  arrastado.value = null
  alvoDoArraste.value = null
  if (!id) return
  const ids = kits.value.map((kit) => kit.id)
  const de = ids.indexOf(id)
  if (de < 0 || de === indice) return
  ids.splice(de, 1)
  ids.splice(indice, 0, id)
  void gravarOrdem(ids, kits.value[de]!)
}

function terminarArraste() {
  arrastado.value = null
  alvoDoArraste.value = null
}

async function duplicar(kit: ResumoDoKit, destino: EscopoDoKit) {
  mexendo.value = kit.id
  try {
    const copia = await duplicarKit(destino, kit.id, novaChaveDeIdempotencia(), parceiroQuery())
    toast.add({
      severity: 'success',
      summary:
        destino === props.escopo
          ? t('kits.lista.duplicado', { nome: copia.nome })
          : t(`kits.lista.copiadoPara.${destino}`, { nome: copia.nome }),
      life: 4000,
    })
    if (destino === props.escopo) {
      if (arquivados.value) trocarFiltro(false)
      else await carregar()
    }
  } catch (err) {
    avisarErro(err)
  } finally {
    mexendo.value = null
  }
}

async function arquivar(kit: ResumoDoKit) {
  mexendo.value = kit.id
  try {
    await arquivarKit(props.escopo, kit.id, parceiroQuery())
    toast.add({
      severity: 'success',
      summary: t('kits.lista.arquivado', { nome: kit.nome }),
      life: 4000,
    })
    await carregar()
  } catch (err) {
    avisarErro(err)
  } finally {
    mexendo.value = null
  }
}

async function desarquivar(kit: ResumoDoKit) {
  mexendo.value = kit.id
  try {
    await desarquivarKit(props.escopo, kit.id, parceiroQuery())
    toast.add({
      severity: 'success',
      summary: t('kits.lista.desarquivado', { nome: kit.nome }),
      life: 4000,
    })
    await carregar()
  } catch (err) {
    avisarErro(err)
  } finally {
    mexendo.value = null
  }
}

/* O menu "Mais ações" de uma linha: um só na tela, com os itens do kit clicado. */
const menu = ref<InstanceType<typeof Menu> | null>(null)
const doMenu = ref<ResumoDoKit | null>(null)

const itensDoMenu = computed<MenuItem[]>(() => {
  const kit = doMenu.value
  if (!kit) return []
  const outro: EscopoDoKit = daClinica.value ? 'PESSOAL' : 'CLINICA'
  const itens: MenuItem[] = [
    {
      label: t('kits.lista.duplicar'),
      icon: 'ph ph-copy',
      disabled: noLimite.value,
      command: () => void duplicar(kit, props.escopo),
    },
  ]
  if (podeCopiarParaOutro.value) {
    itens.push({
      label: t(`kits.lista.copiarPara.${outro}`),
      icon: daClinica.value ? 'ph ph-user' : 'ph ph-buildings',
      command: () => void duplicar(kit, outro),
    })
  }
  if (!kit.arquivadoEm) {
    itens.push({
      label: t('kits.lista.arquivar'),
      icon: 'ph ph-archive',
      command: () => void arquivar(kit),
    })
  }

  return itens
})

function abrirMenu(evento: Event, kit: ResumoDoKit) {
  doMenu.value = kit
  menu.value?.toggle(evento)
}

/* --------------------------------------------------------------------------------- textos */

const fraseDoLimite = computed(() =>
  limites.value
    ? t('kits.lista.limite', {
        ativos: limites.value.ativos,
        maximo: limites.value.maximoDeAtivos,
      })
    : '',
)

function meta(kit: ResumoDoKit) {
  return [
    kit.medicamentos ? t('kits.lista.remedios', { n: kit.medicamentos }, kit.medicamentos) : '',
    kit.exames ? t('kits.lista.exames', { n: kit.exames }, kit.exames) : '',
    kit.orientacoes ? t('kits.lista.orientacoes', { n: kit.orientacoes }, kit.orientacoes) : '',
    rotulos.especies(kit.especies),
  ]
    .filter(Boolean)
    .join(' · ')
}

/* O vazio que ensina: montar, aplicar no atendimento e a dose do peso de cada paciente. */
const passosDoGuia = computed<PassoDoGuia[]>(() => {
  const passo = (id: string, icone: string, acao?: PassoDoGuia['acao']): PassoDoGuia => ({
    id,
    icone,
    titulo: t(`kits.guia.${id}.titulo`),
    texto: t(`kits.guia.${id}.texto`),
    acao,
  })

  return [
    passo(
      'monte',
      'ph ph-first-aid-kit',
      podeMexer.value
        ? { rotulo: t('kits.lista.novo'), icone: 'ph ph-plus', aoClicar: () => abrir(null) }
        : undefined,
    ),
    passo('aplique', 'ph ph-stethoscope'),
    passo('dose', 'ph ph-scales'),
  ]
})
</script>

<template>
  <UiPagina
    class="tela-kits"
    :titulo="t(`kits.titulo.${escopo}`)"
    :resumo="t(`kits.resumo.${escopo}`)"
    icone="ph ph-first-aid-kit"
  >
    <template v-if="podeMexer" #acoes>
      <Button
        type="button"
        icon="ph ph-plus"
        :label="t('kits.lista.novo')"
        :disabled="noLimite"
        :title="noLimite ? t('kits.lista.noLimite') : undefined"
        @click="abrir(null)"
      />
    </template>

    <div class="kl">
      <div class="kl__filtros">
        <!-- Da clínica ou os meus (a aba da Biblioteca clínica junta as duas listas). -->
        <div class="kl__pilulas">
          <UiVariantesDaAba />
          <SelectButton
            :model-value="arquivados"
            :options="opcoesDoFiltro"
            option-label="rotulo"
            option-value="valor"
            :allow-empty="false"
            :aria-label="t('kits.lista.filtro')"
            @update:model-value="trocarFiltro"
          />
        </div>
        <span
          v-if="fraseDoLimite && !arquivados"
          class="kl__limite"
          :class="{ 'kl__limite--cheio': noLimite }"
        >
          <i v-if="noLimite" class="ph ph-warning-circle" aria-hidden="true" />
          {{ fraseDoLimite }}
        </span>
      </div>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          :label="t('cadastro.tentarDeNovo')"
          @click="carregar()"
        />
      </p>

      <ul v-if="carregando && !lista" class="ui-lista ui-folha" aria-busy="true">
        <li v-for="n in 3" :key="n" class="ui-linha"><Skeleton width="18rem" height="1rem" /></li>
      </ul>

      <UiVazioIlustrado
        v-else-if="lista && !kits.length && !arquivados"
        icone="ph ph-first-aid-kit"
        :titulo="t(`kits.vazio.${escopo}`)"
        :texto="t('kits.vazioTexto')"
        :guia-titulo="t('kits.guia.titulo')"
        :passos="passosDoGuia"
      />

      <section v-else-if="lista && !kits.length" class="ui-folha ui-vazio kl__vazio">
        <i class="ph ph-archive" aria-hidden="true" />
        <p>{{ t('kits.lista.semArquivados') }}</p>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          :label="t('kits.lista.verEmUso')"
          @click="trocarFiltro(false)"
        />
      </section>

      <template v-else-if="kits.length">
        <p v-if="podeArrastar" class="kl__dica">{{ t('kits.lista.dicaDaOrdem') }}</p>
        <TransitionGroup tag="ul" name="kl" class="ui-lista ui-folha" :aria-busy="carregando">
          <li
            v-for="(kit, indice) in kits"
            :key="kit.id"
            class="ui-linha kl__item"
            :class="{
              'kl__item--arrastado': arrastado === kit.id,
              'kl__item--alvo': alvoDoArraste === indice && arrastado !== kit.id,
            }"
            :data-kit="kit.id"
            :draggable="podeArrastar"
            @dragstart="comecarArraste($event, kit)"
            @dragover.prevent="passarPor(indice)"
            @drop.prevent="soltar(indice)"
            @dragend="terminarArraste"
          >
            <i v-if="podeArrastar" class="ph ph-dots-six-vertical kl__alca" aria-hidden="true" />
            <span class="ui-ladrilho kl__icone" aria-hidden="true">
              <i class="ph ph-first-aid-kit" />
            </span>
            <span class="ui-linha__texto kl__texto">
              <strong class="ui-linha__titulo">{{ kit.nome }}</strong>
              <span class="ui-linha__meta">{{ meta(kit) }}</span>
              <span v-if="kit.indicacao" class="kl__indicacao" :title="kit.indicacao">
                {{ kit.indicacao }}
              </span>
            </span>
            <span v-if="podeMexer" class="ui-linha__fim kl__acoes">
              <template v-if="!arquivados">
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-arrow-up"
                  :aria-label="t('kits.lista.subir', { nome: kit.nome })"
                  :disabled="indice === 0 || mexendo !== null"
                  @click="mover(indice, -1)"
                />
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-arrow-down"
                  :aria-label="t('kits.lista.descer', { nome: kit.nome })"
                  :disabled="indice === kits.length - 1 || mexendo !== null"
                  @click="mover(indice, 1)"
                />
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-pencil-simple"
                  :label="t('kits.lista.editar')"
                  :aria-label="t('kits.lista.editarDe', { nome: kit.nome })"
                  :disabled="mexendo !== null"
                  @click="abrir(kit)"
                />
              </template>
              <Button
                v-else
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-arrow-counter-clockwise"
                :label="t('kits.lista.desarquivar')"
                :loading="mexendo === kit.id"
                :disabled="noLimite || (mexendo !== null && mexendo !== kit.id)"
                :title="noLimite ? t('kits.lista.noLimite') : undefined"
                @click="desarquivar(kit)"
              />
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-dots-three"
                :aria-label="t('kits.lista.maisAcoes', { nome: kit.nome })"
                aria-haspopup="menu"
                :loading="mexendo === kit.id && !arquivados"
                :disabled="mexendo !== null && mexendo !== kit.id"
                @click="abrirMenu($event, kit)"
              />
            </span>
          </li>
        </TransitionGroup>
      </template>
      <p class="sr-only" aria-live="polite">{{ avisoDaOrdem }}</p>
    </div>

    <template #sempre>
      <Menu ref="menu" :model="itensDoMenu" popup />
      <KitGaveta
        v-if="podeMexer"
        v-model:visible="gavetaAberta"
        :escopo="escopo"
        :kit="emEdicao"
        @salvou="aoSalvar"
        @mudou="carregar()"
      />
    </template>
  </UiPagina>
</template>

<style scoped>
.kl {
  display: grid;
  gap: 16px;
}

.kl__filtros {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px 20px;
}

.kl__pilulas {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 12px;
}

.kl__limite {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.kl__limite--cheio {
  color: var(--atencao-tinta);
  font-weight: 600;
}

.kl__dica {
  margin: 0 0 -6px;
  color: var(--tinta-2);
  font-size: 13px;
}

.kl__item {
  align-items: center;
}

.kl__item[draggable='true'] {
  cursor: grab;
}

/* A linha que sai do lugar fica clara; a de destino ganha o fio em cima, onde ela vai entrar. */
.kl__item--arrastado {
  opacity: 0.45;
}

.kl__item--alvo {
  box-shadow: inset 0 2px 0 var(--musgo, var(--tinta));
}

.kl__alca {
  flex: 0 0 auto;
  color: var(--tinta-2);
  font-size: 18px;
}

.kl__icone {
  flex: 0 0 auto;
}

.kl__texto {
  display: grid;
  gap: 2px;
  min-width: 0;
}

/* A indicação numa linha só: o texto inteiro mora na gaveta. */
.kl__indicacao {
  overflow: hidden;
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kl__acoes {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
}

.kl__vazio {
  display: grid;
  justify-items: center;
  gap: 10px;
  text-align: center;
}

.kl__vazio > i {
  color: var(--tinta-2);
  font-size: 28px;
}

.kl__vazio p {
  margin: 0;
  color: var(--tinta);
  font-size: 14.5px;
}

/* A linha que muda de lugar desliza para o novo (Regra 4: explica a mudança). */
.kl-move {
  transition: transform 180ms ease-out;
}

@media (prefers-reduced-motion: reduce) {
  .kl-move {
    transition: none;
  }
}
</style>
