<script setup lang="ts">
/** LGPD › Consentimentos (PJ-KLSP99): o relatório do que os responsáveis aceitaram ou recusaram. */
import ConsentimentosDaClinica from '@/components/lgpd/ConsentimentosDaClinica.vue'
import { ROTA_DOS_CONSENTIMENTOS, useAbasDaLgpd } from '@/components/lgpd/useAbasDaLgpd'

const abas = useAbasDaLgpd()
</script>

<template>
  <ConsentimentosDaClinica :abas="abas" :aba-atual="ROTA_DOS_CONSENTIMENTOS" />
</template>
