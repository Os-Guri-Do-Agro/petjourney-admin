<script setup lang="ts">
/**
 * O extrato do livro (PJ-Y3MAIU, guia "contas a pagar, DRE e fluxo", "Caixa e banco"): os
 * lançamentos de uma conta ou de todas num período (padrão os 30 dias até hoje, no máximo 366), com
 * o saldo de antes do período e o saldo depois de cada linha, 50 por vez pelo cursor.
 *
 * "Estornar" só aparece no ajuste feito em Caixa e banco (`estornavelNaTesouraria`) e na transferência
 * feita aqui (PJ-C6OJS3: a perna com a forma TRANSFERENCIA; o estorno desfaz as duas). O lançamento de
 * outra tela (a conta do cliente, o recebimento, o repasse, a sangria e o suprimento do caixa) se
 * desfaz lá. O estornado fica riscado.
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import Select from 'primevue/select'
import Skeleton from 'primevue/skeleton'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { somarDias } from '@/components/financeiro/a-pagar'
import EstornarAjusteGaveta from '@/components/financeiro/EstornarAjusteGaveta.vue'
import {
  dataDoDia,
  diaDaApi,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import {
  ICONE_DO_LANCAMENTO,
  useRotulosDoFinanceiro,
} from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import type { ContaFinanceira } from '@/service/parceiro/financeiro-service'
import {
  DIAS_DO_EXTRATO_MAX,
  DIAS_DO_EXTRATO_PADRAO,
  listarExtrato,
  transferenciaDaTesouraria,
  type LinhaDoExtrato,
} from '@/service/parceiro/financeiro-tesouraria-service'

const props = defineProps<{
  contas: ContaFinanceira[]
  /** `AAAA-MM-DD` de hoje na clínica. */
  hoje: string
  podeGerir: boolean
}>()
/** A conta do extrato (`null`: todas). */
const contaId = defineModel<string | null>('conta', { default: null })
const emit = defineEmits<{ mudou: [] }>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const TODAS = 'TODAS'

const periodo = ref<Date[]>([
  dataDoDia(somarDias(props.hoje, -DIAS_DO_EXTRATO_PADRAO)),
  dataDoDia(props.hoje),
])
const linhas = ref<LinhaDoExtrato[]>([])
const saldoAnterior = ref<number | null>(null)
const de = ref('')
const proximoCursor = ref<string | null>(null)
const carregando = ref(false)
const carregandoMais = ref(false)
const erro = ref('')

const escolhaDaConta = computed({
  get: () => contaId.value ?? TODAS,
  set: (valor: string) => (contaId.value = valor === TODAS ? null : valor),
})

const opcoesDeConta = computed(() => [
  { valor: TODAS, rotulo: t('financeiro.extrato.todas') },
  ...props.contas.map((c) => ({
    valor: c.id,
    rotulo: c.tipo === 'CAIXA' ? `${c.nome} (${t('financeiro.contas.tipos.CAIXA')})` : c.nome,
  })),
])

const periodoCompleto = computed(() =>
  periodo.value?.[0] && periodo.value?.[1] ? [periodo.value[0], periodo.value[1]] : null,
)
const diasDoPeriodo = computed(() =>
  periodoCompleto.value
    ? Math.round(
        (periodoCompleto.value[1]!.getTime() - periodoCompleto.value[0]!.getTime()) / 86_400_000,
      )
    : 0,
)
const longoDemais = computed(() => diasDoPeriodo.value > DIAS_DO_EXTRATO_MAX)

function filtro(cursor: string | null = null) {
  return {
    contaId: contaId.value,
    de: periodoCompleto.value ? diaDaApi(periodoCompleto.value[0]!) : null,
    ate: periodoCompleto.value ? diaDaApi(periodoCompleto.value[1]!) : null,
    cursor,
  }
}

let pedido = 0

async function buscar() {
  if (longoDemais.value) return
  const atual = ++pedido
  carregando.value = true
  erro.value = ''
  try {
    const extrato = await listarExtrato(filtro(), parceiroQuery())
    if (atual !== pedido) return
    linhas.value = extrato.itens
    saldoAnterior.value = extrato.saldoAnteriorCentavos
    de.value = extrato.de
    proximoCursor.value = extrato.proximoCursor ?? null
  } catch (err) {
    if (atual !== pedido) return
    erro.value = lerErroDoFinanceiro(err, t('financeiro.extrato.erro')).mensagem
  } finally {
    if (atual === pedido) carregando.value = false
  }
}

async function carregarMais() {
  if (!proximoCursor.value) return
  const atual = pedido
  carregandoMais.value = true
  try {
    const extrato = await listarExtrato(filtro(proximoCursor.value), parceiroQuery())
    if (atual !== pedido) return
    linhas.value = [...linhas.value, ...extrato.itens]
    proximoCursor.value = extrato.proximoCursor ?? null
  } catch (err) {
    if (err instanceof ApiError && err.codigo === 'CURSOR_INVALIDO') void buscar()
    else erro.value = lerErroDoFinanceiro(err, t('financeiro.extrato.erro')).mensagem
  } finally {
    carregandoMais.value = false
  }
}

watch([contaId, periodoCompleto], () => void buscar(), { immediate: true })

const nomeDaConta = (id: string) => props.contas.find((c) => c.id === id)?.nome ?? ''

function icone(linha: LinhaDoExtrato) {
  if (linha.tipo === 'TRANSFERENCIA_SAIDA' || linha.tipo === 'TRANSFERENCIA_ENTRADA') {
    return 'ph ph-arrows-left-right'
  }
  if (linha.tipo === 'AJUSTE') return 'ph ph-sliders-horizontal'
  if (linha.tipo === 'LIQUIDACAO_DE_RECEBIVEL') return 'ph ph-credit-card'
  return ICONE_DO_LANCAMENTO[linha.tipo] ?? 'ph ph-receipt'
}

function titulo(linha: LinhaDoExtrato) {
  const tipo = rotulos.tipoDeLancamento(linha.tipo)
  if (linha.descricao) return `${tipo}: ${linha.descricao}`
  if (linha.comandaNumero)
    return `${tipo} · ${t('financeiro.extrato.daConta', { numero: linha.comandaNumero })}`
  return tipo
}

function meta(linha: LinhaDoExtrato) {
  return [
    rotulos.dia(linha.dia),
    contaId.value ? '' : nomeDaConta(linha.contaFinanceiraId),
    linha.categoriaNome,
    linha.forma ? rotulos.forma(linha.forma) : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

function valorComSinal(centavos: number) {
  return centavos > 0 ? `+${reais(centavos)}` : reais(centavos)
}

/* ------------------------------------------------------------------------------- estornar */

const estornoAberto = ref(false)
const emEstorno = ref<LinhaDoExtrato | null>(null)

function estornar(linha: LinhaDoExtrato) {
  emEstorno.value = linha
  estornoAberto.value = true
}

function aoEstornar() {
  void buscar()
  emit('mudou')
}

defineExpose({ recarregar: buscar })
</script>

<template>
  <section class="ui-folha ui-cartao ext" aria-labelledby="ext-titulo" data-extrato>
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-list-bullets" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="ext-titulo" class="ui-cartao__titulo">{{ t('financeiro.extrato.titulo') }}</h2>
        <p class="ui-cartao__descricao">{{ t('financeiro.extrato.descricao') }}</p>
      </span>
    </header>

    <div class="ext__filtros" role="search">
      <Select
        v-model="escolhaDaConta"
        :options="opcoesDeConta"
        option-label="rotulo"
        option-value="valor"
        :aria-label="t('financeiro.extrato.conta')"
        class="ext__conta"
        data-filtro-conta
      />
      <DatePicker
        v-model="periodo"
        selection-mode="range"
        :manual-input="false"
        show-icon
        icon-display="input"
        :max-date="dataDoDia(hoje)"
        :aria-label="t('financeiro.extrato.periodo')"
        class="ext__periodo"
        data-filtro-periodo
      />
    </div>
    <p v-if="longoDemais" class="eg__erro" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ t('financeiro.extrato.longoDemais', { max: DIAS_DO_EXTRATO_MAX }) }}</span>
    </p>

    <p v-if="erro" class="eg__erro" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erro }}</span>
    </p>

    <ul v-if="carregando && !linhas.length" class="ui-lista" aria-busy="true">
      <li v-for="n in 4" :key="n" class="ui-linha ext__esqueleto">
        <Skeleton shape="circle" size="2rem" />
        <span class="ui-linha__texto">
          <Skeleton width="14rem" height="0.95rem" />
          <Skeleton width="9rem" height="0.8rem" />
        </span>
      </li>
    </ul>

    <template v-else-if="saldoAnterior !== null">
      <p class="ext__anterior ui-num" data-saldo-anterior>
        <span>{{ t('financeiro.extrato.saldoAnterior', { dia: rotulos.dia(de) }) }}</span>
        <strong>{{ reais(saldoAnterior) }}</strong>
      </p>

      <p v-if="!linhas.length" class="eg__dica ext__vazio" data-vazio>
        {{ t('financeiro.extrato.vazio') }}
      </p>

      <ul v-else class="ui-lista" :class="{ 'ext__lista--velha': carregando }">
        <li
          v-for="linha in linhas"
          :key="linha.id"
          class="ui-linha ext__linha"
          :class="{ 'ext__linha--estornada': linha.estornado }"
          :data-lancamento="linha.tipo"
          :data-estornavel="linha.estornavelNaTesouraria ? 'sim' : 'nao'"
        >
          <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
            <i :class="icone(linha)" />
          </span>
          <span class="ui-linha__texto">
            <strong class="ui-linha__titulo ext__titulo">
              <span>{{ titulo(linha) }}</span>
              <span v-if="linha.estornado" class="ui-selo ui-selo--contorno">{{
                t('financeiro.extrato.estornado')
              }}</span>
            </strong>
            <span class="ui-linha__meta">{{ meta(linha) }}</span>
          </span>
          <span class="ext__valores">
            <strong
              class="ui-num"
              :class="linha.valorCentavos >= 0 ? 'ext__entrou' : 'ext__saiu'"
              >{{ valorComSinal(linha.valorCentavos) }}</strong
            >
            <small class="ui-num" data-saldo-apos>{{
              t('financeiro.extrato.saldoApos', { valor: reais(linha.saldoAposCentavos) })
            }}</small>
          </span>
          <Button
            v-if="podeGerir && linha.estornavelNaTesouraria && !linha.estornado"
            type="button"
            size="small"
            severity="danger"
            outlined
            icon="ph ph-arrow-counter-clockwise"
            :label="t('financeiro.extrato.estornar')"
            data-estornar-ajuste
            @click="estornar(linha)"
          />
          <Button
            v-else-if="podeGerir && !linha.estornado && transferenciaDaTesouraria(linha)"
            type="button"
            size="small"
            severity="danger"
            outlined
            icon="ph ph-arrow-counter-clockwise"
            :label="t('financeiro.extrato.estornar')"
            data-estornar-transferencia
            @click="estornar(linha)"
          />
        </li>
      </ul>

      <div v-if="proximoCursor && linhas.length" class="ext__mais">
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
    </template>

    <EstornarAjusteGaveta
      v-model:visible="estornoAberto"
      :lancamento="emEstorno"
      :nome-da-conta="emEstorno ? nomeDaConta(emEstorno.contaFinanceiraId) : ''"
      @estornado="aoEstornar"
    />
  </section>
</template>

<style scoped>
.ext {
  container-type: inline-size;
}

.ext__filtros {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-bottom: 0.75rem;
}

.ext__conta {
  flex: 1 1 14rem;
  max-width: 20rem;
}

.ext__periodo {
  flex: 1 1 14rem;
  max-width: 18rem;
}

.ext__anterior {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  margin: 0 0 0.5rem;
  padding: 0.6rem 0.85rem;
  border-radius: 0.75rem;
  background: var(--superficie-2);
  color: var(--tinta-2);
  font-size: 0.9rem;
}

.ext__anterior strong {
  color: var(--tinta);
}

.ext__vazio {
  margin: 0.5rem 0;
}

.ext__linha {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.25rem 0.85rem;
}

.ext__titulo {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.ext__linha--estornada .ext__titulo > span:first-child,
.ext__linha--estornada .ext__valores strong {
  text-decoration: line-through;
  color: var(--tinta-3, var(--tinta-2));
}

.ext__valores {
  display: grid;
  justify-items: end;
  gap: 0.1rem;
  white-space: nowrap;
}

.ext__entrou {
  color: var(--ok-tinta);
}

.ext__saiu {
  color: var(--tinta);
}

.ext__valores small {
  color: var(--tinta-2);
}

.ext__lista--velha {
  opacity: 0.6;
}

.ext__mais {
  display: flex;
  justify-content: center;
  padding-top: 0.75rem;
}

.ext__esqueleto {
  display: flex;
  align-items: center;
  gap: 0.85rem;
}

@container (max-width: 34rem) {
  .ext__linha {
    grid-template-columns: auto minmax(0, 1fr) auto;
  }

  .ext__linha > .p-button {
    grid-column: 2 / -1;
    justify-self: start;
  }
}
</style>
