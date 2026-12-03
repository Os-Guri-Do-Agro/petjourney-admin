<script setup lang="ts">
/**
 * Reabrir o período fechado (PJ-8P3WFE; guia "Caixa e banco", `POST /periodo-fechado/reabrir`):
 * volta o fechamento para um dia antes do atual, ou abre tudo (`fechadoAte: null`), sempre com o
 * motivo de 10 a 300 letras, que fica no histórico.
 *
 * - Abre em "Até um dia antes", no último dia do mês anterior ao fechamento de hoje (o mês que o
 *   contador pediu para corrigir volta inteiro).
 * - `PERIODO_FECHADO_INVALIDO` `NAO_VOLTA`: outra pessoa já reabriu antes deste dia. O erro vai
 *   para o dia, com o fechamento que a API mandou.
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import SelectButton from 'primevue/selectbutton'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { somarDias } from '@/components/financeiro/a-pagar'
import {
  dataDoDia,
  diaDaApi,
  lerErroDoFinanceiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  MOTIVO_DA_REABERTURA_MAX,
  MOTIVO_DA_REABERTURA_MIN,
  reabrirPeriodo,
  type PeriodoFechado,
} from '@/service/parceiro/financeiro-tesouraria-service'

type Ate = 'DIA' | 'TUDO'

const props = defineProps<{ periodo: PeriodoFechado }>()
const emit = defineEmits<{ reaberto: [periodo: PeriodoFechado] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoFinanceiro()

const ate = ref<Ate>('DIA')
const dia = ref<Date | null>(null)
const motivo = ref('')
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const erroNoDia = ref(false)
const explicacao = ref('')

/** O último dia que pode continuar fechado: o anterior ao fechamento de hoje. */
const ultimo = computed(() =>
  props.periodo.fechadoAte ? somarDias(props.periodo.fechadoAte, -1) : null,
)

/** O fim do mês anterior ao do fechamento de hoje (fechado até 30/11 → 31/10). */
function diaSugerido() {
  const atual = props.periodo.fechadoAte
  return atual ? somarDias(`${atual.slice(0, 7)}-01`, -1) : null
}

watch(
  aberta,
  (agora) => {
    if (!agora) return
    ate.value = 'DIA'
    const sugerido = diaSugerido()
    dia.value = sugerido ? dataDoDia(sugerido) : null
    motivo.value = ''
    tentou.value = false
    erro.value = ''
    erroNoDia.value = false
    explicacao.value = ''
  },
  { immediate: true },
)

watch([ate, dia], () => {
  erroNoDia.value = false
  explicacao.value = ''
})

const opcoesDeAte = computed(() => [
  { valor: 'DIA', rotulo: t('financeiro.fechamento.reabrirAteDia') },
  { valor: 'TUDO', rotulo: t('financeiro.fechamento.reabrirTudo') },
])

const novoFechamento = computed(() =>
  ate.value === 'TUDO' ? null : dia.value ? diaDaApi(dia.value) : null,
)
const faltaDia = computed(() => tentou.value && ate.value === 'DIA' && !dia.value)
const motivoLimpo = computed(() => motivo.value.trim())
const motivoCurto = computed(() => motivoLimpo.value.length < MOTIVO_DA_REABERTURA_MIN)

async function confirmar() {
  tentou.value = true
  if (salvando.value || motivoCurto.value || (ate.value === 'DIA' && !dia.value)) return
  salvando.value = true
  erro.value = ''
  erroNoDia.value = false
  explicacao.value = ''
  try {
    const periodo = await reabrirPeriodo(
      { fechadoAte: novoFechamento.value, motivo: motivoLimpo.value },
      parceiroQuery(),
    )
    toast.add({
      severity: 'success',
      summary: periodo.fechadoAte
        ? t('financeiro.fechamento.reabertoAte', { dia: rotulos.dia(periodo.fechadoAte) })
        : t('financeiro.fechamento.reabertoTudo'),
      life: 3000,
    })
    emit('reaberto', periodo)
    aberta.value = false
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.fechamento.erroAoReabrir'))
    erro.value = lido.mensagem
    if (lido.codigo === 'PERIODO_FECHADO_INVALIDO') {
      erroNoDia.value = true
      const atual = lido.detalhes.fechadoAte
      explicacao.value =
        typeof atual === 'string'
          ? t('financeiro.fechamento.motivo.NAO_VOLTA', { dia: rotulos.dia(atual) })
          : t('financeiro.fechamento.motivo.NADA_FECHADO')
    }
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.fechamento.reabrirTitulo')"
    icone="ph ph-lock-simple-open"
    largura="30rem"
  >
    <form id="reabrir-periodo" class="eg" novalidate @submit.prevent="confirmar">
      <p class="eg__dica" data-dica-da-reabertura>
        {{
          t('financeiro.fechamento.reabrirDica', {
            dia: rotulos.dia(periodo.fechadoAte),
          })
        }}
      </p>

      <div class="eg__secao">
        <span id="rpg-ate" class="eg__rotulo">{{ t('financeiro.fechamento.ficaFechado') }}</span>
        <SelectButton
          v-model="ate"
          :options="opcoesDeAte"
          option-label="rotulo"
          option-value="valor"
          :allow-empty="false"
          aria-labelledby="rpg-ate"
          :disabled="salvando"
          class="rpg__escolha"
          data-reabrir-ate
        />
      </div>

      <div v-if="ate === 'DIA'" class="eg__secao">
        <span id="rpg-dia" class="eg__rotulo">{{ t('financeiro.fechamento.fechadoAte') }}</span>
        <DatePicker
          v-model="dia"
          inline
          :max-date="ultimo ? dataDoDia(ultimo) : undefined"
          aria-labelledby="rpg-dia"
          :disabled="salvando"
          class="rpg__calendario"
          data-campo-dia
        />
        <small v-if="faltaDia" class="eg__invalido">{{
          t('financeiro.fechamento.diaObrigatorio')
        }}</small>
        <small v-else-if="erroNoDia" class="eg__invalido" role="alert" data-erro-dia>{{
          erro
        }}</small>
        <p v-if="erroNoDia && explicacao" class="eg__dica" data-explicacao>{{ explicacao }}</p>
      </div>
      <template v-else>
        <small v-if="erroNoDia" class="eg__invalido" role="alert" data-erro-dia>{{ erro }}</small>
        <p v-if="erroNoDia && explicacao" class="eg__dica" data-explicacao>{{ explicacao }}</p>
      </template>

      <p class="rpg__antes-depois ui-num" data-antes-e-depois>
        <span>{{ t('financeiro.fechamento.fechadoAte') }}</span>
        <span>{{ rotulos.dia(periodo.fechadoAte) }}</span>
        <i class="ph ph-arrow-right" aria-hidden="true" />
        <strong>{{
          ate === 'TUDO'
            ? t('financeiro.fechamento.nada')
            : novoFechamento
              ? rotulos.dia(novoFechamento)
              : '…'
        }}</strong>
      </p>

      <div class="eg__secao">
        <label class="eg__rotulo" for="rpg-motivo">{{
          t('financeiro.fechamento.motivoRotulo')
        }}</label>
        <Textarea
          id="rpg-motivo"
          v-model="motivo"
          rows="3"
          auto-resize
          :maxlength="MOTIVO_DA_REABERTURA_MAX"
          :placeholder="t('financeiro.fechamento.motivoExemplo')"
          :invalid="tentou && motivoCurto"
          :disabled="salvando"
          data-campo-motivo
        />
        <small v-if="tentou && motivoCurto" class="eg__invalido">{{
          t('financeiro.fechamento.motivoCurto', { min: MOTIVO_DA_REABERTURA_MIN })
        }}</small>
        <p v-else class="eg__dica">{{ t('financeiro.fechamento.motivoDica') }}</p>
      </div>

      <p v-if="erro && !erroNoDia" class="eg__erro" role="alert" data-erro-reabertura>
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
        form="reabrir-periodo"
        icon="ph ph-lock-simple-open"
        :label="t('financeiro.fechamento.reabrir')"
        :loading="salvando"
        data-confirmar-reabertura
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.rpg__escolha {
  display: flex;
  width: 100%;
}

.rpg__escolha :deep(.p-togglebutton) {
  flex: 1;
}

.rpg__calendario {
  width: 100%;
}

.rpg__antes-depois {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  margin: 0;
  padding: 0.55rem 0.75rem;
  border-radius: 0.75rem;
  background: var(--superficie-2);
  color: var(--tinta-2);
  font-size: 0.875rem;
}

.rpg__antes-depois strong {
  color: var(--tinta);
}
</style>
