<script setup lang="ts">
/**
 * Financeiro › Relatórios (`/clinica/financeiro/relatorios`): por enquanto o DRE mês a mês
 * (PJ-FYDX01), que responde "a clínica deu lucro?". "Como ler" (no alto) abre a ajuda do DRE: o que
 * entra em cada mês, o custo em dobro e o ISS. Ler é `financeiro.ler`.
 */
import Button from 'primevue/button'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

import DreDoFinanceiro from '@/components/financeiro/DreDoFinanceiro.vue'
import UiPagina from '@/components/ui/UiPagina.vue'

const { t } = useI18n()

const dre = ref<InstanceType<typeof DreDoFinanceiro> | null>(null)
</script>

<template>
  <UiPagina class="tela-relatorios-do-financeiro" :resumo="t('financeiro.relatorios.resumo')">
    <template #acoes>
      <Button
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-question"
        :label="t('financeiro.dre.comoLer')"
        data-como-ler
        @click="dre?.abrirAjuda()"
      />
    </template>

    <DreDoFinanceiro ref="dre" />
  </UiPagina>
</template>
