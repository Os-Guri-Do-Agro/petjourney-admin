<script setup lang="ts">
/**
 * Sangria e suprimento do caixa aberto (PJ-0FJ03J), sempre com motivo (3 a 300 letras).
 *
 * - **Retirar da gaveta (sangria):** o dinheiro sai da gaveta para o cofre (padrão) ou outra conta.
 *   Só sai o que entrou na sessão; o fundo de troco fica (`SANGRIA_ACIMA_DO_SALDO` traz o saldo, e a
 *   tela oferece retirar esse valor).
 * - **Reforçar a gaveta (suprimento):** o dinheiro vem do cofre (padrão) ou outra conta para a gaveta.
 */
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import {
  centavosDeReais,
  lerErroDoFinanceiro,
  reaisDeCentavos,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  listarContasFinanceiras,
  MOTIVO_DO_MOVIMENTO_MAX,
  MOTIVO_DO_MOVIMENTO_MIN,
  movimentarCaixa,
  type ContaFinanceira,
  type SessaoDeCaixa,
  type TipoDeMovimentoDoCaixa,
} from '@/service/parceiro/financeiro-service'

const props = defineProps<{ sessao: SessaoDeCaixa; tipo: TipoDeMovimentoDoCaixa }>()
const emit = defineEmits<{ feito: [sessao: SessaoDeCaixa] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const { reais, intl } = useDinheiro()

const valor = ref<number | null>(null)
const motivo = ref('')
const conta = ref<string | null>(null)
const contas = ref<ContaFinanceira[]>([])
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const saldoDoErro = ref<number | null>(null)

async function carregarContas() {
  try {
    const lista = await listarContasFinanceiras(parceiroQuery())
    /* A gaveta mexe com o cofre e os bancos; outra gaveta não entra aqui. */
    contas.value = lista.filter((c) => c.ativa && c.tipo !== 'CAIXA')
    conta.value = contas.value.find((c) => c.tipo === 'COFRE' && c.padrao)?.id ?? null
  } catch {
    contas.value = []
    conta.value = null
  }
}

watch(
  aberta,
  (agora) => {
    if (!agora) return
    valor.value = null
    motivo.value = ''
    tentou.value = false
    erro.value = ''
    saldoDoErro.value = null
    void carregarContas()
  },
  { immediate: true },
)

const ehSangria = computed(() => props.tipo === 'sangria')
const opcoesDeConta = computed(() => contas.value.map((c) => ({ valor: c.id, rotulo: c.nome })))
const valorCentavos = computed(() => centavosDeReais(valor.value))
const valorInvalido = computed(
  () => tentou.value && (!valorCentavos.value || valorCentavos.value <= 0),
)
const motivoInvalido = computed(
  () => tentou.value && motivo.value.trim().length < MOTIVO_DO_MOVIMENTO_MIN,
)

async function salvar() {
  tentou.value = true
  erro.value = ''
  saldoDoErro.value = null
  if (valorInvalido.value || motivoInvalido.value) return

  salvando.value = true
  try {
    const sessao = await movimentarCaixa(
      props.sessao.id,
      props.tipo,
      {
        valorCentavos: valorCentavos.value!,
        motivo: motivo.value.trim(),
        ...(conta.value ? { contaFinanceiraId: conta.value } : {}),
      },
      parceiroQuery(),
    )
    toast.add({
      severity: 'success',
      summary: ehSangria.value
        ? t('financeiro.movimento.sangriaFeita')
        : t('financeiro.movimento.suprimentoFeito'),
      life: 3000,
    })
    emit('feito', sessao)
    aberta.value = false
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.movimento.erro'))
    erro.value = lido.mensagem
    if (
      lido.codigo === 'SANGRIA_ACIMA_DO_SALDO' &&
      typeof lido.detalhes.saldoCentavos === 'number'
    ) {
      saldoDoErro.value = lido.detalhes.saldoCentavos
    }
  } finally {
    salvando.value = false
  }
}

function usarOSaldo() {
  if (saldoDoErro.value !== null) valor.value = reaisDeCentavos(saldoDoErro.value)
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="
      ehSangria
        ? t('financeiro.movimento.sangriaTitulo')
        : t('financeiro.movimento.suprimentoTitulo')
    "
    :icone="ehSangria ? 'ph ph-arrow-up-right' : 'ph ph-arrow-down-left'"
  >
    <form id="movimento-do-caixa" class="eg" novalidate @submit.prevent="salvar">
      <p class="eg__dica">
        {{
          ehSangria
            ? t('financeiro.movimento.sangriaDica')
            : t('financeiro.movimento.suprimentoDica')
        }}
      </p>

      <div class="eg__secao">
        <label class="eg__rotulo" for="mv-valor">{{ t('financeiro.movimento.valor') }}</label>
        <InputNumber
          v-model="valor"
          input-id="mv-valor"
          mode="currency"
          currency="BRL"
          :locale="intl()"
          :min="0"
          :invalid="valorInvalido"
          :disabled="salvando"
        />
        <small v-if="valorInvalido" class="eg__invalido">{{
          t('financeiro.movimento.valorObrigatorio')
        }}</small>
      </div>

      <div class="eg__secao">
        <label class="eg__rotulo" for="mv-motivo">{{ t('financeiro.movimento.motivo') }}</label>
        <InputText
          id="mv-motivo"
          v-model="motivo"
          :maxlength="MOTIVO_DO_MOVIMENTO_MAX"
          :invalid="motivoInvalido"
          :placeholder="
            ehSangria
              ? t('financeiro.movimento.sangriaExemplo')
              : t('financeiro.movimento.suprimentoExemplo')
          "
          :disabled="salvando"
        />
        <small v-if="motivoInvalido" class="eg__invalido">{{
          t('financeiro.movimento.motivoObrigatorio')
        }}</small>
      </div>

      <div v-if="contas.length" class="eg__secao">
        <label class="eg__rotulo" for="mv-conta">
          {{ ehSangria ? t('financeiro.movimento.paraOnde') : t('financeiro.movimento.deOnde') }}
        </label>
        <Select
          v-model="conta"
          input-id="mv-conta"
          :options="opcoesDeConta"
          option-label="rotulo"
          option-value="valor"
          :placeholder="t('financeiro.movimento.cofrePadrao')"
          show-clear
          :disabled="salvando"
        />
      </div>

      <p v-if="ehSangria" class="eg__aviso">
        <i class="ph ph-info" aria-hidden="true" />
        <span>{{
          t('financeiro.movimento.fundoFica', { fundo: reais(sessao.fundoDeTrocoCentavos) })
        }}</span>
      </p>

      <div v-if="erro" class="mv__erro" role="alert">
        <p class="eg__erro">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
        </p>
        <Button
          v-if="saldoDoErro !== null && saldoDoErro > 0"
          type="button"
          size="small"
          severity="secondary"
          outlined
          :label="t('financeiro.movimento.retirarSaldo', { valor: reais(saldoDoErro) })"
          @click="usarOSaldo"
        />
      </div>
    </form>

    <template #pe>
      <Button
        type="button"
        :label="t('cadastro.cancelar')"
        severity="secondary"
        outlined
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="movimento-do-caixa"
        :icon="ehSangria ? 'ph ph-arrow-up-right' : 'ph ph-arrow-down-left'"
        :label="ehSangria ? t('financeiro.movimento.retirar') : t('financeiro.movimento.reforcar')"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.mv__erro {
  display: grid;
  gap: 0.6rem;
  justify-items: start;
}
</style>
