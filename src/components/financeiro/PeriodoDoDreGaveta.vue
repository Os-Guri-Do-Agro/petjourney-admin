<script setup lang="ts">
/**
 * "Outro período" do DRE (PJ-FYDX01): o primeiro e o último mês, cada um no seu calendário de
 * meses. A gaveta pede o DRE e só fecha com ele lido: a recusa da API fica aqui, no período
 * (`FINANCEIRO_PERIODO_INVALIDO`: `LONGO_DEMAIS` com `maxMeses`, `INVERTIDO`).
 *
 * O "até" não vem antes do "de" (o calendário não deixa). O teto de 24 meses é dito na dica e na
 * contagem de meses, e a API é quem recusa: a tela não esconde a resposta dela.
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { mesesNoPeriodo, type PeriodoDoDre } from '@/components/financeiro/dre'
import { dataDoDia, lerErroDoFinanceiro } from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  MESES_DO_DRE_MAX,
  obterDre,
  type Dre,
} from '@/service/parceiro/financeiro-relatorios-service'

const props = defineProps<{ periodo: PeriodoDoDre }>()
const emit = defineEmits<{ escolhido: [periodo: PeriodoDoDre, dre: Dre] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoFinanceiro()

const de = ref<Date | null>(null)
const ate = ref<Date | null>(null)
const lendo = ref(false)
const erro = ref('')
const explicacao = ref('')

watch(
  aberta,
  (agora) => {
    if (!agora) return
    de.value = dataDoDia(`${props.periodo.de}-01`)
    ate.value = dataDoDia(`${props.periodo.ate}-01`)
    erro.value = ''
    explicacao.value = ''
  },
  { immediate: true },
)

watch([de, ate], () => {
  erro.value = ''
  explicacao.value = ''
  /* O "até" acompanha o "de" quando ficaria antes dele. */
  if (de.value && ate.value && ate.value < de.value) ate.value = new Date(de.value)
})

function mesDaData(data: Date) {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`
}

const escolhido = computed<PeriodoDoDre | null>(() =>
  de.value && ate.value ? { de: mesDaData(de.value), ate: mesDaData(ate.value) } : null,
)
const quantosMeses = computed(() => (escolhido.value ? mesesNoPeriodo(escolhido.value) : 0))

async function confirmar() {
  const periodo = escolhido.value
  if (!periodo || lendo.value) return
  lendo.value = true
  erro.value = ''
  explicacao.value = ''
  try {
    const dre = await obterDre(periodo.de, periodo.ate, parceiroQuery())
    emit('escolhido', periodo, dre)
    aberta.value = false
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.dre.erro'))
    erro.value = lido.mensagem
    /* A frase geral da API fala do período em dias (vale para os outros relatórios): aqui, em meses. */
    if (lido.codigo === 'FINANCEIRO_PERIODO_INVALIDO') {
      const max = lido.detalhes.maxMeses
      const invertido = lido.reason === 'INVERTIDO'
      erro.value = invertido
        ? t('financeiro.dre.periodo.invertidoTitulo')
        : t('financeiro.dre.periodo.longoDemaisTitulo')
      explicacao.value = invertido
        ? t('financeiro.dre.periodo.invertido')
        : t('financeiro.dre.periodo.longoDemais', {
            max: typeof max === 'number' ? max : MESES_DO_DRE_MAX,
          })
    }
  } finally {
    lendo.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.dre.periodo.titulo')"
    icone="ph ph-calendar-dots"
    largura="34rem"
  >
    <form id="periodo-do-dre" class="eg" novalidate @submit.prevent="confirmar">
      <p class="eg__dica">
        {{ t('financeiro.dre.periodo.dica', { max: MESES_DO_DRE_MAX }) }}
      </p>

      <div class="pdg__meses">
        <div class="eg__secao">
          <span id="pdg-de" class="eg__rotulo">{{ t('financeiro.dre.periodo.de') }}</span>
          <DatePicker
            v-model="de"
            inline
            view="month"
            aria-labelledby="pdg-de"
            :disabled="lendo"
            class="pdg__calendario"
            data-mes-de
          />
        </div>
        <div class="eg__secao">
          <span id="pdg-ate" class="eg__rotulo">{{ t('financeiro.dre.periodo.ate') }}</span>
          <DatePicker
            v-model="ate"
            inline
            view="month"
            :min-date="de ?? undefined"
            aria-labelledby="pdg-ate"
            :disabled="lendo"
            class="pdg__calendario"
            data-mes-ate
          />
        </div>
      </div>

      <p v-if="escolhido" class="pdg__escolhido ui-num" data-periodo-escolhido>
        <span>{{
          t('financeiro.dre.periodo.deAte', {
            de: rotulos.mes(escolhido.de),
            ate: rotulos.mes(escolhido.ate),
          })
        }}</span>
        <strong :class="{ 'pdg__escolhido--demais': quantosMeses > MESES_DO_DRE_MAX }">{{
          t('financeiro.dre.periodo.meses', quantosMeses)
        }}</strong>
      </p>

      <template v-if="erro">
        <p class="eg__erro" role="alert" data-erro-periodo>
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
        </p>
        <p v-if="explicacao" class="eg__dica" data-explicacao>{{ explicacao }}</p>
      </template>
    </form>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('cadastro.cancelar')"
        :disabled="lendo"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="periodo-do-dre"
        icon="ph ph-chart-bar"
        :label="t('financeiro.dre.periodo.ver')"
        :disabled="!escolhido"
        :loading="lendo"
        data-ver-periodo
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.pdg__meses {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
  gap: 1rem;
}

.pdg__calendario {
  width: 100%;
}

.pdg__escolhido {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem 1rem;
  margin: 0;
  padding: 0.55rem 0.75rem;
  border-radius: 0.75rem;
  background: var(--superficie-2);
  color: var(--tinta-2);
  font-size: 0.875rem;
}

.pdg__escolhido strong {
  color: var(--tinta);
}

.pdg__escolhido .pdg__escolhido--demais {
  color: var(--risco-tinta);
}
</style>
