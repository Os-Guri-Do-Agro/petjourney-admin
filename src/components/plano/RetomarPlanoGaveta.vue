<script setup lang="ts">
/**
 * Retomar o plano pausado (PJ-7I6JYD; guia `plano-cronico.md`, "Plano"): a API pede **todas** as
 * datas dos passos abertos que têm data, mesmo as que não mudam (400 `PLANO_PASSO_INVALIDO` com
 * `reason: DATAS_DA_RETOMADA` quando falta uma). A gaveta mostra cada passo com a data de agora para
 * a pessoa confirmar ou trocar; o passo que espera o anterior não tem data e não entra.
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  passoAberto,
  retomarPlano,
  type PlanoDeAcompanhamento,
} from '@/service/parceiro/planos-service'

import { ICONE_DO_KIND, useRotulosDoPlano } from './useRotulosDoPlano'

const props = defineProps<{ plano: PlanoDeAcompanhamento }>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ feito: [plano: PlanoDeAcompanhamento]; conflito: [mensagem: string] }>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoPlano()

/** Data civil (`2027-01-15`) para o calendário, ao meio-dia (o fuso não muda o dia). */
function paraData(civil: string) {
  const [ano, mes, dia] = civil.slice(0, 10).split('-').map(Number)
  return new Date(ano!, mes! - 1, dia!, 12)
}

function paraCivil(data: Date) {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(
    data.getDate(),
  ).padStart(2, '0')}`
}

const passos = computed(() =>
  props.plano.passos.filter((passo) => passoAberto(passo) && passo.dataAlvo),
)

const datas = ref<Record<string, Date | null>>({})
const salvando = ref(false)
const tentou = ref(false)
const erro = ref('')

watch(aberta, (agora) => {
  if (!agora) return
  datas.value = Object.fromEntries(
    passos.value.map((passo) => [passo.id, passo.dataAlvo ? paraData(passo.dataAlvo) : null]),
  )
  tentou.value = false
  erro.value = ''
})

const inicio = computed(() => paraData(props.plano.iniciadoEm))
const valido = computed(() => passos.value.every((passo) => Boolean(datas.value[passo.id])))

async function salvar() {
  tentou.value = true
  erro.value = ''
  if (!valido.value) return

  salvando.value = true
  try {
    const plano = await retomarPlano(
      props.plano.id,
      {
        versao: props.plano.versao,
        datas: passos.value.map((passo) => ({
          passoId: passo.id,
          dataAlvo: paraCivil(datas.value[passo.id]!),
        })),
      },
      parceiroQuery(),
    )
    aberta.value = false
    emit('feito', plano)
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cadastro.erros.salvar'))
    if (lido.codigo === 'PLANO_ALTERADO' || lido.codigo === 'PLANO_ENCERRADO') {
      aberta.value = false
      emit('conflito', lido.mensagem)
      return
    }
    erro.value = lido.mensagem
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('planoCronico.retomar.titulo')"
    icone="ph ph-play"
    largura="32rem"
  >
    <form id="retomar-plano" class="eg rp" novalidate @submit.prevent="salvar">
      <p class="eg__dica">{{ t('planoCronico.retomar.texto') }}</p>

      <ol v-if="passos.length" class="rp__lista">
        <li v-for="passo in passos" :key="passo.id" class="rp__passo">
          <label class="rp__rotulo" :for="`rp-data-${passo.id}`">
            <i :class="ICONE_DO_KIND[passo.kind]" aria-hidden="true" />
            <span>{{ rotulos.kind(passo.kind) }}</span>
          </label>
          <DatePicker
            v-model="datas[passo.id]"
            :input-id="`rp-data-${passo.id}`"
            :min-date="inicio"
            :invalid="tentou && !datas[passo.id]"
            :disabled="salvando"
            show-icon
            icon-display="input"
            class="rp__data"
          />
        </li>
      </ol>
      <p v-else class="eg__dica">{{ t('planoCronico.retomar.semDatas') }}</p>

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
        form="retomar-plano"
        icon="ph ph-play"
        :label="t('planoCronico.retomar.confirmar')"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.rp__lista {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Um passo por linha, separado do vizinho por um fio. */
.rp__passo {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 0;
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.rp__passo:first-child {
  border-top: 0;
}

.rp__rotulo {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
}

.rp__data {
  width: 11rem;
}
</style>
