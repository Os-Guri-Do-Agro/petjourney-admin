<script setup lang="ts">
/**
 * O relatório de atraso (PJ-SKSSL9; guia "contas a pagar, caixa e banco, DRE e fluxo", seção
 * "Atraso"), na aba Financeiro › Relatórios (`?ver=atraso`). Responde "quanto está atrasado?".
 *
 * É a posição de hoje (sem período): uma caixa para o a receber e outra para o a pagar. Em cada uma,
 * o vencido em destaque (com quantas parcelas), o a vencer ao lado, e as cinco faixas (a vencer, até
 * 30, 31 a 60, 61 a 90 e mais de 90 dias) com parcelas e valor, mais o "Total em aberto". No a
 * receber, "Ver por tipo" abre as colunas de crediário, cartão e convênio. Cada caixa leva à lista
 * dela, onde a parcela se prorroga ou se paga; ao voltar, o quadro se lê de novo.
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import { computed, onActivated, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import {
  ehVencida,
  faixasEmOrdem,
  parcelasVencidas,
  totalDasFaixas,
} from '@/components/financeiro/atraso'
import { lerErroDoFinanceiro, useDinheiro } from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  obterAtraso,
  type Atraso,
  type FaixaDeAtraso,
  type LadoDoAtraso,
  type TipoDoAReceber,
} from '@/service/parceiro/financeiro-relatorios-service'

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const atraso = ref<Atraso | null>(null)
const carregando = ref(false)
const erro = ref('')
const porTipo = ref(false)
const ajudaAberta = ref(false)

let pedido = 0

async function carregar() {
  const meu = ++pedido
  carregando.value = true
  erro.value = ''
  try {
    const lido = await obterAtraso(parceiroQuery())
    if (meu === pedido) atraso.value = lido
  } catch (err) {
    if (meu === pedido) erro.value = lerErroDoFinanceiro(err, t('financeiro.atraso.erro')).mensagem
  } finally {
    if (meu === pedido) carregando.value = false
  }
}

onMounted(carregar)
onActivated(carregar)

const TIPOS: readonly TipoDoAReceber[] = ['CREDIARIO', 'CARTAO', 'CONVENIO']

type Lado = {
  id: 'receber' | 'pagar'
  icone: string
  destino: string
  lado: LadoDoAtraso
  faixas: FaixaDeAtraso[]
  total: { quantidade: number; valorCentavos: number }
  vencidas: number
  maior: number
}

function montarLado(id: Lado['id'], lado: LadoDoAtraso): Lado {
  const faixas = faixasEmOrdem(lado.faixas)
  return {
    id,
    icone: id === 'receber' ? 'ph ph-hand-coins' : 'ph ph-receipt',
    destino: id === 'receber' ? '/clinica/caixa/a-receber' : '/clinica/financeiro/a-pagar',
    lado,
    faixas,
    total: totalDasFaixas(faixas),
    vencidas: parcelasVencidas(faixas),
    maior: Math.max(...faixas.map((f) => f.valorCentavos), 0),
  }
}

const lados = computed<Lado[]>(() =>
  atraso.value
    ? [montarLado('receber', atraso.value.aReceber), montarLado('pagar', atraso.value.aPagar)]
    : [],
)

/** A faixa de um tipo do a receber (crediário, cartão ou convênio). */
function doTipo(tipo: TipoDoAReceber, faixa: FaixaDeAtraso['faixa']) {
  const doTipo = atraso.value?.aReceber.porTipo.find((p) => p.tipo === tipo)
  return doTipo?.faixas.find((f) => f.faixa === faixa) ?? { faixa, quantidade: 0, valorCentavos: 0 }
}

function totalDoTipo(tipo: TipoDoAReceber) {
  const doTipo = atraso.value?.aReceber.porTipo.find((p) => p.tipo === tipo)
  return totalDasFaixas(doTipo?.faixas ?? [])
}

function largura(valor: number, maior: number) {
  return maior > 0 ? `${Math.max((valor / maior) * 100, valor > 0 ? 3 : 0)}%` : '0%'
}

defineExpose({ abrirAjuda: () => (ajudaAberta.value = true) })
</script>

<template>
  <div class="adf">
    <p v-if="atraso" class="adf__posicao" data-posicao>
      <i class="ph ph-calendar-check" aria-hidden="true" />
      <span>{{ t('financeiro.atraso.posicao', { dia: rotulos.dia(atraso.hoje) }) }}</span>
    </p>

    <section
      v-if="!atraso && carregando"
      class="ui-folha ui-cartao"
      aria-busy="true"
      data-carregando
    >
      <Skeleton width="12rem" height="1.2rem" />
      <Skeleton width="100%" height="12rem" />
    </section>

    <section v-else-if="!atraso && erro" class="ui-folha ui-cartao adf__falha">
      <p class="eg__erro" role="alert" data-erro>
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
      <Button
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-arrow-clockwise"
        :label="t('financeiro.atraso.tentarDeNovo')"
        @click="carregar"
      />
    </section>

    <section
      v-for="l in lados"
      :key="l.id"
      class="ui-folha ui-cartao adf__lado"
      :class="[`adf__lado--${l.id}`, { 'adf--lendo': carregando }]"
      :aria-labelledby="`adf-${l.id}`"
      :data-lado="l.id"
    >
      <header class="ui-cartao__cabeca">
        <span class="ui-ladrilho" aria-hidden="true"><i :class="l.icone" /></span>
        <span class="ui-cartao__titulos">
          <h2 :id="`adf-${l.id}`" class="ui-cartao__titulo">
            {{ t(`financeiro.atraso.${l.id}.titulo`) }}
          </h2>
          <p class="ui-cartao__descricao">{{ t(`financeiro.atraso.${l.id}.descricao`) }}</p>
        </span>
        <span class="ui-cartao__acoes">
          <Button
            v-if="l.id === 'receber'"
            type="button"
            size="small"
            severity="secondary"
            outlined
            :icon="porTipo ? 'ph ph-columns' : 'ph ph-columns-plus-right'"
            :label="
              porTipo ? t('financeiro.atraso.esconderTipos') : t('financeiro.atraso.verPorTipo')
            "
            :aria-expanded="porTipo"
            data-por-tipo
            @click="porTipo = !porTipo"
          />
        </span>
      </header>

      <div class="adf__destaque" data-vencido>
        <span class="adf__destaque-rotulo">{{ t('financeiro.atraso.vencido') }}</span>
        <strong
          class="ui-num adf__destaque-valor"
          :class="{ 'adf__valor--vencido': l.lado.vencidoCentavos > 0 }"
          >{{ reais(l.lado.vencidoCentavos) }}</strong
        >
        <span v-if="l.vencidas > 0" class="ui-selo ui-selo--risco" data-selo-do-atraso>
          <i class="ph ph-clock-countdown" aria-hidden="true" />
          {{ t('financeiro.atraso.parcelasVencidas', l.vencidas) }}
        </span>
        <span v-else class="ui-selo ui-selo--ok" data-selo-do-atraso>{{
          t('financeiro.atraso.nadaVencido')
        }}</span>
        <span class="adf__a-vencer" data-a-vencer>
          {{ t('financeiro.atraso.aVencer', { valor: reais(l.lado.aVencerCentavos) }) }}
        </span>
      </div>

      <div class="adf__rolagem">
        <table class="adf__tabela ui-num" :data-tabela-do-atraso="l.id">
          <thead>
            <tr>
              <th scope="col" class="adf__coluna-faixa">
                {{ t('financeiro.atraso.colunas.faixa') }}
              </th>
              <template v-if="l.id === 'receber' && porTipo">
                <th v-for="tipo in TIPOS" :key="tipo" scope="col" :data-tipo="tipo">
                  {{ t(`financeiro.atraso.tipos.${tipo}`) }}
                </th>
              </template>
              <th scope="col">{{ t('financeiro.atraso.colunas.parcelas') }}</th>
              <th scope="col" class="adf__coluna-valor">
                {{ t('financeiro.atraso.colunas.valor') }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="f in l.faixas"
              :key="f.faixa"
              :class="{ 'adf__linha--vencida': ehVencida(f.faixa) && f.quantidade > 0 }"
              :data-faixa="f.faixa"
            >
              <th scope="row" class="adf__coluna-faixa">
                {{ t(`financeiro.atraso.faixas.${f.faixa}`) }}
              </th>
              <template v-if="l.id === 'receber' && porTipo">
                <td v-for="tipo in TIPOS" :key="tipo" :data-tipo="tipo">
                  <span class="adf__valor-do-tipo">{{
                    reais(doTipo(tipo, f.faixa).valorCentavos)
                  }}</span>
                  <span class="adf__qtd">{{
                    t('financeiro.atraso.parcelas', doTipo(tipo, f.faixa).quantidade)
                  }}</span>
                </td>
              </template>
              <td data-quantidade>{{ f.quantidade }}</td>
              <td class="adf__coluna-valor" data-valor>
                <span class="adf__valor-com-barra">
                  <span class="adf__barra" aria-hidden="true">
                    <span :style="{ width: largura(f.valorCentavos, l.maior) }" />
                  </span>
                  <span class="adf__valor-texto">{{ reais(f.valorCentavos) }}</span>
                </span>
              </td>
            </tr>
          </tbody>
          <tfoot>
            <tr data-total>
              <th scope="row" class="adf__coluna-faixa">
                {{ t('financeiro.atraso.totalEmAberto') }}
              </th>
              <template v-if="l.id === 'receber' && porTipo">
                <td v-for="tipo in TIPOS" :key="tipo" :data-tipo="tipo">
                  <span class="adf__valor-do-tipo">{{
                    reais(totalDoTipo(tipo).valorCentavos)
                  }}</span>
                  <span class="adf__qtd">{{
                    t('financeiro.atraso.parcelas', totalDoTipo(tipo).quantidade)
                  }}</span>
                </td>
              </template>
              <td data-quantidade>{{ l.total.quantidade }}</td>
              <td class="adf__coluna-valor" data-valor>{{ reais(l.total.valorCentavos) }}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <p v-if="l.total.quantidade === 0" class="adf__nota" data-nada-em-aberto>
        <i class="ph ph-check-circle" aria-hidden="true" />
        <span>{{ t(`financeiro.atraso.${l.id}.nadaEmAberto`) }}</span>
      </p>

      <div class="adf__pe">
        <span class="adf__dica">{{ t(`financeiro.atraso.${l.id}.dica`) }}</span>
        <RouterLink :to="l.destino" class="adf__ir" :data-ir-para="l.id">
          <span>{{ t(`financeiro.atraso.${l.id}.ir`) }}</span>
          <i class="ph ph-arrow-right" aria-hidden="true" />
        </RouterLink>
      </div>
    </section>

    <CadastroGaveta
      v-model:visible="ajudaAberta"
      :titulo="t('financeiro.atraso.ajuda.titulo')"
      icone="ph ph-question"
      largura="34rem"
    >
      <div class="eg adf__ajuda" data-ajuda-do-atraso>
        <section>
          <h3>{{ t('financeiro.atraso.ajuda.faixas.titulo') }}</h3>
          <p>{{ t('financeiro.atraso.ajuda.faixas.texto') }}</p>
        </section>
        <section>
          <h3>{{ t('financeiro.atraso.ajuda.receber.titulo') }}</h3>
          <p>{{ t('financeiro.atraso.ajuda.receber.texto') }}</p>
        </section>
        <section>
          <h3>{{ t('financeiro.atraso.ajuda.pagar.titulo') }}</h3>
          <p>{{ t('financeiro.atraso.ajuda.pagar.texto') }}</p>
        </section>
        <section>
          <h3>{{ t('financeiro.atraso.ajuda.resolver.titulo') }}</h3>
          <p>{{ t('financeiro.atraso.ajuda.resolver.texto') }}</p>
        </section>
      </div>
      <template #pe>
        <Button
          type="button"
          :label="t('financeiro.dre.ajuda.entendi')"
          icon="ph ph-check"
          @click="ajudaAberta = false"
        />
      </template>
    </CadastroGaveta>
  </div>
</template>

<style scoped>
.adf {
  display: grid;
  gap: 1rem;
}

.adf__posicao {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  color: var(--tinta-2);
  font-size: 0.875rem;
}

.adf__falha {
  justify-items: start;
  gap: 0.75rem;
}

.adf--lendo .adf__tabela,
.adf--lendo .adf__destaque {
  opacity: 0.55;
  transition: opacity 0.2s;
}

.adf__lado--receber {
  --adf-cor: var(--pets, #93c9b8);
}

.adf__lado--pagar {
  --adf-cor: var(--dado-barro, #d6b7a3);
}

/* O vencido: a coisa em destaque, numa linha; o a vencer, ao lado, mais baixo. */
.adf__destaque {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  padding: 0.75rem 0.5rem 0.25rem;
}

.adf__destaque-rotulo {
  color: var(--tinta-2);
  font-size: 0.875rem;
  font-weight: 600;
}

.adf__destaque-valor {
  color: var(--tinta);
  font-size: 1.25rem;
  font-weight: 700;
}

.adf__destaque .adf__valor--vencido {
  color: var(--risco-tinta);
}

.adf__destaque .ui-selo i {
  margin-inline-end: 0.25rem;
}

.adf__a-vencer {
  margin-inline-start: auto;
  color: var(--tinta-2);
  font-size: 0.875rem;
}

.adf__rolagem {
  margin-top: 0.75rem;
  overflow-x: auto;
  border-top: 1px solid var(--linha-suave);
}

.adf__tabela {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 0.875rem;
}

.adf__tabela th,
.adf__tabela td {
  padding: 0.55rem 0.9rem;
  border-bottom: 1px solid var(--linha-suave);
  text-align: end;
  white-space: nowrap;
}

.adf__tabela thead th {
  color: var(--tinta-2);
  font-size: 0.8125rem;
  font-weight: 600;
}

.adf__tabela .adf__coluna-faixa {
  color: var(--tinta);
  font-weight: 500;
  text-align: start;
}

.adf__tabela td {
  color: var(--tinta-2);
}

.adf__tabela .adf__coluna-valor {
  width: 40%;
  color: var(--tinta);
  font-weight: 600;
}

.adf__valor-com-barra {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.75rem;
}

/* O valor com largura fixa: as barras terminam todas no mesmo ponto. */
.adf__valor-texto {
  min-width: 7.5rem;
  text-align: end;
}

/* A barra mostra o tamanho de cada faixa no lado (o valor está escrito ao lado). */
.adf__barra {
  flex: 1;
  max-width: 12rem;
  height: 0.5rem;
  overflow: hidden;
  border-radius: 999px;
  background: var(--app-veu, var(--superficie-2));
}

.adf__barra > span {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: var(--adf-cor);
}

.adf__linha--vencida .adf__coluna-faixa {
  color: var(--risco-tinta);
  font-weight: 600;
}

.adf__valor-do-tipo {
  display: block;
  color: var(--tinta);
}

.adf__qtd {
  display: block;
  color: var(--tinta-2);
  font-size: 0.75rem;
}

.adf__tabela tfoot th,
.adf__tabela tfoot td {
  border-bottom: 0;
  background: var(--app-veu, var(--superficie-2));
  color: var(--tinta);
  font-weight: 650;
}

.adf__nota {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  padding: 0.6rem 0.5rem 0;
  color: var(--tinta-2);
  font-size: 0.875rem;
}

.adf__nota i {
  margin-top: 0.2rem;
}

.adf__pe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 1rem;
  margin-top: 0.85rem;
  padding: 0 0.5rem;
}

.adf__dica {
  color: var(--tinta-2);
  font-size: 0.8125rem;
}

.adf__ir {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.45rem 0.85rem;
  border: 1px solid var(--linha);
  border-radius: 999px;
  background: var(--superficie);
  color: var(--tinta);
  font-size: 0.875rem;
  font-weight: 600;
  text-decoration: none;
}

.adf__ir:hover,
.adf__ir:focus-visible {
  border-color: var(--tinta-2);
}

.adf__ajuda {
  gap: 1.25rem;
}

.adf__ajuda h3 {
  margin: 0 0 0.35rem;
  color: var(--tinta);
  font-size: 0.9375rem;
  font-weight: 650;
}

.adf__ajuda p {
  margin: 0;
  color: var(--tinta-2);
  font-size: 0.875rem;
  line-height: 1.55;
}
</style>
