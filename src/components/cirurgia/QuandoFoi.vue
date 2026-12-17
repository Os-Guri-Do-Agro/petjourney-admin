<script setup lang="ts">
/**
 * "Quando foi": agora ou mais cedo (a hora, hoje). A API recusa mais de 1 minuto no futuro; com
 * `opcional`, também "ainda não" (o início e o fim da anestesia, que se gravam uma vez só).
 */
import DatePicker from 'primevue/datepicker'
import SelectButton from 'primevue/selectbutton'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { instanteDaHora, noFuturo, type ModoDoQuando } from './ficha-cirurgica'

const props = defineProps<{
  id: string
  rotulo: string
  opcional?: boolean
  disabled?: boolean
  tentou?: boolean
  /** O erro da API para este horário (`CIRURGIA_HORARIO_INVALIDO`). */
  erro?: string
}>()
const modo = defineModel<ModoDoQuando>('modo', { default: 'AGORA' })
const hora = defineModel<Date | null>('hora', { default: null })

const { t } = useI18n()

const opcoes = computed(() => [
  ...(props.opcional ? [{ valor: 'AINDA_NAO', rotulo: t('cirurgia.quando.aindaNao') }] : []),
  { valor: 'AGORA', rotulo: t('cirurgia.quando.agora') },
  { valor: 'MAIS_CEDO', rotulo: t('cirurgia.quando.maisCedo') },
])

const futuro = computed(
  () => modo.value === 'MAIS_CEDO' && hora.value !== null && noFuturo(instanteDaHora(hora.value)),
)
const semHora = computed(() => modo.value === 'MAIS_CEDO' && hora.value === null)
</script>

<template>
  <section class="eg__secao">
    <span :id="`${id}-rotulo`" class="eg__rotulo">{{ rotulo }}</span>
    <div class="qf">
      <SelectButton
        v-model="modo"
        :options="opcoes"
        option-label="rotulo"
        option-value="valor"
        :allow-empty="false"
        :aria-labelledby="`${id}-rotulo`"
        :disabled="disabled"
      />
      <DatePicker
        v-if="modo === 'MAIS_CEDO'"
        v-model="hora"
        :input-id="`${id}-hora`"
        time-only
        hour-format="24"
        class="qf__hora"
        :aria-label="t('cirurgia.quando.hora', { rotulo })"
        :invalid="futuro || (tentou && semHora) || Boolean(erro)"
        :disabled="disabled"
      />
    </div>
    <small v-if="futuro" class="eg__invalido">{{ t('cirurgia.quando.noFuturo') }}</small>
    <small v-else-if="tentou && semHora" class="eg__invalido">{{
      t('cirurgia.quando.semHora')
    }}</small>
    <small v-else-if="erro" class="eg__invalido">{{ erro }}</small>
  </section>
</template>

<style scoped>
.qf {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.qf__hora {
  width: 7rem;
}
</style>
