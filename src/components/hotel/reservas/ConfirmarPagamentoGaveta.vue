<script setup lang="ts">
/**
 * Registrar pagamento (E7-02a, guia e7 16). A API recebe o **total pago até agora**, não o valor
 * desta vez (pagou 105,00 de sinal e depois mais 50,00: o total é 155,00). A reserva só confirma
 * com o pago cobrindo o sinal (`CONFIRMACAO_SEM_SINAL`). Só `hotel.valores`.
 *
 * Desde o teste do Luís (10/12/2026, "não entendi o que é o sinal... praticamente não consegui
 * finalizar o pagamento"), a pessoa diz só **quanto está pagando agora** (`QuantoPagaAgora`): o
 * resumo explica o sinal, os atalhos preenchem o valor e o efeito diz, antes de registrar, se a
 * reserva confirma. A gaveta soma o que já tinha entrado e manda o acumulado.
 *
 * Baixar o total (o lançamento errado) é a "correção", em um botão embaixo do valor: o total pago
 * corrigido e o motivo. Depois de confirmada, baixar não desconfirma (a reserva avisa que ficou
 * abaixo do sinal).
 *
 * Com a forma (PJ-OJJOMM): para quem opera o caixa, o que entra agora pede a forma e vai junto como
 * `pagamento`, com a `versao` que a tela leu. Se o pago mudou por fora (um estorno na conta), a API
 * responde `RESERVA_ALTERADA`: a reserva é relida e a gaveta mostra o pago novo. Baixar o total de
 * reserva com conta é estorno na conta (`RESERVA_PAGAMENTO_NA_CONTA`): o botão leva até ela.
 */
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import Textarea from 'primevue/textarea'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  confirmarReserva,
  MOTIVO_MAX,
  MOTIVO_MIN,
  type Reserva,
  type ReservaDetalhe,
} from '@/service/parceiro/hotel-reservas-service'

import FormaDoPagamentoDoHotel from './FormaDoPagamentoDoHotel.vue'
import { levarAoPrimeiroErro } from './levar-ao-campo'
import QuantoPagaAgora from './QuantoPagaAgora.vue'
import { usePagamentoDoHotel } from './usePagamentoDoHotel'
import { useRotulosDasReservas } from './useRotulosDasReservas'

const props = defineProps<{
  reserva: ReservaDetalhe
  /** Quem vê a conta da reserva (`caixa.operar`, reserva com conta): o erro do estorno leva até ela. */
  podeAbrirConta?: boolean
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{
  /** O aviso do que mudou e a reserva que a API devolveu (o estado e o pago novos). */
  registrado: [recado: string, reserva: Reserva]
  alterada: []
  abrirConta: []
}>()

const { t } = useI18n()
const rotulos = useRotulosDasReservas()
const { parceiroQuery } = useParceiroPortal()
const pagamentoDoHotel = usePagamentoDoHotel()
const { escolha } = pagamentoDoHotel
const forma = ref<InstanceType<typeof FormaDoPagamentoDoHotel> | null>(null)
const quanto = ref<InstanceType<typeof QuantoPagaAgora> | null>(null)
const formulario = ref<HTMLFormElement | null>(null)

/** `pagar`: o que entra agora. `corrigir`: baixar o total pago, com o motivo. */
const modo = ref<'pagar' | 'corrigir'>('pagar')
const agora = ref<number | null>(null)
const corrigido = ref<number | null>(null)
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
const total = computed(() => props.reserva.orcamento?.totalCentavos ?? 0)

watch(aberta, (abriu) => {
  if (!abriu) return
  modo.value = 'pagar'
  corrigido.value = pagoAntes.value / 100
  motivo.value = ''
  tentou.value = false
  erro.value = ''
  aviso.value = ''
  irParaAConta.value = false
  relendo.value = false
  pediuAConta = false
  pagamentoDoHotel.preparar()
})

/*
 * A reserva relida: os números e o valor voltam ao pago novo, para a pessoa conferir antes de cobrar.
 * Depois da renderização, para o "quanto paga agora" já ter recebido a reserva nova.
 */
watch(
  () => props.reserva.versao,
  () => {
    if (!aberta.value || !relendo.value) return
    relendo.value = false
    quanto.value?.preparar()
    corrigido.value = pagoAntes.value / 100
    erro.value = ''
    aviso.value = t('reservasDoHotel.pagamento.alterada', {
      pago: rotulos.dinheiro(pagoAntes.value),
    })
  },
  { flush: 'post' },
)

/** O total que vai para a API: o pago de antes mais o de agora, ou o corrigido. */
const novoTotal = computed(() => {
  if (modo.value === 'corrigir')
    return corrigido.value === null ? null : Math.round(corrigido.value * 100)
  return agora.value === null ? null : pagoAntes.value + Math.max(0, agora.value)
})
/** O que entra agora (é ele que vira pagamento na conta, com a forma). */
const entra = computed(() => (modo.value === 'pagar' ? Math.max(0, agora.value ?? 0) : 0))
const baixando = computed(
  () => modo.value === 'corrigir' && novoTotal.value !== null && novoTotal.value < pagoAntes.value,
)
const motivoValido = computed(() => {
  const n = motivo.value.trim().length
  return !baixando.value || (n >= MOTIVO_MIN && n <= MOTIVO_MAX)
})
const faltaCorrigido = computed(() => tentou.value && modo.value === 'corrigir' && !baixando.value)
const faltaMotivo = computed(() => tentou.value && baixando.value && !motivoValido.value)

async function trocarModo(qual: 'pagar' | 'corrigir') {
  modo.value = qual
  tentou.value = false
  erro.value = ''
  corrigido.value = pagoAntes.value / 100
  motivo.value = ''
  await nextTick()
  if (qual === 'corrigir') document.getElementById('pg-total')?.focus()
}

/** O aviso que volta para o detalhe: o que entrou e o que isso fez com a reserva. */
function recado(feita: Reserva) {
  if (modo.value === 'corrigir')
    return t('reservasDoHotel.pagamento.corrigido', {
      pago: rotulos.dinheiro(feita.pagoCentavos ?? novoTotal.value ?? 0),
    })
  const partes = [
    t('reservasDoHotel.pagamento.feitoValor', { valor: rotulos.dinheiro(entra.value) }),
  ]
  if (props.reserva.status === 'PENDENTE' && feita.status === 'CONFIRMADA')
    partes.push(t('reservasDoHotel.pagamento.feitoConfirmada'))
  const saldo = feita.saldoCentavos ?? Math.max(0, total.value - (feita.pagoCentavos ?? 0))
  partes.push(
    saldo > 0
      ? t('reservasDoHotel.pagamento.feitoFalta', { falta: rotulos.dinheiro(saldo) })
      : t('reservasDoHotel.pagamento.feitoQuitada'),
  )
  return partes.join(' ')
}

async function registrar() {
  tentou.value = true
  erro.value = ''
  irParaAConta.value = false
  const semValor = modo.value === 'pagar' && entra.value <= 0
  if (
    novoTotal.value === null ||
    semValor ||
    faltaCorrigido.value ||
    !motivoValido.value ||
    pagamentoDoHotel.falta(entra.value)
  ) {
    await levarAoPrimeiroErro(formulario.value)
    return
  }
  salvando.value = true
  try {
    const pagamento = pagamentoDoHotel.pagamento(entra.value)
    const feita = await confirmarReserva(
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
    const texto = recado(feita)
    aberta.value = false
    emit('registrado', texto, feita)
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
    await nextTick()
    formulario.value
      ?.querySelector('[data-erro-do-pagamento]')
      ?.scrollIntoView?.({ block: 'nearest' })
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

const rotuloDoBotao = computed(() =>
  modo.value === 'corrigir'
    ? t('reservasDoHotel.pagamento.salvarCorrecao')
    : entra.value > 0
      ? t('reservasDoHotel.pagamento.registrarValor', { valor: rotulos.dinheiro(entra.value) })
      : t('reservasDoHotel.pagamento.registrar'),
)
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="
      modo === 'corrigir'
        ? t('reservasDoHotel.pagamento.corrigirTitulo')
        : t('reservasDoHotel.pagamento.titulo')
    "
    icone="ph ph-money"
    largura="32rem"
    @fechou="aoFechar"
  >
    <form
      id="pagamento-da-reserva"
      ref="formulario"
      class="eg"
      novalidate
      @submit.prevent="registrar"
    >
      <template v-if="modo === 'pagar'">
        <QuantoPagaAgora
          ref="quanto"
          v-model="agora"
          :total-centavos="total"
          :pago-centavos="pagoAntes"
          :sinal-centavos="reserva.orcamento?.sinalCentavos ?? null"
          :sinal-percentual="reserva.politica.sinalPercentual ?? null"
          :status="reserva.status"
          :tentou="tentou"
          :desligado="salvando"
          prefixo="pg"
        />
        <FormaDoPagamentoDoHotel
          v-if="pagamentoDoHotel.levaForma(entra)"
          ref="forma"
          v-model="escolha"
          :valor-centavos="entra"
          :tentou="tentou"
          :desligado="salvando"
          prefixo="pg"
        />
      </template>

      <template v-else>
        <p class="eg__dica">
          {{ t('reservasDoHotel.pagamento.corrigirDica', { pago: rotulos.dinheiro(pagoAntes) }) }}
        </p>
        <section class="eg__secao" :data-campo-com-erro="faltaCorrigido ? '' : undefined">
          <label class="eg__rotulo" for="pg-total">{{
            t('reservasDoHotel.pagamento.totalCorrigido')
          }}</label>
          <InputNumber
            v-model="corrigido"
            input-id="pg-total"
            mode="currency"
            currency="BRL"
            :locale="rotulos.intl()"
            :min="0"
            :invalid="faltaCorrigido"
            :disabled="salvando"
          />
          <small v-if="faltaCorrigido" class="eg__invalido" role="alert">
            <i class="ph ph-warning-circle pg__icone" aria-hidden="true" />
            {{
              t('reservasDoHotel.pagamento.corrigirMenor', { pago: rotulos.dinheiro(pagoAntes) })
            }}
          </small>
        </section>
        <section
          v-if="baixando"
          class="eg__secao"
          :data-campo-com-erro="faltaMotivo ? '' : undefined"
        >
          <label class="eg__rotulo" for="pg-motivo">{{
            t('reservasDoHotel.pagamento.motivo')
          }}</label>
          <Textarea
            id="pg-motivo"
            v-model="motivo"
            rows="2"
            auto-resize
            :maxlength="MOTIVO_MAX"
            :invalid="faltaMotivo"
            :disabled="salvando"
          />
          <small v-if="faltaMotivo" class="eg__invalido" role="alert">
            <i class="ph ph-warning-circle pg__icone" aria-hidden="true" />
            {{ t('reservasDoHotel.pagamento.motivoDica', { min: MOTIVO_MIN }) }}
          </small>
          <small v-else class="eg__dica">{{
            t('reservasDoHotel.pagamento.motivoDica', { min: MOTIVO_MIN })
          }}</small>
        </section>
      </template>

      <p v-if="aviso" class="eg__aviso" role="status" data-pago-mudou>
        <i class="ph ph-arrows-clockwise" aria-hidden="true" />
        <span>{{ aviso }}</span>
      </p>
      <div v-if="erro" class="pg__erro" role="alert" data-erro-do-pagamento>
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

      <Button
        v-if="pagoAntes > 0 || modo === 'corrigir'"
        type="button"
        severity="secondary"
        outlined
        size="small"
        class="pg__trocar"
        :icon="modo === 'pagar' ? 'ph ph-pencil-simple' : 'ph ph-arrow-left'"
        :label="
          modo === 'pagar'
            ? t('reservasDoHotel.pagamento.corrigirAcao')
            : t('reservasDoHotel.pagamento.voltarAPagar')
        "
        :disabled="salvando"
        data-corrigir-total
        @click="trocarModo(modo === 'pagar' ? 'corrigir' : 'pagar')"
      />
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
        :label="rotuloDoBotao"
        :loading="salvando"
        data-registrar
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.pg__erro {
  display: grid;
  gap: 0.6rem;
  justify-items: start;
}

.pg__trocar {
  justify-self: start;
}

.pg__icone {
  margin-inline-end: 4px;
  vertical-align: -2px;
}
</style>
