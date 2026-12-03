<script setup lang="ts">
/**
 * Caixa › A receber (PJ-QSSABI, guia "financeiro da clínica (núcleo)", seções Rotas e "A receber").
 *
 * O crediário é o "fiado" da clínica: a lista das parcelas por vencimento, com os dias de atraso e
 * a multa e os juros sugeridos para hoje.
 *
 * - **Quem gere o financeiro** (`financeiro.ler`) vê a carteira toda, filtra por situação, tipo,
 *   cliente e período, vê a taxa e o líquido das parcelas de cartão e (com `financeiro.gerir`)
 *   prorroga o vencimento.
 * - **A recepção** abre a partir do cliente: sem cliente escolhido a lista não carrega (a API
 *   recusa com A_RECEBER_SEM_CLIENTE) e as parcelas vêm sem taxa nem líquido.
 * - **Baixar** a parcela do crediário usa a gaveta de receber (formas, troco, cartão), com juros e
 *   multa até o sugerido para quem não gere o financeiro.
 *
 * O cliente pode vir no endereço (`?cliente=ID`), para abrir já filtrado a partir de outra tela.
 * Com o cliente escolhido, a tela vira a ficha financeira dele: o crédito (haver) e os movimentos,
 * com o adiantamento (PJ-316WWE), em cima das parcelas.
 */
import AutoComplete from 'primevue/autocomplete'
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import { useToast } from 'primevue/usetoast'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'

import { useListaAoClicar } from '@/components/cadastro/useListaAoClicar'
import CobrarPixGaveta from '@/components/financeiro/CobrarPixGaveta.vue'
import HaverDoCliente from '@/components/financeiro/HaverDoCliente.vue'
import MandarReciboGaveta from '@/components/financeiro/MandarReciboGaveta.vue'
import ProrrogarParcelaGaveta from '@/components/financeiro/ProrrogarParcelaGaveta.vue'
import ReceberGaveta from '@/components/financeiro/ReceberGaveta.vue'
import {
  diaDaApi,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import UiPagina from '@/components/ui/UiPagina.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import {
  listarAReceber,
  SITUACOES_DA_PARCELA,
  TIPOS_DE_PARCELA,
  type ParcelaAReceber,
  type RecebimentoDaConta,
  type SituacaoDaParcela,
  type TipoDeParcela,
} from '@/service/parceiro/financeiro-service'
import {
  listarClientes,
  obterCliente,
  type ClienteDaLista,
} from '@/service/parceiro/pacientes-service'

const { t } = useI18n()
const toast = useToast()
const route = useRoute()
const { store, parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

/** A carteira toda é de quem lê o financeiro; a recepção vê a partir do cliente. */
const carteiraToda = computed(() => store.temPermissao('financeiro.ler'))
const podeProrrogar = computed(() => store.temPermissao('financeiro.gerir'))

const TODOS = 'TODOS'

const situacao = ref<SituacaoDaParcela>('ABERTA')
const tipo = ref<TipoDeParcela | typeof TODOS>(TODOS)
const cliente = ref<ClienteDaLista | string | null>(null)
const periodo = ref<Date[] | null>(null)

const parcelas = ref<ParcelaAReceber[]>([])
const hoje = ref(diaDaApi(new Date()))
const proximoCursor = ref<string | null>(null)
const carregando = ref(false)
const carregandoMais = ref(false)
const jaCarregou = ref(false)
const erro = ref('')

const ICONE_DO_TIPO: Record<TipoDeParcela, string> = {
  CREDIARIO: 'ph ph-calendar-dots',
  CARTAO: 'ph ph-credit-card',
  CONVENIO: 'ph ph-shield-plus',
}

const opcoesDeSituacao = computed(() =>
  SITUACOES_DA_PARCELA.map((valor) => ({
    valor,
    rotulo: t(`financeiro.aReceber.situacao.${valor}`),
  })),
)
const opcoesDeTipo = computed(() => [
  { valor: TODOS, rotulo: t('financeiro.aReceber.tipo.TODOS') },
  ...TIPOS_DE_PARCELA.map((valor) => ({ valor, rotulo: t(`financeiro.aReceber.tipo.${valor}`) })),
])

const clienteEscolhido = computed(() =>
  cliente.value && typeof cliente.value === 'object' ? cliente.value : null,
)
/* O cliente que veio pelo endereço vale até a pessoa escolher outro. */
const clienteDoEndereco = ref(typeof route.query.cliente === 'string' ? route.query.cliente : '')
const clienteId = computed(() => clienteEscolhido.value?.id ?? (clienteDoEndereco.value || null))

const periodoCompleto = computed(() =>
  periodo.value?.[0] && periodo.value?.[1] ? [periodo.value[0], periodo.value[1]] : null,
)

/** O nome do cliente escolhido (ou, vindo pelo endereço, o das parcelas dele). */
const nomeDoCliente = computed(
  () =>
    clienteEscolhido.value?.nome ??
    parcelas.value.find((p) => p.clienteId === clienteId.value)?.clienteNome ??
    t('financeiro.haver.oCliente'),
)

/** A recepção sem cliente: a tela pede o cliente em vez de chamar a API. */
const pedeCliente = computed(() => !carteiraToda.value && !clienteId.value)

const filtrando = computed(
  () =>
    Boolean(clienteId.value) ||
    Boolean(periodoCompleto.value) ||
    tipo.value !== TODOS ||
    situacao.value !== 'ABERTA',
)

function filtro(cursor: string | null = null) {
  return {
    situacao: situacao.value,
    tipo: tipo.value === TODOS ? null : tipo.value,
    clienteId: clienteId.value,
    de: periodoCompleto.value ? diaDaApi(periodoCompleto.value[0]!) : null,
    ate: periodoCompleto.value ? diaDaApi(periodoCompleto.value[1]!) : null,
    cursor,
  }
}

let pedido = 0

async function buscar() {
  const atual = ++pedido
  erro.value = ''

  if (pedeCliente.value) {
    parcelas.value = []
    proximoCursor.value = null
    carregando.value = false
    jaCarregou.value = true
    return
  }

  carregando.value = true

  try {
    const pagina = await listarAReceber(filtro(), parceiroQuery())
    if (atual !== pedido) return
    parcelas.value = pagina.itens
    hoje.value = pagina.hoje
    proximoCursor.value = pagina.proximoCursor
    jaCarregou.value = true
  } catch (err) {
    if (atual !== pedido) return
    erro.value = lerErroDoFinanceiro(err, t('financeiro.aReceber.erro')).mensagem
    jaCarregou.value = true
  } finally {
    if (atual === pedido) carregando.value = false
  }
}

async function carregarMais() {
  if (!proximoCursor.value) return
  const atual = pedido
  carregandoMais.value = true

  try {
    const pagina = await listarAReceber(filtro(proximoCursor.value), parceiroQuery())
    if (atual !== pedido) return
    parcelas.value = [...parcelas.value, ...pagina.itens]
    proximoCursor.value = pagina.proximoCursor
  } catch (err) {
    if (err instanceof ApiError && err.codigo === 'CURSOR_INVALIDO') void buscar()
    else erro.value = lerErroDoFinanceiro(err, t('financeiro.aReceber.erro')).mensagem
  } finally {
    carregandoMais.value = false
  }
}

watch([situacao, tipo], () => void buscar())
watch(clienteEscolhido, (agora) => {
  if (agora) clienteDoEndereco.value = ''
})
watch(clienteId, () => void buscar())
watch(periodoCompleto, (agora, antes) => {
  if (Boolean(agora) || Boolean(antes)) void buscar()
})

onMounted(() => {
  void buscar()
  if (clienteDoEndereco.value) void preencherClienteDoEndereco(clienteDoEndereco.value)
})

/** O cliente que veio pelo endereço aparece no campo, com o nome (a lista não recarrega). */
async function preencherClienteDoEndereco(id: string) {
  try {
    const lido = await obterCliente(id, parceiroQuery())
    if (clienteDoEndereco.value === id && !cliente.value)
      cliente.value = lido as unknown as ClienteDaLista
  } catch {
    /* Sem o nome, a ficha segue com "o cliente". */
  }
}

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
  clienteDoEndereco.value = ''
  periodo.value = null
  tipo.value = TODOS
  situacao.value = 'ABERTA'
}

/* -------------------------------------------------------------------------------- a linha */

function nomeDaParcela(parcela: ParcelaAReceber) {
  if (parcela.clienteNome) return parcela.clienteNome
  if (parcela.tipo !== 'CREDIARIO') return t(`financeiro.aReceber.tipo.${parcela.tipo}`)
  return t('financeiro.contasDoCliente.clienteRemovido')
}

function encargos(parcela: ParcelaAReceber) {
  return parcela.multaSugeridaCentavos + parcela.jurosSugeridosCentavos
}

function vencimento(parcela: ParcelaAReceber) {
  const dia = rotulos.dia(parcela.vencimento)
  if (parcela.status !== 'ABERTA') return t('financeiro.aReceber.venceuEm', { dia })
  return parcela.vencimento < hoje.value
    ? t('financeiro.aReceber.venceuEm', { dia })
    : t('financeiro.aReceber.venceEm', { dia })
}

function taxaELiquido(parcela: ParcelaAReceber) {
  if (parcela.tipo === 'CREDIARIO' || parcela.liquidoCentavos === undefined) return ''
  return t('financeiro.aReceber.liquido', {
    liquido: reais(parcela.liquidoCentavos),
    taxa: reais(parcela.taxaCentavos ?? 0),
  })
}

const SELO_DO_STATUS = { LIQUIDADA: 'ui-selo--ok', CANCELADA: 'ui-selo--contorno' } as const

function baixavel(parcela: ParcelaAReceber) {
  return parcela.tipo === 'CREDIARIO' && parcela.status === 'ABERTA'
}

/* ---------------------------------------------------------------------------------- gavetas */

const baixarAberta = ref(false)
const pixAberto = ref(false)
const prorrogarAberta = ref(false)
const escolhida = ref<ParcelaAReceber | null>(null)

function baixar(parcela: ParcelaAReceber) {
  escolhida.value = parcela
  baixarAberta.value = true
}

function cobrarPix(parcela: ParcelaAReceber) {
  escolhida.value = parcela
  pixAberto.value = true
}

/* O Pix da parcela confirmado: a lista relê; o "Mandar recibo" abre depois que a gaveta fecha. */
const mandarAberta = ref(false)
const reciboAMandar = ref<RecebimentoDaConta | null>(null)
let mandarDepois = false

function aoConfirmarPix() {
  void buscar()
}

function mandarReciboDoPix(pagamento: { id: string; forma: 'PIX'; valorCentavos: number }) {
  reciboAMandar.value = pagamento as RecebimentoDaConta
  mandarDepois = true
}

function aoFecharPix() {
  if (!mandarDepois) return
  mandarDepois = false
  mandarAberta.value = true
}

/** A conta da parcela, do jeito que a gaveta de mandar recibo precisa. */
const contaDaParcela = computed(() =>
  escolhida.value?.comandaId
    ? {
        id: escolhida.value.comandaId,
        numero: escolhida.value.comandaNumero ?? 0,
        clienteId: escolhida.value.clienteId,
        clienteNome: escolhida.value.clienteNome,
      }
    : null,
)

function prorrogar(parcela: ParcelaAReceber) {
  escolhida.value = parcela
  prorrogarAberta.value = true
}

function aoProrrogar(nova: ParcelaAReceber) {
  parcelas.value = parcelas.value.map((p) => (p.id === nova.id ? { ...p, ...nova } : p))
  toast.add({
    severity: 'success',
    summary: t('financeiro.aReceber.prorrogada', { dia: rotulos.dia(nova.vencimento) }),
    life: 3000,
  })
}
</script>

<template>
  <UiPagina
    class="tela-a-receber"
    :resumo="
      carteiraToda ? t('financeiro.aReceber.resumo') : t('financeiro.aReceber.resumoRecepcao')
    "
    :carregando="carregando && !jaCarregou"
    :erro="erro && !jaCarregou ? erro : ''"
    @tentar-de-novo="buscar"
  >
    <!-- Os filtros ficam fora da caixa, em cima. O cliente vem primeiro: é por onde a recepção entra. -->
    <div class="ar__filtros" role="search">
      <AutoComplete
        ref="campoDoCliente"
        v-model="cliente"
        class="ar__cliente"
        input-id="ar-cliente"
        :suggestions="sugestoes"
        option-label="nome"
        :placeholder="t('financeiro.aReceber.cliente')"
        :aria-label="t('financeiro.aReceber.cliente')"
        force-selection
        @complete="buscarClientes"
        @click="abrirLista"
        @keydown.down="abrirLista"
      />
      <SelectButton
        v-model="situacao"
        :options="opcoesDeSituacao"
        option-label="rotulo"
        option-value="valor"
        :allow-empty="false"
        :aria-label="t('financeiro.aReceber.situacao.rotulo')"
      />
      <template v-if="carteiraToda">
        <SelectButton
          v-model="tipo"
          :options="opcoesDeTipo"
          option-label="rotulo"
          option-value="valor"
          :allow-empty="false"
          :aria-label="t('financeiro.aReceber.tipo.rotulo')"
        />
        <DatePicker
          v-model="periodo"
          class="ar__periodo"
          selection-mode="range"
          :manual-input="false"
          show-icon
          icon-display="input"
          :placeholder="t('financeiro.aReceber.periodo')"
          :aria-label="t('financeiro.aReceber.periodo')"
        />
      </template>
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

    <!-- A ficha financeira do cliente: o crédito dele, em cima das parcelas. -->
    <HaverDoCliente
      v-if="clienteId"
      class="ar__haver"
      :cliente-id="clienteId"
      :cliente-nome="nomeDoCliente"
    />

    <section class="ui-folha ar" :aria-label="t('financeiro.aReceber.lista')">
      <!-- A recepção começa pelo cliente. -->
      <UiVazioIlustrado
        v-if="pedeCliente"
        aninhado
        icone="ph ph-user-circle"
        :titulo="t('financeiro.aReceber.escolhaCliente.titulo')"
        :texto="t('financeiro.aReceber.escolhaCliente.texto')"
        data-pede-cliente
      />

      <template v-else>
        <p v-if="erro && jaCarregou" class="ar__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            :label="t('cadastro.tentarDeNovo')"
            @click="buscar"
          />
        </p>

        <ul v-if="carregando && !parcelas.length" class="ui-lista" aria-busy="true">
          <li v-for="n in 4" :key="n" class="ui-linha ar__esqueleto">
            <Skeleton shape="circle" size="2.25rem" />
            <span class="ui-linha__texto">
              <Skeleton width="12rem" height="0.95rem" />
              <Skeleton width="16rem" height="0.8rem" />
            </span>
          </li>
        </ul>

        <UiVazioIlustrado
          v-else-if="!parcelas.length"
          aninhado
          icone="ph ph-calendar-check"
          :titulo="
            filtrando
              ? t('financeiro.aReceber.vazio.filtro')
              : t('financeiro.aReceber.vazio.titulo')
          "
          :texto="filtrando ? '' : t('financeiro.aReceber.vazio.texto')"
        />

        <ul v-else class="ui-lista" :class="{ 'ar__lista--velha': carregando }">
          <li
            v-for="parcela in parcelas"
            :key="parcela.id"
            class="ui-linha ar__linha"
            :data-parcela="parcela.id"
          >
            <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
              <i :class="ICONE_DO_TIPO[parcela.tipo]" />
            </span>

            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo ar__nome">
                {{ nomeDaParcela(parcela) }}
                <span v-if="parcela.diasDeAtraso > 0" class="ui-selo ui-selo--risco">
                  {{
                    t(
                      'financeiro.aReceber.diasDeAtraso',
                      { n: parcela.diasDeAtraso },
                      parcela.diasDeAtraso,
                    )
                  }}
                </span>
                <span
                  v-if="parcela.status !== 'ABERTA'"
                  class="ui-selo"
                  :class="SELO_DO_STATUS[parcela.status]"
                >
                  {{ t(`financeiro.aReceber.status.${parcela.status}`) }}
                </span>
              </strong>
              <span class="ui-linha__meta">
                {{
                  t('financeiro.fechar.parcelaDe', { n: parcela.numero, total: parcela.deTotal })
                }}
                <template v-if="parcela.comandaId && parcela.comandaNumero">
                  ·
                  <RouterLink
                    class="ar__conta"
                    :to="`/clinica/caixa/conta/${encodeURIComponent(parcela.comandaId)}`"
                  >
                    {{ t('financeiro.contaDaOrigem.numero', { numero: parcela.comandaNumero }) }}
                  </RouterLink>
                </template>
                · {{ vencimento(parcela) }}
              </span>
              <span v-if="taxaELiquido(parcela)" class="ui-linha__meta">{{
                taxaELiquido(parcela)
              }}</span>
            </span>

            <span class="ar__valores">
              <strong class="ui-num ar__restante">{{ reais(parcela.restanteCentavos) }}</strong>
              <small v-if="encargos(parcela) > 0" class="ar__encargos">
                {{ t('financeiro.aReceber.maisEncargos', { valor: reais(encargos(parcela)) }) }}
              </small>
            </span>

            <span class="ar__acoes">
              <Button
                v-if="baixavel(parcela)"
                type="button"
                size="small"
                icon="ph ph-hand-coins"
                :label="t('financeiro.aReceber.baixar')"
                data-baixar
                @click="baixar(parcela)"
              />
              <Button
                v-if="baixavel(parcela)"
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-pix-logo"
                :label="t('financeiro.cobrarPix.botaoCurto')"
                data-pix
                @click="cobrarPix(parcela)"
              />
              <Button
                v-if="baixavel(parcela) && podeProrrogar"
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-calendar-plus"
                :label="t('financeiro.aReceber.prorrogar')"
                data-prorrogar
                @click="prorrogar(parcela)"
              />
            </span>
          </li>
        </ul>

        <div v-if="proximoCursor && parcelas.length" class="ar__mais">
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
      </template>
    </section>

    <ReceberGaveta
      v-if="escolhida"
      v-model:visible="baixarAberta"
      :parcela="escolhida"
      @mudou="buscar"
    />
    <CobrarPixGaveta
      v-if="escolhida"
      v-model:visible="pixAberto"
      :parcela="escolhida"
      @confirmada="aoConfirmarPix"
      @mandar-recibo="mandarReciboDoPix"
      @fechou="aoFecharPix"
      @mudou="buscar"
    />
    <MandarReciboGaveta
      v-if="contaDaParcela"
      v-model:visible="mandarAberta"
      :conta="contaDaParcela"
      :pagamento="reciboAMandar"
    />
    <ProrrogarParcelaGaveta
      v-if="podeProrrogar"
      v-model:visible="prorrogarAberta"
      :parcela="escolhida"
      :hoje="hoje"
      @prorrogada="aoProrrogar"
    />
  </UiPagina>
</template>

<style scoped>
.ar {
  display: grid;
  gap: 0.75rem;
  container-type: inline-size;
}

.ar__haver {
  margin-bottom: 1.25rem;
}

.ar__filtros {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem 1rem;
  margin-bottom: 1rem;
}

.ar__cliente {
  flex: 1 1 14rem;
  max-width: 20rem;
}

.ar__cliente :deep(input) {
  width: 100%;
}

.ar__periodo {
  flex: 0 1 15rem;
}

.ar__erro {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
  margin: 0;
  color: var(--risco-tinta);
}

.ar__linha {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto 14rem;
  align-items: center;
  gap: 0.25rem 1rem;
}

.ar__nome {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.ar__conta {
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.ar__valores {
  display: grid;
  justify-items: end;
  gap: 0.1rem;
  white-space: nowrap;
}

.ar__restante {
  font-size: 1rem;
}

.ar__encargos {
  color: var(--risco-tinta);
  font-size: 0.78rem;
}

.ar__acoes {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.4rem;
}

.ar__esqueleto {
  display: flex;
  gap: 0.85rem;
  align-items: center;
}

.ar__lista--velha {
  opacity: 0.6;
  transition: opacity 150ms ease-out;
}

.ar__mais {
  display: flex;
  justify-content: center;
}

@container (max-width: 760px) {
  .ar__linha {
    grid-template-columns: auto minmax(0, 1fr) auto;
  }

  .ar__acoes {
    grid-column: 2 / -1;
    justify-content: flex-start;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ar__lista--velha {
    transition: none;
  }
}
</style>
