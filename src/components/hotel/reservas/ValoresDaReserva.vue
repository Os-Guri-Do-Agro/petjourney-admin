<script setup lang="ts">
/**
 * Os valores da reserva no detalhe (teste do Luís, 10/12/2026: "não entendi o que é o sinal"). Era
 * uma frase só ("Total R$ 360,00 · sinal R$ 108,00 · pago R$ 0,00 · saldo R$ 360,00") e a lista do
 * orçamento. Agora os quatro números lado a lado, a barra que mostra o sinal como um pedaço do
 * total, uma frase que diz para que serve o sinal, o cálculo e o livro de pagamentos.
 *
 * Só aparece para quem vê dinheiro (`hotel.valores`: sem ela o orçamento não vem na resposta).
 */
import Button from 'primevue/button'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import type { ReservaDetalhe } from '@/service/parceiro/hotel-reservas-service'

import BarraDoPagamento from './BarraDoPagamento.vue'
import type { AcaoPrincipal } from './situacao-da-reserva'
import { useRotulosDasReservas } from './useRotulosDasReservas'

const props = defineProps<{
  reserva: ReservaDetalhe
  principal: AcaoPrincipal
  /** Registrar pagamento (`hotel.valores`, reserva que ainda muda). */
  podePagamento: boolean
  /** A conta da reserva no financeiro (`caixa.operar`, depois de confirmada). */
  podeVerConta: boolean
}>()

const emit = defineEmits<{ registrarPagamento: []; abrirConta: [] }>()

const { t } = useI18n()
const rotulos = useRotulosDasReservas()

const r = computed(() => props.reserva)
const encerrada = computed(() => r.value.status === 'ENCERRADA' && Boolean(r.value.orcamentoFinal))
const orcamento = computed(() =>
  encerrada.value ? r.value.orcamentoFinal! : (r.value.orcamento ?? null),
)
const total = computed(() =>
  encerrada.value
    ? (r.value.totalFinalCentavos ?? r.value.orcamentoFinal!.totalCentavos)
    : (r.value.orcamento?.totalCentavos ?? 0),
)
const sinal = computed(() => r.value.orcamento?.sinalCentavos ?? 0)
const pago = computed(() => r.value.pagoCentavos ?? 0)
const falta = computed(() => Math.max(0, r.value.saldoCentavos ?? total.value - pago.value))

const vivaOuNaCasa = computed(() =>
  ['PENDENTE', 'CONFIRMADA', 'HOSPEDADO'].includes(r.value.status),
)

/** O sinal só conta antes da entrada (e na cancelada, para o acerto). */
const mostraSinal = computed(
  () =>
    sinal.value > 0 &&
    ['PENDENTE', 'CONFIRMADA', 'CANCELADA', 'NAO_COMPARECEU'].includes(r.value.status),
)
const explicaSinal = computed(
  () => sinal.value > 0 && ['PENDENTE', 'CONFIRMADA'].includes(r.value.status),
)
/* Na que terminou sem nada pago, não há acerto: o selo do sinal só faria barulho. */
const abaixoDoSinal = computed(
  () =>
    r.value.status !== 'PENDENTE' &&
    mostraSinal.value &&
    Boolean(r.value.abaixoDoSinal) &&
    (vivaOuNaCasa.value || pago.value > 0),
)

const numeros = computed(() => [
  {
    chave: 'total',
    rotulo: encerrada.value
      ? t('reservasDoHotel.orcamento.totalFinal')
      : t('reservasDoHotel.orcamento.total'),
    valor: total.value,
  },
  ...(mostraSinal.value
    ? [{ chave: 'sinal', rotulo: t('reservasDoHotel.orcamento.sinal'), valor: sinal.value }]
    : []),
  { chave: 'pago', rotulo: t('reservasDoHotel.orcamento.pago'), valor: pago.value },
  ...(['CANCELADA', 'NAO_COMPARECEU'].includes(r.value.status)
    ? []
    : [{ chave: 'falta', rotulo: t('reservasDoHotel.orcamento.falta'), valor: falta.value }]),
])

const pagamentos = computed(() => r.value.pagamentos ?? [])
</script>

<template>
  <section
    v-if="orcamento"
    class="ui-folha ui-cartao vr"
    aria-labelledby="vr-titulo"
    data-valores-da-reserva
  >
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-receipt" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="vr-titulo" class="ui-cartao__titulo">
          {{ t('reservasDoHotel.orcamento.titulo') }}
        </h2>
      </span>
      <span v-if="podeVerConta" class="ui-cartao__acoes">
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-receipt"
          :label="t('financeiro.contaDaOrigem.botao')"
          data-botao-conta
          @click="emit('abrirConta')"
        />
      </span>
    </header>

    <div class="vr__corpo">
      <dl class="vr__numeros">
        <div
          v-for="n in numeros"
          :key="n.chave"
          class="vr__numero"
          :class="`vr__numero--${n.chave}`"
        >
          <dt>{{ n.rotulo }}</dt>
          <dd class="ui-num">{{ rotulos.dinheiro(n.valor) }}</dd>
        </div>
      </dl>

      <BarraDoPagamento
        v-if="vivaOuNaCasa && total > 0"
        class="vr__barra"
        :total-centavos="total"
        :pago-centavos="pago"
        :sinal-centavos="explicaSinal ? sinal : null"
      />

      <p v-if="explicaSinal" class="vr__sinal">
        <i class="ph ph-info" aria-hidden="true" />
        <span>{{
          typeof reserva.politica.sinalPercentual === 'number'
            ? t('reservasDoHotel.orcamento.sinalExplica', {
                p: reserva.politica.sinalPercentual,
              })
            : t('reservasDoHotel.orcamento.sinalExplicaSemPercentual')
        }}</span>
      </p>
      <p v-if="abaixoDoSinal" class="vr__aviso">
        <span class="ui-selo ui-selo--atencao">{{
          t('reservasDoHotel.orcamento.abaixoDoSinal')
        }}</span>
      </p>
      <p v-if="encerrada && reserva.diariasFinais !== null" class="vr__nota">
        {{
          t('reservasDoHotel.orcamento.fechadoNaSaida', {
            diarias: rotulos.diarias(reserva.diariasFinais),
          })
        }}
      </p>

      <div class="vr__parte">
        <h3 class="vr__subtitulo">{{ t('reservasDoHotel.orcamento.calculo') }}</h3>
        <ul class="ui-lista">
          <li v-for="(l, i) in orcamento.linhas" :key="i" class="ui-linha">
            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo">{{ rotulos.linha(l) }}</strong>
              <span class="ui-linha__meta ui-num">{{
                `${l.quantidade} × ${rotulos.dinheiro(l.unitarioCentavos)}`
              }}</span>
            </span>
            <span class="ui-linha__fim vr__valor ui-num">{{
              rotulos.dinheiro(l.totalCentavos)
            }}</span>
          </li>
        </ul>
      </div>

      <div class="vr__parte">
        <h3 class="vr__subtitulo">{{ t('reservasDoHotel.orcamento.pagamentos') }}</h3>
        <ul v-if="pagamentos.length" class="ui-lista">
          <li v-for="(p, i) in pagamentos" :key="i" class="ui-linha">
            <span
              class="ui-ladrilho ui-ladrilho--p"
              :class="p.deltaCentavos >= 0 ? 'ui-ladrilho--ok' : 'ui-ladrilho--neutro'"
              aria-hidden="true"
            >
              <i :class="p.deltaCentavos >= 0 ? 'ph ph-arrow-down-left' : 'ph ph-arrow-up-right'" />
            </span>
            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo">{{
                t(
                  p.deltaCentavos >= 0
                    ? 'reservasDoHotel.orcamento.entrou'
                    : 'reservasDoHotel.orcamento.baixou',
                  { valor: rotulos.dinheiro(Math.abs(p.deltaCentavos)) },
                )
              }}</strong>
              <span class="ui-linha__meta">{{
                [
                  rotulos.quando(p.registradoEm),
                  t('reservasDoHotel.orcamento.totalDepois', {
                    valor: rotulos.dinheiro(p.totalDepoisCentavos),
                  }),
                  p.motivo ?? '',
                ]
                  .filter(Boolean)
                  .join(' · ')
              }}</span>
            </span>
          </li>
        </ul>
        <div v-else class="vr__vazio">
          <span class="ui-ladrilho ui-ladrilho--p ui-ladrilho--neutro" aria-hidden="true">
            <i class="ph ph-coins" />
          </span>
          <span class="vr__vazio-texto">
            <strong>{{ t('reservasDoHotel.orcamento.semPagamentos') }}</strong>
            <span>{{
              reserva.status === 'PENDENTE'
                ? t('reservasDoHotel.orcamento.semPagamentosPendente')
                : t('reservasDoHotel.orcamento.semPagamentosDica')
            }}</span>
          </span>
          <Button
            v-if="podePagamento"
            type="button"
            size="small"
            :severity="principal === 'PAGAMENTO' ? 'secondary' : undefined"
            :outlined="principal === 'PAGAMENTO'"
            icon="ph ph-money"
            :label="t('reservasDoHotel.pagamento.titulo')"
            @click="emit('registrarPagamento')"
          />
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.vr__corpo {
  display: grid;
  gap: 16px;
  padding-top: 16px;
}

/* Os números soltos na caixa (o dado não ganha caixa própria): dois por linha na coluna do lado. */
.vr__numeros {
  display: grid;
  gap: 14px 16px;
  margin: 0;
  padding-inline: 10px;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
}

.vr__numero {
  display: grid;
  gap: 2px;
}

.vr__numero dt {
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 600;
}

.vr__numero dd {
  margin: 0;
  color: var(--tinta);
  font-size: 16px;
  font-weight: 650;
  letter-spacing: -0.01em;
}

/* A barra e as notas no mesmo recuo dos números e das linhas da caixa. */
.vr__barra {
  margin-inline: 10px;
}

.vr__sinal {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  color: var(--tinta);
  font-size: 13.5px;
  line-height: 1.5;
}

.vr__sinal i {
  margin-top: 2px;
  color: var(--tinta-2);
  font-size: 16px;
}

.vr__sinal,
.vr__aviso,
.vr__nota {
  padding-inline: 10px;
}

.vr__aviso,
.vr__nota {
  margin: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.vr__parte {
  display: grid;
  gap: 2px;
}

.vr__subtitulo {
  margin: 4px 0 2px;
  padding-inline: 10px;
  color: var(--tinta-2);
  font-size: 12px;
  font-weight: 650;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.vr__valor {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 650;
}

.vr__vazio {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 12px;
  padding: 12px 10px 4px;
}

.vr__vazio-texto {
  display: grid;
  min-width: 12rem;
  flex: 1 1 0;
  gap: 2px;
  color: var(--tinta-2);
  font-size: 13.5px;
  line-height: 1.45;
}

.vr__vazio-texto strong {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 650;
}
</style>
