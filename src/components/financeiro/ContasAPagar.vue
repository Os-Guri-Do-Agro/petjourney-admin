<script setup lang="ts">
/**
 * Financeiro › A pagar (PJ-9RZ3XY, guia "contas a pagar, DRE e fluxo", "Contas a pagar"): o que a
 * clínica deve pagar e quando.
 *
 * A lista é de **parcelas** (uma linha por parcela), por vencimento, 20 por vez pelo cursor, com a
 * situação (abertas por padrão, que incluem as vencidas), a busca na descrição ou no documento e o
 * período do vencimento; em cima, os totais do filtro inteiro. O vencimento no fim de semana ou no
 * feriado avisa até quando o banco costuma aceitar, sem mudar a data. Cada linha abre a conta na
 * gaveta (`?conta=<id>`); "Lançar conta" abre a gaveta em passos. Ler é `financeiro.ler`; lançar e
 * mudar, `financeiro.gerir`.
 *
 * `?situacao=` abre a lista nesse filtro, uma vez: o aviso das contas vencendo (PJ-YBXLGM) leva a
 * `?situacao=ABERTAS`, com a busca e o período limpos, e o parâmetro sai do endereço.
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import IconField from 'primevue/iconfield'
import InputIcon from 'primevue/inputicon'
import InputText from 'primevue/inputtext'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { useAvisoDoVencimento } from '@/components/financeiro/a-pagar'
import ContaAPagarGaveta from '@/components/financeiro/ContaAPagarGaveta.vue'
import LancarContaAPagarGaveta from '@/components/financeiro/LancarContaAPagarGaveta.vue'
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
  BUSCA_A_PAGAR_MAX,
  FILTROS_DE_SITUACAO_A_PAGAR,
  listarContasAPagar,
  type ContaAPagar,
  type FiltroDeSituacaoAPagar,
  type ParcelaNaLista,
  type TotaisAPagar,
} from '@/service/parceiro/financeiro-a-pagar-service'
import { listarCategorias, type Categoria } from '@/service/parceiro/financeiro-service'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { store, parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()
const avisoDoVencimento = useAvisoDoVencimento()

const podeGerir = computed(() => store.temPermissao('financeiro.gerir'))

function situacaoDoLink(): FiltroDeSituacaoAPagar | null {
  const valor = route.query.situacao
  return typeof valor === 'string' &&
    (FILTROS_DE_SITUACAO_A_PAGAR as readonly string[]).includes(valor)
    ? (valor as FiltroDeSituacaoAPagar)
    : null
}

const situacao = ref<FiltroDeSituacaoAPagar>(situacaoDoLink() ?? 'ABERTAS')
const busca = ref('')
const periodo = ref<Date[] | null>(null)
const parcelas = ref<ParcelaNaLista[]>([])
const totais = ref<TotaisAPagar | null>(null)
const hoje = ref(diaDaApi(new Date()))
const categorias = ref<Categoria[]>([])
const proximoCursor = ref<string | null>(null)
const carregando = ref(true)
const carregandoMais = ref(false)
const jaCarregou = ref(false)
const erro = ref('')

const opcoesDeSituacao = computed(() =>
  FILTROS_DE_SITUACAO_A_PAGAR.map((valor) => ({
    valor,
    rotulo: t(`financeiro.aPagar.filtro.${valor}`),
  })),
)

const periodoCompleto = computed(() =>
  periodo.value?.[0] && periodo.value?.[1] ? [periodo.value[0], periodo.value[1]] : null,
)
const filtrando = computed(() => Boolean(busca.value.trim() || periodoCompleto.value))

function filtro(cursor: string | null = null) {
  return {
    situacao: situacao.value,
    busca: busca.value,
    de: periodoCompleto.value ? diaDaApi(periodoCompleto.value[0]!) : null,
    ate: periodoCompleto.value ? diaDaApi(periodoCompleto.value[1]!) : null,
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
    const pagina = await listarContasAPagar(filtro(), parceiroQuery())
    if (atual !== pedido) return
    parcelas.value = pagina.itens
    totais.value = pagina.totais
    hoje.value = pagina.hoje
    proximoCursor.value = pagina.proximoCursor ?? null
    jaCarregou.value = true
  } catch (err) {
    if (atual !== pedido) return
    erro.value = lerErroDoFinanceiro(err, t('financeiro.aPagar.erro')).mensagem
  } finally {
    if (atual === pedido) carregando.value = false
  }
}

async function carregarMais() {
  if (!proximoCursor.value) return
  const atual = pedido
  carregandoMais.value = true
  try {
    const pagina = await listarContasAPagar(filtro(proximoCursor.value), parceiroQuery())
    if (atual !== pedido) return
    parcelas.value = [...parcelas.value, ...pagina.itens]
    proximoCursor.value = pagina.proximoCursor ?? null
  } catch (err) {
    if (err instanceof ApiError && err.codigo === 'CURSOR_INVALIDO') void buscar()
    else erro.value = lerErroDoFinanceiro(err, t('financeiro.aPagar.erro')).mensagem
  } finally {
    carregandoMais.value = false
  }
}

let espera: ReturnType<typeof setTimeout> | undefined
watch(busca, () => {
  if (espera) clearTimeout(espera)
  espera = setTimeout(() => void buscar(), 350)
})
watch(situacao, () => void buscar())
watch(periodoCompleto, (agora, antes) => {
  if (Boolean(agora) || Boolean(antes)) void buscar()
})
onUnmounted(() => {
  if (espera) clearTimeout(espera)
})

/* O filtro do link vale uma vez: aplicado, sai do endereço (a gaveta da conta continua no link). */
function tirarSituacaoDoLink() {
  if (route.query.situacao === undefined) return
  const query = { ...route.query }
  delete query.situacao
  void router.replace({ query })
}

watch(
  () => route.query.situacao,
  () => {
    const doLink = situacaoDoLink()
    if (!doLink) return
    limparFiltros()
    situacao.value = doLink
    tirarSituacaoDoLink()
  },
)

onMounted(() => {
  tirarSituacaoDoLink()
  void buscar()
  void listarCategorias(parceiroQuery())
    .then((lista) => (categorias.value = lista))
    .catch(() => undefined)
})

function limparFiltros() {
  busca.value = ''
  periodo.value = null
}

/* -------------------------------------------------------------------------------- a linha */

const ICONE: Record<ParcelaNaLista['situacao'], string> = {
  ABERTA: 'ph ph-calendar-blank',
  VENCIDA: 'ph ph-warning-circle',
  PAGA: 'ph ph-check-circle',
  CANCELADA: 'ph ph-prohibit',
}
const LADRILHO: Record<ParcelaNaLista['situacao'], string> = {
  ABERTA: 'ui-ladrilho--neutro',
  VENCIDA: 'ui-ladrilho--risco',
  PAGA: 'ui-ladrilho--ok',
  CANCELADA: 'ui-ladrilho--neutro',
}
const SELO: Record<ParcelaNaLista['situacao'], string> = {
  ABERTA: 'ui-selo--contorno',
  VENCIDA: 'ui-selo--risco',
  PAGA: 'ui-selo--ok',
  CANCELADA: 'ui-selo--contorno',
}

function titulo(parcela: ParcelaNaLista) {
  return parcela.deTotal > 1
    ? t('financeiro.aPagar.tituloDaParcela', {
        descricao: parcela.descricao,
        n: parcela.numero,
        total: parcela.deTotal,
      })
    : parcela.descricao
}

function meta(parcela: ParcelaNaLista) {
  return [parcela.fornecedor?.nome, parcela.categoria.nome, parcela.numeroDocumento]
    .filter(Boolean)
    .join(' · ')
}

function selo(parcela: ParcelaNaLista) {
  if (parcela.situacao === 'VENCIDA') return t('financeiro.aPagar.atraso', parcela.diasDeAtraso)
  if (parcela.situacao === 'ABERTA' && parcela.vencimento === hoje.value) {
    return t('financeiro.aPagar.venceHoje')
  }
  return t(`financeiro.aPagar.situacao.${parcela.situacao}`)
}

function aviso(parcela: ParcelaNaLista) {
  if (parcela.situacao !== 'ABERTA' && parcela.situacao !== 'VENCIDA') return ''
  return avisoDoVencimento(parcela.vencimento, parcela)
}

/* -------------------------------------------------------------------------------- gavetas */

const lancarAberta = ref(false)

const contaNoLink = computed(() =>
  typeof route.query.conta === 'string' && route.query.conta ? route.query.conta : null,
)
/* O id fica depois de fechar: a gaveta termina de fechar com a mesma conta. */
const contaAberta = ref<string | null>(contaNoLink.value)
watch(contaNoLink, (id) => {
  if (id) contaAberta.value = id
})
const gavetaDaConta = computed({
  get: () => Boolean(contaNoLink.value),
  set: (valor: boolean) => {
    if (valor) return
    const query = { ...route.query }
    delete query.conta
    void router.replace({ query })
  },
})

function linkDa(parcela: ParcelaNaLista) {
  return { query: { ...route.query, conta: parcela.contaId } }
}

function aoLancar(conta: ContaAPagar) {
  void buscar()
  void router.replace({ query: { ...route.query, conta: conta.id } })
}

/* O vazio que ensina: lançar a conta, pagar no dia, a recorrente para o que se repete. */
const passosDoGuia = computed<PassoDoGuia[]>(() => [
  {
    id: 'lancar',
    icone: 'ph ph-receipt',
    titulo: t('financeiro.aPagar.guia.lancar.titulo'),
    texto: t('financeiro.aPagar.guia.lancar.texto'),
    acao: podeGerir.value
      ? {
          rotulo: t('financeiro.aPagar.lancarConta'),
          icone: 'ph ph-plus',
          aoClicar: () => (lancarAberta.value = true),
        }
      : undefined,
  },
  {
    id: 'parcelas',
    icone: 'ph ph-stack',
    titulo: t('financeiro.aPagar.guia.parcelas.titulo'),
    texto: t('financeiro.aPagar.guia.parcelas.texto'),
  },
  {
    id: 'pagar',
    icone: 'ph ph-hand-coins',
    titulo: t('financeiro.aPagar.guia.pagar.titulo'),
    texto: t('financeiro.aPagar.guia.pagar.texto'),
  },
])
</script>

<template>
  <UiPagina
    class="tela-a-pagar"
    :resumo="t('financeiro.aPagar.resumo')"
    :carregando="carregando && !jaCarregou"
    :erro="erro && !jaCarregou ? erro : ''"
    @tentar-de-novo="buscar"
  >
    <template v-if="podeGerir" #acoes>
      <Button
        type="button"
        icon="ph ph-plus"
        :label="t('financeiro.aPagar.lancarConta')"
        data-lancar-conta
        @click="lancarAberta = true"
      />
    </template>

    <!-- Os filtros ficam fora da caixa, em cima. -->
    <div class="apg__filtros" role="search">
      <SelectButton
        v-model="situacao"
        :options="opcoesDeSituacao"
        option-label="rotulo"
        option-value="valor"
        :allow-empty="false"
        :aria-label="t('financeiro.aPagar.filtro.rotulo')"
        data-filtro-situacao
      />
      <IconField class="apg__busca">
        <InputIcon class="ph ph-magnifying-glass" />
        <InputText
          v-model="busca"
          type="search"
          :maxlength="BUSCA_A_PAGAR_MAX"
          :placeholder="t('financeiro.aPagar.busca')"
          :aria-label="t('financeiro.aPagar.busca')"
          data-busca
        />
      </IconField>
      <DatePicker
        v-model="periodo"
        class="apg__periodo"
        selection-mode="range"
        :manual-input="false"
        show-icon
        icon-display="input"
        :placeholder="t('financeiro.aPagar.periodo')"
        :aria-label="t('financeiro.aPagar.periodo')"
      />
      <Button
        v-if="filtrando"
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-x"
        :label="t('financeiro.contasDoCliente.filtro.limpar')"
        @click="limparFiltros"
      />
    </div>

    <section class="ui-folha apg" :aria-label="t('financeiro.aPagar.lista')">
      <!-- Os totais do filtro inteiro (todas as páginas). -->
      <p v-if="totais && parcelas.length" class="apg__totais ui-num" data-totais>
        <span>{{ t('financeiro.aPagar.totais.quantidade', totais.quantidade) }}</span>
        <span v-if="totais.emAbertoCentavos > 0">{{
          t('financeiro.aPagar.totais.emAberto', { valor: reais(totais.emAbertoCentavos) })
        }}</span>
        <span v-if="totais.vencidoCentavos > 0" class="apg__vencido">{{
          t('financeiro.aPagar.totais.vencido', { valor: reais(totais.vencidoCentavos) })
        }}</span>
        <span v-if="totais.pagoCentavos > 0">{{
          t('financeiro.aPagar.totais.pago', { valor: reais(totais.pagoCentavos) })
        }}</span>
      </p>

      <p v-if="erro && jaCarregou" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>

      <ul v-if="carregando && !parcelas.length" class="ui-lista" aria-busy="true">
        <li v-for="n in 4" :key="n" class="ui-linha apg__esqueleto">
          <Skeleton shape="circle" size="2.25rem" />
          <span class="ui-linha__texto">
            <Skeleton width="14rem" height="0.95rem" />
            <Skeleton width="18rem" height="0.8rem" />
          </span>
        </li>
      </ul>

      <UiVazioIlustrado
        v-else-if="!parcelas.length && situacao === 'ABERTAS' && !filtrando"
        aninhado
        icone="ph ph-receipt"
        :titulo="t('financeiro.aPagar.vazio.titulo')"
        :texto="t('financeiro.aPagar.vazio.texto')"
        :guia-titulo="t('financeiro.aPagar.guia.titulo')"
        :passos="passosDoGuia"
        data-vazio
      />
      <UiVazioIlustrado
        v-else-if="!parcelas.length"
        aninhado
        icone="ph ph-magnifying-glass"
        :titulo="t('financeiro.aPagar.vazio.filtro')"
        data-vazio
      />

      <ul v-else class="ui-lista" :class="{ 'apg__lista--velha': carregando }">
        <li
          v-for="parcela in parcelas"
          :key="parcela.id"
          :data-parcela-a-pagar="parcela.descricao"
          :data-situacao="parcela.situacao"
        >
          <RouterLink class="ui-linha ui-linha--clicavel apg__linha" :to="linkDa(parcela)" replace>
            <span
              class="ui-ladrilho ui-ladrilho--p"
              :class="LADRILHO[parcela.situacao]"
              aria-hidden="true"
            >
              <i :class="ICONE[parcela.situacao]" />
            </span>
            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo">
                {{ titulo(parcela) }}
                <i
                  v-if="parcela.temAnexo"
                  class="ph ph-paperclip apg__clipe"
                  :title="t('financeiro.aPagar.anexos.temAnexo')"
                  :aria-label="t('financeiro.aPagar.anexos.temAnexo')"
                  role="img"
                  data-tem-anexo
                />
              </strong>
              <span class="ui-linha__meta">
                {{ t('financeiro.aPagar.venceEm', { dia: rotulos.dia(parcela.vencimento) }) }}
                <template v-if="meta(parcela)"> · {{ meta(parcela) }}</template>
              </span>
              <small v-if="aviso(parcela)" class="apg__aviso" data-aviso-dia-util>
                <i class="ph ph-calendar-x" aria-hidden="true" />
                {{ aviso(parcela) }}
              </small>
            </span>
            <span class="apg__valores">
              <strong class="ui-num">{{ reais(parcela.valorCentavos) }}</strong>
              <span class="ui-selo" :class="SELO[parcela.situacao]">{{ selo(parcela) }}</span>
            </span>
            <i class="ph ph-caret-right ui-linha__seta" aria-hidden="true" />
          </RouterLink>
        </li>
      </ul>

      <div v-if="proximoCursor && parcelas.length" class="apg__mais">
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

    <LancarContaAPagarGaveta
      v-if="podeGerir"
      v-model:visible="lancarAberta"
      :categorias="categorias"
      :hoje="hoje"
      @lancada="aoLancar"
    />
    <ContaAPagarGaveta
      v-model:visible="gavetaDaConta"
      :conta-id="contaAberta"
      :categorias="categorias"
      :pode-gerir="podeGerir"
      :hoje="hoje"
      @mudou="buscar"
    />
  </UiPagina>
</template>

<style scoped>
.apg__filtros {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem 1rem;
  margin-bottom: 1rem;
}

.apg__busca {
  flex: 1 1 14rem;
  max-width: 22rem;
}

.apg__busca :deep(input) {
  width: 100%;
}

.apg__periodo {
  flex: 0 1 15rem;
}

.apg {
  container-type: inline-size;
}

.apg__totais {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 1.25rem;
  margin: 0;
  padding: 0.9rem 1.25rem 0.4rem;
  color: var(--tinta-2);
  font-size: 0.9rem;
  font-weight: 600;
}

.apg__vencido {
  color: var(--risco-tinta);
}

.apg__linha {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.85rem;
}

.apg__clipe {
  margin-inline-start: 0.3rem;
  color: var(--tinta-2);
  vertical-align: -0.1em;
}

.apg__aviso {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--atencao-tinta);
  font-size: 0.8rem;
}

.apg__valores {
  display: grid;
  justify-items: end;
  gap: 0.25rem;
}

.apg__valores strong {
  font-size: 1.05rem;
}

.apg__lista--velha {
  opacity: 0.6;
}

.apg__mais {
  display: flex;
  justify-content: center;
  padding-top: 0.75rem;
}

.apg__esqueleto {
  display: flex;
  align-items: center;
  gap: 0.85rem;
}

@container (max-width: 30rem) {
  .apg__linha {
    grid-template-columns: auto minmax(0, 1fr) auto;
  }

  .apg__linha .ui-linha__seta {
    display: none;
  }
}
</style>
