<script setup lang="ts">
/**
 * Cancelar o plano (PJ-7I6JYD; guia `plano-cronico.md`, "Plano"): o motivo (decisão clínica,
 * transferido, outro) e a nota de 10 a 300. O plano cancelado sai dos lembretes e não muda mais.
 */
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import Textarea from 'primevue/textarea'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  cancelarPlano,
  LIMITES_DO_PLANO,
  MOTIVOS_DO_CANCELAMENTO,
  type MotivoDoCancelamento,
  type PlanoDeAcompanhamento,
} from '@/service/parceiro/planos-service'

const props = defineProps<{ plano: PlanoDeAcompanhamento }>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ feito: [plano: PlanoDeAcompanhamento]; conflito: [mensagem: string] }>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const L = LIMITES_DO_PLANO

const motivo = ref<MotivoDoCancelamento | null>(null)
const nota = ref('')
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')

watch(aberta, (agora) => {
  if (!agora) return
  motivo.value = null
  nota.value = ''
  tentou.value = false
  erro.value = ''
})

const opcoes = computed(() =>
  MOTIVOS_DO_CANCELAMENTO.map((valor) => ({ valor, rotulo: t(`planoCronico.motivo.${valor}`) })),
)

const notaValida = computed(() => {
  const tamanho = [...nota.value.trim()].length
  return tamanho >= L.notaDoFimMin && tamanho <= L.nota
})

async function salvar() {
  tentou.value = true
  erro.value = ''
  if (!motivo.value || !notaValida.value) return

  salvando.value = true
  try {
    const plano = await cancelarPlano(
      props.plano.id,
      { versao: props.plano.versao, motivo: motivo.value, nota: nota.value.trim() },
      parceiroQuery(),
    )
    aberta.value = false
    emit('feito', plano)
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cadastro.erros.salvar'))
    if (lido.codigo === 'PLANO_ALTERADO' || lido.codigo === 'PLANO_ENCERRADO') {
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
    :titulo="t('planoCronico.cancelar.titulo')"
    icone="ph ph-x-circle"
    largura="30rem"
  >
    <form id="cancelar-plano" class="eg" novalidate @submit.prevent="salvar">
      <p class="eg__dica">{{ t('planoCronico.cancelar.texto') }}</p>

      <section class="eg__secao">
        <span id="cancelar-motivo" class="eg__rotulo">{{ t('planoCronico.cancelar.motivo') }}</span>
        <SelectButton
          v-model="motivo"
          :options="opcoes"
          option-label="rotulo"
          option-value="valor"
          aria-labelledby="cancelar-motivo"
          :invalid="tentou && !motivo"
          :disabled="salvando"
        />
        <small v-if="tentou && !motivo" class="eg__invalido">
          {{ t('planoCronico.cancelar.motivoObrigatorio') }}
        </small>
      </section>

      <section class="eg__secao">
        <label class="eg__rotulo" for="cancelar-nota">{{ t('planoCronico.cancelar.nota') }}</label>
        <Textarea
          id="cancelar-nota"
          v-model="nota"
          rows="3"
          auto-resize
          :maxlength="L.nota"
          :invalid="tentou && !notaValida"
          :disabled="salvando"
        />
        <small v-if="tentou && !notaValida" class="eg__invalido">
          {{ t('planoCronico.cancelar.notaInvalida', { min: L.notaDoFimMin, max: L.nota }) }}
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
        :label="t('planoCronico.cancelar.voltar')"
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="cancelar-plano"
        severity="danger"
        icon="ph ph-x-circle"
        :label="t('planoCronico.cancelar.confirmar')"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>
