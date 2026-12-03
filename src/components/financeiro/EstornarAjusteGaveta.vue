<script setup lang="ts">
/**
 * Estornar no extrato o que foi feito em Caixa e banco: o ajuste (PJ-Y3MAIU) ou a transferência
 * (PJ-C6OJS3, `POST /transferencias/:id/estornar` pelo id de qualquer perna: as duas voltam). O
 * lançamento inverso entra no livro e o saldo volta. Pede o motivo (10 a 300 letras).
 * `LANCAMENTO_JA_ESTORNADO`: alguém já desfez.
 */
import Button from 'primevue/button'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoFinanceiro, useDinheiro } from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  estornarAjuste,
  estornarTransferencia,
  MOTIVO_DO_ESTORNO_DO_AJUSTE_MAX,
  MOTIVO_DO_ESTORNO_DO_AJUSTE_MIN,
  transferenciaDaTesouraria,
  type LinhaDoExtrato,
} from '@/service/parceiro/financeiro-tesouraria-service'

const props = defineProps<{ lancamento: LinhaDoExtrato | null; nomeDaConta: string }>()
const emit = defineEmits<{ estornado: [] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const motivo = ref('')
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')

watch(
  aberta,
  (agora) => {
    if (!agora) return
    motivo.value = ''
    tentou.value = false
    erro.value = ''
  },
  { immediate: true },
)

const ehTransferencia = computed(() =>
  Boolean(props.lancamento && transferenciaDaTesouraria(props.lancamento)),
)

const curto = computed(() => motivo.value.trim().length < MOTIVO_DO_ESTORNO_DO_AJUSTE_MIN)

async function confirmar() {
  tentou.value = true
  const linha = props.lancamento
  if (!linha || curto.value || salvando.value) return
  salvando.value = true
  erro.value = ''
  try {
    if (ehTransferencia.value) {
      await estornarTransferencia(linha.id, motivo.value.trim(), parceiroQuery())
    } else {
      await estornarAjuste(linha.id, motivo.value.trim(), parceiroQuery())
    }
    toast.add({
      severity: 'success',
      summary: ehTransferencia.value
        ? t('financeiro.transferencia.estornada')
        : t('financeiro.extrato.estornadoAviso'),
      life: 3000,
    })
    emit('estornado')
    aberta.value = false
  } catch (err) {
    erro.value = lerErroDoFinanceiro(
      err,
      ehTransferencia.value
        ? t('financeiro.transferencia.erroAoEstornar')
        : t('financeiro.extrato.erroAoEstornar'),
    ).mensagem
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="
      ehTransferencia
        ? t('financeiro.transferencia.estornarTitulo')
        : t('financeiro.extrato.estornarTitulo')
    "
    icone="ph ph-arrow-counter-clockwise"
    largura="30rem"
  >
    <form id="estornar-ajuste" class="eg" novalidate @submit.prevent="confirmar">
      <p v-if="lancamento" class="eg__dica">
        {{
          t(
            ehTransferencia
              ? 'financeiro.transferencia.estornarDica'
              : 'financeiro.extrato.estornarDica',
            {
              valor: reais(
                ehTransferencia ? Math.abs(lancamento.valorCentavos) : lancamento.valorCentavos,
              ),
              conta: nomeDaConta,
              dia: rotulos.dia(lancamento.dia),
            },
          )
        }}
      </p>
      <div class="eg__secao">
        <label class="eg__rotulo" for="eaj-motivo">{{ t('financeiro.aPagar.conta.motivo') }}</label>
        <Textarea
          id="eaj-motivo"
          v-model="motivo"
          rows="3"
          auto-resize
          :maxlength="MOTIVO_DO_ESTORNO_DO_AJUSTE_MAX"
          :invalid="tentou && curto"
          :disabled="salvando"
        />
        <small v-if="tentou && curto" class="eg__invalido">{{
          t('financeiro.aPagar.pagar.motivoCurto')
        }}</small>
      </div>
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
        form="estornar-ajuste"
        severity="danger"
        icon="ph ph-arrow-counter-clockwise"
        :label="t('financeiro.aPagar.pagar.confirmarEstorno')"
        :loading="salvando"
        data-confirmar-estorno-ajuste
      />
    </template>
  </CadastroGaveta>
</template>
