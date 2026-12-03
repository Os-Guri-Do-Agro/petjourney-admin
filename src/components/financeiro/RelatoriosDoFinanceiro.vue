<script setup lang="ts">
/**
 * Financeiro › Relatórios (`/clinica/financeiro/relatorios`), um relatório por vez, escolhido no
 * alto (`?ver=`):
 *
 * - Resultado (padrão): o DRE mês a mês (PJ-FYDX01), "a clínica deu lucro?";
 * - Fluxo de caixa (`?ver=fluxo`): realizado, previsto e saldo projetado (PJ-WYK9CU), "vai faltar
 *   dinheiro?".
 *
 * "Como ler" (no alto) abre a ajuda do relatório à vista. Ler é `financeiro.ler`.
 */
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import DreDoFinanceiro from '@/components/financeiro/DreDoFinanceiro.vue'
import FluxoDeCaixa from '@/components/financeiro/FluxoDeCaixa.vue'
import UiPagina from '@/components/ui/UiPagina.vue'

type Relatorio = 'resultado' | 'fluxo'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

function relatorioDoLink(): Relatorio {
  return route.query.ver === 'fluxo' ? 'fluxo' : 'resultado'
}

const relatorio = ref<Relatorio>(relatorioDoLink())

const opcoes = computed(() => [
  {
    valor: 'resultado',
    rotulo: t('financeiro.relatorios.vistas.resultado'),
    icone: 'ph ph-scales',
  },
  { valor: 'fluxo', rotulo: t('financeiro.relatorios.vistas.fluxo'), icone: 'ph ph-chart-line-up' },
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

const resumo = computed(() =>
  relatorio.value === 'fluxo'
    ? t('financeiro.relatorios.resumoDoFluxo')
    : t('financeiro.relatorios.resumo'),
)

const dre = ref<InstanceType<typeof DreDoFinanceiro> | null>(null)
const fluxo = ref<InstanceType<typeof FluxoDeCaixa> | null>(null)

function comoLer() {
  if (relatorio.value === 'fluxo') fluxo.value?.abrirAjuda()
  else dre.value?.abrirAjuda()
}
</script>

<template>
  <UiPagina class="tela-relatorios-do-financeiro" :resumo="resumo">
    <template #acoes>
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
      <DreDoFinanceiro v-else ref="dre" />
    </div>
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
