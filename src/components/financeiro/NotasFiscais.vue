<script setup lang="ts">
/**
 * Notas fiscais › Notas emitidas (PJ-E856TT, guia "nota fiscal de serviço", seção 4:
 * `GET /fiscal/notas?status&de&ate&cursor&limit`).
 *
 * Filtra pela situação (todas por padrão) e pelo período de criação (30 dias, 90 dias ou 12 meses;
 * padrão 90, o mesmo da API), em páginas de 20 pelo cursor com os mesmos filtros; os filtros ficam
 * no link. Cada situação tem a sua cor: emitindo cinza, autorizada verde, rejeitada vermelha,
 * cancelada riscada. O documento do cliente vem mascarado da API. Cada linha abre o detalhe na
 * gaveta (`?nota=<id>`), com o PDF, o XML e a consulta pública.
 *
 * No alto, a faixa de situação (PJ-GSJYRM), só para quem lê o financeiro: "Ver as rejeitadas" filtra
 * esta lista em rejeitadas dos últimos 30 dias. "Exportar para o contador" (PJ-FNZJPP), também só
 * com `financeiro.ler`, baixa o CSV do mês.
 */
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { somarDias } from '@/components/financeiro/a-pagar'
import DetalheDaNota from '@/components/financeiro/DetalheDaNota.vue'
import ExportarNotasGaveta from '@/components/financeiro/ExportarNotasGaveta.vue'
import FaixaDasNotas from '@/components/financeiro/FaixaDasNotas.vue'
import {
  ICONE_DA_NOTA,
  LADRILHO_DA_NOTA,
  SELO_DA_NOTA,
  tituloDaNota,
} from '@/components/financeiro/fiscal'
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
  listarNotas,
  PERIODO_PADRAO_DAS_NOTAS,
  PERIODOS_DAS_NOTAS,
  STATUS_DAS_NOTAS,
  type NotaFiscal,
  type StatusDaNota,
} from '@/service/parceiro/financeiro-fiscal-service'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { store, parceiroQuery } = useParceiroPortal()

/* O CSV do contador leva o documento completo: só quem lê o financeiro (o GESTOR não). */
const podeExportar = computed(() => store.temPermissao('financeiro.ler'))
const exportarAberta = ref(false)
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

type Situacao = StatusDaNota | 'TODAS'

function situacaoDoLink(): Situacao {
  const valor = route.query.situacao
  return STATUS_DAS_NOTAS.includes(valor as StatusDaNota) ? (valor as StatusDaNota) : 'TODAS'
}

function periodoDoLink() {
  const valor = Number(route.query.dias)
  return (PERIODOS_DAS_NOTAS as readonly number[]).includes(valor)
    ? valor
    : PERIODO_PADRAO_DAS_NOTAS
}

const situacao = ref<Situacao>(situacaoDoLink())
const dias = ref<number>(periodoDoLink())
const notas = ref<NotaFiscal[]>([])
const proximoCursor = ref<string | null>(null)
const carregando = ref(true)
const carregandoMais = ref(false)
const jaCarregou = ref(false)
const erro = ref('')

const opcoesDeSituacao = computed(() =>
  (['TODAS', ...STATUS_DAS_NOTAS] as Situacao[]).map((valor) => ({
    valor,
    rotulo: t(`financeiro.notas.filtro.${valor}`),
  })),
)
const opcoesDePeriodo = computed(() =>
  PERIODOS_DAS_NOTAS.map((valor) => ({ valor, rotulo: t(`financeiro.notas.periodo.d${valor}`) })),
)

function filtro(cursor: string | null = null) {
  const hoje = diaDaApi(new Date())
  return {
    status: situacao.value === 'TODAS' ? null : situacao.value,
    de: somarDias(hoje, -(dias.value - 1)),
    ate: hoje,
    cursor,
  }
}

/** Cada busca nova invalida a anterior: a resposta que chega atrasada não pisa na nova. */
let pedido = 0

async function buscar() {
  const atual = ++pedido
  carregando.value = true
  erro.value = ''
  try {
    const pagina = await listarNotas(filtro(), parceiroQuery())
    if (atual !== pedido) return
    notas.value = pagina.itens
    proximoCursor.value = pagina.proximoCursor
    jaCarregou.value = true
  } catch (err) {
    if (atual !== pedido) return
    erro.value = lerErroDoFinanceiro(err, t('financeiro.notas.erro')).mensagem
  } finally {
    if (atual === pedido) carregando.value = false
  }
}

/** A página seguinte vai com os mesmos filtros e o cursor da anterior. */
async function carregarMais() {
  if (!proximoCursor.value) return
  const atual = pedido
  carregandoMais.value = true
  try {
    const pagina = await listarNotas(filtro(proximoCursor.value), parceiroQuery())
    if (atual !== pedido) return
    notas.value = [...notas.value, ...pagina.itens]
    proximoCursor.value = pagina.proximoCursor
  } catch (err) {
    if (err instanceof ApiError && err.codigo === 'CURSOR_INVALIDO') void buscar()
    else erro.value = lerErroDoFinanceiro(err, t('financeiro.notas.erro')).mensagem
  } finally {
    carregandoMais.value = false
  }
}

/* O filtro fica no link (voltar do detalhe ou da conta mantém a escolha). */
watch([situacao, dias], ([s, d]) => {
  const query: Record<string, unknown> = { ...route.query, situacao: s, dias: String(d) }
  if (s === 'TODAS') delete query.situacao
  if (d === PERIODO_PADRAO_DAS_NOTAS) delete query.dias
  void router.replace({ query: query as Record<string, string> })
  void buscar()
})

onMounted(() => void buscar())

/* A faixa do alto: o atalho das rejeitadas filtra a lista; mexer numa nota relê os dois. */
const faixa = ref<InstanceType<typeof FaixaDasNotas> | null>(null)
function verRejeitadas() {
  situacao.value = 'REJEITADA'
  dias.value = 30
}
function aoMudarNota() {
  void buscar()
  void faixa.value?.carregar()
}

/* ------------------------------------------------------------------------------- a linha */

function titulo(nota: NotaFiscal) {
  return tituloDaNota(nota, t)
}

function meta(nota: NotaFiscal) {
  const tomador = nota.anonimizada
    ? t('financeiro.notas.clienteApagado')
    : [nota.tomador?.nome, nota.tomador?.documento].filter(Boolean).join(' · ')
  const quando =
    nota.status === 'AUTORIZADA' && nota.emitidaEm
      ? t('financeiro.nota.emitidaEm', { quando: rotulos.diaEHora(nota.emitidaEm) })
      : nota.status === 'CANCELADA' && nota.canceladaEm
        ? t('financeiro.nota.canceladaEm', { quando: rotulos.diaEHora(nota.canceladaEm) })
        : t('financeiro.nota.criadaEm', { quando: rotulos.diaEHora(nota.criadoEm) })
  return [
    tomador,
    nota.comandaNumero ? t('financeiro.notas.contaNumero', { numero: nota.comandaNumero }) : '',
    quando,
  ]
    .filter(Boolean)
    .join(' · ')
}

function linkDa(nota: NotaFiscal) {
  return { query: { ...route.query, nota: nota.id } }
}

/* O vazio que ensina: configurar, emitir na conta fechada e entregar o PDF. */
const passosDoGuia = computed<PassoDoGuia[]>(() => [
  {
    id: 'configurar',
    icone: 'ph ph-gear-six',
    titulo: t('financeiro.notas.guia.configurar.titulo'),
    texto: t('financeiro.notas.guia.configurar.texto'),
    acao: {
      rotulo: t('financeiro.notas.guia.configurar.acao'),
      icone: 'ph ph-gear-six',
      to: '/clinica/notas-fiscais/configuracao',
    },
  },
  {
    id: 'emitir',
    icone: 'ph ph-receipt',
    titulo: t('financeiro.notas.guia.emitir.titulo'),
    texto: t('financeiro.notas.guia.emitir.texto'),
    acao: {
      rotulo: t('financeiro.notas.guia.emitir.acao'),
      icone: 'ph ph-cash-register',
      to: '/clinica/caixa',
    },
  },
  {
    id: 'entregar',
    icone: 'ph ph-file-pdf',
    titulo: t('financeiro.notas.guia.entregar.titulo'),
    texto: t('financeiro.notas.guia.entregar.texto'),
  },
])
</script>

<template>
  <UiPagina
    class="tela-notas-fiscais"
    :resumo="t('financeiro.notas.resumo')"
    :carregando="carregando && !jaCarregou"
    :erro="erro && !jaCarregou ? erro : ''"
    @tentar-de-novo="buscar"
  >
    <template v-if="podeExportar" #acoes>
      <Button
        type="button"
        icon="ph ph-file-csv"
        :label="t('financeiro.notas.exportar.botao')"
        data-exportar
        @click="exportarAberta = true"
      />
    </template>

    <FaixaDasNotas ref="faixa" @ver-rejeitadas="verRejeitadas" />

    <!-- Os filtros ficam fora da caixa, em cima. -->
    <div class="nfl__filtros" role="search">
      <SelectButton
        v-model="situacao"
        :options="opcoesDeSituacao"
        option-label="rotulo"
        option-value="valor"
        :allow-empty="false"
        :aria-label="t('financeiro.notas.filtro.rotulo')"
        data-filtro-situacao
      />
      <SelectButton
        v-model="dias"
        :options="opcoesDePeriodo"
        option-label="rotulo"
        option-value="valor"
        :allow-empty="false"
        :aria-label="t('financeiro.notas.periodo.rotulo')"
        data-filtro-periodo
      />
    </div>

    <section class="ui-folha nfl" :aria-label="t('financeiro.notas.lista')">
      <p v-if="erro && jaCarregou" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>

      <ul v-if="carregando && !notas.length" class="ui-lista" aria-busy="true">
        <li v-for="n in 4" :key="n" class="ui-linha nfl__esqueleto">
          <Skeleton shape="circle" size="2.25rem" />
          <span class="ui-linha__texto">
            <Skeleton width="10rem" height="0.95rem" />
            <Skeleton width="18rem" height="0.8rem" />
          </span>
        </li>
      </ul>

      <UiVazioIlustrado
        v-else-if="!notas.length && situacao === 'TODAS'"
        aninhado
        icone="ph ph-invoice"
        :titulo="t('financeiro.notas.vazio')"
        :guia-titulo="t('financeiro.notas.guia.titulo')"
        :passos="passosDoGuia"
        data-vazio
      />
      <UiVazioIlustrado
        v-else-if="!notas.length"
        aninhado
        icone="ph ph-invoice"
        :titulo="t('financeiro.notas.vazio')"
        data-vazio
      />

      <ul v-else class="ui-lista" :class="{ 'nfl__lista--velha': carregando }">
        <li v-for="nota in notas" :key="nota.id" :data-nota="nota.id" :data-status="nota.status">
          <RouterLink class="ui-linha ui-linha--clicavel nfl__linha" :to="linkDa(nota)" replace>
            <span
              class="ui-ladrilho ui-ladrilho--p"
              :class="LADRILHO_DA_NOTA[nota.status]"
              aria-hidden="true"
            >
              <i :class="ICONE_DA_NOTA[nota.status]" />
            </span>
            <span class="ui-linha__texto">
              <strong
                class="ui-linha__titulo"
                :class="{ 'nfl__titulo--cancelada': nota.status === 'CANCELADA' }"
                >{{ titulo(nota) }}</strong
              >
              <span class="ui-linha__meta" data-meta>{{ meta(nota) }}</span>
            </span>
            <span class="nfl__valores">
              <strong
                class="ui-num"
                :class="{ 'nfl__titulo--cancelada': nota.status === 'CANCELADA' }"
                >{{ reais(nota.valorServicosCentavos) }}</strong
              >
              <span class="ui-selo" :class="SELO_DA_NOTA[nota.status]">
                {{ t(`financeiro.nota.status.${nota.status}`) }}
              </span>
            </span>
            <i class="ph ph-caret-right ui-linha__seta" aria-hidden="true" />
          </RouterLink>
        </li>
      </ul>

      <div v-if="proximoCursor && notas.length" class="nfl__mais">
        <Button
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-arrow-down"
          :label="t('financeiro.notas.carregarMais')"
          :loading="carregandoMais"
          data-carregar-mais
          @click="carregarMais"
        />
      </div>
    </section>

    <DetalheDaNota @mudou="aoMudarNota" />
    <ExportarNotasGaveta v-if="podeExportar" v-model:visible="exportarAberta" />
  </UiPagina>
</template>

<style scoped>
.nfl__filtros {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem 1rem;
  margin-bottom: 1rem;
}

.nfl {
  container-type: inline-size;
}

.nfl__linha {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.85rem;
}

.nfl__valores {
  display: grid;
  justify-items: end;
  gap: 0.25rem;
}

.nfl__valores strong {
  font-size: 1.05rem;
}

/* A cancelada fica riscada (o número e o valor), como o guia pede. */
.nfl__titulo--cancelada {
  color: var(--tinta-3, var(--tinta-2));
  text-decoration: line-through;
}

.nfl__lista--velha {
  opacity: 0.6;
}

.nfl__mais {
  display: flex;
  justify-content: center;
  padding-top: 0.75rem;
}

.nfl__esqueleto {
  display: flex;
  align-items: center;
  gap: 0.85rem;
}

@container (max-width: 30rem) {
  .nfl__linha {
    grid-template-columns: auto minmax(0, 1fr) auto;
  }

  .nfl__linha .ui-linha__seta {
    display: none;
  }
}
</style>
