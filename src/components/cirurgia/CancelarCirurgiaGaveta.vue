<script setup lang="ts">
/**
 * Cancelar a cirurgia (guia "Rotas"): só no pré-operatório, com o motivo (10 a 300) e a versão que
 * a tela leu. Depois de iniciar, não se cancela. Cancelada, a ficha fica como estava, só leitura.
 */
import Button from 'primevue/button'
import Textarea from 'primevue/textarea'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  cancelarCirurgia,
  MOTIVO_DO_CANCELAMENTO_MAX,
  MOTIVO_DO_CANCELAMENTO_MIN,
  type Cirurgia,
} from '@/service/parceiro/cirurgia-service'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'

import { tamanho } from './ficha-cirurgica'

const props = defineProps<{
  atendimentoId: string
  ficha: Cirurgia
  tratarAlterada: (err: unknown) => Promise<boolean>
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ gravou: [ficha: Cirurgia] }>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const chaveador = criarChaveadorDeIdempotencia()

const motivo = ref('')
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')

watch(aberta, (agora) => {
  if (!agora) return
  motivo.value = ''
  tentou.value = false
  erro.value = ''
  chaveador.concluir()
})

const curto = computed(() => tamanho(motivo.value) < MOTIVO_DO_CANCELAMENTO_MIN)

async function cancelar() {
  tentou.value = true
  erro.value = ''
  if (curto.value) return
  salvando.value = true
  const corpo = { versao: props.ficha.versao, motivo: motivo.value.trim() }
  try {
    const nova = await cancelarCirurgia(
      props.atendimentoId,
      corpo,
      chaveador.para(corpo),
      parceiroQuery(),
    )
    chaveador.concluir()
    aberta.value = false
    emit('gravou', nova)
  } catch (err) {
    if (await props.tratarAlterada(err)) {
      erro.value = t('cirurgia.gaveta.alterada')
      return
    }
    erro.value = lerErroDoCadastro(err, t('cirurgia.cancelamento.erro')).mensagem
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('cirurgia.cancelamento.titulo')"
    icone="ph ph-prohibit"
    largura="30rem"
  >
    <form id="cirurgia-cancelar" class="eg" novalidate @submit.prevent="cancelar">
      <p class="eg__aviso">
        <i class="ph ph-warning" aria-hidden="true" />
        <span>{{ t('cirurgia.cancelamento.aviso') }}</span>
      </p>
      <section class="eg__secao">
        <label class="eg__rotulo" for="cc-motivo">{{ t('cirurgia.cancelamento.motivo') }}</label>
        <Textarea
          id="cc-motivo"
          v-model="motivo"
          rows="3"
          auto-resize
          :maxlength="MOTIVO_DO_CANCELAMENTO_MAX"
          :invalid="tentou && curto"
          :disabled="salvando"
        />
        <small :class="tentou && curto ? 'eg__invalido' : 'eg__dica'">
          {{
            t('cirurgia.cancelamento.dica', {
              min: MOTIVO_DO_CANCELAMENTO_MIN,
              n: tamanho(motivo),
              max: MOTIVO_DO_CANCELAMENTO_MAX,
            })
          }}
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
        :label="t('cirurgia.cancelamento.voltar')"
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="cirurgia-cancelar"
        severity="danger"
        icon="ph ph-prohibit"
        :label="t('cirurgia.cancelamento.confirmar')"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>
