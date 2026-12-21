<script setup lang="ts">
/**
 * A confirmação antes de uma ação que pesa: sair da conta, remover, desligar um módulo, iniciar ou
 * terminar a cirurgia.
 *
 * Desde 20/12/2026 no molde dos diálogos pequenos da casa (`FaltaPreencherDialogo`,
 * `AtendimentoFinalizadoDialogo`): o disco pastel com o ícone do tipo de ação, o título e a frase no
 * cabeçalho, o corpo só para quem passa o slot (o desligar do módulo conta o que muda) e, no pé,
 * "Cancelar" contornado ao lado do botão da ação. A cor vem do tom da severidade (`confirmacao.ts`):
 * nada do verde padrão do PrimeVue, que a ficha cirúrgica pedia com `success`.
 *
 * O foco abre no "Cancelar": Enter por engano não confirma o que não volta. Fechar pelo X ou pelo
 * Esc é cancelar.
 */
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import { computed, useId, useSlots } from 'vue'
import { useI18n } from 'vue-i18n'

import { aparenciaDaConfirmacao, type SeveridadeDaConfirmacao } from './confirmacao'

const visible = defineModel<boolean>('visible', { default: false })

const props = withDefaults(
  defineProps<{
    title?: string
    message?: string
    confirmLabel?: string
    cancelLabel?: string
    severity?: SeveridadeDaConfirmacao
    /** O ícone do disco (classe Phosphor), quando o do tom não diz a ação. */
    icone?: string
  }>(),
  { title: '', message: '', confirmLabel: '', cancelLabel: '', severity: 'danger', icone: '' },
)

const emit = defineEmits<{
  confirm: []
  cancel: []
}>()

const { t } = useI18n()
const slots = useSlots()
const id = useId()

const aparencia = computed(() => aparenciaDaConfirmacao(props.severity, props.icone))
const temCorpo = computed(() => Boolean(slots.default))

function cancelar() {
  visible.value = false
  emit('cancel')
}

function confirmar() {
  visible.value = false
  emit('confirm')
}

/** O X e o Esc fecham pelo `update:visible`: valem como cancelar. */
function aoMudarVisibilidade(aberto: boolean) {
  if (!aberto && visible.value) cancelar()
}
</script>

<template>
  <Dialog
    :visible="visible"
    modal
    :draggable="false"
    class="confirm-dialog"
    :class="[`confirm-dialog--${aparencia.tom}`, { 'confirm-dialog--sem-corpo': !temCorpo }]"
    :style="{ width: 'min(28rem, calc(100vw - 2rem))' }"
    role="alertdialog"
    :aria-labelledby="`${id}-titulo`"
    :aria-describedby="props.message ? `${id}-texto` : undefined"
    @update:visible="aoMudarVisibilidade"
  >
    <template #header>
      <span class="confirm-dialog__cabeca">
        <span class="confirm-dialog__selo" aria-hidden="true"><i :class="aparencia.icone" /></span>
        <span class="confirm-dialog__titulos">
          <strong :id="`${id}-titulo`" class="confirm-dialog__titulo">
            {{ props.title || t('common.confirm') }}
          </strong>
          <span v-if="props.message" :id="`${id}-texto`" class="confirm-dialog__texto">
            {{ props.message }}
          </span>
        </span>
      </span>
    </template>

    <!-- Quem precisa de mais de um parágrafo (o desligar do módulo) passa o corpo no slot. -->
    <slot />

    <template #footer>
      <Button
        type="button"
        severity="secondary"
        outlined
        autofocus
        :label="props.cancelLabel || t('common.cancel')"
        @click="cancelar"
      />
      <Button
        type="button"
        :severity="aparencia.botao"
        :label="props.confirmLabel || t('common.confirm')"
        @click="confirmar"
      />
    </template>
  </Dialog>
</template>

<style scoped>
.confirm-dialog__cabeca {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  min-width: 0;
}

/* O tipo da ação no disco, em pastel: a janela continua da cor da folha. */
.confirm-dialog__selo {
  display: grid;
  flex: none;
  width: 44px;
  height: 44px;
  place-items: center;
  border-radius: 50%;
  background: var(--neutro-fundo);
  color: var(--neutro-tinta);
  font-size: 24px;
}

.confirm-dialog--perigo .confirm-dialog__selo {
  background: var(--risco-fundo);
  color: var(--risco-tinta);
}

.confirm-dialog--atencao .confirm-dialog__selo {
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
}

.confirm-dialog--positivo .confirm-dialog__selo {
  background: var(--ok-fundo);
  color: var(--ok-tinta);
}

.confirm-dialog__titulos {
  display: grid;
  min-width: 0;
  gap: 4px;
  padding-block-start: 2px;
}

.confirm-dialog__titulo {
  color: var(--tinta);
  font-size: 18px;
  font-weight: 700;
  line-height: 1.3;
}

.confirm-dialog__texto {
  color: var(--tinta-2);
  font-size: 14px;
  line-height: 1.5;
}
</style>

<!-- Sem scoped: o Dialog vai para o body, e a classe abaixo é só deste componente. -->
<style>
/* Sem slot, a frase já mora no cabeçalho: o corpo vazio só abriria um vão antes dos botões. */
.confirm-dialog--sem-corpo .p-dialog-content {
  display: none;
}
</style>
