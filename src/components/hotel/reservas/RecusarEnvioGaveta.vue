<script setup lang="ts">
/**
 * Recusar o comprovante que o responsável mandou (B1, 10/12/2026): o motivo (ilegível, documento
 * errado, vencido, outro) e uma mensagem, que o responsável lê no app junto com o motivo. No "Outro"
 * a mensagem é obrigatória. Recusado, o responsável pode mandar de novo; a reserva volta inteira.
 */
import Button from 'primevue/button'
import RadioButton from 'primevue/radiobutton'
import Textarea from 'primevue/textarea'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  MENSAGEM_DA_RECUSA_MAX,
  MOTIVOS_DA_RECUSA,
  recusarEnvio,
  type EnvioParaConferir,
  type MotivoDaRecusa,
} from '@/service/parceiro/hotel-envios-service'
import type { ItemDaAdmissao, ReservaDetalhe } from '@/service/parceiro/hotel-reservas-service'

import { levarAoPrimeiroErro } from './levar-ao-campo'
import { useRotulosDasReservas } from './useRotulosDasReservas'

const props = defineProps<{
  envio: EnvioParaConferir | null
  item: ItemDaAdmissao | null
  animal: string
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ recusado: [reserva: ReservaDetalhe, texto: string]; jaRespondido: [] }>()

const { t } = useI18n()
const rotulos = useRotulosDasReservas()
const { parceiroQuery } = useParceiroPortal()

const motivo = ref<MotivoDaRecusa | null>(null)
const mensagem = ref('')
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const formulario = ref<HTMLFormElement | null>(null)

watch(aberta, (agora) => {
  if (!agora) return
  motivo.value = null
  mensagem.value = ''
  tentou.value = false
  erro.value = ''
})

const titulo = computed(() =>
  props.item
    ? t('reservasDoHotel.envio.recusarTitulo', {
        exigencia: rotulos.exigencia(props.item.kind),
        animal: props.animal,
      })
    : '',
)

const faltaMotivo = computed(() => tentou.value && !motivo.value)
const faltaMensagem = computed(
  () => tentou.value && motivo.value === 'OUTRO' && !mensagem.value.trim(),
)

async function recusar() {
  tentou.value = true
  erro.value = ''
  if (!props.envio) return
  if (!motivo.value || (motivo.value === 'OUTRO' && !mensagem.value.trim())) {
    await levarAoPrimeiroErro(formulario.value)
    return
  }
  salvando.value = true
  try {
    const nova = await recusarEnvio(
      props.envio.id,
      {
        motivo: motivo.value,
        ...(mensagem.value.trim() ? { mensagem: mensagem.value.trim() } : {}),
      },
      parceiroQuery(),
    )
    aberta.value = false
    emit('recusado', nova, t('reservasDoHotel.envio.recusado'))
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cadastro.erros.salvar'))
    if (lido.codigo === 'ENVIO_JA_RESPONDIDO') {
      erro.value = t('reservasDoHotel.envio.jaRespondido')
      emit('jaRespondido')
    } else erro.value = lido.mensagem
    await nextTick()
    formulario.value?.querySelector('.eg__erro')?.scrollIntoView?.({ block: 'nearest' })
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta v-model:visible="aberta" :titulo="titulo" icone="ph ph-x-circle">
    <form id="recusar-envio" ref="formulario" class="eg" novalidate @submit.prevent="recusar">
      <p class="eg__dica">{{ t('reservasDoHotel.envio.recusarDica') }}</p>

      <section
        class="eg__secao"
        role="radiogroup"
        aria-labelledby="re-motivo"
        :data-campo-com-erro="faltaMotivo ? '' : undefined"
      >
        <span id="re-motivo" class="eg__rotulo">{{ t('reservasDoHotel.envio.motivoRotulo') }}</span>
        <div class="re__opcoes" :class="{ 're__opcoes--erro': faltaMotivo }">
          <label
            v-for="m in MOTIVOS_DA_RECUSA"
            :key="m"
            class="re__opcao"
            :class="{ 're__opcao--escolhida': motivo === m }"
            :for="`re-${m}`"
          >
            <RadioButton
              v-model="motivo"
              :input-id="`re-${m}`"
              name="motivo-da-recusa"
              :value="m"
              :disabled="salvando"
            />
            <span class="re__opcao-texto">
              <strong>{{ t(`reservasDoHotel.envio.motivo.${m}`) }}</strong>
              <span>{{ t(`reservasDoHotel.envio.motivoDica.${m}`) }}</span>
            </span>
          </label>
        </div>
        <small v-if="faltaMotivo" class="eg__invalido" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          {{ t('reservasDoHotel.envio.faltaMotivo') }}
        </small>
      </section>

      <section class="eg__secao" :data-campo-com-erro="faltaMensagem ? '' : undefined">
        <label class="eg__rotulo" for="re-mensagem">
          {{ t('reservasDoHotel.envio.mensagem') }}
          <span v-if="motivo !== 'OUTRO'" class="eg__opcional">{{ t('cadastro.opcional') }}</span>
        </label>
        <Textarea
          id="re-mensagem"
          v-model="mensagem"
          rows="3"
          auto-resize
          :maxlength="MENSAGEM_DA_RECUSA_MAX"
          :invalid="faltaMensagem"
          :disabled="salvando"
        />
        <small v-if="faltaMensagem" class="eg__invalido" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          {{ t('reservasDoHotel.envio.faltaMensagem') }}
        </small>
        <small v-else class="eg__dica">{{
          t('reservasDoHotel.envio.mensagemDica', {
            n: mensagem.length,
            max: MENSAGEM_DA_RECUSA_MAX,
          })
        }}</small>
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
        :label="t('cadastro.cancelar')"
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="recusar-envio"
        icon="ph ph-x"
        :label="t('reservasDoHotel.envio.recusarConfirmar')"
        :loading="salvando"
        data-confirmar-recusa
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.re__opcoes {
  display: grid;
  overflow: hidden;
  border: 1px solid var(--linha);
  border-radius: 14px;
}

.re__opcoes--erro {
  border-color: var(--risco-tinta);
}

.re__opcao {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 14px;
  cursor: pointer;
  transition: background-color 160ms ease-out;
}

.re__opcao + .re__opcao {
  border-top: 1px solid var(--linha-suave);
}

.re__opcao:hover {
  background: var(--superficie-2);
}

.re__opcao--escolhida {
  background: var(--superficie-2);
}

.re__opcao-texto {
  display: grid;
  gap: 2px;
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.4;
}

.re__opcao-texto strong {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
}

.eg__invalido i {
  margin-inline-end: 4px;
  vertical-align: -2px;
}

@media (prefers-reduced-motion: reduce) {
  .re__opcao {
    transition: none;
  }
}
</style>
