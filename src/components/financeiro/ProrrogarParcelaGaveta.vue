<script setup lang="ts">
/**
 * Prorrogar a parcela do crediário (PJ-QSSABI, `POST /financeiro/a-receber/:id/prorrogar`, só
 * `financeiro.gerir`): o novo vencimento se escolhe no calendário, de hoje em diante.
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import {
  dataDoDia,
  diaDaApi,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { prorrogarParcela, type ParcelaAReceber } from '@/service/parceiro/financeiro-service'

const props = defineProps<{ parcela: ParcelaAReceber | null; hoje: string }>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ prorrogada: [parcela: ParcelaAReceber] }>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const data = ref<Date | null>(null)
const salvando = ref(false)
const erro = ref('')

const hojeData = computed(() => dataDoDia(props.hoje))

watch(
  aberta,
  (agora) => {
    if (!agora || !props.parcela) return
    data.value = dataDoDia(props.parcela.vencimento)
    erro.value = ''
  },
  { immediate: true },
)

const mudou = computed(
  () => Boolean(data.value) && diaDaApi(data.value!) !== props.parcela?.vencimento,
)

async function prorrogar() {
  if (!props.parcela || !data.value || salvando.value) return
  salvando.value = true
  erro.value = ''

  try {
    const nova = await prorrogarParcela(props.parcela.id, diaDaApi(data.value), parceiroQuery())
    emit('prorrogada', nova)
    aberta.value = false
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.aReceber.erroAoProrrogar')).mensagem
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.aReceber.prorrogarTitulo')"
    icone="ph ph-calendar-plus"
  >
    <div v-if="parcela" class="eg">
      <div class="pp__parcela" data-parcela>
        <span class="ui-linha__texto">
          <strong class="ui-linha__titulo">{{
            parcela.clienteNome ?? t('financeiro.contasDoCliente.clienteRemovido')
          }}</strong>
          <span class="ui-linha__meta">
            {{ t('financeiro.fechar.parcelaDe', { n: parcela.numero, total: parcela.deTotal }) }}
            ·
            {{ t('financeiro.aReceber.venceEm', { dia: rotulos.dia(parcela.vencimento) }) }}
          </span>
        </span>
        <strong class="ui-num">{{ reais(parcela.restanteCentavos) }}</strong>
      </div>

      <div class="eg__secao">
        <span id="pp-data" class="eg__rotulo">{{ t('financeiro.aReceber.novoVencimento') }}</span>
        <DatePicker
          v-model="data"
          inline
          :min-date="hojeData"
          aria-labelledby="pp-data"
          :disabled="salvando"
          class="pp__calendario"
        />
        <p v-if="data" class="eg__dica" data-novo-vencimento>
          {{ t('financeiro.aReceber.passaAVencer', { dia: rotulos.dia(diaDaApi(data)) }) }}
        </p>
      </div>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
    </div>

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
        type="button"
        icon="ph ph-calendar-check"
        :label="t('financeiro.aReceber.prorrogar')"
        :disabled="!mudou"
        :loading="salvando"
        @click="prorrogar"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.pp__parcela {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.75rem;
  padding: 0.85rem 1rem;
  border-radius: 0.85rem;
  background: var(--superficie-2);
}

.pp__calendario {
  width: 100%;
}

.pp__calendario :deep(.p-datepicker-panel) {
  width: 100%;
}
</style>
