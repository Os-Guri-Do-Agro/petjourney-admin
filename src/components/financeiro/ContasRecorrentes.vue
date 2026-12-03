<script setup lang="ts">
/**
 * Financeiro › Recorrentes (PJ-2PH1SL, guia "contas a pagar, DRE e fluxo", "Contas recorrentes"):
 * as contas que se repetem todo mês (aluguel, internet, contador). A conta de cada mês aparece
 * sozinha em A pagar um mês antes de vencer; ao criar, a deste mês e a do próximo já nascem.
 *
 * A lista vai 20 por vez pelo cursor, com a situação (ativas por padrão). Cada linha abre o detalhe
 * na gaveta (`?recorrencia=<id>`), com as contas geradas, "Editar" e "Encerrar". Ler é
 * `financeiro.ler`; criar, editar e encerrar, `financeiro.gerir`.
 */
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import DetalheDaRecorrenciaGaveta from '@/components/financeiro/DetalheDaRecorrenciaGaveta.vue'
import RecorrenciaGaveta from '@/components/financeiro/RecorrenciaGaveta.vue'
import {
  diaDaApi,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import UiPagina from '@/components/ui/UiPagina.vue'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import {
  FILTROS_DE_RECORRENCIAS,
  listarRecorrencias,
  type FiltroDeRecorrencias,
  type Recorrencia,
} from '@/service/parceiro/financeiro-a-pagar-service'
import { listarCategorias, type Categoria } from '@/service/parceiro/financeiro-service'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { store, parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const podeGerir = computed(() => store.temPermissao('financeiro.gerir'))

const situacao = ref<FiltroDeRecorrencias>('ATIVAS')
const recorrencias = ref<Recorrencia[]>([])
const categorias = ref<Categoria[]>([])
const hoje = ref(diaDaApi(new Date()))
const proximoCursor = ref<string | null>(null)
const carregando = ref(true)
const carregandoMais = ref(false)
const jaCarregou = ref(false)
const erro = ref('')

const opcoesDeSituacao = computed(() =>
  FILTROS_DE_RECORRENCIAS.map((valor) => ({
    valor,
    rotulo: t(`financeiro.recorrentes.filtro.${valor}`),
  })),
)

/** Cada busca nova invalida a anterior: a resposta que chega atrasada não pisa na nova. */
let pedido = 0

async function buscar() {
  const atual = ++pedido
  carregando.value = true
  erro.value = ''
  hoje.value = diaDaApi(new Date())
  try {
    const pagina = await listarRecorrencias({ situacao: situacao.value }, parceiroQuery())
    if (atual !== pedido) return
    recorrencias.value = pagina.itens
    proximoCursor.value = pagina.proximoCursor ?? null
    jaCarregou.value = true
  } catch (err) {
    if (atual !== pedido) return
    erro.value = lerErroDoFinanceiro(err, t('financeiro.recorrentes.erro')).mensagem
  } finally {
    if (atual === pedido) carregando.value = false
  }
}

async function carregarMais() {
  if (!proximoCursor.value) return
  const atual = pedido
  carregandoMais.value = true
  try {
    const pagina = await listarRecorrencias(
      { situacao: situacao.value, cursor: proximoCursor.value },
      parceiroQuery(),
    )
    if (atual !== pedido) return
    recorrencias.value = [...recorrencias.value, ...pagina.itens]
    proximoCursor.value = pagina.proximoCursor ?? null
  } catch (err) {
    if (err instanceof ApiError && err.codigo === 'CURSOR_INVALIDO') void buscar()
    else erro.value = lerErroDoFinanceiro(err, t('financeiro.recorrentes.erro')).mensagem
  } finally {
    carregandoMais.value = false
  }
}

watch(situacao, () => void buscar())

onMounted(() => {
  void buscar()
  void listarCategorias(parceiroQuery())
    .then((lista) => (categorias.value = lista))
    .catch(() => undefined)
})

/* -------------------------------------------------------------------------------- a linha */

function meta(r: Recorrencia) {
  return [
    t('financeiro.recorrentes.todoDia', { dia: r.diaDoVencimento }),
    r.categoria.nome,
    r.fornecedor?.nome,
  ]
    .filter(Boolean)
    .join(' · ')
}

function periodo(r: Recorrencia) {
  return r.fim
    ? t('financeiro.recorrentes.periodoAte', {
        inicio: rotulos.mes(r.inicio),
        fim: rotulos.mes(r.fim),
      })
    : t('financeiro.recorrentes.periodoSemFim', { inicio: rotulos.mes(r.inicio) })
}

function linkDa(r: Recorrencia) {
  return { query: { ...route.query, recorrencia: r.id } }
}

/* -------------------------------------------------------------------------------- gavetas */

const formAberto = ref(false)
const emEdicao = ref<Recorrencia | null>(null)

function nova() {
  emEdicao.value = null
  formAberto.value = true
}

const idNoLink = computed(() =>
  typeof route.query.recorrencia === 'string' && route.query.recorrencia
    ? route.query.recorrencia
    : null,
)
/* O id fica depois de fechar: a gaveta termina de fechar com a mesma recorrente. */
const idAberto = ref<string | null>(idNoLink.value)
watch(idNoLink, (id) => {
  if (id) idAberto.value = id
})
const detalheAberto = computed({
  get: () => Boolean(idNoLink.value),
  set: (valor: boolean) => {
    if (valor) return
    const query = { ...route.query }
    delete query.recorrencia
    void router.replace({ query })
  },
})

/** "Editar" no detalhe: o detalhe fecha e, depois de fechado, a gaveta em passos abre. */
let editarDepois: Recorrencia | null = null

function editarDoDetalhe(r: Recorrencia) {
  editarDepois = r
  detalheAberto.value = false
}

async function aoFecharDetalhe() {
  if (!editarDepois) return
  emEdicao.value = editarDepois
  editarDepois = null
  await nextTick()
  formAberto.value = true
}

/** A salva abre no detalhe: a criada, com as contas que já nasceram; a editada, como ficou. */
function aoSalvar(salva: Recorrencia) {
  void buscar()
  void router.replace({ query: { ...route.query, recorrencia: salva.id } })
}

/* O vazio que ensina: cadastrar a conta fixa, ela aparece sozinha, paga-se em A pagar. */
const passosDoGuia = computed<PassoDoGuia[]>(() => [
  {
    id: 'criar',
    icone: 'ph ph-repeat',
    titulo: t('financeiro.recorrentes.guia.criar.titulo'),
    texto: t('financeiro.recorrentes.guia.criar.texto'),
    acao: podeGerir.value
      ? { rotulo: t('financeiro.recorrentes.nova'), icone: 'ph ph-plus', aoClicar: nova }
      : undefined,
  },
  {
    id: 'aparece',
    icone: 'ph ph-calendar-check',
    titulo: t('financeiro.recorrentes.guia.aparece.titulo'),
    texto: t('financeiro.recorrentes.guia.aparece.texto'),
  },
  {
    id: 'pagar',
    icone: 'ph ph-hand-coins',
    titulo: t('financeiro.recorrentes.guia.pagar.titulo'),
    texto: t('financeiro.recorrentes.guia.pagar.texto'),
  },
])
</script>

<template>
  <UiPagina
    class="tela-recorrentes"
    :resumo="t('financeiro.recorrentes.resumo')"
    :carregando="carregando && !jaCarregou"
    :erro="erro && !jaCarregou ? erro : ''"
    @tentar-de-novo="buscar"
  >
    <template v-if="podeGerir" #acoes>
      <Button
        type="button"
        icon="ph ph-plus"
        :label="t('financeiro.recorrentes.nova')"
        data-nova-recorrencia
        @click="nova"
      />
    </template>

    <!-- O filtro fica fora da caixa, em cima. -->
    <div class="rc__filtros" role="search">
      <SelectButton
        v-model="situacao"
        :options="opcoesDeSituacao"
        option-label="rotulo"
        option-value="valor"
        :allow-empty="false"
        :aria-label="t('financeiro.recorrentes.filtro.rotulo')"
        data-filtro-situacao
      />
    </div>

    <section class="ui-folha rc" :aria-label="t('financeiro.recorrentes.lista')">
      <p v-if="erro && jaCarregou" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>

      <ul v-if="carregando && !recorrencias.length" class="ui-lista" aria-busy="true">
        <li v-for="n in 3" :key="n" class="ui-linha rc__esqueleto">
          <Skeleton shape="circle" size="2.25rem" />
          <span class="ui-linha__texto">
            <Skeleton width="14rem" height="0.95rem" />
            <Skeleton width="18rem" height="0.8rem" />
          </span>
        </li>
      </ul>

      <UiVazioIlustrado
        v-else-if="!recorrencias.length && situacao === 'ATIVAS'"
        aninhado
        icone="ph ph-repeat"
        :titulo="t('financeiro.recorrentes.vazio.titulo')"
        :texto="t('financeiro.recorrentes.vazio.texto')"
        :guia-titulo="t('financeiro.recorrentes.guia.titulo')"
        :passos="passosDoGuia"
        data-vazio
      />
      <UiVazioIlustrado
        v-else-if="!recorrencias.length"
        aninhado
        icone="ph ph-repeat"
        :titulo="t('financeiro.recorrentes.vazio.filtro')"
        data-vazio
      />

      <ul v-else class="ui-lista" :class="{ 'rc__lista--velha': carregando }">
        <li
          v-for="r in recorrencias"
          :key="r.id"
          :data-recorrencia="r.descricao"
          :data-ativa="r.ativa"
        >
          <RouterLink class="ui-linha ui-linha--clicavel rc__linha" :to="linkDa(r)" replace>
            <span
              class="ui-ladrilho ui-ladrilho--p"
              :class="r.ativa ? 'ui-ladrilho--ok' : 'ui-ladrilho--neutro'"
              aria-hidden="true"
            >
              <i :class="r.ativa ? 'ph ph-repeat' : 'ph ph-stop-circle'" />
            </span>
            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo rc__titulo">
                <span>{{ r.descricao }}</span>
                <span v-if="!r.ativa" class="ui-selo ui-selo--contorno" data-encerrada>{{
                  t('financeiro.recorrentes.encerradaSelo')
                }}</span>
              </strong>
              <span class="ui-linha__meta" data-meta>{{ meta(r) }}</span>
              <span class="ui-linha__meta" data-periodo>{{ periodo(r) }}</span>
            </span>
            <span class="rc__valor">
              <strong class="ui-num" data-valor>{{ reais(r.valorCentavos) }}</strong>
              <small>{{ t('financeiro.recorrentes.porMes') }}</small>
            </span>
            <i class="ph ph-caret-right ui-linha__seta" aria-hidden="true" />
          </RouterLink>
        </li>
      </ul>

      <div v-if="proximoCursor && recorrencias.length" class="rc__mais">
        <Button
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-arrow-down"
          :label="t('financeiro.fornecedores.carregarMais')"
          :loading="carregandoMais"
          data-carregar-mais
          @click="carregarMais"
        />
      </div>
    </section>

    <RecorrenciaGaveta
      v-if="podeGerir"
      v-model:visible="formAberto"
      :recorrencia="emEdicao"
      :categorias="categorias"
      :hoje="hoje"
      @salva="aoSalvar"
      @mudou="buscar"
    />
    <DetalheDaRecorrenciaGaveta
      v-model:visible="detalheAberto"
      :recorrencia-id="idAberto"
      :pode-gerir="podeGerir"
      @mudou="buscar"
      @editar="editarDoDetalhe"
      @fechou="aoFecharDetalhe"
    />
  </UiPagina>
</template>

<style scoped>
.rc__filtros {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem 1rem;
  margin-bottom: 1rem;
}

.rc__linha {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.25rem 1rem;
}

.rc__titulo {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.rc__valor {
  display: grid;
  justify-items: end;
  gap: 0.05rem;
}

.rc__valor small {
  color: var(--tinta-2);
  font-size: 0.78rem;
}

.rc__lista--velha {
  opacity: 0.6;
}

.rc__mais {
  display: flex;
  justify-content: center;
  padding-top: 0.75rem;
}

.rc__esqueleto {
  display: flex;
  align-items: center;
  gap: 0.85rem;
}
</style>
