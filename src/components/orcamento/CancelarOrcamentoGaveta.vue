<script setup lang="ts">
/**
 * Cancelar o orçamento (PJ-4DSDCA; guia `orcamento-aprovado.md`, rota `cancelar`). Depois do
 * primeiro envio, o motivo (10 a 300) é obrigatório; o rascunho que nunca saiu cancela sem ele.
 * Cancelar um aprovado tira os itens da conta aberta (quem faz é o financeiro).
 */
import Button from 'primevue/button'
import Textarea from 'primevue/textarea'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  cancelarOrcamento,
  cancelarPedeMotivo,
  LIMITES_DO_ORCAMENTO,
  lerErroDoOrcamento,
  type OrcamentoDetalhe,
} from '@/service/parceiro/orcamentos-service'

const props = defineProps<{ orcamento: OrcamentoDetalhe }>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ feito: [orcamento: OrcamentoDetalhe]; conflito: [mensagem: string] }>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const L = LIMITES_DO_ORCAMENTO

const motivo = ref('')
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')

watch(aberta, (agora) => {
  if (!agora) return
  motivo.value = ''
  tentou.value = false
  erro.value = ''
})

const pedeMotivo = computed(() => cancelarPedeMotivo(props.orcamento))
const aprovado = computed(
  () => props.orcamento.status === 'APROVADO' || props.orcamento.status === 'APROVADO_PARCIAL',
)

const motivoValido = computed(() => {
  const tamanho = [...motivo.value.trim()].length
  if (!pedeMotivo.value && tamanho === 0) return true
  return tamanho >= L.motivoMin && tamanho <= L.motivoMax
})

async function salvar() {
  tentou.value = true
  erro.value = ''
  if (!motivoValido.value) return

  salvando.value = true
  try {
    const cancelado = await cancelarOrcamento(
      props.orcamento.id,
      motivo.value.trim() || null,
      parceiroQuery(),
    )
    aberta.value = false
    emit('feito', cancelado)
  } catch (err) {
    const lido = lerErroDoOrcamento(err, t('orcamento.cancelar.erro'))
    if (lido.codigo === 'ORCAMENTO_STATUS_INVALIDO' || lido.codigo === 'ORCAMENTO_JA_RESPONDIDO') {
      aberta.value = false
      emit('conflito', lido.mensagem)
      return
    }
    erro.value = lido.mensagem
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('orcamento.cancelar.titulo')"
    icone="ph ph-x-circle"
    largura="30rem"
  >
    <form id="cancelar-orcamento" class="eg" novalidate @submit.prevent="salvar">
      <p class="eg__dica">
        {{ aprovado ? t('orcamento.cancelar.textoAprovado') : t('orcamento.cancelar.texto') }}
      </p>

      <section class="eg__secao">
        <label class="eg__rotulo" for="cancelar-orcamento-motivo">
          {{ t('orcamento.cancelar.motivo') }}
          <span v-if="!pedeMotivo" class="eg__opcional">{{ t('orcamento.gaveta.opcional') }}</span>
        </label>
        <Textarea
          id="cancelar-orcamento-motivo"
          v-model="motivo"
          rows="3"
          auto-resize
          :maxlength="L.motivoMax"
          :invalid="tentou && !motivoValido"
          :disabled="salvando"
        />
        <small v-if="tentou && !motivoValido" class="eg__invalido">
          {{ t('orcamento.cancelar.motivoInvalido', { min: L.motivoMin, max: L.motivoMax }) }}
        </small>
      </section>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
    </form>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('orcamento.cancelar.voltar')"
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="cancelar-orcamento"
        severity="danger"
        icon="ph ph-x-circle"
        :label="t('orcamento.cancelar.confirmar')"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>
