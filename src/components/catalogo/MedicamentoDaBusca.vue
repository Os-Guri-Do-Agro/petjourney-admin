<script setup lang="ts">
/**
 * Uma opção da busca do medicamento nas gavetas da receita, do ato e da internação: o nome, o
 * princípio e a apresentação e, quando o bulário não traz dose para a espécie do paciente (ou a
 * marca como contraindicada), uma linha que diz isso. A busca vai sem a espécie (pedido de 20/12):
 * o remédio sem dose para a espécie aparece, marcado, em vez de sumir.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { doseNaEspecie } from '@/service/parceiro/busca-de-medicamentos'
import type { EspecieDoCatalogo, Medicamento } from '@/service/parceiro/catalogos-service'

const props = defineProps<{ medicamento: Medicamento; especie: EspecieDoCatalogo | null }>()

const { t } = useI18n()

const detalhe = computed(() =>
  [props.medicamento.principioAtivo, props.medicamento.apresentacao].filter(Boolean).join(' · '),
)

const marca = computed(() => {
  const dose = doseNaEspecie(props.medicamento, props.especie)
  if (dose?.situacao === 'PROIBIDO') {
    return {
      tom: 'risco',
      icone: 'ph ph-prohibit',
      texto: t('clinico.bulario.api.aviso.ESPECIE_PROIBIDA'),
    }
  }
  if (dose?.situacao === 'SEM_DOSE') {
    return { tom: 'neutro', icone: 'ph ph-info', texto: t('catalogo.busca.semDose') }
  }
  return null
})
</script>

<template>
  <span class="mdb">
    <span class="mdb__nome">{{ medicamento.nome }}</span>
    <small v-if="detalhe" class="mdb__detalhe">{{ detalhe }}</small>
    <small v-if="marca" class="mdb__marca" :class="`mdb__marca--${marca.tom}`">
      <i :class="marca.icone" aria-hidden="true" />
      <span>{{ marca.texto }}</span>
    </small>
  </span>
</template>

<style scoped>
.mdb {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.mdb__detalhe,
.mdb__marca {
  color: var(--tinta-2);
  font-size: 12px;
  line-height: 1.4;
}

/* A marca da espécie: a urgência fica no ícone; o texto segue o tom do detalhe. */
.mdb__marca {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.mdb__marca i {
  font-size: 13px;
}

.mdb__marca--risco i {
  color: var(--risco-tinta);
}
</style>
