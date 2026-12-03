<script setup lang="ts">
/**
 * Financeiro › Relatórios (`/clinica/financeiro/relatorios`), um relatório por vez, escolhido no
 * alto (`?ver=`):
 *
 * - Resultado (padrão): o DRE mês a mês (PJ-FYDX01), "a clínica deu lucro?";
 * - Fluxo de caixa (`?ver=fluxo`): realizado, previsto e saldo projetado (PJ-WYK9CU), "vai faltar
 *   dinheiro?";
 * - Atraso (`?ver=atraso`): o a receber e o a pagar em faixas de atraso (PJ-SKSSL9), "quanto está
 *   atrasado?";
 * - Sem cobrar (`?ver=sem-cobrar`): os atendimentos e as reservas sem conta fechada, os itens
 *   tirados da conta e as falhas da integração (PJ-XD55WI), "o que a clínica esqueceu de cobrar?".
 *
 * "Como ler" (no alto) abre a ajuda do relatório à vista. "Arquivos para o contador" (também no alto)
 * abre a gaveta dos CSV: o livro de caixa, as contas a pagar e o DRE (PJ-7TTKDY). Ler é
 * `financeiro.ler`.
 */
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import ArquivosDoContadorGaveta from '@/components/financeiro/ArquivosDoContadorGaveta.vue'
import AtrasoDoFinanceiro from '@/components/financeiro/AtrasoDoFinanceiro.vue'
import DreDoFinanceiro from '@/components/financeiro/DreDoFinanceiro.vue'
import FluxoDeCaixa from '@/components/financeiro/FluxoDeCaixa.vue'
import SemCobrarDoFinanceiro from '@/components/financeiro/SemCobrarDoFinanceiro.vue'
import UiPagina from '@/components/ui/UiPagina.vue'

type Relatorio = 'resultado' | 'fluxo' | 'atraso' | 'sem-cobrar'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

function relatorioDoLink(): Relatorio {
  const ver = route.query.ver
  return ver === 'fluxo' || ver === 'atraso' || ver === 'sem-cobrar' ? ver : 'resultado'
}

const relatorio = ref<Relatorio>(relatorioDoLink())

const opcoes = computed(() => [
  {
    valor: 'resultado',
    rotulo: t('financeiro.relatorios.vistas.resultado'),
    icone: 'ph ph-scales',
  },
  { valor: 'fluxo', rotulo: t('financeiro.relatorios.vistas.fluxo'), icone: 'ph ph-chart-line-up' },
  {
    valor: 'atraso',
    rotulo: t('financeiro.relatorios.vistas.atraso'),
    icone: 'ph ph-clock-countdown',
  },
  {
    valor: 'sem-cobrar',
    rotulo: t('financeiro.relatorios.vistas.semCobrar'),
    icone: 'ph ph-hand-coins',
  },
])

watch(relatorio, (agora) => {
  const query: Record<string, string> = { ...(route.query as Record<string, string>) }
  if (agora === 'resultado') delete query.ver
  else query.ver = agora
  void router.replace({ query })
})

watch(
  () => route.query.ver,
  () => {
    relatorio.value = relatorioDoLink()
  },
)

const resumo = computed(() => {
  if (relatorio.value === 'fluxo') return t('financeiro.relatorios.resumoDoFluxo')
  if (relatorio.value === 'atraso') return t('financeiro.relatorios.resumoDoAtraso')
  if (relatorio.value === 'sem-cobrar') return t('financeiro.relatorios.resumoDoSemCobrar')
  return t('financeiro.relatorios.resumo')
})

const dre = ref<InstanceType<typeof DreDoFinanceiro> | null>(null)
const fluxo = ref<InstanceType<typeof FluxoDeCaixa> | null>(null)
const atraso = ref<InstanceType<typeof AtrasoDoFinanceiro> | null>(null)
const semCobrar = ref<InstanceType<typeof SemCobrarDoFinanceiro> | null>(null)

const arquivosAbertos = ref(false)

function comoLer() {
  if (relatorio.value === 'fluxo') fluxo.value?.abrirAjuda()
  else if (relatorio.value === 'atraso') atraso.value?.abrirAjuda()
  else if (relatorio.value === 'sem-cobrar') semCobrar.value?.abrirAjuda()
  else dre.value?.abrirAjuda()
}
</script>

<template>
  <UiPagina class="tela-relatorios-do-financeiro" :resumo="resumo">
    <template #acoes>
      <Button
        type="button"
        icon="ph ph-file-csv"
        :label="t('financeiro.arquivos.botao')"
        data-arquivos-do-contador
        @click="arquivosAbertos = true"
      />
      <Button
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-question"
        :label="t('financeiro.dre.comoLer')"
        data-como-ler
        @click="comoLer"
      />
    </template>

    <div class="rdf">
      <SelectButton
        v-model="relatorio"
        :options="opcoes"
        option-label="rotulo"
        option-value="valor"
        :allow-empty="false"
        :aria-label="t('financeiro.relatorios.vistas.rotulo')"
        class="rdf__relatorio"
        data-relatorio
      >
        <template #option="{ option }">
          <i :class="option.icone" aria-hidden="true" />
          <span>{{ option.rotulo }}</span>
        </template>
      </SelectButton>

      <FluxoDeCaixa v-if="relatorio === 'fluxo'" ref="fluxo" />
      <AtrasoDoFinanceiro v-else-if="relatorio === 'atraso'" ref="atraso" />
      <SemCobrarDoFinanceiro v-else-if="relatorio === 'sem-cobrar'" ref="semCobrar" />
      <DreDoFinanceiro v-else ref="dre" />
    </div>

    <ArquivosDoContadorGaveta v-model:visible="arquivosAbertos" />
  </UiPagina>
</template>

<style scoped>
.rdf {
  display: grid;
  gap: 1rem;
}

.rdf__relatorio {
  justify-self: start;
}

.rdf__relatorio :deep(.p-togglebutton-content) {
  gap: 0.45rem;
}
</style>
