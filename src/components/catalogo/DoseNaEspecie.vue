<script setup lang="ts">
/**
 * Debaixo do medicamento escolhido, o que o bulário diz dele para a espécie do paciente: a faixa
 * usual da espécie ou, quando não há, que o bulário não traz a espécie (a referência é a faixa
 * geral) ou que ela é contraindicada. É o que a pessoa precisa saber antes de escolher a dose; a
 * conta continua no servidor.
 *
 * `pedeConfirmacao`: na receita e na internação, a API pede o "estou ciente" nos dois casos
 * (`FORA_DA_FAIXA` pelo aviso `SEM_DOSE_DA_ESPECIE`, e `ESPECIE_PROIBIDA`); a frase avisa antes.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import '@/components/parceiro/estabelecimento/gaveta.css'
import { INTL_LOCALE, type Locale } from '@/i18n/locales'
import { doseNaEspecie } from '@/service/parceiro/busca-de-medicamentos'
import type { EspecieDoCatalogo, Medicamento } from '@/service/parceiro/catalogos-service'

const props = defineProps<{
  medicamento: Medicamento
  especie: EspecieDoCatalogo | null
  pedeConfirmacao?: boolean
}>()

const { t, locale } = useI18n()

const num = (valor: number) =>
  new Intl.NumberFormat(INTL_LOCALE[locale.value as Locale], {
    maximumFractionDigits: 3,
  }).format(valor)

const dose = computed(() => doseNaEspecie(props.medicamento, props.especie))

const faixa = computed(() => {
  const d = dose.value
  if (d?.situacao !== 'COM_DOSE' || !(d.mgKgMax > 0)) return ''
  return t('clinico.bulario.api.dose.faixaEspecie', { min: num(d.mgKgMin), max: num(d.mgKgMax) })
})

const aviso = computed(() => {
  const d = dose.value
  const confirmacao = props.pedeConfirmacao ? ` ${t('catalogo.busca.pedeConfirmacao')}` : ''
  if (d?.situacao === 'PROIBIDO') {
    // A nota do bulário vem como frase; o ponto final é o da frase daqui.
    const nota = d.nota?.replace(/[\s.。]+$/u, '')
    const texto = nota ? t('catalogo.busca.proibidoNota', { nota }) : t('catalogo.busca.proibido')
    return { risco: true, icone: 'ph ph-prohibit', texto: `${texto}${confirmacao}` }
  }
  if (d?.situacao === 'SEM_DOSE') {
    const texto = d.geral
      ? t('catalogo.busca.semDoseComGeral', { min: num(d.geral.min), max: num(d.geral.max) })
      : t('catalogo.busca.semDoseSemGeral')
    return { risco: false, icone: 'ph ph-info', texto: `${texto}${confirmacao}` }
  }
  return null
})
</script>

<template>
  <p v-if="aviso" class="eg__aviso dne" :class="{ 'dne--risco': aviso.risco }">
    <i :class="aviso.icone" aria-hidden="true" />
    <span>{{ aviso.texto }}</span>
  </p>
  <small v-else-if="faixa" class="eg__dica">{{ faixa }}</small>
</template>

<style scoped>
.dne--risco i {
  color: var(--risco-tinta);
}
</style>
