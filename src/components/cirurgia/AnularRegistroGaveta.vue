<script setup lang="ts" generic="R">
/**
 * Anular um fármaco ou um ponto da monitoração (guia "Anestesia, fármacos e monitoração"): nada se
 * apaga; o registro fica na ficha, riscado, com o motivo (10 a 300). Quem chama passa a rota.
 */
import Button from 'primevue/button'
import Textarea from 'primevue/textarea'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { MOTIVO_DA_ANULACAO_MAX, MOTIVO_DA_ANULACAO_MIN } from '@/service/parceiro/cirurgia-service'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'

import { tamanho } from './ficha-cirurgica'

const props = defineProps<{
  titulo: string
  /** O que se anula, numa linha ("Cetamina, 10:07"). */
  descricao: string
  anular: (motivo: string, chave: string) => Promise<R>
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ anulou: [resultado: R] }>()

const { t } = useI18n()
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

const curto = computed(() => tamanho(motivo.value) < MOTIVO_DA_ANULACAO_MIN)

async function confirmar() {
  tentou.value = true
  erro.value = ''
  if (curto.value) return
  salvando.value = true
  const texto = motivo.value.trim()
  try {
    const resultado = await props.anular(texto, chaveador.para({ motivo: texto }))
    chaveador.concluir()
    aberta.value = false
    emit('anulou', resultado)
  } catch (err) {
    erro.value = lerErroDoCadastro(err, t('cirurgia.anular.erro')).mensagem
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta v-model:visible="aberta" :titulo="titulo" icone="ph ph-prohibit" largura="30rem">
    <form id="cirurgia-anular" class="eg" novalidate @submit.prevent="confirmar">
      <p class="eg__aviso">
        <i class="ph ph-info" aria-hidden="true" />
        <span>{{ t('cirurgia.anular.aviso', { registro: descricao }) }}</span>
      </p>
      <section class="eg__secao">
        <label class="eg__rotulo" for="an-motivo">{{ t('cirurgia.anular.motivo') }}</label>
        <Textarea
          id="an-motivo"
          v-model="motivo"
          rows="3"
          auto-resize
          :maxlength="MOTIVO_DA_ANULACAO_MAX"
          :invalid="tentou && curto"
          :disabled="salvando"
        />
        <small :class="tentou && curto ? 'eg__invalido' : 'eg__dica'">
          {{
            t('cirurgia.anular.dica', {
              min: MOTIVO_DA_ANULACAO_MIN,
              n: tamanho(motivo),
              max: MOTIVO_DA_ANULACAO_MAX,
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
        :label="t('cirurgia.cancelar')"
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="cirurgia-anular"
        severity="danger"
        icon="ph ph-prohibit"
        :label="t('cirurgia.anular.confirmar')"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>
