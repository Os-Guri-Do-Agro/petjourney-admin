<script setup lang="ts">
/**
 * As versões da lista que a aba aberta junta (20/12/2026): "Da clínica | Meus" nos kits, nos modelos
 * de prontuário e nos de plano; "Documentos | Cópias do prontuário" em Documentos. Eram abas
 * separadas, e a faixa de Prontuários chegou a dez. A regra do portal: aba é a orelha de pasta na
 * faixa; dentro da tela, o que muda a lista é a pílula.
 *
 * Cada versão é uma rota (os endereços de antes continuam abrindo), então trocar é ir para a outra,
 * no lugar desta no histórico, como um filtro. Só aparece com duas ou mais versões que a conta abre:
 * quem só tem os próprios kits não tem o que escolher. O selo de cada versão (termos esperando aceite,
 * pedidos de cópia) vai na pílula, como ia na aba.
 */
import SelectButton from 'primevue/selectbutton'
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { useEspacos } from '@/navegacao/espacos'

const { aqui } = useEspacos()
const route = useRoute()
const router = useRouter()

const aba = computed(() => aqui.value.aba)
const variantes = computed(() => aba.value?.variantes ?? [])

/* A versão aberta: a de caminho mais longo que casa (nenhuma é prefixo da outra hoje, mas fica certo). */
const atual = computed(
  () =>
    variantes.value
      .filter((variante) => route.path === variante.to || route.path.startsWith(`${variante.to}/`))
      .sort((uma, outra) => outra.to.length - uma.to.length)[0]?.to ?? null,
)

function trocar(destino: string | null) {
  if (!destino || destino === atual.value) return
  void router.replace(destino)
}
</script>

<template>
  <SelectButton
    v-if="variantes.length > 1"
    class="variantes"
    :model-value="atual"
    :options="variantes"
    option-label="rotulo"
    option-value="to"
    :allow-empty="false"
    :aria-label="aba?.rotulo"
    data-variantes
    @update:model-value="trocar"
  >
    <template #option="{ option }">
      <span>{{ option.rotulo }}</span>
      <span
        v-if="option.selo"
        class="variantes__selo"
        :class="`variantes__selo--${option.tom ?? 'neutro'}`"
        :title="option.tituloDoSelo"
      >
        {{ option.selo }}
      </span>
    </template>
  </SelectButton>
</template>

<style scoped>
.variantes {
  flex: none;
}

/* O selo da aba, em miniatura: o mesmo pastel e a mesma tinta de cada tom. */
.variantes__selo {
  display: inline-grid;
  min-width: 20px;
  height: 18px;
  margin-inline-start: 6px;
  padding: 0 5px;
  place-items: center;
  border-radius: 999px;
  font-family: var(--font-dados);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  font-weight: 650;
}

.variantes__selo--neutro {
  background: var(--neutro-fundo);
  color: var(--neutro-tinta);
}

.variantes__selo--atencao {
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
}

.variantes__selo--risco {
  background: var(--risco-fundo);
  color: var(--risco-tinta);
}
</style>
