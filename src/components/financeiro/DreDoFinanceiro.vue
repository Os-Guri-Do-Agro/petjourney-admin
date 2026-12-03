<script setup lang="ts">
/**
 * O DRE mês a mês (PJ-FYDX01; guia "contas a pagar, caixa e banco, DRE e fluxo", seção "DRE"), na
 * aba Financeiro › Relatórios. Responde "a clínica deu lucro?".
 *
 * - O período: 3, 6 ou 12 meses, este ano, ou "Outro período" (gaveta com os dois meses, até 24).
 *   Abre nos últimos 3 meses.
 * - Uma caixa: o resultado do período em destaque (lucro ou prejuízo) e a tabela no desenho do guia
 *   (Receita bruta, Descontos, Impostos, = Receita líquida, Custos, = Margem bruta, Despesas
 *   variáveis e fixas, = Resultado), com "Fora do resultado" à parte, em cinza. Os grupos abrem nas
 *   categorias (fechados ao abrir a tela); a subcategoria fica embaixo da pai.
 * - O mês corrente (`mesParcial`) tem a coluna marcada como parcial. Sem movimento, tudo zero: os
 *   totais continuam lá.
 * - "Como ler" (no alto da tela) abre a ajuda: o que entra, o custo em dobro e o ISS.
 */
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import {
  emSequencia,
  esteAno,
  ehChaveSintetica,
  montarSecoes,
  ultimosMeses,
  type IdDaSecao,
  type ItemDoDre,
  type PeriodoDoDre,
  type SecaoDoDre,
} from '@/components/financeiro/dre'
import PeriodoDoDreGaveta from '@/components/financeiro/PeriodoDoDreGaveta.vue'
import {
  dataDoDia,
  diaDaApi,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { listarCategorias } from '@/service/parceiro/financeiro-service'
import { obterDre, type Dre } from '@/service/parceiro/financeiro-relatorios-service'

type Atalho = '3' | '6' | '12' | 'ANO'

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()
const cadastro = useRotulosDoCadastro()

const hoje = diaDaApi(new Date())

function periodoDoAtalho(atalho: Atalho): PeriodoDoDre {
  return atalho === 'ANO' ? esteAno(hoje) : ultimosMeses(hoje, Number(atalho))
}

const atalho = ref<Atalho | null>('3')
const periodo = ref<PeriodoDoDre>(periodoDoAtalho('3'))
const dre = ref<Dre | null>(null)
const carregando = ref(false)
const erro = ref('')
const nomesDasCategorias = ref(new Map<string, string>())
const escolhendoPeriodo = ref(false)
const ajudaAberta = ref(false)

const opcoesDeAtalho = computed(() =>
  (['3', '6', '12', 'ANO'] as const).map((valor) => ({
    valor,
    rotulo: t(`financeiro.dre.atalhos.${valor}`),
  })),
)

let pedido = 0

async function carregar() {
  const meu = ++pedido
  carregando.value = true
  erro.value = ''
  try {
    const lido = await obterDre(periodo.value.de, periodo.value.ate, parceiroQuery())
    if (meu === pedido) dre.value = lido
  } catch (err) {
    if (meu === pedido) erro.value = lerErroDoFinanceiro(err, t('financeiro.dre.erro')).mensagem
  } finally {
    if (meu === pedido) carregando.value = false
  }
}

/* O nome da categoria pai que não teve valor próprio no período (a API manda só o `paiId`). */
async function lerCategorias() {
  try {
    const categorias = await listarCategorias(parceiroQuery())
    nomesDasCategorias.value = new Map(categorias.map((c) => [c.id, c.nome]))
  } catch {
    /* Sem os nomes, a pai aparece como "Outra categoria". */
  }
}

onMounted(() => {
  void carregar()
  void lerCategorias()
})

function escolherAtalho(valor: Atalho | null) {
  if (!valor) return
  atalho.value = valor
  periodo.value = periodoDoAtalho(valor)
  void carregar()
}

/** A gaveta do "Outro período" já traz o DRE lido. */
function outroPeriodo(escolhido: PeriodoDoDre, lido: Dre) {
  pedido++
  atalho.value = null
  periodo.value = escolhido
  dre.value = lido
  erro.value = ''
  carregando.value = false
}

/* ----------------------------------------------------------------------------- a tabela */

const secoes = computed<SecaoDoDre[]>(() =>
  dre.value ? montarSecoes(dre.value, nomesDasCategorias.value) : [],
)
const meses = computed(() => dre.value?.meses ?? [])
const mesParcial = computed(() => dre.value?.mesParcial ?? null)

const abertas = ref(new Set<IdDaSecao>())
const comCategorias = computed(() => secoes.value.filter((s) => s.itens.length))
const todasAbertas = computed(
  () => comCategorias.value.length > 0 && comCategorias.value.every((s) => abertas.value.has(s.id)),
)

function alternar(id: IdDaSecao) {
  const novas = new Set(abertas.value)
  if (novas.has(id)) novas.delete(id)
  else novas.add(id)
  abertas.value = novas
}

function alternarTodas() {
  abertas.value = todasAbertas.value ? new Set() : new Set(comCategorias.value.map((s) => s.id))
}

function totalDaSecao(secao: SecaoDoDre, mes: string | null) {
  const d = dre.value
  if (!d) return 0
  return mes ? (d.totaisPorMes[mes]?.[secao.campo] ?? 0) : d.totais[secao.campo]
}

function rotuloDoItem(item: ItemDoDre) {
  if (item.nome) return item.nome
  if (ehChaveSintetica(item.chave)) return t(`financeiro.dre.linhas.${item.chave}`)
  return t('financeiro.dre.outraCategoria')
}

/** "out/26": a coluna do mês, curta. */
function mesCurto(mes: string) {
  const partes = new Intl.DateTimeFormat(cadastro.intl(), {
    month: 'short',
    year: '2-digit',
  }).formatToParts(dataDoDia(`${mes}-01`))
  const nome = partes.find((p) => p.type === 'month')?.value.replace('.', '') ?? mes
  const ano = partes.find((p) => p.type === 'year')?.value ?? ''
  return `${nome}/${ano}`
}

/* ----------------------------------------------------------------------------- o destaque */

const resultado = computed(() => dre.value?.totais.resultadoCentavos ?? 0)
const semMovimento = computed(
  () =>
    Boolean(dre.value) &&
    !dre.value!.linhas.some((l) => l.totalCentavos !== 0 || Object.values(l.porMes).some(Boolean)),
)
const tituloDoPeriodo = computed(() =>
  periodo.value.de === periodo.value.ate
    ? t('financeiro.dre.resultadoDoMes', { mes: rotulos.mes(periodo.value.de) })
    : t('financeiro.dre.resultadoDoPeriodo', {
        de: rotulos.mes(periodo.value.de),
        ate: rotulos.mes(periodo.value.ate),
      }),
)

defineExpose({ abrirAjuda: () => (ajudaAberta.value = true) })
</script>

<template>
  <div class="dre">
    <!-- O período fica fora da caixa, em cima. -->
    <div class="dre__filtros" role="search">
      <SelectButton
        :model-value="atalho"
        :options="opcoesDeAtalho"
        option-label="rotulo"
        option-value="valor"
        :aria-label="t('financeiro.dre.periodoRotulo')"
        data-atalho-do-periodo
        @update:model-value="escolherAtalho"
      />
      <Button
        type="button"
        :severity="atalho ? 'secondary' : undefined"
        :outlined="Boolean(atalho)"
        icon="ph ph-calendar-dots"
        :label="
          atalho
            ? t('financeiro.dre.atalhos.outro')
            : t('financeiro.dre.periodo.deAte', {
                de: rotulos.mes(periodo.de),
                ate: rotulos.mes(periodo.ate),
              })
        "
        data-outro-periodo
        @click="escolhendoPeriodo = true"
      />
    </div>

    <section v-if="!dre && carregando" class="ui-folha ui-cartao" aria-busy="true" data-carregando>
      <Skeleton width="16rem" height="1.2rem" />
      <Skeleton width="100%" height="14rem" />
    </section>

    <section v-else-if="!dre && erro" class="ui-folha ui-cartao dre__falha">
      <p class="eg__erro" role="alert" data-erro>
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
      <Button
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-arrow-clockwise"
        :label="t('financeiro.dre.tentarDeNovo')"
        @click="carregar"
      />
    </section>

    <section
      v-else-if="dre"
      class="ui-folha ui-cartao"
      :class="{ 'dre--lendo': carregando }"
      aria-labelledby="dre-titulo"
      data-dre
    >
      <header class="ui-cartao__cabeca">
        <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-scales" /></span>
        <span class="ui-cartao__titulos">
          <h2 id="dre-titulo" class="ui-cartao__titulo">{{ tituloDoPeriodo }}</h2>
          <p class="ui-cartao__descricao">{{ t('financeiro.dre.descricao') }}</p>
        </span>
        <span v-if="comCategorias.length" class="ui-cartao__acoes">
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            :icon="
              todasAbertas ? 'ph ph-arrows-in-line-vertical' : 'ph ph-arrows-out-line-vertical'
            "
            :label="
              todasAbertas
                ? t('financeiro.dre.fecharCategorias')
                : t('financeiro.dre.abrirCategorias')
            "
            data-abrir-todas
            @click="alternarTodas"
          />
        </span>
      </header>

      <div class="dre__destaque" data-resultado>
        <span class="dre__destaque-rotulo">{{ t('financeiro.dre.secoes.RESULTADO') }}</span>
        <strong
          class="ui-num dre__destaque-valor"
          :class="{
            'dre__valor--positivo': resultado > 0,
            'dre__valor--negativo': resultado < 0,
          }"
          >{{ reais(resultado) }}</strong
        >
        <span v-if="semMovimento" class="ui-selo ui-selo--contorno" data-selo-do-resultado>{{
          t('financeiro.dre.semMovimentoSelo')
        }}</span>
        <span v-else-if="resultado > 0" class="ui-selo ui-selo--ok" data-selo-do-resultado>{{
          t('financeiro.dre.lucro')
        }}</span>
        <span v-else-if="resultado < 0" class="ui-selo ui-selo--risco" data-selo-do-resultado>{{
          t('financeiro.dre.prejuizo')
        }}</span>
      </div>
      <p v-if="semMovimento" class="dre__nota" data-sem-movimento>
        <i class="ph ph-info" aria-hidden="true" />
        <span>{{ t('financeiro.dre.semMovimento') }}</span>
      </p>
      <p v-if="mesParcial" class="dre__nota" data-aviso-parcial>
        <i class="ph ph-hourglass-medium" aria-hidden="true" />
        <span>{{ t('financeiro.dre.parcialAviso', { mes: rotulos.mes(mesParcial) }) }}</span>
      </p>

      <div class="dre__rolagem" tabindex="0" :aria-label="t('financeiro.dre.tabela')">
        <table class="dre__tabela ui-num" data-tabela>
          <thead>
            <tr>
              <th scope="col" class="dre__coluna-linha">{{ t('financeiro.dre.colunaLinha') }}</th>
              <th
                v-for="mes in meses"
                :key="mes"
                scope="col"
                :class="{ 'dre__coluna--parcial': mes === mesParcial }"
                :data-mes="mes"
              >
                <span class="dre__mes">{{ mesCurto(mes) }}</span>
                <span v-if="mes === mesParcial" class="dre__parcial" data-parcial>{{
                  t('financeiro.dre.parcial')
                }}</span>
              </th>
              <th scope="col" class="dre__coluna-total">{{ t('financeiro.dre.colunaTotal') }}</th>
            </tr>
          </thead>

          <tbody
            v-for="secao in secoes"
            :key="secao.id"
            :class="[`dre__secao--${secao.tipo}`, { 'dre__secao--fora': secao.id === 'FORA' }]"
            :data-secao="secao.id"
          >
            <tr
              class="dre__linha-da-secao"
              :class="{ 'dre__linha-da-secao--resultado': secao.id === 'RESULTADO' }"
            >
              <th scope="row" class="dre__coluna-linha">
                <button
                  v-if="secao.itens.length"
                  type="button"
                  class="dre__abrir"
                  :aria-expanded="abertas.has(secao.id)"
                  data-abrir-secao
                  @click="alternar(secao.id)"
                >
                  <i
                    class="ph"
                    :class="abertas.has(secao.id) ? 'ph-caret-down' : 'ph-caret-right'"
                    aria-hidden="true"
                  />
                  <span v-if="secao.sinal" class="dre__sinal" aria-hidden="true">{{
                    secao.sinal === '-' ? '(−)' : '='
                  }}</span>
                  <span>{{ t(`financeiro.dre.secoes.${secao.id}`) }}</span>
                </button>
                <span v-else class="dre__rotulo">
                  <span v-if="secao.sinal" class="dre__sinal" aria-hidden="true">{{
                    secao.sinal === '-' ? '(−)' : '='
                  }}</span>
                  <span>{{ t(`financeiro.dre.secoes.${secao.id}`) }}</span>
                </span>
              </th>
              <td
                v-for="mes in meses"
                :key="mes"
                :class="{
                  'dre__coluna--parcial': mes === mesParcial,
                  'dre__valor--negativo': secao.id === 'RESULTADO' && totalDaSecao(secao, mes) < 0,
                }"
              >
                {{ reais(totalDaSecao(secao, mes)) }}
              </td>
              <td
                class="dre__coluna-total"
                :class="{
                  'dre__valor--negativo': secao.id === 'RESULTADO' && totalDaSecao(secao, null) < 0,
                }"
              >
                {{ reais(totalDaSecao(secao, null)) }}
              </td>
            </tr>

            <template v-if="abertas.has(secao.id)">
              <tr
                v-for="{ item, nivel } in emSequencia(secao.itens)"
                :key="item.id"
                class="dre__linha-da-categoria"
                :class="{ 'dre__linha-da-categoria--filha': nivel === 1 }"
                :data-linha="item.chave ?? item.nome ?? item.id"
              >
                <th scope="row" class="dre__coluna-linha">{{ rotuloDoItem(item) }}</th>
                <td
                  v-for="mes in meses"
                  :key="mes"
                  :class="{ 'dre__coluna--parcial': mes === mesParcial }"
                >
                  {{ reais(item.porMes[mes] ?? 0) }}
                </td>
                <td class="dre__coluna-total">{{ reais(item.totalCentavos) }}</td>
              </tr>
            </template>
            <tr v-if="secao.id === 'FORA'" class="dre__dica-do-fora">
              <td :colspan="meses.length + 2">{{ t('financeiro.dre.foraDica') }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <PeriodoDoDreGaveta
      v-model:visible="escolhendoPeriodo"
      :periodo="periodo"
      @escolhido="outroPeriodo"
    />

    <CadastroGaveta
      v-model:visible="ajudaAberta"
      :titulo="t('financeiro.dre.ajuda.titulo')"
      icone="ph ph-question"
      largura="34rem"
    >
      <div class="eg dre__ajuda" data-ajuda>
        <section>
          <h3>{{ t('financeiro.dre.ajuda.oQueEntra.titulo') }}</h3>
          <ul>
            <li>{{ t('financeiro.dre.ajuda.oQueEntra.receita') }}</li>
            <li>{{ t('financeiro.dre.ajuda.oQueEntra.cartao') }}</li>
            <li>{{ t('financeiro.dre.ajuda.oQueEntra.aPagar') }}</li>
            <li>{{ t('financeiro.dre.ajuda.oQueEntra.repasse') }}</li>
            <li>{{ t('financeiro.dre.ajuda.oQueEntra.juros') }}</li>
          </ul>
        </section>
        <section data-ajuda-custo>
          <h3>{{ t('financeiro.dre.ajuda.custo.titulo') }}</h3>
          <p>{{ t('financeiro.dre.ajuda.custo.texto') }}</p>
        </section>
        <section data-ajuda-iss>
          <h3>{{ t('financeiro.dre.ajuda.iss.titulo') }}</h3>
          <p>{{ t('financeiro.dre.ajuda.iss.presumidoEReal') }}</p>
          <p>{{ t('financeiro.dre.ajuda.iss.meiESimples') }}</p>
        </section>
        <section>
          <h3>{{ t('financeiro.dre.ajuda.fora.titulo') }}</h3>
          <p>{{ t('financeiro.dre.ajuda.fora.texto') }}</p>
        </section>
        <section>
          <h3>{{ t('financeiro.dre.ajuda.parcial.titulo') }}</h3>
          <p>{{ t('financeiro.dre.ajuda.parcial.texto') }}</p>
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
/*
 * A caixa é um véu sobre o fundo da página: a coluna presa precisa do mesmo tom, opaco, para o que
 * rola não aparecer por baixo. O mês parcial e as linhas de "=" ganham mais uma camada de véu.
 */
.dre {
  --dre-veu: linear-gradient(var(--app-veu), var(--app-veu));
  --dre-fundo:
    linear-gradient(var(--app-painel, var(--app-veu)), var(--app-painel, var(--app-veu))),
    var(--app-fundo, var(--superficie));

  display: grid;
  gap: 1rem;
}

.dre__filtros {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem 1rem;
}

.dre__falha {
  justify-items: start;
  gap: 0.75rem;
}

.dre--lendo .dre__tabela,
.dre--lendo .dre__destaque {
  opacity: 0.55;
  transition: opacity 0.2s;
}

/* O resultado do período: a coisa em destaque, numa linha. */
.dre__destaque {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  padding: 0.75rem 0.5rem 0.25rem;
}

.dre__destaque-rotulo {
  color: var(--tinta-2);
  font-size: 0.875rem;
  font-weight: 600;
}

.dre__destaque-valor {
  color: var(--tinta);
  font-size: 1.25rem;
  font-weight: 700;
}

.dre__nota {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  padding: 0.4rem 0.5rem 0;
  color: var(--tinta-2);
  font-size: 0.875rem;
  line-height: 1.5;
}

.dre__nota i {
  margin-top: 0.2rem;
}

.dre__rolagem {
  margin-top: 0.75rem;
  overflow-x: auto;
  border-top: 1px solid var(--linha-suave);
}

.dre__tabela {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 0.875rem;
}

.dre__tabela th,
.dre__tabela td {
  padding: 0.55rem 0.9rem;
  border-bottom: 1px solid var(--linha-suave);
  text-align: right;
  white-space: nowrap;
}

.dre__tabela thead th {
  color: var(--tinta-2);
  font-size: 0.8125rem;
  font-weight: 600;
  vertical-align: bottom;
}

/* A primeira coluna fica presa ao rolar (24 meses não cabem). */
.dre__tabela .dre__coluna-linha {
  position: sticky;
  left: 0;
  z-index: 1;
  min-width: 15rem;
  padding-left: 0.5rem;
  background: var(--dre-fundo);
  text-align: left;
}

.dre__tabela .dre__coluna-total {
  padding-right: 0.5rem;
  font-weight: 600;
}

.dre__mes {
  display: block;
}

.dre__parcial {
  display: block;
  color: var(--atencao-tinta);
  font-size: 0.75rem;
  font-weight: 600;
}

.dre__tabela .dre__coluna--parcial {
  background-image: var(--dre-veu);
}

.dre__linha-da-secao th,
.dre__linha-da-secao td {
  color: var(--tinta);
  font-weight: 600;
}

.dre__secao--conta .dre__linha-da-secao td {
  background-image: var(--dre-veu);
}

.dre__tabela .dre__secao--conta .dre__linha-da-secao .dre__coluna-linha {
  background: var(--dre-veu), var(--dre-fundo);
}

.dre__tabela .dre__secao--conta .dre__linha-da-secao .dre__coluna--parcial {
  background-image: var(--dre-veu), var(--dre-veu);
}

.dre__linha-da-secao--resultado th,
.dre__linha-da-secao--resultado td {
  font-size: 0.9375rem;
  font-weight: 700;
}

.dre__abrir,
.dre__rotulo {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.dre__rotulo {
  padding-left: 1.4rem;
  cursor: default;
}

.dre__abrir:focus-visible {
  border-radius: 0.35rem;
  outline: 2px solid var(--p-primary-color);
  outline-offset: 2px;
}

.dre__sinal {
  color: var(--tinta-2);
  font-weight: 500;
}

.dre__linha-da-categoria th,
.dre__linha-da-categoria td {
  color: var(--tinta-2);
  font-weight: 400;
}

.dre__linha-da-categoria .dre__coluna-linha {
  padding-left: 2rem;
}

.dre__linha-da-categoria--filha .dre__coluna-linha {
  padding-left: 3.25rem;
}

/* Fora do resultado: à parte, em cinza (não muda o resultado). */
.dre__secao--fora .dre__linha-da-secao th {
  padding-top: 1.5rem;
}

.dre__secao--fora .dre__linha-da-secao td {
  padding-top: 1.5rem;
}

.dre__secao--fora th,
.dre__secao--fora td,
.dre__secao--fora .dre__linha-da-secao th,
.dre__secao--fora .dre__linha-da-secao td {
  color: var(--tinta-3);
}

.dre__dica-do-fora td {
  padding-left: 0.5rem;
  border-bottom: 0;
  color: var(--tinta-3);
  font-size: 0.8125rem;
  text-align: left;
  white-space: normal;
}

.dre__valor--positivo {
  color: var(--ok-tinta);
}

.dre__tabela .dre__valor--negativo,
.dre__destaque .dre__valor--negativo {
  color: var(--risco-tinta);
}

.dre__ajuda {
  gap: 1.25rem;
}

.dre__ajuda h3 {
  margin: 0 0 0.35rem;
  color: var(--tinta);
  font-size: 0.9375rem;
  font-weight: 650;
}

.dre__ajuda p,
.dre__ajuda li {
  margin: 0 0 0.35rem;
  color: var(--tinta-2);
  font-size: 0.875rem;
  line-height: 1.55;
}

.dre__ajuda ul {
  margin: 0;
  padding-left: 1.1rem;
  list-style: disc;
}
</style>
