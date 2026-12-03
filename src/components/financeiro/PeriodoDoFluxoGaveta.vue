<script setup lang="ts">
/**
 * "Outro período" do fluxo de caixa (PJ-WYK9CU): primeiro a forma de ver (por dia, por semana ou
 * por mês) e depois o período. Por dia e por semana, um calendário só com o primeiro e o último dia;
 * por mês, dois calendários de meses. Cada forma tem o seu teto (dia: 92 dias; semana: 371 dias;
 * mês: 24 meses), dito na dica e na contagem, e a API é quem recusa: a gaveta pede o fluxo e só
 * fecha com ele lido (`FINANCEIRO_PERIODO_INVALIDO`: `LONGO_DEMAIS` com `maxDias` ou `maxMeses`,
 * `INVERTIDO`).
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import SelectButton from 'primevue/selectbutton'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import {
  passaDoTeto,
  tamanhoDoPeriodo,
  ultimoDiaDoMes,
  type PeriodoDoFluxo,
} from '@/components/financeiro/fluxo'
import {
  dataDoDia,
  diaDaApi,
  lerErroDoFinanceiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  obterFluxo,
  TETO_DO_FLUXO,
  type Fluxo,
  type GranularidadeDoFluxo,
} from '@/service/parceiro/financeiro-relatorios-service'

const props = defineProps<{ periodo: PeriodoDoFluxo; contaId: string | null }>()
const emit = defineEmits<{ escolhido: [periodo: PeriodoDoFluxo, fluxo: Fluxo] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoFinanceiro()

const granularidade = ref<GranularidadeDoFluxo>('DIA')
/** Por dia e por semana: [primeiro, último] no calendário de intervalo. */
const dias = ref<(Date | null)[] | null>(null)
/** Por mês: o primeiro e o último mês. */
const mesDe = ref<Date | null>(null)
const mesAte = ref<Date | null>(null)
const lendo = ref(false)
const erro = ref('')
const explicacao = ref('')

const opcoesDeGranularidade = computed(() =>
  (['DIA', 'SEMANA', 'MES'] as const).map((valor) => ({
    valor,
    rotulo: t(`financeiro.fluxo.granularidade.${valor}`),
  })),
)

watch(
  aberta,
  (agora) => {
    if (!agora) return
    granularidade.value = props.periodo.granularidade
    dias.value = [dataDoDia(props.periodo.de), dataDoDia(props.periodo.ate)]
    mesDe.value = dataDoDia(`${props.periodo.de.slice(0, 7)}-01`)
    mesAte.value = dataDoDia(`${props.periodo.ate.slice(0, 7)}-01`)
    erro.value = ''
    explicacao.value = ''
  },
  { immediate: true },
)

watch([granularidade, dias, mesDe, mesAte], () => {
  erro.value = ''
  explicacao.value = ''
  if (mesDe.value && mesAte.value && mesAte.value < mesDe.value)
    mesAte.value = new Date(mesDe.value)
})

/* Ao trocar entre dias e meses, o período acompanha (o mês inteiro, ou os dias dos meses). */
watch(granularidade, (agora, antes) => {
  if (agora === 'MES' && antes !== 'MES') {
    const [primeiro, ultimo] = dias.value ?? []
    if (primeiro) mesDe.value = new Date(primeiro.getFullYear(), primeiro.getMonth(), 1)
    if (ultimo ?? primeiro) {
      const d = (ultimo ?? primeiro)!
      mesAte.value = new Date(d.getFullYear(), d.getMonth(), 1)
    }
  } else if (agora !== 'MES' && antes === 'MES' && mesDe.value && mesAte.value) {
    dias.value = [
      new Date(mesDe.value),
      dataDoDia(ultimoDiaDoMes(diaDaApi(mesAte.value).slice(0, 7))),
    ]
  }
})

const escolhido = computed<PeriodoDoFluxo | null>(() => {
  if (granularidade.value === 'MES') {
    if (!mesDe.value || !mesAte.value) return null
    const de = diaDaApi(mesDe.value).slice(0, 7)
    const ate = diaDaApi(mesAte.value).slice(0, 7)
    return { de: `${de}-01`, ate: ultimoDiaDoMes(ate), granularidade: 'MES' }
  }
  const [primeiro, ultimo] = dias.value ?? []
  if (!primeiro || !ultimo) return null
  return { de: diaDaApi(primeiro), ate: diaDaApi(ultimo), granularidade: granularidade.value }
})

const tamanho = computed(() => (escolhido.value ? tamanhoDoPeriodo(escolhido.value) : 0))
const demais = computed(() => (escolhido.value ? passaDoTeto(escolhido.value) : false))

const tamanhoEscrito = computed(() =>
  granularidade.value === 'MES'
    ? t('financeiro.fluxo.periodo.quantosMeses', tamanho.value)
    : t('financeiro.fluxo.periodo.quantosDias', tamanho.value),
)

const teto = computed(() =>
  t(`financeiro.fluxo.periodo.teto.${granularidade.value}`, {
    max: TETO_DO_FLUXO[granularidade.value],
  }),
)

async function confirmar() {
  const periodo = escolhido.value
  if (!periodo || lendo.value) return
  lendo.value = true
  erro.value = ''
  explicacao.value = ''
  try {
    const fluxo = await obterFluxo({ ...periodo, contaId: props.contaId }, parceiroQuery())
    emit('escolhido', periodo, fluxo)
    aberta.value = false
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.fluxo.erro'))
    erro.value = lido.mensagem
    /* A frase geral da API não diz a forma de ver: aqui, o teto de cada uma. */
    if (lido.codigo === 'FINANCEIRO_PERIODO_INVALIDO') {
      if (lido.reason === 'INVERTIDO') {
        erro.value = t('financeiro.fluxo.periodo.invertidoTitulo')
        explicacao.value = t('financeiro.fluxo.periodo.invertido')
      } else {
        const { maxDias, maxMeses } = lido.detalhes
        const max =
          typeof maxMeses === 'number'
            ? maxMeses
            : typeof maxDias === 'number'
              ? maxDias
              : TETO_DO_FLUXO[periodo.granularidade]
        erro.value = t('financeiro.fluxo.periodo.longoDemaisTitulo')
        explicacao.value = t(`financeiro.fluxo.periodo.teto.${periodo.granularidade}`, { max })
      }
    }
  } finally {
    lendo.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.fluxo.periodo.titulo')"
    icone="ph ph-calendar-dots"
    largura="34rem"
  >
    <form id="periodo-do-fluxo" class="eg" novalidate @submit.prevent="confirmar">
      <div class="eg__secao">
        <span id="pfg-forma" class="eg__rotulo">{{ t('financeiro.fluxo.periodo.forma') }}</span>
        <SelectButton
          v-model="granularidade"
          :options="opcoesDeGranularidade"
          option-label="rotulo"
          option-value="valor"
          :allow-empty="false"
          aria-labelledby="pfg-forma"
          :disabled="lendo"
          data-granularidade
        />
        <p class="eg__dica" data-teto>{{ teto }}</p>
      </div>

      <div v-if="granularidade !== 'MES'" class="eg__secao">
        <span id="pfg-dias" class="eg__rotulo">{{
          t('financeiro.fluxo.periodo.dias.rotulo')
        }}</span>
        <DatePicker
          v-model="dias"
          inline
          selection-mode="range"
          :manual-input="false"
          aria-labelledby="pfg-dias"
          :disabled="lendo"
          class="pfg__calendario"
          data-dias
        />
        <p class="eg__dica">{{ t('financeiro.fluxo.periodo.dias.dica') }}</p>
      </div>

      <div v-else class="pfg__meses">
        <div class="eg__secao">
          <span id="pfg-de" class="eg__rotulo">{{ t('financeiro.fluxo.periodo.de') }}</span>
          <DatePicker
            v-model="mesDe"
            inline
            view="month"
            aria-labelledby="pfg-de"
            :disabled="lendo"
            class="pfg__calendario"
            data-mes-de
          />
        </div>
        <div class="eg__secao">
          <span id="pfg-ate" class="eg__rotulo">{{ t('financeiro.fluxo.periodo.ate') }}</span>
          <DatePicker
            v-model="mesAte"
            inline
            view="month"
            :min-date="mesDe ?? undefined"
            aria-labelledby="pfg-ate"
            :disabled="lendo"
            class="pfg__calendario"
            data-mes-ate
          />
        </div>
      </div>

      <p v-if="escolhido" class="pfg__escolhido ui-num" data-periodo-escolhido>
        <span>{{
          granularidade === 'MES'
            ? t('financeiro.fluxo.periodo.deAte', {
                de: rotulos.mes(escolhido.de),
                ate: rotulos.mes(escolhido.ate),
              })
            : t('financeiro.fluxo.periodo.deAte', {
                de: rotulos.dia(escolhido.de),
                ate: rotulos.dia(escolhido.ate),
              })
        }}</span>
        <strong :class="{ 'pfg__escolhido--demais': demais }">{{ tamanhoEscrito }}</strong>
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
        form="periodo-do-fluxo"
        icon="ph ph-chart-line-up"
        :label="t('financeiro.fluxo.periodo.ver')"
        :disabled="!escolhido"
        :loading="lendo"
        data-ver-fluxo
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.pfg__meses {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
  gap: 1rem;
}

.pfg__calendario {
  width: 100%;
}

.pfg__escolhido {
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

.pfg__escolhido strong {
  color: var(--tinta);
}

.pfg__escolhido .pfg__escolhido--demais {
  color: var(--risco-tinta);
}
</style>
