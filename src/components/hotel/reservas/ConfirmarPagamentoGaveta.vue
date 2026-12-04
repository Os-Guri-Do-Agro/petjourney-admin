<script setup lang="ts">
/**
 * Registrar pagamento (E7-02a, guia e7 16): manda o **total pago até agora**, não o valor desta vez
 * (pagou 105,00 de sinal e depois mais 50,00: o total é 155,00). A reserva só confirma com o pago
 * cobrindo o sinal (`CONFIRMACAO_SEM_SINAL`). Baixar o total pede motivo; depois de confirmada,
 * baixar não desconfirma (a reserva avisa que ficou abaixo do sinal). Só `hotel.valores`.
 *
 * Com a forma (PJ-OJJOMM): para quem opera o caixa, o que entra agora (a diferença do total) pede a
 * forma e vai junto como `pagamento`, com a `versao` que a tela leu. Se o pago mudou por fora (um
 * estorno na conta), a API responde `RESERVA_ALTERADA`: a reserva é relida e a gaveta mostra o pago
 * novo. Baixar o total de reserva com conta é estorno na conta (`RESERVA_PAGAMENTO_NA_CONTA`): o
 * botão leva até ela.
 */
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import Textarea from 'primevue/textarea'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import FormaDoPagamento from '@/components/financeiro/FormaDoPagamento.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  confirmarReserva,
  MOTIVO_MAX,
  MOTIVO_MIN,
  type ReservaDetalhe,
} from '@/service/parceiro/hotel-reservas-service'

import { usePagamentoDoHotel } from './usePagamentoDoHotel'
import { useRotulosDasReservas } from './useRotulosDasReservas'

const props = defineProps<{
  reserva: ReservaDetalhe
  /** Quem vê a conta da reserva (`caixa.operar`, reserva com conta): o erro do estorno leva até ela. */
  podeAbrirConta?: boolean
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ registrado: []; alterada: []; abrirConta: [] }>()

const { t } = useI18n()
const rotulos = useRotulosDasReservas()
const { parceiroQuery } = useParceiroPortal()
const pagamentoDoHotel = usePagamentoDoHotel()
const { escolha } = pagamentoDoHotel
const forma = ref<InstanceType<typeof FormaDoPagamento> | null>(null)

const total = ref<number | null>(null)
const motivo = ref('')
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const aviso = ref('')
const irParaAConta = ref(false)
/* Esperando a reserva relida depois do RESERVA_ALTERADA. */
const relendo = ref(false)
let pediuAConta = false

const pagoAntes = computed(() => props.reserva.pagoCentavos ?? 0)

watch(aberta, (agora) => {
  if (!agora) return
  total.value = pagoAntes.value / 100
  motivo.value = ''
  tentou.value = false
  erro.value = ''
  aviso.value = ''
  irParaAConta.value = false
  relendo.value = false
  pediuAConta = false
  pagamentoDoHotel.preparar()
})

/* A reserva relida: o total volta ao pago novo, para a pessoa conferir antes de cobrar. */
watch(
  () => props.reserva.versao,
  () => {
    if (!aberta.value || !relendo.value) return
    relendo.value = false
    total.value = pagoAntes.value / 100
    erro.value = ''
    aviso.value = t('reservasDoHotel.pagamento.alterada', {
      pago: rotulos.dinheiro(pagoAntes.value),
    })
  },
)

const novoTotal = computed(() => (total.value === null ? null : Math.round(total.value * 100)))
const baixando = computed(() => novoTotal.value !== null && novoTotal.value < pagoAntes.value)
/** O que entra agora: a diferença para o pago de antes (é ela que vira pagamento na conta). */
const entra = computed(() => (novoTotal.value === null ? 0 : novoTotal.value - pagoAntes.value))
const motivoValido = computed(() => {
  const n = motivo.value.trim().length
  return !baixando.value || (n >= MOTIVO_MIN && n <= MOTIVO_MAX)
})

async function registrar() {
  tentou.value = true
  erro.value = ''
  irParaAConta.value = false
  if (novoTotal.value === null || !motivoValido.value || pagamentoDoHotel.falta(entra.value)) return
  salvando.value = true
  try {
    const pagamento = pagamentoDoHotel.pagamento(entra.value)
    await confirmarReserva(
      props.reserva.id,
      {
        pagoCentavos: novoTotal.value,
        versao: props.reserva.versao,
        ...(baixando.value ? { motivo: motivo.value.trim() } : {}),
        ...(pagamento ? { pagamento } : {}),
      },
      parceiroQuery(),
    )
    pagamentoDoHotel.encerrarAcao()
    aberta.value = false
    emit('registrado')
  } catch (err) {
    const lido = pagamentoDoHotel.lerErro(err, t('cadastro.erros.salvar'))
    erro.value = lido.mensagem
    aviso.value = ''
    irParaAConta.value = lido.irParaAConta && Boolean(props.podeAbrirConta)
    if (lido.caixaFechado) forma.value?.caixaFechou()
    if (lido.recarregar) {
      relendo.value = true
      emit('alterada')
    }
  } finally {
    salvando.value = false
  }
}

/* A conta abre depois que esta gaveta some (duas gavetas ao mesmo tempo se atrapalham). */
function irParaConta() {
  pediuAConta = true
  aberta.value = false
}

function aoFechar() {
  if (!pediuAConta) return
  pediuAConta = false
  emit('abrirConta')
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('reservasDoHotel.pagamento.titulo')"
    icone="ph ph-money"
    @fechou="aoFechar"
  >
    <form id="pagamento-da-reserva" class="eg" novalidate @submit.prevent="registrar">
      <p v-if="reserva.orcamento" class="eg__dica">
        {{
          t('reservasDoHotel.pagamento.contexto', {
            total: rotulos.dinheiro(reserva.orcamento.totalCentavos),
            sinal: rotulos.dinheiro(reserva.orcamento.sinalCentavos),
            pago: rotulos.dinheiro(pagoAntes),
          })
        }}
      </p>
      <section class="eg__secao">
        <label class="eg__rotulo" for="pg-total">{{
          t('reservasDoHotel.pagamento.totalPago')
        }}</label>
        <InputNumber
          v-model="total"
          input-id="pg-total"
          mode="currency"
          currency="BRL"
          :locale="rotulos.intl()"
          :min="0"
          :invalid="tentou && total === null"
          :disabled="salvando"
        />
        <small class="eg__dica">{{ t('reservasDoHotel.pagamento.totalDica') }}</small>
      </section>
      <section v-if="baixando" class="eg__secao">
        <label class="eg__rotulo" for="pg-motivo">{{
          t('reservasDoHotel.pagamento.motivo')
        }}</label>
        <Textarea
          id="pg-motivo"
          v-model="motivo"
          rows="2"
          auto-resize
          :maxlength="MOTIVO_MAX"
          :invalid="tentou && !motivoValido"
          :disabled="salvando"
        />
        <small class="eg__dica">{{
          t('reservasDoHotel.pagamento.motivoDica', { min: MOTIVO_MIN })
        }}</small>
      </section>
      <FormaDoPagamento
        v-if="pagamentoDoHotel.levaForma(entra)"
        ref="forma"
        v-model="escolha"
        :valor-centavos="entra"
        :tentou="tentou"
        :desligado="salvando"
        prefixo="pg"
      />
      <p v-if="aviso" class="eg__aviso" role="status" data-pago-mudou>
        <i class="ph ph-arrows-clockwise" aria-hidden="true" />
        <span>{{ aviso }}</span>
      </p>
      <div v-if="erro" class="cp__erro" role="alert">
        <p class="eg__erro">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
        </p>
        <Button
          v-if="irParaAConta"
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-receipt"
          :label="t('reservasDoHotel.pagamento.abrirConta')"
          data-ir-para-a-conta
          @click="irParaConta"
        />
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
        form="pagamento-da-reserva"
        icon="ph ph-check"
        :label="t('reservasDoHotel.pagamento.registrar')"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.cp__erro {
  display: grid;
  gap: 0.6rem;
  justify-items: start;
}
</style>
