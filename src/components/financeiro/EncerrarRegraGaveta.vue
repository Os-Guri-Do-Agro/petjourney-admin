<script setup lang="ts">
/**
 * Encerrar uma regra de repasse (PJ-ENQI1Z): a regra vigente termina no dia escolhido (padrão
 * hoje); a que ainda não começou é apagada, porque nunca valeu para nada (`apagada: true`).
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
  DIAS_DA_VIGENCIA_MAX,
  encerrarRegraDeRepasse,
  type RegraDeRepasse,
} from '@/service/parceiro/financeiro-repasse-service'

const props = defineProps<{ regra: RegraDeRepasse | null; nomeDoAlvo: string; hoje: string }>()
const emit = defineEmits<{ encerrada: [apagada: boolean] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoFinanceiro()

const ate = ref<Date>(dataDoDia(props.hoje))
const salvando = ref(false)
const erro = ref('')
const fechadoAte = ref<string | null>(null)

watch(
  aberta,
  (agora) => {
    if (!agora) return
    ate.value = dataDoDia(props.hoje)
    erro.value = ''
    fechadoAte.value = null
  },
  { immediate: true },
)

const futura = computed(() => Boolean(props.regra && props.regra.vigenteDesde > props.hoje))
const minimo = computed(() =>
  dataDoDia(props.regra?.vigenteDesde ?? somarDias(props.hoje, -DIAS_DA_VIGENCIA_MAX)),
)

async function confirmar() {
  const regra = props.regra
  if (!regra || salvando.value) return
  salvando.value = true
  erro.value = ''
  fechadoAte.value = null
  try {
    const resultado = await encerrarRegraDeRepasse(
      regra.id,
      futura.value ? null : diaDaApi(ate.value),
      parceiroQuery(),
    )
    toast.add({
      severity: 'success',
      summary: resultado.apagada
        ? t('financeiro.repasse.regras.encerrar.apagadaAviso')
        : t('financeiro.repasse.regras.encerrar.encerradaAviso'),
      life: 3000,
    })
    emit('encerrada', resultado.apagada)
    aberta.value = false
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.repasse.regras.encerrar.erro'))
    erro.value = lido.mensagem
    if (typeof lido.detalhes.fechadoAte === 'string') fechadoAte.value = lido.detalhes.fechadoAte
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="
      futura
        ? t('financeiro.repasse.regras.encerrar.apagarTitulo')
        : t('financeiro.repasse.regras.encerrar.titulo')
    "
    icone="ph ph-calendar-x"
    largura="30rem"
  >
    <form id="encerrar-regra" class="eg" novalidate @submit.prevent="confirmar">
      <p v-if="futura && regra" class="eg__dica" data-futura>
        {{
          t('financeiro.repasse.regras.encerrar.futuraDica', {
            alvo: nomeDoAlvo,
            dia: rotulos.dia(regra.vigenteDesde),
          })
        }}
      </p>
      <div v-else class="eg__secao">
        <span id="enc-ate" class="eg__rotulo">{{
          t('financeiro.repasse.regras.encerrar.ate')
        }}</span>
        <DatePicker
          v-model="ate"
          inline
          :min-date="minimo"
          :max-date="dataDoDia(somarDias(hoje, DIAS_DA_VIGENCIA_MAX))"
          aria-labelledby="enc-ate"
          :disabled="salvando"
          class="enc__calendario"
        />
        <p class="eg__dica">
          {{
            t('financeiro.repasse.regras.encerrar.dica', {
              alvo: nomeDoAlvo,
              dia: rotulos.dia(diaDaApi(ate)),
            })
          }}
        </p>
      </div>
      <div v-if="erro" class="enc__erro" role="alert">
        <p class="eg__erro">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
        </p>
        <p v-if="fechadoAte" class="eg__dica">
          {{
            t('financeiro.repasse.regras.encerrar.conferidoAte', { dia: rotulos.dia(fechadoAte) })
          }}
        </p>
      </div>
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
        form="encerrar-regra"
        severity="danger"
        :icon="futura ? 'ph ph-trash' : 'ph ph-calendar-x'"
        :label="
          futura
            ? t('financeiro.repasse.regras.encerrar.apagar')
            : t('financeiro.repasse.regras.encerrar.encerrar')
        "
        :loading="salvando"
        data-confirmar-encerrar
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.enc__calendario {
  width: 100%;
}

.enc__erro {
  display: grid;
  gap: 0.35rem;
}
</style>
