<script setup lang="ts">
/**
 * A cópia do prontuário e o pacote do titular não saem com resultado crítico sem o contato com o
 * responsável (PJ-9SZOMI; guia `exames-estruturados.md`, "Cópia do prontuário e pacote LGPD"): o
 * 409 `EXAME_CRITICO_SEM_CONTATO` traz quantos (`resultados`) e até 20 ids (`resultadoIds`, do mais
 * recente). Cada link abre o resultado, onde se registra o contato; registrado, "Gerar" volta a
 * funcionar.
 *
 * Sem os ids (a geração que falhou depois do 202, `geracaoErro: CRITICO_SEM_CONTATO`), o link leva
 * à fila de exames.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

const props = defineProps<{
  /** O que a pessoa tentava gerar. */
  quando: 'COPIA' | 'EXPORTACAO'
  resultados?: number | null
  resultadoIds?: readonly string[] | null
}>()

const { t } = useI18n()

const ids = computed(() => props.resultadoIds ?? [])
const total = computed(() => Math.max(props.resultados ?? 0, ids.value.length))

const frase = computed(() =>
  total.value
    ? t(`exames.criticos.${props.quando}`, { n: total.value }, total.value)
    : t(`exames.criticos.${props.quando}SemNumero`),
)
</script>

<template>
  <section class="cs" role="alert" data-criticos-sem-contato>
    <p class="cs__frase">
      <i class="ph ph-warning-octagon" aria-hidden="true" />
      <span>{{ frase }}</span>
    </p>
    <ul v-if="ids.length" class="cs__links">
      <li v-for="(id, indice) in ids" :key="id">
        <RouterLink :to="`/clinica/resultados/${id}`">
          {{
            ids.length === 1
              ? t('exames.criticos.abrir')
              : t('exames.criticos.abrirN', { n: indice + 1 })
          }}
        </RouterLink>
      </li>
    </ul>
    <RouterLink v-else :to="{ path: '/clinica/exames', query: { critico: 'SEM_CONTATO' } }">{{
      t('exames.criticos.abrirFila')
    }}</RouterLink>
    <small v-if="total > ids.length && ids.length" class="eg__dica">{{
      t('exames.criticos.maisRecentes', { n: ids.length })
    }}</small>
  </section>
</template>

<style scoped>
.cs {
  display: grid;
  gap: 8px;
  padding: 12px 14px;
  border-inline-start: 3px solid var(--risco-tinta);
  border-radius: 10px;
  background: color-mix(in oklab, var(--risco-fundo) 45%, transparent);
}

.cs a {
  color: var(--tinta);
  font-weight: 650;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.cs__frase {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.45;
}

.cs__frase i {
  flex: none;
  margin-top: 2px;
  color: var(--risco-tinta);
  font-size: 17px;
}

.cs__links {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 13.5px;
}
</style>
