<script setup lang="ts">
/**
 * Fechar a conta (PJ-61OAB0, `POST /financeiro/comandas/:id/fechar`).
 *
 * Fechada, a conta não reabre (corrige-se estornando, cancelando e abrindo outra) e a receita conta
 * no mês de hoje. Sem saldo, é só confirmar. Com saldo, a tela pergunta: receber o resto agora (abre
 * o "Receber") ou parcelar no crediário (número de parcelas, primeiro vencimento e intervalo). Sem
 * cliente não há crediário.
 *
 * Para quem não gere o financeiro, o calendário já limita o primeiro vencimento a hoje + 90 dias, e
 * a prévia avisa quando o último passa de 24 meses (a API responderia `CREDIARIO_ALEM_DO_LIVRE`).
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import InputNumber from 'primevue/inputnumber'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import {
  diaDaApi,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  fecharConta,
  INTERVALO_DO_CREDIARIO_MAX,
  PARCELAS_DO_CREDIARIO_MAX,
  PRIMEIRO_VENCIMENTO_LIVRE_DIAS,
  ULTIMO_VENCIMENTO_LIVRE_MESES,
  type ContaDoCliente,
  type ContaFechada,
} from '@/service/parceiro/financeiro-service'

const props = defineProps<{ conta: ContaDoCliente }>()
const emit = defineEmits<{ fechada: [resultado: ContaFechada]; receber: []; mudou: [] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { store, parceiroQuery } = useParceiroPortal()
const { reais, intl } = useDinheiro()

const geraFinanceiro = computed(() => store.temPermissao('financeiro.gerir'))
const temSaldo = computed(() => props.conta.saldoCentavos > 0)
const temCliente = computed(() => Boolean(props.conta.clienteId))

function hojeLocal() {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

function somarDias(data: Date, dias: number) {
  return new Date(data.getFullYear(), data.getMonth(), data.getDate() + dias)
}

function somarMeses(data: Date, meses: number) {
  return new Date(data.getFullYear(), data.getMonth() + meses, data.getDate())
}

const parcelas = ref<number | null>(3)
const intervalo = ref<number | null>(30)
const primeiro = ref<Date | null>(null)
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')

watch(aberta, (agora) => {
  if (!agora) return
  parcelas.value = 3
  intervalo.value = 30
  primeiro.value = somarDias(hojeLocal(), 30)
  tentou.value = false
  erro.value = ''
})

const hoje = computed(() => hojeLocal())
const maxPrimeiro = computed(() =>
  geraFinanceiro.value ? undefined : somarDias(hoje.value, PRIMEIRO_VENCIMENTO_LIVRE_DIAS),
)
const maxUltimo = computed(() => somarMeses(hoje.value, ULTIMO_VENCIMENTO_LIVRE_MESES))

/** A prévia: o saldo dividido, o centavo que sobra na última; as datas pelo intervalo. */
const previa = computed(() => {
  const n = parcelas.value ?? 0
  const passo = intervalo.value ?? 30
  if (!temSaldo.value || !primeiro.value || n < 1) return []
  const base = Math.floor(props.conta.saldoCentavos / n)
  const sobra = props.conta.saldoCentavos - base * n
  return Array.from({ length: n }, (_, i) => ({
    numero: i + 1,
    vencimento: somarDias(primeiro.value!, i * passo),
    valorCentavos: base + (i === n - 1 ? sobra : 0),
  }))
})

const ultimoAlemDoLivre = computed(() => {
  const ultima = previa.value[previa.value.length - 1]
  return !geraFinanceiro.value && Boolean(ultima) && ultima!.vencimento > maxUltimo.value
})

const dataCurta = (data: Date) =>
  data.toLocaleDateString(intl(), { day: '2-digit', month: '2-digit', year: 'numeric' })

const crediarioInvalido = computed(
  () =>
    tentou.value &&
    (!parcelas.value || !intervalo.value || !primeiro.value || ultimoAlemDoLivre.value),
)

async function fechar() {
  tentou.value = true
  erro.value = ''
  if (temSaldo.value && (!temCliente.value || crediarioInvalido.value)) return

  salvando.value = true
  try {
    const resultado = await fecharConta(
      props.conta.id,
      temSaldo.value
        ? {
            parcelas: parcelas.value ?? 1,
            primeiroVencimento: diaDaApi(primeiro.value!),
            ...(intervalo.value && intervalo.value !== 30
              ? { intervaloDias: intervalo.value }
              : {}),
          }
        : null,
      parceiroQuery(),
    )
    toast.add({ severity: 'success', summary: t('financeiro.fechar.fechada'), life: 3000 })
    emit('fechada', resultado)
    aberta.value = false
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.fechar.erro'))
    erro.value = lido.mensagem
    if (
      ['COMANDA_NAO_ABERTA', 'FINANCEIRO_ALTERADO', 'COMANDA_SALDO_EM_ABERTO'].includes(lido.codigo)
    ) {
      emit('mudou')
    }
  } finally {
    salvando.value = false
  }
}

/* O "Receber" abre só depois que esta gaveta terminar de sair: duas gavetas juntas empurram a tela duas vezes. */
let abrirReceberDepois = false

function receberOResto() {
  abrirReceberDepois = true
  aberta.value = false
}

function aoFechar() {
  if (!abrirReceberDepois) return
  abrirReceberDepois = false
  emit('receber')
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.fechar.titulo')"
    icone="ph ph-lock-simple"
    @fechou="aoFechar"
  >
    <form id="fechar-conta" class="eg" novalidate @submit.prevent="fechar">
      <p class="eg__aviso">
        <i class="ph ph-info" aria-hidden="true" />
        <span>{{ t('financeiro.fechar.naoReabre') }}</span>
      </p>

      <!-- Sem saldo: só confirmar -->
      <p v-if="!temSaldo" class="fc2__pronta">
        <i class="ph ph-check-circle" aria-hidden="true" />
        <span>{{ t('financeiro.fechar.paga', { total: reais(conta.totalCentavos) }) }}</span>
      </p>

      <!-- Com saldo: receber o resto ou parcelar -->
      <template v-else>
        <p class="fc2__falta">
          <span>{{ t('financeiro.fechar.falta') }}</span>
          <strong class="ui-num">{{ reais(conta.saldoCentavos) }}</strong>
        </p>

        <section class="eg__grupo">
          <h3 class="eg__grupo-titulo">{{ t('financeiro.fechar.comoFicaSaldo') }}</h3>
          <Button
            type="button"
            severity="secondary"
            outlined
            icon="ph ph-hand-coins"
            :label="t('financeiro.fechar.receberResto')"
            class="fc2__opcao"
            @click="receberOResto"
          />
          <p v-if="!temCliente" class="eg__aviso">
            <i class="ph ph-storefront" aria-hidden="true" />
            <span>{{ t('financeiro.fechar.semClienteSemCrediario') }}</span>
          </p>
        </section>

        <section v-if="temCliente" class="eg__grupo">
          <h3 class="eg__grupo-titulo">{{ t('financeiro.fechar.parcelar') }}</h3>

          <div class="eg__linha">
            <div class="eg__secao">
              <label class="eg__rotulo" for="fc2-parcelas">{{
                t('financeiro.fechar.parcelas')
              }}</label>
              <InputNumber
                v-model="parcelas"
                input-id="fc2-parcelas"
                show-buttons
                button-layout="horizontal"
                increment-button-icon="ph ph-plus"
                decrement-button-icon="ph ph-minus"
                :min="1"
                :max="PARCELAS_DO_CREDIARIO_MAX"
                :disabled="salvando"
              />
            </div>
            <div class="eg__secao">
              <label class="eg__rotulo" for="fc2-intervalo">{{
                t('financeiro.fechar.intervalo')
              }}</label>
              <InputNumber
                v-model="intervalo"
                input-id="fc2-intervalo"
                :min="1"
                :max="INTERVALO_DO_CREDIARIO_MAX"
                :suffix="t('financeiro.fechar.diasSufixo')"
                :disabled="salvando"
              />
            </div>
          </div>

          <div class="eg__secao">
            <span id="fc2-primeiro" class="eg__rotulo">{{
              t('financeiro.fechar.primeiroVencimento')
            }}</span>
            <DatePicker
              v-model="primeiro"
              inline
              :min-date="hoje"
              :max-date="maxPrimeiro"
              :manual-input="false"
              aria-labelledby="fc2-primeiro"
              :disabled="salvando"
            />
            <p v-if="!geraFinanceiro" class="eg__dica">
              {{
                t('financeiro.fechar.limiteDaRecepcao', {
                  dias: PRIMEIRO_VENCIMENTO_LIVRE_DIAS,
                  meses: ULTIMO_VENCIMENTO_LIVRE_MESES,
                })
              }}
            </p>
          </div>

          <div v-if="previa.length" class="eg__secao">
            <span class="eg__rotulo">{{ t('financeiro.fechar.previa') }}</span>
            <ul class="fc2__parcelas">
              <li v-for="p in previa" :key="p.numero">
                <span>{{
                  t('financeiro.fechar.parcelaDe', { n: p.numero, total: previa.length })
                }}</span>
                <span>{{ dataCurta(p.vencimento) }}</span>
                <strong class="ui-num">{{ reais(p.valorCentavos) }}</strong>
              </li>
            </ul>
            <small v-if="ultimoAlemDoLivre" class="eg__invalido">
              {{
                t('financeiro.fechar.ultimoAlemDoLivre', { meses: ULTIMO_VENCIMENTO_LIVRE_MESES })
              }}
            </small>
          </div>
        </section>
      </template>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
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
        v-if="!temSaldo || temCliente"
        type="submit"
        form="fechar-conta"
        icon="ph ph-lock-simple"
        :label="
          temSaldo ? t('financeiro.fechar.fecharEParcelar') : t('financeiro.fechar.confirmar')
        "
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.fc2__pronta,
.fc2__falta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  margin: 0;
  padding: 0.75rem 0.85rem;
  border-radius: 0.85rem;
  font-weight: 650;
}

.fc2__pronta {
  justify-content: flex-start;
  background: var(--ok-fundo);
  color: var(--ok-tinta);
}

.fc2__falta {
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
}

.fc2__opcao {
  justify-self: start;
}

.fc2__parcelas {
  display: grid;
  gap: 0.3rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.fc2__parcelas li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  gap: 1rem;
  padding: 0.5rem 0.75rem;
  border-radius: 0.65rem;
  background: var(--superficie-2);
}
</style>
