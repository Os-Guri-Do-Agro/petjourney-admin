<script setup lang="ts">
/**
 * As intercorrências da cirurgia e os contatos com o responsável (PJ-T5R6YP). A intercorrência não
 * se edita; a grave trava a alta e a liberação até um contato "intercorrência grave" registrado
 * depois dela (o aviso fixo mora no alto da ficha). Cada conversa com o responsável é uma linha.
 */
import Button from 'primevue/button'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { type Cirurgia, type Intercorrencia } from '@/service/parceiro/cirurgia-service'

import { horaDoIso, registroAberto } from './ficha-cirurgica'
import IntercorrenciaGaveta from './IntercorrenciaGaveta.vue'

const props = defineProps<{
  atendimentoId: string
  ficha: Cirurgia
  podeEscrever: boolean
  somenteLeitura: boolean
}>()
const emit = defineEmits<{ gravou: [ficha: Cirurgia]; registrarContato: [] }>()

const { t } = useI18n()

const podeRegistrar = computed(
  () => props.podeEscrever && !props.somenteLeitura && registroAberto(props.ficha),
)
const podeContatar = computed(() => props.podeEscrever && !props.somenteLeitura)

const gaveta = ref(false)

/** A mais nova em cima. */
const intercorrencias = computed(() => [...props.ficha.intercorrencias].reverse())
const contatos = computed(() => [...props.ficha.contatos].reverse())

function quandoDe(i: Intercorrencia) {
  return [
    horaDoIso(i.em),
    t(`cirurgia.fase.${i.fase}`),
    i.registradaPorNome ?? t('cirurgia.alguem'),
  ]
    .filter(Boolean)
    .join(' · ')
}
</script>

<template>
  <div class="ic">
    <section class="ui-folha ui-cartao" aria-labelledby="ic-titulo">
      <header class="ui-cartao__cabeca">
        <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-warning-diamond" /></span>
        <span class="ui-cartao__titulos">
          <h2 id="ic-titulo" class="ui-cartao__titulo">
            {{ t('cirurgia.intercorrencia.titulo') }}
          </h2>
          <p class="ui-cartao__descricao">{{ t('cirurgia.intercorrencia.descricao') }}</p>
        </span>
        <span v-if="podeRegistrar" class="ui-cartao__acoes">
          <Button
            type="button"
            size="small"
            icon="ph ph-plus"
            :label="t('cirurgia.intercorrencia.registrar')"
            @click="gaveta = true"
          />
        </span>
      </header>
      <ul v-if="intercorrencias.length" class="ui-lista">
        <li v-for="i in intercorrencias" :key="i.id">
          <div class="ui-linha ic__linha">
            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo">
                {{ t(`cirurgia.intercorrencia.tipo.${i.tipo}`) }}
                <span class="ic__gravidade" :class="`ic__gravidade--${i.gravidade.toLowerCase()}`">
                  {{ t(`cirurgia.intercorrencia.gravidade.${i.gravidade}`) }}
                </span>
              </strong>
              <span class="ui-linha__meta ui-num">{{ quandoDe(i) }}</span>
              <span class="ic__texto">
                <small>{{ t('cirurgia.intercorrencia.conduta') }}</small>
                {{ i.conduta }}
              </span>
              <span v-if="i.desfecho" class="ic__texto">
                <small>{{ t('cirurgia.intercorrencia.desfecho') }}</small>
                {{ i.desfecho }}
              </span>
            </span>
          </div>
        </li>
      </ul>
      <p v-else class="ic__vazio">{{ t('cirurgia.intercorrencia.vazio') }}</p>
    </section>

    <section class="ui-folha ui-cartao" aria-labelledby="ic-contatos">
      <header class="ui-cartao__cabeca">
        <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-chat-circle-text" /></span>
        <span class="ui-cartao__titulos">
          <h2 id="ic-contatos" class="ui-cartao__titulo">{{ t('cirurgia.contato.titulo') }}</h2>
          <p class="ui-cartao__descricao">{{ t('cirurgia.contato.descricao') }}</p>
        </span>
        <span v-if="podeContatar" class="ui-cartao__acoes">
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-plus"
            :label="t('cirurgia.contato.registrar')"
            @click="emit('registrarContato')"
          />
        </span>
      </header>
      <ul v-if="contatos.length" class="ui-lista">
        <li v-for="c in contatos" :key="c.id">
          <div class="ui-linha ic__linha">
            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo">{{
                t(`cirurgia.contato.motivo.${c.motivo}`)
              }}</strong>
              <span class="ui-linha__meta ui-num">
                {{
                  [
                    horaDoIso(c.em),
                    t(`cirurgia.contato.canal.${c.canal}`),
                    c.nome ?? t('cirurgia.alguem'),
                  ]
                    .filter(Boolean)
                    .join(' · ')
                }}
              </span>
              <span v-if="c.nota" class="ic__texto">{{ c.nota }}</span>
            </span>
          </div>
        </li>
      </ul>
      <p v-else class="ic__vazio">{{ t('cirurgia.contato.vazio') }}</p>
    </section>

    <IntercorrenciaGaveta
      v-model:visible="gaveta"
      :atendimento-id="atendimentoId"
      @gravou="emit('gravou', $event)"
    />
  </div>
</template>

<style scoped>
.ic {
  display: grid;
  gap: 16px;
}

.ic__linha {
  min-height: 0;
  padding-block: 12px;
}

.ic__gravidade {
  display: inline-flex;
  align-items: center;
  margin-inline-start: 8px;
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--superficie-3);
  color: var(--tinta-2);
  font-size: 12px;
  font-weight: 600;
  vertical-align: 1px;
}

.ic__gravidade--moderada {
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
}

.ic__gravidade--grave {
  background: var(--risco-fundo);
  color: var(--risco-tinta);
}

.ic__texto {
  display: block;
  color: var(--tinta);
  font-size: 13.5px;
  line-height: 1.5;
}

.ic__texto small {
  display: block;
  color: var(--tinta-2);
  font-size: 12px;
}

.ic__vazio {
  margin: 0;
  padding: 14px 24px 18px;
  color: var(--tinta-2);
  font-size: 13.5px;
}
</style>
