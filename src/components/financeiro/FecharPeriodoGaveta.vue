<script setup lang="ts">
/**
 * Fechar o mês para o contador (PJ-8P3WFE; guia "Caixa e banco", `PUT /periodo-fechado`): o último
 * dia que fica fechado. Até ele, ninguém lança, paga, cancela nem muda a competência de nada.
 *
 * - Só para frente e só até ontem: o calendário começa no dia seguinte ao fechamento de hoje e
 *   termina ontem. Abre no último dia do mês passado, que é o pedido de todo mês.
 * - A API ainda pode recusar (`PERIODO_FECHADO_INVALIDO`: `FUTURO`, quando o dia virou no meio do
 *   caminho, ou `PARA_TRAS`, quando outra pessoa fechou mais à frente). O erro vai para o dia.
 * - Para voltar, a pessoa reabre com o motivo (`ReabrirPeriodoGaveta`).
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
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
  fecharPeriodo,
  type PeriodoFechado,
} from '@/service/parceiro/financeiro-tesouraria-service'

const props = defineProps<{ periodo: PeriodoFechado }>()
const emit = defineEmits<{ fechado: [periodo: PeriodoFechado] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoFinanceiro()

/** O último dia do mês anterior ao de `dia` (`AAAA-MM-DD`). */
function fimDoMesAnterior(dia: string) {
  return somarDias(`${dia.slice(0, 7)}-01`, -1)
}

const ontem = computed(() => somarDias(props.periodo.hoje, -1))
/** O primeiro dia que ainda dá para fechar: o seguinte ao fechamento de hoje. */
const primeiro = computed(() =>
  props.periodo.fechadoAte ? somarDias(props.periodo.fechadoAte, 1) : null,
)
/** Já está fechado até ontem: não há dia para fechar. */
const nadaParaFechar = computed(() => Boolean(primeiro.value && primeiro.value > ontem.value))

/** Abre no último dia do mês passado; se ele já está fechado, em ontem. */
function diaSugerido() {
  const fimDoMes = fimDoMesAnterior(props.periodo.hoje)
  if (!primeiro.value || fimDoMes >= primeiro.value) return fimDoMes
  return ontem.value
}

const dia = ref<Date | null>(null)
const salvando = ref(false)
const erro = ref('')
const erroNoDia = ref(false)
const explicacao = ref('')

watch(
  aberta,
  (agora) => {
    if (!agora) return
    dia.value = nadaParaFechar.value ? null : dataDoDia(diaSugerido())
    erro.value = ''
    erroNoDia.value = false
    explicacao.value = ''
  },
  { immediate: true },
)

watch(dia, () => {
  erroNoDia.value = false
  explicacao.value = ''
})

const diaEscolhido = computed(() => (dia.value ? diaDaApi(dia.value) : null))

async function confirmar() {
  const fechadoAte = diaEscolhido.value
  if (!fechadoAte || salvando.value || nadaParaFechar.value) return
  salvando.value = true
  erro.value = ''
  erroNoDia.value = false
  explicacao.value = ''
  try {
    const periodo = await fecharPeriodo({ fechadoAte }, parceiroQuery())
    toast.add({
      severity: 'success',
      summary: t('financeiro.fechamento.fechado', { dia: rotulos.dia(periodo.fechadoAte) }),
      life: 3000,
    })
    emit('fechado', periodo)
    aberta.value = false
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.fechamento.erroAoFechar'))
    erro.value = lido.mensagem
    if (lido.codigo === 'PERIODO_FECHADO_INVALIDO') {
      erroNoDia.value = true
      const { hoje, fechadoAte: atual } = lido.detalhes
      if (lido.reason === 'FUTURO' && typeof hoje === 'string') {
        explicacao.value = t('financeiro.fechamento.motivo.FUTURO', {
          dia: rotulos.dia(somarDias(hoje, -1)),
        })
      } else if (lido.reason === 'PARA_TRAS' && typeof atual === 'string') {
        explicacao.value = t('financeiro.fechamento.motivo.PARA_TRAS', { dia: rotulos.dia(atual) })
      }
    }
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.fechamento.fecharTitulo')"
    icone="ph ph-lock-simple"
    largura="30rem"
  >
    <form id="fechar-periodo" class="eg" novalidate @submit.prevent="confirmar">
      <p class="eg__dica">{{ t('financeiro.fechamento.fecharDica') }}</p>

      <p v-if="nadaParaFechar" class="fpg__nota" role="status" data-nada-para-fechar>
        <i class="ph ph-info" aria-hidden="true" />
        <span>{{ t('financeiro.fechamento.nadaParaFechar', { dia: rotulos.dia(ontem) }) }}</span>
      </p>

      <div v-else class="eg__secao">
        <span id="fch-dia" class="eg__rotulo">{{ t('financeiro.fechamento.fecharAte') }}</span>
        <DatePicker
          v-model="dia"
          inline
          :min-date="primeiro ? dataDoDia(primeiro) : undefined"
          :max-date="dataDoDia(ontem)"
          aria-labelledby="fch-dia"
          :disabled="salvando"
          class="fpg__calendario"
          data-campo-dia
        />
        <small v-if="erroNoDia" class="eg__invalido" role="alert" data-erro-dia>{{ erro }}</small>
        <p v-if="erroNoDia && explicacao" class="eg__dica" data-explicacao>{{ explicacao }}</p>
        <p v-else class="eg__dica">{{ t('financeiro.fechamento.soAteOntem') }}</p>
      </div>

      <p v-if="diaEscolhido" class="fpg__antes-depois ui-num" data-antes-e-depois>
        <template v-if="periodo.fechadoAte">
          <span>{{ t('financeiro.fechamento.fechadoAte') }}</span>
          <span>{{ rotulos.dia(periodo.fechadoAte) }}</span>
          <i class="ph ph-arrow-right" aria-hidden="true" />
          <strong>{{ rotulos.dia(diaEscolhido) }}</strong>
        </template>
        <template v-else>
          <span>{{ t('financeiro.fechamento.nadaFechado') }}</span>
          <i class="ph ph-arrow-right" aria-hidden="true" />
          <strong>{{
            t('financeiro.fechamento.fechadoAteDia', { dia: rotulos.dia(diaEscolhido) })
          }}</strong>
        </template>
      </p>

      <p class="fpg__nota">
        <i class="ph ph-lock-simple-open" aria-hidden="true" />
        <span>{{ t('financeiro.fechamento.comoVoltar') }}</span>
      </p>

      <p v-if="erro && !erroNoDia" class="eg__erro" role="alert" data-erro-fechamento>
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
        form="fechar-periodo"
        icon="ph ph-lock-simple"
        :label="
          diaEscolhido
            ? t('financeiro.fechamento.fecharAteDia', { dia: rotulos.dia(diaEscolhido) })
            : t('financeiro.fechamento.fechar')
        "
        :disabled="!diaEscolhido || nadaParaFechar"
        :loading="salvando"
        data-confirmar-fechamento
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.fpg__calendario {
  width: 100%;
}

.fpg__antes-depois {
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

.fpg__antes-depois strong {
  color: var(--tinta);
}

.fpg__nota {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  color: var(--tinta-2);
  font-size: 0.875rem;
  line-height: 1.5;
}

.fpg__nota i {
  margin-top: 0.15rem;
}
</style>
