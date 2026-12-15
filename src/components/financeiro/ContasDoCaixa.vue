<script setup lang="ts">
/**
 * Caixa › Contas (PJ-R0S6GP, guia "financeiro da clínica (núcleo)", rotas `/comandas`).
 *
 * As contas dos clientes, a tela central do balcão: tudo o que se cobra passa por uma conta. A
 * lista filtra pela situação (abertas por padrão), pelo cliente e pelo período da abertura (padrão
 * da API: 30 dias até hoje; até 366), em páginas de 50 pelo cursor. "Nova conta" abre a gaveta;
 * cada linha abre a conta (`/clinica/caixa/conta/:id`).
 *
 * Sem cliente é venda de balcão; com o cliente apagado a pedido dele (`clienteNome: null`), a linha
 * diz "Cliente removido".
 *
 * Em cima, com cobrança Pix pendente, o quadro "Pix aguardando confirmação" (PJ-CNIY09).
 */
import AutoComplete from 'primevue/autocomplete'
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRouter } from 'vue-router'

import { useListaAoClicar } from '@/components/cadastro/useListaAoClicar'
import NovaContaGaveta from '@/components/financeiro/NovaContaGaveta.vue'
import PixAguardando from '@/components/financeiro/PixAguardando.vue'
import {
  diaDaApi,
  lerErroDoFinanceiro,
  nomeDoClienteDaConta,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import UiPagina from '@/components/ui/UiPagina.vue'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import {
  listarContas,
  STATUS_DA_CONTA,
  type ContaAberta,
  type ContaNaLista,
  type OrigemDaConta,
  type StatusDaConta,
} from '@/service/parceiro/financeiro-service'
import { listarClientes, type ClienteDaLista } from '@/service/parceiro/pacientes-service'

const { t } = useI18n()
const router = useRouter()
const { parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const ICONE_DA_ORIGEM: Record<OrigemDaConta, string> = {
  PDV: 'ph ph-storefront',
  MANUAL: 'ph ph-receipt',
  ATENDIMENTO: 'ph ph-stethoscope',
  VACINA: 'ph ph-syringe',
  HOTEL: 'ph ph-bed',
  /* A conta aberta pelo orçamento aprovado (contrato de 15/12). */
  ORCAMENTO: 'ph ph-clipboard-text',
}

const status = ref<StatusDaConta>('ABERTA')
const cliente = ref<ClienteDaLista | string | null>(null)
const periodo = ref<Date[] | null>(null)

const contas = ref<ContaNaLista[]>([])
const proximoCursor = ref<string | null>(null)
const carregando = ref(true)
const carregandoMais = ref(false)
const jaCarregou = ref(false)
const erro = ref('')

const opcoesDeStatus = computed(() =>
  STATUS_DA_CONTA.map((valor) => ({
    valor,
    rotulo: t(`financeiro.contasDoCliente.filtro.${valor}`),
  })),
)

const clienteEscolhido = computed(() =>
  cliente.value && typeof cliente.value === 'object' ? cliente.value : null,
)

const periodoCompleto = computed(() =>
  periodo.value?.[0] && periodo.value?.[1] ? [periodo.value[0], periodo.value[1]] : null,
)

const filtrando = computed(() => Boolean(clienteEscolhido.value || periodoCompleto.value))

function filtro(cursor: string | null = null) {
  return {
    status: status.value,
    clienteId: clienteEscolhido.value?.id ?? null,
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
    const pagina = await listarContas(filtro(), parceiroQuery())
    if (atual !== pedido) return
    contas.value = pagina.itens
    proximoCursor.value = pagina.proximoCursor
    jaCarregou.value = true
  } catch (err) {
    if (atual !== pedido) return
    erro.value = lerErroDoFinanceiro(err, t('financeiro.contasDoCliente.erro')).mensagem
  } finally {
    if (atual === pedido) carregando.value = false
  }
}

async function carregarMais() {
  if (!proximoCursor.value) return
  const atual = pedido
  carregandoMais.value = true

  try {
    const pagina = await listarContas(filtro(proximoCursor.value), parceiroQuery())
    if (atual !== pedido) return
    contas.value = [...contas.value, ...pagina.itens]
    proximoCursor.value = pagina.proximoCursor
  } catch (err) {
    if (err instanceof ApiError && err.codigo === 'CURSOR_INVALIDO') void buscar()
    else erro.value = lerErroDoFinanceiro(err, t('financeiro.contasDoCliente.erro')).mensagem
  } finally {
    carregandoMais.value = false
  }
}

watch(status, () => void buscar())
watch(clienteEscolhido, () => void buscar())
watch(periodoCompleto, (agora, antes) => {
  if (Boolean(agora) || Boolean(antes)) void buscar()
})

onMounted(() => void buscar())

/* ------------------------------------------------------------------------- filtro do cliente */

const sugestoes = ref<ClienteDaLista[]>([])
const { campo: campoDoCliente, abrirLista } = useListaAoClicar()

async function buscarClientes(evento: { query: string }) {
  try {
    sugestoes.value = (await listarClientes({ q: evento.query, limit: 20 }, parceiroQuery())).itens
  } catch {
    sugestoes.value = []
  }
}

function limparFiltros() {
  cliente.value = null
  periodo.value = null
}

/* -------------------------------------------------------------------------------- a linha */

function titulo(conta: ContaNaLista) {
  return t('financeiro.contasDoCliente.titulo', {
    numero: conta.numero,
    cliente: nomeDoClienteDaConta(conta, t),
  })
}

function meta(conta: ContaNaLista) {
  return [
    t(`financeiro.contasDoCliente.origem.${conta.origem}`),
    t('financeiro.contasDoCliente.abertaEm', { quando: rotulos.diaEHora(conta.abertaEm) }),
  ].join(' · ')
}

/* --------------------------------------------------------------------------------- nova conta */

const novaAberta = ref(false)

function aoAbrirConta(aberta: ContaAberta) {
  void router.push(`/clinica/caixa/conta/${encodeURIComponent(aberta.comanda.id)}`)
}

/* O vazio que ensina: abrir, lançar e receber. */
const passosDoGuia = computed<PassoDoGuia[]>(() => [
  {
    id: 'abrir',
    icone: 'ph ph-receipt',
    titulo: t('financeiro.contasDoCliente.guia.abrir.titulo'),
    texto: t('financeiro.contasDoCliente.guia.abrir.texto'),
    acao: {
      rotulo: t('financeiro.contasDoCliente.nova'),
      icone: 'ph ph-plus',
      aoClicar: () => (novaAberta.value = true),
    },
  },
  {
    id: 'lancar',
    icone: 'ph ph-list-plus',
    titulo: t('financeiro.contasDoCliente.guia.lancar.titulo'),
    texto: t('financeiro.contasDoCliente.guia.lancar.texto'),
  },
  {
    id: 'receber',
    icone: 'ph ph-hand-coins',
    titulo: t('financeiro.contasDoCliente.guia.receber.titulo'),
    texto: t('financeiro.contasDoCliente.guia.receber.texto'),
  },
])
</script>

<template>
  <UiPagina
    class="tela-contas"
    :resumo="t('financeiro.contasDoCliente.resumo')"
    :carregando="carregando && !jaCarregou"
    :erro="erro && !jaCarregou ? erro : ''"
    @tentar-de-novo="buscar"
  >
    <template #acoes>
      <Button
        type="button"
        icon="ph ph-plus"
        :label="t('financeiro.contasDoCliente.nova')"
        @click="novaAberta = true"
      />
    </template>

    <!-- O Pix que espera a recepção conferir o extrato: só aparece quando há. -->
    <PixAguardando @mudou="buscar" />

    <!-- Os filtros ficam fora da caixa, em cima. -->
    <div class="cc__filtros" role="search">
      <SelectButton
        v-model="status"
        :options="opcoesDeStatus"
        option-label="rotulo"
        option-value="valor"
        :allow-empty="false"
        :aria-label="t('financeiro.contasDoCliente.filtro.rotulo')"
      />
      <AutoComplete
        ref="campoDoCliente"
        v-model="cliente"
        class="cc__cliente"
        input-id="cc-cliente"
        :suggestions="sugestoes"
        option-label="nome"
        :placeholder="t('financeiro.contasDoCliente.filtro.cliente')"
        :aria-label="t('financeiro.contasDoCliente.filtro.cliente')"
        force-selection
        @complete="buscarClientes"
        @click="abrirLista"
        @keydown.down="abrirLista"
      />
      <DatePicker
        v-model="periodo"
        class="cc__periodo"
        selection-mode="range"
        :manual-input="false"
        show-icon
        icon-display="input"
        :placeholder="t('financeiro.contasDoCliente.filtro.periodo')"
        :aria-label="t('financeiro.contasDoCliente.filtro.periodo')"
        :max-date="new Date()"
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

    <section class="ui-folha cc" :aria-label="t('financeiro.contasDoCliente.lista')">
      <p v-if="erro && jaCarregou" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>

      <ul v-if="carregando && !contas.length" class="ui-lista" aria-busy="true">
        <li v-for="n in 4" :key="n" class="ui-linha cc__esqueleto">
          <Skeleton shape="circle" size="2.25rem" />
          <span class="ui-linha__texto">
            <Skeleton width="14rem" height="0.95rem" />
            <Skeleton width="10rem" height="0.8rem" />
          </span>
        </li>
      </ul>

      <UiVazioIlustrado
        v-else-if="!contas.length && status === 'ABERTA' && !filtrando"
        aninhado
        icone="ph ph-receipt"
        :titulo="t('financeiro.contasDoCliente.vazio.titulo')"
        :texto="t('financeiro.contasDoCliente.vazio.texto')"
        :guia-titulo="t('financeiro.contasDoCliente.guia.titulo')"
        :passos="passosDoGuia"
      />

      <UiVazioIlustrado
        v-else-if="!contas.length"
        aninhado
        icone="ph ph-magnifying-glass"
        :titulo="t('financeiro.contasDoCliente.vazio.filtro')"
      />

      <ul v-else class="ui-lista" :class="{ 'cc__lista--velha': carregando }">
        <li v-for="conta in contas" :key="conta.id">
          <RouterLink
            class="ui-linha ui-linha--clicavel cc__linha"
            :to="`/clinica/caixa/conta/${encodeURIComponent(conta.id)}`"
          >
            <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
              <i :class="ICONE_DA_ORIGEM[conta.origem]" />
            </span>
            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo">{{ titulo(conta) }}</strong>
              <span class="ui-linha__meta">{{ meta(conta) }}</span>
            </span>
            <span class="cc__valores">
              <strong class="ui-num">{{ reais(conta.totalCentavos) }}</strong>
              <span v-if="conta.status === 'CANCELADA'" class="ui-selo ui-selo--contorno">
                {{ t('financeiro.contasDoCliente.status.CANCELADA') }}
              </span>
              <span v-else-if="conta.saldoCentavos > 0" class="ui-selo ui-selo--atencao">
                {{ t('financeiro.contasDoCliente.falta', { valor: reais(conta.saldoCentavos) }) }}
              </span>
              <span v-else-if="conta.totalCentavos > 0" class="ui-selo ui-selo--ok">
                {{ t('financeiro.contasDoCliente.paga') }}
              </span>
            </span>
            <i class="ph ph-caret-right ui-linha__seta" aria-hidden="true" />
          </RouterLink>
        </li>
      </ul>

      <div v-if="proximoCursor && contas.length" class="cc__mais">
        <Button
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-arrow-down"
          :label="t('financeiro.contasDoCliente.carregarMais')"
          :loading="carregandoMais"
          @click="carregarMais"
        />
      </div>
    </section>

    <NovaContaGaveta v-model:visible="novaAberta" @aberta="aoAbrirConta" />
  </UiPagina>
</template>

<style scoped>
.cc__filtros {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem 1rem;
  margin-bottom: 1rem;
}

.cc__cliente {
  flex: 1 1 14rem;
  max-width: 20rem;
}

.cc__cliente :deep(input) {
  width: 100%;
}

.cc__periodo {
  flex: 0 1 15rem;
}

.cc__linha {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.25rem 1rem;
}

.cc__valores {
  display: grid;
  justify-items: end;
  gap: 0.25rem;
  white-space: nowrap;
}

.cc__esqueleto {
  display: flex;
  gap: 0.85rem;
  align-items: center;
}

.cc__lista--velha {
  opacity: 0.6;
  transition: opacity 150ms ease-out;
}

.cc__mais {
  display: flex;
  justify-content: center;
  margin-top: 0.75rem;
}

@media (prefers-reduced-motion: reduce) {
  .cc__lista--velha {
    transition: none;
  }
}
</style>
