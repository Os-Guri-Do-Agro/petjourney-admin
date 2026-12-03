<script setup lang="ts">
/**
 * O fluxo de caixa (PJ-WYK9CU; guia "contas a pagar, caixa e banco, DRE e fluxo", seção "Fluxo"),
 * na aba Financeiro › Relatórios (`?ver=fluxo`). Responde "vai faltar dinheiro?".
 *
 * - O período fica fora da caixa: 30 dias por dia (o padrão), 3 meses por semana, 12 meses por mês,
 *   ou "Outro período" (gaveta com a forma de ver e os dias ou meses). Ao lado, a conta: todas (o
 *   consolidado, sem as transferências entre contas) ou uma só (só o realizado dela).
 * - Uma caixa: o saldo projetado ao fim do período em destaque, com o selo "Falta dinheiro" na
 *   primeira faixa abaixo de zero; o atrasado (a receber e a pagar vencidos, fora do gráfico); o
 *   gráfico; e a tabela faixa a faixa, recolhida.
 * - Notas: "Previsão até DD/MM/AAAA" quando o previsto acaba antes do fim; "Nada vencendo no
 *   período." sem previsto; por conta, que o previsto ainda não tem conta.
 */
import Button from 'primevue/button'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import {
  ATALHOS_DO_FLUXO,
  periodoDoAtalho,
  previsaoAcabaAntes,
  primeiraFaixaNegativa,
  semPrevisto,
  tempoDaFaixa,
  type AtalhoDoFluxo,
  type PeriodoDoFluxo,
} from '@/components/financeiro/fluxo'
import GraficoDoFluxo from '@/components/financeiro/GraficoDoFluxo.vue'
import PeriodoDoFluxoGaveta from '@/components/financeiro/PeriodoDoFluxoGaveta.vue'
import {
  dataDoDia,
  diaDaApi,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  listarContasFinanceiras,
  type ContaFinanceira,
} from '@/service/parceiro/financeiro-service'
import {
  obterFluxo,
  type FaixaDoFluxo,
  type Fluxo,
} from '@/service/parceiro/financeiro-relatorios-service'

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()
const cadastro = useRotulosDoCadastro()

const hoje = diaDaApi(new Date())

const atalho = ref<AtalhoDoFluxo | null>('30D')
const periodo = ref<PeriodoDoFluxo>(periodoDoAtalho('30D', hoje))
/** Todas as contas (o consolidado) ou o id de uma. */
const TODAS = 'TODAS'
const contaId = ref(TODAS)
const contaEscolhida = computed(() => (contaId.value === TODAS ? null : contaId.value))
const fluxo = ref<Fluxo | null>(null)
const carregando = ref(false)
const erro = ref('')
const contas = ref<ContaFinanceira[]>([])
const escolhendoPeriodo = ref(false)
const ajudaAberta = ref(false)
const tabelaAberta = ref(false)

const opcoesDeAtalho = computed(() =>
  ATALHOS_DO_FLUXO.map((valor) => ({ valor, rotulo: t(`financeiro.fluxo.atalhos.${valor}`) })),
)

const opcoesDeConta = computed(() => [
  { valor: TODAS, rotulo: t('financeiro.fluxo.todasAsContas') },
  ...contas.value.filter((c) => c.ativa !== false).map((c) => ({ valor: c.id, rotulo: c.nome })),
])

let pedido = 0

async function carregar() {
  const meu = ++pedido
  carregando.value = true
  erro.value = ''
  try {
    const lido = await obterFluxo(
      { ...periodo.value, contaId: contaEscolhida.value },
      parceiroQuery(),
    )
    if (meu === pedido) fluxo.value = lido
  } catch (err) {
    if (meu === pedido) erro.value = lerErroDoFinanceiro(err, t('financeiro.fluxo.erro')).mensagem
  } finally {
    if (meu === pedido) carregando.value = false
  }
}

async function lerContas() {
  try {
    contas.value = await listarContasFinanceiras(parceiroQuery())
  } catch {
    /* Sem a lista, fica só "Todas as contas". */
  }
}

onMounted(() => {
  void carregar()
  void lerContas()
})

function escolherAtalho(valor: AtalhoDoFluxo | null) {
  if (!valor) return
  atalho.value = valor
  periodo.value = periodoDoAtalho(valor, hoje)
  void carregar()
}

function escolherConta(valor: string | null) {
  contaId.value = valor ?? TODAS
  void carregar()
}

/** A gaveta do "Outro período" já traz o fluxo lido. */
function outroPeriodo(escolhido: PeriodoDoFluxo, lido: Fluxo) {
  pedido++
  atalho.value = null
  periodo.value = escolhido
  fluxo.value = lido
  erro.value = ''
  carregando.value = false
}

/* ----------------------------------------------------------------------------- rótulos */

const nomeDaConta = computed(
  () =>
    contas.value.find((c) => c.id === (fluxo.value?.contaId ?? contaEscolhida.value))?.nome ?? '',
)

function diaCurto(dia: string) {
  return dataDoDia(dia).toLocaleDateString(cadastro.intl(), { day: '2-digit', month: '2-digit' })
}

/** "dez/26": o mês curto, no eixo. */
function mesCurto(dia: string) {
  const partes = new Intl.DateTimeFormat(cadastro.intl(), {
    month: 'short',
    year: '2-digit',
  }).formatToParts(dataDoDia(dia))
  const nome = partes.find((p) => p.type === 'month')?.value.replace('.', '') ?? dia
  const ano = partes.find((p) => p.type === 'year')?.value ?? ''
  return `${nome}/${ano}`
}

function rotuloCurto(faixa: FaixaDoFluxo) {
  const g = fluxo.value?.granularidade ?? 'DIA'
  if (g === 'MES') return mesCurto(faixa.inicio)
  return diaCurto(faixa.inicio)
}

function rotuloLongo(faixa: FaixaDoFluxo) {
  const g = fluxo.value?.granularidade ?? 'DIA'
  if (g === 'DIA') return rotulos.dia(faixa.inicio)
  if (g === 'MES') return rotulos.mes(faixa.inicio)
  return t('financeiro.fluxo.semanaDe', {
    de: diaCurto(faixa.inicio),
    ate: rotulos.dia(faixa.fim),
  })
}

const faixas = computed(() => fluxo.value?.faixas ?? [])
const rotulosCurtos = computed(() => faixas.value.map(rotuloCurto))
const rotulosLongos = computed(() => faixas.value.map(rotuloLongo))

const tituloDoPeriodo = computed(() =>
  t('financeiro.fluxo.titulo', {
    de: rotulos.dia(fluxo.value?.de ?? periodo.value.de),
    ate: rotulos.dia(fluxo.value?.ate ?? periodo.value.ate),
  }),
)

const descricao = computed(() => {
  const g = fluxo.value?.granularidade ?? periodo.value.granularidade
  return t(`financeiro.fluxo.descricao.${g}`)
})

/* ----------------------------------------------------------------------------- o destaque */

const saldoFinal = computed(() => fluxo.value?.saldoFinalProjetadoCentavos ?? 0)
const negativa = computed(() => (fluxo.value ? primeiraFaixaNegativa(fluxo.value) : null))
const porConta = computed(() => Boolean(fluxo.value?.contaId))
const nadaVencendo = computed(() =>
  Boolean(fluxo.value && !porConta.value && semPrevisto(fluxo.value)),
)
const previsaoAte = computed(() =>
  fluxo.value && previsaoAcabaAntes(fluxo.value) ? fluxo.value.previstoAte : null,
)
const temAtrasado = computed(
  () =>
    Boolean(fluxo.value) &&
    (fluxo.value!.aReceberVencidoCentavos > 0 || fluxo.value!.aPagarVencidoCentavos > 0),
)

const tempoDe = (f: FaixaDoFluxo) => tempoDaFaixa(f, fluxo.value?.hoje ?? hoje)

defineExpose({ abrirAjuda: () => (ajudaAberta.value = true) })
</script>

<template>
  <div class="fdc">
    <!-- O período e a conta ficam fora da caixa, em cima. -->
    <div class="fdc__filtros" role="search">
      <SelectButton
        :model-value="atalho"
        :options="opcoesDeAtalho"
        option-label="rotulo"
        option-value="valor"
        :aria-label="t('financeiro.fluxo.periodoRotulo')"
        data-atalho-do-fluxo
        @update:model-value="escolherAtalho"
      />
      <Button
        type="button"
        :severity="atalho ? 'secondary' : undefined"
        :outlined="Boolean(atalho)"
        icon="ph ph-calendar-dots"
        :label="
          atalho
            ? t('financeiro.fluxo.atalhos.outro')
            : t('financeiro.fluxo.periodo.deAte', {
                de: rotulos.dia(periodo.de),
                ate: rotulos.dia(periodo.ate),
              })
        "
        data-outro-periodo-do-fluxo
        @click="escolhendoPeriodo = true"
      />
      <Select
        :model-value="contaId"
        :options="opcoesDeConta"
        option-label="rotulo"
        option-value="valor"
        :aria-label="t('financeiro.fluxo.contaRotulo')"
        class="fdc__conta"
        data-conta-do-fluxo
        @update:model-value="escolherConta"
      >
        <template #value="{ value }">
          <span class="fdc__conta-valor">
            <i class="ph ph-bank" aria-hidden="true" />
            {{ opcoesDeConta.find((o) => o.valor === value)?.rotulo }}
          </span>
        </template>
      </Select>
    </div>

    <section
      v-if="!fluxo && carregando"
      class="ui-folha ui-cartao"
      aria-busy="true"
      data-carregando
    >
      <Skeleton width="16rem" height="1.2rem" />
      <Skeleton width="100%" height="16rem" />
    </section>

    <section v-else-if="!fluxo && erro" class="ui-folha ui-cartao fdc__falha">
      <p class="eg__erro" role="alert" data-erro>
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
      <Button
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-arrow-clockwise"
        :label="t('financeiro.fluxo.tentarDeNovo')"
        @click="carregar"
      />
    </section>

    <section
      v-else-if="fluxo"
      class="ui-folha ui-cartao"
      :class="{ 'fdc--lendo': carregando }"
      aria-labelledby="fdc-titulo"
      data-fluxo
    >
      <header class="ui-cartao__cabeca">
        <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-chart-line-up" /></span>
        <span class="ui-cartao__titulos">
          <h2 id="fdc-titulo" class="ui-cartao__titulo">{{ tituloDoPeriodo }}</h2>
          <p class="ui-cartao__descricao">{{ descricao }}</p>
        </span>
      </header>

      <div class="fdc__destaque" data-saldo-projetado>
        <span class="fdc__destaque-rotulo">{{
          t('financeiro.fluxo.saldoEm', { dia: rotulos.dia(fluxo.ate) })
        }}</span>
        <strong
          class="ui-num fdc__destaque-valor"
          :class="{ 'fdc__valor--negativo': saldoFinal < 0 }"
          >{{ reais(saldoFinal) }}</strong
        >
        <span v-if="negativa" class="ui-selo ui-selo--risco" data-selo-do-fluxo>
          <i class="ph ph-warning" aria-hidden="true" />
          {{ t('financeiro.fluxo.falta', { quando: rotuloLongo(negativa) }) }}
        </span>
        <span v-else class="ui-selo ui-selo--ok" data-selo-do-fluxo>{{
          t('financeiro.fluxo.naoFalta')
        }}</span>
      </div>
      <p class="fdc__nota" data-saldo-inicial>
        <i class="ph ph-flag" aria-hidden="true" />
        <span>{{
          t('financeiro.fluxo.comecaCom', {
            valor: reais(fluxo.saldoInicialCentavos),
            dia: rotulos.dia(fluxo.de),
          })
        }}</span>
      </p>
      <p v-if="porConta" class="fdc__nota" data-so-realizado>
        <i class="ph ph-bank" aria-hidden="true" />
        <span>{{ t('financeiro.fluxo.soRealizado', { conta: nomeDaConta }) }}</span>
      </p>
      <p v-if="nadaVencendo" class="fdc__nota" data-sem-previsto>
        <i class="ph ph-calendar-check" aria-hidden="true" />
        <span>{{ t('financeiro.fluxo.nadaVencendo') }}</span>
      </p>
      <p v-if="previsaoAte" class="fdc__nota fdc__nota--previsao" data-previsao-ate>
        <i class="ph ph-binoculars" aria-hidden="true" />
        <span>{{ t('financeiro.fluxo.previsaoAte', { dia: rotulos.dia(previsaoAte) }) }}</span>
      </p>

      <!-- O atrasado fica fora das faixas: vale para qualquer período, só no consolidado. -->
      <div v-if="!porConta" class="fdc__atrasado" data-atrasado>
        <span class="fdc__atrasado-titulo">
          <i class="ph ph-clock-countdown" aria-hidden="true" />
          {{ t('financeiro.fluxo.atrasado.titulo') }}
        </span>
        <template v-if="temAtrasado">
          <RouterLink
            to="/clinica/caixa/a-receber"
            class="fdc__atrasado-item"
            data-a-receber-vencido
          >
            <span>{{ t('financeiro.fluxo.atrasado.aReceber') }}</span>
            <strong class="ui-num">{{ reais(fluxo.aReceberVencidoCentavos) }}</strong>
            <i class="ph ph-caret-right" aria-hidden="true" />
          </RouterLink>
          <RouterLink
            to="/clinica/financeiro/a-pagar"
            class="fdc__atrasado-item"
            data-a-pagar-vencido
          >
            <span>{{ t('financeiro.fluxo.atrasado.aPagar') }}</span>
            <strong class="ui-num">{{ reais(fluxo.aPagarVencidoCentavos) }}</strong>
            <i class="ph ph-caret-right" aria-hidden="true" />
          </RouterLink>
        </template>
        <span v-else class="fdc__atrasado-nada" data-nada-atrasado>{{
          t('financeiro.fluxo.atrasado.nada')
        }}</span>
      </div>

      <div class="fdc__legenda" aria-hidden="true">
        <span
          ><i class="fdc__chave fdc__chave--saldo" />{{ t('financeiro.fluxo.legenda.saldo') }}</span
        >
        <span
          ><i class="fdc__chave fdc__chave--entrada" />{{
            t('financeiro.fluxo.legenda.entrou')
          }}</span
        >
        <span
          ><i class="fdc__chave fdc__chave--saida" />{{ t('financeiro.fluxo.legenda.saiu') }}</span
        >
        <span v-if="!porConta"
          ><i class="fdc__chave fdc__chave--prevista" />{{
            t('financeiro.fluxo.legenda.previsto')
          }}</span
        >
      </div>
      <GraficoDoFluxo
        class="fdc__grafico"
        :faixas="faixas"
        :rotulos="rotulosCurtos"
        :rotulos-longos="rotulosLongos"
        :hoje="fluxo.hoje"
        :previsto-ate="previsaoAte"
        :rotulo-do-previsto-ate="
          previsaoAte
            ? t('financeiro.fluxo.grafico.previsaoAte', { dia: rotulos.dia(previsaoAte) })
            : ''
        "
      />

      <div class="fdc__tabela-cabeca">
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          :icon="tabelaAberta ? 'ph ph-caret-up' : 'ph ph-table'"
          :label="
            tabelaAberta ? t('financeiro.fluxo.fecharTabela') : t('financeiro.fluxo.abrirTabela')
          "
          :aria-expanded="tabelaAberta"
          data-abrir-tabela
          @click="tabelaAberta = !tabelaAberta"
        />
      </div>
      <div
        v-if="tabelaAberta"
        class="fdc__rolagem"
        tabindex="0"
        :aria-label="t('financeiro.fluxo.tabela')"
      >
        <table class="fdc__tabela ui-num" data-tabela-do-fluxo>
          <thead>
            <tr>
              <th scope="col" class="fdc__coluna-faixa">
                {{ t('financeiro.fluxo.colunas.faixa') }}
              </th>
              <th scope="col">{{ t('financeiro.fluxo.colunas.entrou') }}</th>
              <th scope="col">{{ t('financeiro.fluxo.colunas.saiu') }}</th>
              <th v-if="!porConta" scope="col">{{ t('financeiro.fluxo.colunas.aEntrar') }}</th>
              <th v-if="!porConta" scope="col">{{ t('financeiro.fluxo.colunas.aSair') }}</th>
              <th scope="col">{{ t('financeiro.fluxo.colunas.saldo') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(f, i) in faixas"
              :key="f.inicio"
              :class="{
                'fdc__linha--hoje': tempoDe(f) === 'hoje',
                'fdc__linha--futura': tempoDe(f) === 'futuro',
              }"
              data-faixa
            >
              <th scope="row" class="fdc__coluna-faixa">
                {{ rotulosLongos[i] }}
                <span v-if="tempoDe(f) === 'hoje'" class="fdc__hoje">{{
                  t('financeiro.fluxo.grafico.hoje')
                }}</span>
              </th>
              <td>{{ reais(f.realizado.entradasCentavos) }}</td>
              <td>{{ reais(f.realizado.saidasCentavos) }}</td>
              <td v-if="!porConta">{{ reais(f.previsto.entradasCentavos) }}</td>
              <td v-if="!porConta">{{ reais(f.previsto.saidasCentavos) }}</td>
              <td :class="{ 'fdc__valor--negativo': f.saldoProjetadoCentavos < 0 }">
                {{ reais(f.saldoProjetadoCentavos) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <PeriodoDoFluxoGaveta
      v-model:visible="escolhendoPeriodo"
      :periodo="periodo"
      :conta-id="contaEscolhida"
      @escolhido="outroPeriodo"
    />

    <CadastroGaveta
      v-model:visible="ajudaAberta"
      :titulo="t('financeiro.fluxo.ajuda.titulo')"
      icone="ph ph-question"
      largura="34rem"
    >
      <div class="eg fdc__ajuda" data-ajuda-do-fluxo>
        <section>
          <h3>{{ t('financeiro.fluxo.ajuda.realizado.titulo') }}</h3>
          <p>{{ t('financeiro.fluxo.ajuda.realizado.texto') }}</p>
        </section>
        <section>
          <h3>{{ t('financeiro.fluxo.ajuda.previsto.titulo') }}</h3>
          <p>{{ t('financeiro.fluxo.ajuda.previsto.texto') }}</p>
        </section>
        <section>
          <h3>{{ t('financeiro.fluxo.ajuda.saldo.titulo') }}</h3>
          <p>{{ t('financeiro.fluxo.ajuda.saldo.texto') }}</p>
        </section>
        <section>
          <h3>{{ t('financeiro.fluxo.ajuda.atrasado.titulo') }}</h3>
          <p>{{ t('financeiro.fluxo.ajuda.atrasado.texto') }}</p>
        </section>
        <section data-ajuda-transferencia>
          <h3>{{ t('financeiro.fluxo.ajuda.contas.titulo') }}</h3>
          <p>{{ t('financeiro.fluxo.ajuda.contas.texto') }}</p>
        </section>
        <section>
          <h3>{{ t('financeiro.fluxo.ajuda.limites.titulo') }}</h3>
          <p>{{ t('financeiro.fluxo.ajuda.limites.texto') }}</p>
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
.fdc {
  display: grid;
  gap: 1rem;
}

.fdc__filtros {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem 1rem;
}

.fdc__conta {
  min-width: 14rem;
}

.fdc__conta-valor {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
}

.fdc__falha {
  justify-items: start;
  gap: 0.75rem;
}

.fdc--lendo .fdc__grafico,
.fdc--lendo .fdc__destaque,
.fdc--lendo .fdc__tabela {
  opacity: 0.55;
  transition: opacity 0.2s;
}

/* O saldo ao fim do período: a coisa em destaque, numa linha. */
.fdc__destaque {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  padding: 0.75rem 0.5rem 0.25rem;
}

.fdc__destaque-rotulo {
  color: var(--tinta-2);
  font-size: 0.875rem;
  font-weight: 600;
}

.fdc__destaque-valor {
  color: var(--tinta);
  font-size: 1.25rem;
  font-weight: 700;
}

.fdc__destaque .ui-selo i {
  margin-right: 0.25rem;
}

.fdc__destaque .fdc__valor--negativo,
.fdc__tabela .fdc__valor--negativo {
  color: var(--risco-tinta);
}

.fdc__nota {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  padding: 0.4rem 0.5rem 0;
  color: var(--tinta-2);
  font-size: 0.875rem;
  line-height: 1.5;
}

.fdc__nota i {
  margin-top: 0.2rem;
}

.fdc__nota--previsao {
  color: var(--atencao-tinta);
}

/* O atrasado: uma linha só, com os dois vencidos que levam às listas. */
.fdc__atrasado {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
  margin-top: 0.85rem;
  padding: 0.6rem 0.75rem;
  border-radius: 0.75rem;
  background: var(--app-veu, var(--superficie-2));
  font-size: 0.875rem;
}

.fdc__atrasado-titulo {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  color: var(--tinta);
  font-weight: 600;
}

.fdc__atrasado-item {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.25rem 0.5rem;
  border-radius: 0.5rem;
  color: var(--tinta-2);
  text-decoration: none;
}

.fdc__atrasado-item strong {
  color: var(--tinta);
}

.fdc__atrasado-item:hover,
.fdc__atrasado-item:focus-visible {
  background: var(--superficie);
  color: var(--tinta);
}

.fdc__atrasado-nada {
  color: var(--tinta-2);
}

.fdc__legenda {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 1.25rem;
  margin: 1rem 0 0.25rem;
  padding: 0 0.5rem;
  color: var(--tinta-2);
  font-size: 0.8125rem;
}

.fdc__legenda span {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.fdc__chave {
  display: inline-block;
  width: 0.75rem;
  height: 0.75rem;
  border-radius: 3px;
}

.fdc__chave--saldo {
  height: 2px;
  border-radius: 1px;
  background: var(--tinta);
}

.fdc__chave--entrada {
  background: var(--pets);
}

.fdc__chave--saida {
  background: var(--dado-barro);
}

.fdc__chave--prevista {
  background: linear-gradient(
    90deg,
    color-mix(in oklab, var(--pets) 42%, var(--app-fundo, var(--superficie))) 50%,
    color-mix(in oklab, var(--dado-barro) 42%, var(--app-fundo, var(--superficie))) 50%
  );
}

.fdc__grafico {
  margin-top: 0.5rem;
}

.fdc__tabela-cabeca {
  display: flex;
  justify-content: flex-end;
  margin-top: 0.5rem;
}

.fdc__rolagem {
  margin-top: 0.5rem;
  overflow-x: auto;
  border-top: 1px solid var(--linha-suave);
}

.fdc__tabela {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 0.875rem;
}

.fdc__tabela th,
.fdc__tabela td {
  padding: 0.5rem 0.9rem;
  border-bottom: 1px solid var(--linha-suave);
  text-align: right;
  white-space: nowrap;
}

.fdc__tabela thead th {
  color: var(--tinta-2);
  font-size: 0.8125rem;
  font-weight: 600;
}

.fdc__tabela .fdc__coluna-faixa {
  color: var(--tinta);
  font-weight: 500;
  text-align: left;
}

.fdc__tabela td {
  color: var(--tinta-2);
}

.fdc__tabela td:last-child {
  color: var(--tinta);
  font-weight: 600;
}

.fdc__linha--hoje th,
.fdc__linha--hoje td {
  background: var(--app-veu, var(--superficie-2));
}

.fdc__hoje {
  margin-left: 0.4rem;
  color: var(--tinta-2);
  font-size: 0.75rem;
  font-weight: 600;
}

.fdc__ajuda {
  gap: 1.25rem;
}

.fdc__ajuda h3 {
  margin: 0 0 0.35rem;
  color: var(--tinta);
  font-size: 0.9375rem;
  font-weight: 650;
}

.fdc__ajuda p {
  margin: 0;
  color: var(--tinta-2);
  font-size: 0.875rem;
  line-height: 1.55;
}
</style>
