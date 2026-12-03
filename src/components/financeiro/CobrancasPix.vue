<script setup lang="ts">
/**
 * Caixa › Pix: a lista das cobranças Pix (PJ-CNIY09, guia "Pix sem provedor e recibo", seção 5:
 * `GET /pix/cobrancas?status&dias&cursor`).
 *
 * Filtra pela situação (aguardando por padrão, como o quadro do caixa) e pelo período (24 horas, 7,
 * 30 ou 90 dias; padrão 30), em páginas de 20 pelo cursor com os mesmos filtros. A situação é a
 * efetiva: a pendente que venceu já vem vencida, e a que vence com a tela aberta muda na hora. A
 * lista não traz o QR: cada linha abre a cobrança na gaveta do Pix (`?pix=<id>`).
 */
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import DetalheDoPix from '@/components/financeiro/DetalheDoPix.vue'
import { lerErroDoFinanceiro, useDinheiro } from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import UiPagina from '@/components/ui/UiPagina.vue'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import {
  listarCobrancasPix,
  PERIODO_PADRAO_DA_LISTA_PIX,
  PERIODOS_DA_LISTA_PIX,
  STATUS_DA_COBRANCA_PIX,
  statusNaHora,
  type CobrancaPix,
  type StatusDaCobrancaPix,
} from '@/service/parceiro/financeiro-pix-service'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

type Situacao = StatusDaCobrancaPix | 'TODAS'

const ICONE: Record<StatusDaCobrancaPix, string> = {
  PENDENTE: 'ph ph-hourglass-medium',
  CONFIRMADA: 'ph ph-check-circle',
  EXPIRADA: 'ph ph-timer',
  CANCELADA: 'ph ph-prohibit',
}
const LADRILHO: Record<StatusDaCobrancaPix, string> = {
  PENDENTE: 'ui-ladrilho--atencao',
  CONFIRMADA: 'ui-ladrilho--ok',
  EXPIRADA: 'ui-ladrilho--neutro',
  CANCELADA: 'ui-ladrilho--neutro',
}
const SELO: Record<StatusDaCobrancaPix, string> = {
  PENDENTE: 'ui-selo--atencao',
  CONFIRMADA: 'ui-selo--ok',
  EXPIRADA: 'ui-selo--contorno',
  CANCELADA: 'ui-selo--contorno',
}

/** A situação e o período podem vir no link ("Ver todos" do quadro, um link guardado). */
function situacaoDoLink(): Situacao {
  const valor = route.query.situacao
  if (valor === 'TODAS') return 'TODAS'
  return STATUS_DA_COBRANCA_PIX.includes(valor as StatusDaCobrancaPix)
    ? (valor as StatusDaCobrancaPix)
    : 'PENDENTE'
}

function periodoDoLink() {
  const valor = Number(route.query.dias)
  return (PERIODOS_DA_LISTA_PIX as readonly number[]).includes(valor)
    ? valor
    : PERIODO_PADRAO_DA_LISTA_PIX
}

const situacao = ref<Situacao>(situacaoDoLink())
const dias = ref<number>(periodoDoLink())
const cobrancas = ref<CobrancaPix[]>([])
const proximoCursor = ref<string | null>(null)
const carregando = ref(true)
const carregandoMais = ref(false)
const jaCarregou = ref(false)
const erro = ref('')
const agora = ref(Date.now())

const opcoesDeSituacao = computed(() =>
  [...STATUS_DA_COBRANCA_PIX, 'TODAS' as const].map((valor) => ({
    valor,
    rotulo: t(`financeiro.listaPix.filtro.${valor}`),
  })),
)
const opcoesDePeriodo = computed(() =>
  PERIODOS_DA_LISTA_PIX.map((valor) => ({
    valor,
    rotulo: t(`financeiro.listaPix.periodo.d${valor}`),
  })),
)

function filtro(cursor: string | null = null) {
  return {
    status: situacao.value === 'TODAS' ? null : situacao.value,
    dias: dias.value,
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
    const pagina = await listarCobrancasPix(filtro(), parceiroQuery())
    if (atual !== pedido) return
    cobrancas.value = pagina.itens
    proximoCursor.value = pagina.proximoCursor
    agora.value = Date.now()
    jaCarregou.value = true
  } catch (err) {
    if (atual !== pedido) return
    erro.value = lerErroDoFinanceiro(err, t('financeiro.listaPix.erro')).mensagem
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
    const pagina = await listarCobrancasPix(filtro(proximoCursor.value), parceiroQuery())
    if (atual !== pedido) return
    cobrancas.value = [...cobrancas.value, ...pagina.itens]
    proximoCursor.value = pagina.proximoCursor
  } catch (err) {
    if (err instanceof ApiError && err.codigo === 'CURSOR_INVALIDO') void buscar()
    else erro.value = lerErroDoFinanceiro(err, t('financeiro.listaPix.erro')).mensagem
  } finally {
    carregandoMais.value = false
  }
}

/* O filtro fica no link (voltar da conta para a lista mantém a escolha). */
watch([situacao, dias], ([s, d]) => {
  const query: Record<string, unknown> = { ...route.query, situacao: s, dias: String(d) }
  if (s === 'PENDENTE') delete query.situacao
  if (d === PERIODO_PADRAO_DA_LISTA_PIX) delete query.dias
  void router.replace({ query: query as Record<string, string> })
  void buscar()
})

/* A pendente que vence com a tela aberta vira vencida sem esperar a API. */
let relogio: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  void buscar()
  relogio = setInterval(() => (agora.value = Date.now()), 30_000)
})
onUnmounted(() => {
  if (relogio) clearInterval(relogio)
})

/* ------------------------------------------------------------------------------- a linha */

/** Em "Aguardando", a que venceu agora sai da lista; nas outras, muda de selo. */
const visiveis = computed(() =>
  cobrancas.value
    .map((c) => ({ cobranca: c, status: statusNaHora(c, agora.value) }))
    .filter((linha) => situacao.value !== 'PENDENTE' || linha.status === 'PENDENTE'),
)

function deOnde(cobranca: CobrancaPix) {
  if (cobranca.comandaNumero) {
    return t('financeiro.listaPix.conta', { numero: cobranca.comandaNumero })
  }
  const [n, total] = (cobranca.parcela ?? '').split('/')
  return t('financeiro.listaPix.parcela', { n: n ?? '', total: total ?? '' })
}

function meta(cobranca: CobrancaPix, status: StatusDaCobrancaPix) {
  const partes = [t('financeiro.listaPix.gerada', { quando: rotulos.diaEHora(cobranca.criadoEm) })]
  if (status === 'PENDENTE') {
    partes.push(t('financeiro.listaPix.valeAte', { quando: rotulos.diaEHora(cobranca.expiraEm) }))
  } else if (status === 'CONFIRMADA' && cobranca.confirmadaEm) {
    partes.push(
      t('financeiro.listaPix.confirmada', { quando: rotulos.diaEHora(cobranca.confirmadaEm) }),
    )
  } else if (status === 'CANCELADA' && cobranca.canceladaEm) {
    partes.push(
      t('financeiro.listaPix.cancelada', { quando: rotulos.diaEHora(cobranca.canceladaEm) }),
    )
  } else if (status === 'EXPIRADA' && cobranca.expiraEm) {
    partes.push(t('financeiro.listaPix.venceu', { quando: rotulos.diaEHora(cobranca.expiraEm) }))
  }
  return partes.join(' · ')
}

function linkDa(cobranca: CobrancaPix) {
  return { query: { ...route.query, pix: cobranca.id } }
}

/* O vazio que ensina: o Pix se cobra na conta. */
const passosDoGuia = computed<PassoDoGuia[]>(() => [
  {
    id: 'cobrar',
    icone: 'ph ph-qr-code',
    titulo: t('financeiro.listaPix.guia.cobrar.titulo'),
    texto: t('financeiro.listaPix.guia.cobrar.texto'),
    acao: {
      rotulo: t('financeiro.listaPix.guia.cobrar.acao'),
      icone: 'ph ph-receipt',
      aoClicar: () => void router.push('/clinica/caixa'),
    },
  },
  {
    id: 'conferir',
    icone: 'ph ph-bank',
    titulo: t('financeiro.listaPix.guia.conferir.titulo'),
    texto: t('financeiro.listaPix.guia.conferir.texto'),
  },
  {
    id: 'confirmar',
    icone: 'ph ph-check-circle',
    titulo: t('financeiro.listaPix.guia.confirmar.titulo'),
    texto: t('financeiro.listaPix.guia.confirmar.texto'),
  },
])
</script>

<template>
  <UiPagina
    class="tela-pix"
    :resumo="t('financeiro.listaPix.resumo')"
    :carregando="carregando && !jaCarregou"
    :erro="erro && !jaCarregou ? erro : ''"
    @tentar-de-novo="buscar"
  >
    <!-- Os filtros ficam fora da caixa, em cima. -->
    <div class="cpl__filtros" role="search">
      <SelectButton
        v-model="situacao"
        :options="opcoesDeSituacao"
        option-label="rotulo"
        option-value="valor"
        :allow-empty="false"
        :aria-label="t('financeiro.listaPix.filtro.rotulo')"
        data-filtro-situacao
      />
      <SelectButton
        v-model="dias"
        :options="opcoesDePeriodo"
        option-label="rotulo"
        option-value="valor"
        :allow-empty="false"
        :aria-label="t('financeiro.listaPix.periodo.rotulo')"
        data-filtro-periodo
      />
    </div>

    <section class="ui-folha cpl" :aria-label="t('financeiro.listaPix.lista')">
      <p v-if="erro && jaCarregou" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>

      <ul v-if="carregando && !cobrancas.length" class="ui-lista" aria-busy="true">
        <li v-for="n in 4" :key="n" class="ui-linha cpl__esqueleto">
          <Skeleton shape="circle" size="2.25rem" />
          <span class="ui-linha__texto">
            <Skeleton width="12rem" height="0.95rem" />
            <Skeleton width="16rem" height="0.8rem" />
          </span>
        </li>
      </ul>

      <UiVazioIlustrado
        v-else-if="!visiveis.length && situacao === 'PENDENTE'"
        aninhado
        icone="ph ph-pix-logo"
        :titulo="t('financeiro.listaPix.vazio.titulo')"
        :texto="t('financeiro.listaPix.vazio.texto')"
        :guia-titulo="t('financeiro.listaPix.guia.titulo')"
        :passos="passosDoGuia"
        data-vazio
      />
      <UiVazioIlustrado
        v-else-if="!visiveis.length"
        aninhado
        icone="ph ph-pix-logo"
        :titulo="t('financeiro.listaPix.vazio.titulo')"
        data-vazio
      />

      <ul v-else class="ui-lista" :class="{ 'cpl__lista--velha': carregando }">
        <li
          v-for="{ cobranca, status } in visiveis"
          :key="cobranca.id"
          :data-cobranca-pix="cobranca.id"
          :data-status="status"
        >
          <RouterLink class="ui-linha ui-linha--clicavel cpl__linha" :to="linkDa(cobranca)" replace>
            <span class="ui-ladrilho ui-ladrilho--p" :class="LADRILHO[status]" aria-hidden="true">
              <i :class="ICONE[status]" />
            </span>
            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo">{{ deOnde(cobranca) }}</strong>
              <span class="ui-linha__meta">
                {{ meta(cobranca, status) }}
                <template v-if="cobranca.comprovantes > 0">
                  ·
                  <i class="ph ph-paperclip" aria-hidden="true" />
                  {{ t('financeiro.listaPix.comprovantes', cobranca.comprovantes) }}
                </template>
              </span>
            </span>
            <span class="cpl__valores">
              <strong class="ui-num">{{ reais(cobranca.valorCentavos) }}</strong>
              <span class="ui-selo" :class="SELO[status]">
                {{ t(`financeiro.listaPix.status.${status}`) }}
              </span>
            </span>
            <i class="ph ph-caret-right ui-linha__seta" aria-hidden="true" />
          </RouterLink>
        </li>
      </ul>

      <div v-if="proximoCursor && cobrancas.length" class="cpl__mais">
        <Button
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-arrow-down"
          :label="t('financeiro.listaPix.carregarMais')"
          :loading="carregandoMais"
          data-carregar-mais
          @click="carregarMais"
        />
      </div>
    </section>

    <DetalheDoPix @mudou="buscar" />
  </UiPagina>
</template>

<style scoped>
.cpl__filtros {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem 1rem;
  margin-bottom: 1rem;
}

.cpl {
  container-type: inline-size;
}

.cpl__linha {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.85rem;
}

.cpl__valores {
  display: grid;
  justify-items: end;
  gap: 0.25rem;
}

.cpl__valores strong {
  font-size: 1.05rem;
}

.ui-linha__meta .ph {
  vertical-align: -0.1em;
}

.cpl__lista--velha {
  opacity: 0.6;
}

.cpl__mais {
  display: flex;
  justify-content: center;
  padding-top: 0.75rem;
}

.cpl__esqueleto {
  display: flex;
  align-items: center;
  gap: 0.85rem;
}

@container (max-width: 30rem) {
  .cpl__linha {
    grid-template-columns: auto minmax(0, 1fr) auto;
  }

  .cpl__linha .ui-linha__seta {
    display: none;
  }
}
</style>
