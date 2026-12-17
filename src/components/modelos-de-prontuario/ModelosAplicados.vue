<script setup lang="ts">
/**
 * Os blocos dos modelos aplicados numa parte do atendimento (PJ-IK2J56; guia 3.5 e 3.8). Cada
 * bloco é uma faixa dentro da caixa da parte, como os outros assuntos dela: à esquerda o nome do
 * modelo (o retrato de quando foi aplicado, nunca o modelo de agora), de onde veio e quem aplicou;
 * à direita as perguntas.
 *
 * Remover tira o bloco e as respostas; o texto que o modelo pôs no campo livre fica. Com resposta,
 * pede confirmação. Finalizado, anulado ou em leitura: o bloco só se lê, sem remover.
 */
import Button from 'primevue/button'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import ConfirmActionDialog from '@/components/common/ConfirmActionDialog.vue'
import type {
  ModeloAplicado,
  SecaoComModelo,
} from '@/service/parceiro/modelos-no-atendimento-service'

import { temResposta } from './useModelosNoAtendimento'
import { ICONE_DO_TIPO, useRotulosDoModelo } from './useRotulosDoModelo'

const props = defineProps<{
  secao: SecaoComModelo
  aplicacoes: ModeloAplicado[]
  somenteLeitura: boolean
  /** O bloco que está saindo (o botão gira). */
  removendo: string | null
}>()
const emit = defineEmits<{ remover: [aplicacao: ModeloAplicado] }>()

const { t } = useI18n()
const rotulos = useRotulosDoModelo()

function meta(aplicacao: ModeloAplicado) {
  return [
    t(`modelosNoAtendimento.bloco.escopo.${aplicacao.modeloEscopo}`),
    t('modelosNoAtendimento.bloco.aplicadoPor', {
      nome: aplicacao.aplicadoPor.nome,
      hora: aplicacao.aplicadoEm.slice(11, 16),
    }),
  ].join(' · ')
}

/* ------------------------------------------------------------------------------ remover */

const confirmando = ref<ModeloAplicado | null>(null)

function pedirRemover(aplicacao: ModeloAplicado) {
  if (temResposta(aplicacao)) confirmando.value = aplicacao
  else emit('remover', aplicacao)
}

function confirmar() {
  const aplicacao = confirmando.value
  confirmando.value = null
  if (aplicacao) emit('remover', aplicacao)
}

const textoDaConfirmacao = computed(() =>
  confirmando.value?.textoAnexado
    ? t(`modelosNoAtendimento.bloco.confirmarTexto.${props.secao}`)
    : t('modelosNoAtendimento.bloco.confirmarSemTexto'),
)
</script>

<template>
  <section
    v-for="aplicacao in aplicacoes"
    :key="aplicacao.id"
    class="sa__grupo mb"
    :aria-labelledby="`mb-${aplicacao.id}`"
    :data-bloco="aplicacao.id"
  >
    <div class="sa__sobre">
      <h3 :id="`mb-${aplicacao.id}`" class="sa__titulo mb__titulo">
        <i class="ph ph-note-pencil" aria-hidden="true" />
        {{ aplicacao.modeloNome }}
      </h3>
      <p class="sa__descricao">{{ meta(aplicacao) }}</p>
      <div v-if="!somenteLeitura" class="mb__acoes">
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-x"
          :label="t('modelosNoAtendimento.bloco.remover')"
          :aria-label="t('modelosNoAtendimento.bloco.removerDe', { nome: aplicacao.modeloNome })"
          :loading="removendo === aplicacao.id"
          :disabled="removendo !== null && removendo !== aplicacao.id"
          data-remover-bloco
          @click="pedirRemover(aplicacao)"
        />
      </div>
    </div>

    <div class="sa__campos">
      <ol v-if="aplicacao.campos.length" class="mb__perguntas">
        <li v-for="campo in aplicacao.campos" :key="campo.id">
          <i :class="ICONE_DO_TIPO[campo.tipo]" aria-hidden="true" />
          <span class="mb__pergunta">
            <span>{{ campo.rotulo }}</span>
            <small>{{ rotulos.regra(campo) }}</small>
          </span>
        </li>
      </ol>
      <p v-else class="sa__vazio">{{ t('modelosNoAtendimento.bloco.soTexto') }}</p>
    </div>
  </section>

  <ConfirmActionDialog
    :visible="confirmando !== null"
    :title="
      confirmando
        ? t('modelosNoAtendimento.bloco.confirmarTitulo', { nome: confirmando.modeloNome })
        : ''
    "
    :message="textoDaConfirmacao"
    :confirm-label="t('modelosNoAtendimento.bloco.remover')"
    :cancel-label="t('modelosNoAtendimento.bloco.manter')"
    severity="danger"
    @update:visible="(aberto: boolean) => !aberto && (confirmando = null)"
    @confirm="confirmar"
  />
</template>

<style scoped>
.mb__titulo {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.mb__titulo > i {
  flex: none;
  color: var(--tinta-2);
  font-size: 16px;
  transform: translateY(2px);
}

.mb__acoes {
  display: flex;
  margin-top: 6px;
}

.mb__perguntas {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.mb__perguntas li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 8px 0;
}

.mb__perguntas li + li {
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.mb__perguntas li > i {
  margin-top: 2px;
  color: var(--tinta-2);
  font-size: 17px;
}

.mb__pergunta {
  display: grid;
  gap: 2px;
  min-width: 0;
  color: var(--tinta);
  font-size: 14px;
}

.mb__pergunta small {
  color: var(--tinta-2);
  font-size: 12.5px;
}
</style>
