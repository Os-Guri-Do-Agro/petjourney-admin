<script setup lang="ts">
/**
 * Informar o saldo inicial de um banco ou do cofre (PJ-Y3MAIU, o atalho da conta sem lançamento;
 * guia "Caixa e banco"): o saldo do dia em que a clínica começou a usar o sistema, lançado como
 * ajuste sem categoria (vai para "Saldo inicial", fora do DRE). A gaveta do caixa não recebe ajuste.
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import InputNumber from 'primevue/inputnumber'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { somarDias } from '@/components/financeiro/a-pagar'
import {
  centavosDeReais,
  dataDoDia,
  diaDaApi,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import type { ContaFinanceira } from '@/service/parceiro/financeiro-service'
import { DIAS_DO_EXTRATO_MAX, lancarAjuste } from '@/service/parceiro/financeiro-tesouraria-service'

const props = defineProps<{ conta: ContaFinanceira | null; hoje: string }>()
const emit = defineEmits<{ lancado: [] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const { intl } = useDinheiro()

const valor = ref<number | null>(null)
const dia = ref<Date>(dataDoDia(props.hoje))
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')

watch(
  aberta,
  (agora) => {
    if (!agora) return
    valor.value = null
    dia.value = dataDoDia(props.hoje)
    tentou.value = false
    erro.value = ''
  },
  { immediate: true },
)

const centavos = computed(() => centavosDeReais(valor.value) ?? 0)
const faltaValor = computed(() => tentou.value && centavos.value === 0)

async function confirmar() {
  tentou.value = true
  const conta = props.conta
  if (!conta || centavos.value === 0 || salvando.value) return
  salvando.value = true
  erro.value = ''
  try {
    await lancarAjuste(
      conta.id,
      {
        valorCentavos: centavos.value,
        dia: diaDaApi(dia.value),
        descricao: t('financeiro.saldoInicial.descricao'),
      },
      parceiroQuery(),
    )
    toast.add({ severity: 'success', summary: t('financeiro.saldoInicial.lancado'), life: 3000 })
    emit('lancado')
    aberta.value = false
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.saldoInicial.erro')).mensagem
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.saldoInicial.titulo', { conta: conta?.nome ?? '' })"
    icone="ph ph-flag"
    largura="30rem"
  >
    <form id="saldo-inicial" class="eg" novalidate @submit.prevent="confirmar">
      <p class="eg__dica">{{ t('financeiro.saldoInicial.dica') }}</p>
      <div class="eg__secao">
        <label class="eg__rotulo" for="sin-valor">{{ t('financeiro.saldoInicial.valor') }}</label>
        <InputNumber
          v-model="valor"
          input-id="sin-valor"
          mode="currency"
          currency="BRL"
          :locale="intl()"
          :invalid="faltaValor"
          :disabled="salvando"
        />
        <small v-if="faltaValor" class="eg__invalido">{{
          t('financeiro.saldoInicial.valorObrigatorio')
        }}</small>
        <p v-else class="eg__dica">{{ t('financeiro.saldoInicial.valorDica') }}</p>
      </div>
      <div class="eg__secao">
        <span id="sin-dia" class="eg__rotulo">{{ t('financeiro.saldoInicial.dia') }}</span>
        <DatePicker
          v-model="dia"
          inline
          :min-date="dataDoDia(somarDias(hoje, -DIAS_DO_EXTRATO_MAX))"
          :max-date="dataDoDia(hoje)"
          aria-labelledby="sin-dia"
          :disabled="salvando"
          class="sin__calendario"
        />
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
        form="saldo-inicial"
        icon="ph ph-check"
        :label="t('financeiro.saldoInicial.lancar')"
        :loading="salvando"
        data-lancar-saldo-inicial
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.sin__calendario {
  width: 100%;
}
</style>
