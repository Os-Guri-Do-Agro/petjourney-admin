<script setup lang="ts">
/**
 * O aviso fixo "Fechado até 30/11/2026" no alto das telas do Financeiro (PJ-8P3WFE; guia "Caixa e
 * banco": "Mostre um aviso fixo 'Fechado até 31/10' no topo do financeiro"). O `UiPagina` o monta
 * nas abas do destino Financeiro e na configuração, sem carregar o financeiro nas outras telas.
 *
 * Só aparece com algo fechado e para quem lê o financeiro, e leva até a aba "Fechamento". Na própria
 * aba ele não aparece: a caixa do estado já diz o mesmo.
 */
import Button from 'primevue/button'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'

import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { usePeriodoFechado } from '@/composables/usePeriodoFechado'

const { t } = useI18n()
const route = useRoute()
const rotulos = useRotulosDoFinanceiro()
const { fechadoAte } = usePeriodoFechado()

const naAbaDoFechamento = computed(
  () => route.path === '/clinica/financeiro/configuracao' && route.query.aba === 'fechamento',
)
</script>

<template>
  <p v-if="fechadoAte && !naAbaDoFechamento" class="apf" role="status" data-aviso-periodo-fechado>
    <i class="ph ph-lock-simple apf__icone" aria-hidden="true" />
    <span class="apf__texto">
      <strong class="ui-num">{{
        t('financeiro.fechamento.fechadoAteDia', { dia: rotulos.dia(fechadoAte) })
      }}</strong>
      <span>{{ t('financeiro.fechamento.aviso') }}</span>
    </span>
    <Button
      :as="RouterLink"
      :to="{ path: '/clinica/financeiro/configuracao', query: { aba: 'fechamento' } }"
      size="small"
      severity="secondary"
      outlined
      icon="ph ph-arrow-right"
      icon-pos="right"
      :label="t('financeiro.fechamento.verFechamento')"
      class="apf__ir"
      data-ver-fechamento
    />
  </p>
</template>

<style scoped>
.apf {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  margin: 0;
  color: var(--tinta);
  font-size: 0.875rem;
  line-height: 1.5;
}

.apf__icone {
  color: var(--tinta-2);
  font-size: 1.05rem;
}

.apf__texto {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.4rem;
}

.apf__texto span {
  color: var(--tinta-2);
}
</style>
