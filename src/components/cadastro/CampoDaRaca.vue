<script setup lang="ts">
/**
 * O campo "Raça" com sugestões ao digitar (pedido de 20/12/2026, cadastro do paciente). O campo
 * continua livre: escolher da lista só completa a grafia, e o que não está nela vale como foi
 * digitado. As sugestões seguem a espécie escolhida ao lado (`racas.ts`).
 */
import AutoComplete, { type AutoCompleteCompleteEvent } from 'primevue/autocomplete'
import { ref } from 'vue'

import { sugerirRacas } from '@/components/cadastro/racas'
import type { Especie } from '@/service/parceiro/pacientes-service'

const props = defineProps<{
  inputId: string
  especie: Especie | null | undefined
  disabled?: boolean
}>()

const raca = defineModel<string | null | undefined>({ required: true })

const sugestoes = ref<string[]>([])

function buscar(evento: AutoCompleteCompleteEvent) {
  sugestoes.value = sugerirRacas(evento.query, props.especie)
}
</script>

<template>
  <AutoComplete
    v-model="raca"
    :input-id="inputId"
    :suggestions="sugestoes"
    :disabled="disabled"
    :delay="120"
    :pt="{ pcInputText: { root: { maxlength: 60, autocomplete: 'off' } } }"
    fluid
    @complete="buscar"
  />
</template>
