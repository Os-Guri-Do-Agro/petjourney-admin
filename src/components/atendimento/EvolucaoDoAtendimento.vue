<script setup lang="ts">
/**
 * A nota de evolução do atendimento (PJ-XE1763; guia `modelos-de-prontuario.md`, 3.6): texto livre
 * até 4000 caracteres, muito usado no retorno. Grava no autosave de sempre como a seção `EVOLUCAO`
 * (`dados.texto`), mas não vem no `GET` do atendimento: a tela lê em `GET .../modelos`
 * (`evolucao.texto`). Os modelos de evolução aplicados entram no fim da caixa (o slot).
 *
 * Enquanto essa leitura não chega, a caixa é um esqueleto do mesmo tamanho (21/12/2026): a caixa
 * travada e vazia parecia uma evolução em branco, e o texto só "aparecia" segundos depois.
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import Textarea from 'primevue/textarea'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

/** O teto da nota (o `EvolucaoDadosDto` e o texto anexado pelo modelo usam o mesmo). */
const LIMITE = 4000

const props = defineProps<{
  texto: string
  somenteLeitura: boolean
  /**
   * O texto do servidor ainda não chegou (ou a leitura falhou): a caixa não aceita digitação, senão
   * a leitura que chega por último apagaria o que a pessoa escreveu.
   */
  semLeitura: boolean
  /** A leitura falhou: o aviso com "Tentar de novo". */
  erroDaLeitura: boolean
}>()
const emit = defineEmits<{ 'update:texto': [texto: string]; tentar: [] }>()

const { t, n } = useI18n()

const tamanho = computed(() => [...props.texto].length)
/** O contador aparece só perto do teto, para não pesar a caixa. */
const perto = computed(() => tamanho.value >= LIMITE * 0.9)
</script>

<template>
  <section class="ui-folha ui-cartao sa" aria-labelledby="sa-evolucao">
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-trend-up" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="sa-evolucao" class="ui-cartao__titulo">{{ t('atendimento.secao.EVOLUCAO') }}</h2>
        <p class="ui-cartao__descricao">{{ t('modelosNoAtendimento.evolucao.descricao') }}</p>
      </span>
      <span v-if="$slots.acoes" class="ui-cartao__acoes"><slot name="acoes" /></span>
    </header>

    <div class="sa__form">
      <section class="sa__grupo" aria-labelledby="sa-evolucao-nota">
        <div class="sa__sobre">
          <h3 id="sa-evolucao-nota" class="sa__titulo">
            {{ t('modelosNoAtendimento.evolucao.nota') }}
          </h3>
          <p class="sa__descricao">{{ t('modelosNoAtendimento.evolucao.notaDica') }}</p>
        </div>
        <div class="sa__campos">
          <div class="eg__secao">
            <label class="eg__rotulo" for="ev-texto">
              {{ t('modelosNoAtendimento.evolucao.rotulo') }}
              <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
            </label>
            <div
              v-if="semLeitura && !erroDaLeitura"
              class="ev__lendo"
              :class="{ 'ev__lendo--curta': somenteLeitura }"
              aria-busy="true"
              data-evolucao-lendo
            >
              <Skeleton height="100%" border-radius="inherit" />
              <span class="sr-only">{{ t('modelosNoAtendimento.evolucao.lendo') }}</span>
            </div>
            <Textarea
              v-else
              id="ev-texto"
              :model-value="texto"
              :rows="somenteLeitura ? 3 : 6"
              auto-resize
              :maxlength="LIMITE"
              :readonly="somenteLeitura"
              :disabled="semLeitura"
              data-evolucao
              @update:model-value="emit('update:texto', $event ?? '')"
            />
            <small v-if="semLeitura && erroDaLeitura" class="eg__invalido ev__erro" role="alert">
              {{ t('modelosNoAtendimento.evolucao.naoLeu') }}
              <Button
                type="button"
                size="small"
                text
                :label="t('common.tryAgain')"
                data-tentar-evolucao
                @click="emit('tentar')"
              />
            </small>
            <small v-else-if="perto && !somenteLeitura" class="eg__dica">{{
              t('modelosNoAtendimento.evolucao.contador', {
                usados: n(tamanho),
                limite: n(LIMITE),
              })
            }}</small>
          </div>
        </div>
      </section>

      <!-- Os blocos dos modelos de evolução aplicados. -->
      <slot />
    </div>
  </section>
</template>

<style scoped>
/* O esqueleto no lugar da caixa, com a altura e o canto dela: nada pula quando o texto chega. */
.ev__lendo {
  height: 10rem;
  border-radius: var(--p-textarea-border-radius, 12px);
  overflow: hidden;
}

.ev__lendo--curta {
  height: 5.5rem;
}

.ev__erro {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem;
}
</style>
