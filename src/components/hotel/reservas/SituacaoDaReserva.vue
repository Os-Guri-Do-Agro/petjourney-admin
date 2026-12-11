<script setup lang="ts">
/**
 * O "agora" da reserva, a primeira caixa do detalhe (teste do Luís, 10/12/2026: o detalhe estava
 * "super bagunçado"). O estado em uma frase, quando entra ou sai e, embaixo, o que falta, cada coisa
 * com o caminho para resolver: registrar o comprovante, conferir o que o responsável mandou, marcar
 * que não compareceu. O que a ação principal do alto da tela já resolve (registrar o pagamento,
 * fazer o check-in ou o check-out) aparece sem botão repetido.
 *
 * Reserva que terminou (encerrada, cancelada, não compareceu) fica só com a frase.
 */
import Button from 'primevue/button'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import type { ItemDaAdmissao, ReservaDetalhe } from '@/service/parceiro/hotel-reservas-service'
import { envioDoItem } from '@/service/parceiro/hotel-envios-service'

import {
  type AcaoPrincipal,
  diasEntre,
  haQuanto,
  ICONE_DO_STATUS,
  type Pendencia,
  pendenciasDaReserva,
} from './situacao-da-reserva'
import { useRotulosDasReservas } from './useRotulosDasReservas'

const props = defineProps<{
  reserva: ReservaDetalhe
  /** `AAAA-MM-DD` na parede da casa. */
  hoje: string
  agoraMs: number
  principal: AcaoPrincipal
  podePagamento: boolean
  /** Registrar comprovante e conferir envio (`hotel.reserva`, reserva que ainda muda). */
  podeMexer: boolean
  /** Marcar que não compareceu (`hotel.reserva`, pendente ou confirmada). */
  podeMarcarFalta: boolean
}>()

const emit = defineEmits<{
  registrarComprovante: [pacienteId: string, item: ItemDaAdmissao]
  conferir: [pacienteId: string, item: ItemDaAdmissao]
  naoCompareceu: []
  registrarPagamento: []
}>()

const { t } = useI18n()
const rotulos = useRotulosDasReservas()

const r = computed(() => props.reserva)
const nomeDe = computed(() => new Map(r.value.animais.map((a) => [a.pacienteId, a.nome])))
const pendencias = computed(() => pendenciasDaReserva(r.value, props.hoje))

const vivaOuNaCasa = computed(() =>
  ['PENDENTE', 'CONFIRMADA', 'HOSPEDADO'].includes(r.value.status),
)
const saidaAtrasada = computed(
  () => r.value.status === 'HOSPEDADO' && Date.parse(r.value.saidaPrevista) < props.agoraMs,
)
const travada = computed(() => r.value.admissao.some((a) => !a.liberada))

/** O tom do estado: atenção quando pede ação, ok quando está tudo certo, neutro quando acabou. */
const tom = computed(() => {
  switch (r.value.status) {
    case 'PENDENTE':
      return 'atencao'
    case 'CONFIRMADA':
      return travada.value || pendencias.value.some((p) => p.tipo === 'ENTRADA_PASSOU')
        ? 'atencao'
        : 'ok'
    case 'HOSPEDADO':
      return saidaAtrasada.value ? 'atencao' : 'ok'
    default:
      return 'neutro'
  }
})

/** "quarta, 14 de jan.", no idioma da casa (o "-feira" sai: a frase é de balcão). */
function diaComSemana(iso: string) {
  const [ano, mes, dia] = iso.slice(0, 10).split('-').map(Number)
  return new Intl.DateTimeFormat(rotulos.intl(), {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
    .format(new Date(Date.UTC(ano!, mes! - 1, dia!, 12)))
    .replace(/-feira/g, '')
}

/** "Entra hoje às 08:00", "Sai em 3 dias, sábado, 14 de dez., às 12:00". */
function quando(instante: string, prefixo: 'entra' | 'sai') {
  const dias = diasEntre(props.hoje, instante)
  const hora = instante.slice(11, 16)
  const base = `reservasDoHotel.detalhe.agora.${prefixo}`
  if (dias === 0) return t(`${base}Hoje`, { hora })
  if (dias === 1) return t(`${base}Amanha`, { hora })
  if (dias > 1) return t(`${base}Em`, { n: dias, dia: diaComSemana(instante), hora }, dias)
  return t(`${base}Passou`, { quando: rotulos.quando(instante) })
}

const titulo = computed(() => t(`reservasDoHotel.detalhe.agora.titulo.${r.value.status}`))

const descricao = computed(() => {
  const v = r.value
  switch (v.status) {
    case 'PENDENTE':
      return [
        v.pendenteHaHoras === null
          ? ''
          : v.pendenteHaHoras < 1
            ? t('reservasDoHotel.detalhe.agora.pendenteAgora')
            : t(
                'reservasDoHotel.detalhe.agora.pendenteHa',
                { n: v.pendenteHaHoras },
                v.pendenteHaHoras,
              ),
        quando(v.entradaPrevista, 'entra'),
      ]
        .filter(Boolean)
        .join(' ')
    case 'CONFIRMADA':
      return quando(v.entradaPrevista, 'entra')
    case 'HOSPEDADO':
      return quando(v.saidaPrevista, 'sai')
    case 'ENCERRADA':
      return v.encerradaEm
        ? t('reservasDoHotel.detalhe.agora.saiu', { quando: rotulos.quando(v.encerradaEm) })
        : ''
    case 'CANCELADA':
      return v.canceladaEm
        ? v.motivoCancelamento
          ? t('reservasDoHotel.detalhe.agora.canceladaPor', {
              quando: rotulos.quando(v.canceladaEm),
              motivo: rotulos.motivo(v.motivoCancelamento),
            })
          : t('reservasDoHotel.detalhe.agora.canceladaEm', {
              quando: rotulos.quando(v.canceladaEm),
            })
        : ''
    case 'NAO_COMPARECEU':
      return v.naoCompareceuEm
        ? t('reservasDoHotel.detalhe.agora.naoCompareceu', {
            quando: rotulos.quando(v.naoCompareceuEm),
          })
        : ''
    default:
      return ''
  }
})

const nadaPendente = computed(() =>
  r.value.status === 'HOSPEDADO'
    ? t('reservasDoHotel.detalhe.agora.nadaParaASaida')
    : t('reservasDoHotel.detalhe.agora.nadaParaAEntrada'),
)

/* ---------------------------------------------------------------------------- cada linha */

type Linha = {
  chave: string
  icone: string
  tom: 'risco' | 'atencao' | 'neutro'
  titulo: string
  meta: string
  valor?: string
  acao?: { rotulo: string; icone: string; fazer: () => void }
}

function doItem(p: Extract<Pendencia, { item: ItemDaAdmissao }>) {
  return t('reservasDoHotel.detalhe.agora.doAnimal', {
    exigencia: rotulos.exigencia(p.item.kind),
    animal: nomeDe.value.get(p.pacienteId) ?? '',
  })
}

function linha(p: Pendencia): Linha {
  const base = 'reservasDoHotel.detalhe.agora.pendencia'
  switch (p.tipo) {
    case 'ENTRADA_PASSOU':
      return {
        chave: p.tipo,
        icone: 'ph ph-door-open',
        tom: 'atencao',
        titulo: t(`${base}.entradaPassou`),
        meta: t(`${base}.entradaPassouMeta`),
        acao: props.podeMarcarFalta
          ? {
              rotulo: t('reservasDoHotel.detalhe.naoCompareceu'),
              icone: 'ph ph-user-minus',
              fazer: () => emit('naoCompareceu'),
            }
          : undefined,
      }
    case 'SINAL':
      return {
        chave: p.tipo,
        icone: 'ph ph-coins',
        tom: 'atencao',
        titulo: t(`${base}.sinal`),
        meta: t(`${base}.sinalMeta`, {
          sinal: rotulos.dinheiro(p.sinalCentavos),
          pago: rotulos.dinheiro(p.pagoCentavos),
        }),
        valor: rotulos.dinheiro(p.faltaCentavos),
        acao:
          props.podePagamento && props.principal !== 'PAGAMENTO'
            ? {
                rotulo: t('reservasDoHotel.pagamento.titulo'),
                icone: 'ph ph-money',
                fazer: () => emit('registrarPagamento'),
              }
            : undefined,
      }
    case 'ENVIO': {
      const envio = envioDoItem(p.item)
      return {
        chave: `${p.tipo}-${p.pacienteId}-${p.item.kind}`,
        icone: 'ph ph-tray-arrow-down',
        tom: 'atencao',
        titulo: doItem(p),
        meta: t(`${base}.envioMeta`, {
          ha: envio ? haQuanto(envio.enviadoEm, props.agoraMs, rotulos.intl()) : '',
        }),
        acao: props.podeMexer
          ? {
              rotulo: t(`${base}.conferir`),
              icone: 'ph ph-magnifying-glass-plus',
              fazer: () => emit('conferir', p.pacienteId, p.item),
            }
          : undefined,
      }
    }
    case 'DOCUMENTO':
    case 'VENCE_DURANTE': {
      const situacao = rotulos.situacao(p.item.situacao)
      const folga =
        p.tipo === 'VENCE_DURANTE' && p.item.diasDeFolga !== null
          ? t(
              'reservasDoHotel.admissao.venceAntes',
              { n: Math.abs(p.item.diasDeFolga) },
              Math.abs(p.item.diasDeFolga),
            )
          : ''
      return {
        chave: `${p.tipo}-${p.pacienteId}-${p.item.kind}`,
        icone: p.item.bloqueia && p.tipo === 'DOCUMENTO' ? 'ph ph-file-x' : 'ph ph-clock-countdown',
        tom: p.item.bloqueia && p.tipo === 'DOCUMENTO' ? 'risco' : 'atencao',
        titulo: doItem(p),
        meta:
          p.tipo === 'VENCE_DURANTE'
            ? [situacao, folga].filter(Boolean).join(': ')
            : t(p.item.bloqueia ? `${base}.impede` : `${base}.soAvisa`, { situacao }),
        acao: props.podeMexer
          ? {
              rotulo: t('reservasDoHotel.admissao.registrar'),
              icone: 'ph ph-file-arrow-up',
              fazer: () => emit('registrarComprovante', p.pacienteId, p.item),
            }
          : undefined,
      }
    }
    case 'SALDO':
      return {
        chave: p.tipo,
        icone: 'ph ph-wallet',
        tom: 'neutro',
        titulo: t(`${base}.saldo`),
        meta:
          r.value.status === 'HOSPEDADO' ? t(`${base}.saldoNaSaida`) : t(`${base}.saldoAteASaida`),
        valor: rotulos.dinheiro(p.saldoCentavos),
        acao:
          props.podePagamento && props.principal !== 'PAGAMENTO' && r.value.status !== 'HOSPEDADO'
            ? {
                rotulo: t('reservasDoHotel.pagamento.titulo'),
                icone: 'ph ph-money',
                fazer: () => emit('registrarPagamento'),
              }
            : undefined,
      }
  }
}

const linhas = computed(() => pendencias.value.map(linha))
</script>

<template>
  <section class="ui-folha ui-cartao sr" aria-labelledby="sr-titulo" data-situacao-da-reserva>
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho ui-ladrilho--g" :class="`ui-ladrilho--${tom}`" aria-hidden="true">
        <i :class="ICONE_DO_STATUS[reserva.status]" />
      </span>
      <span class="ui-cartao__titulos">
        <h2 id="sr-titulo" class="ui-cartao__titulo sr__titulo">{{ titulo }}</h2>
        <p v-if="descricao" class="ui-cartao__descricao sr__descricao">{{ descricao }}</p>
      </span>
    </header>

    <template v-if="vivaOuNaCasa">
      <div v-if="linhas.length" class="sr__falta">
        <h3 class="sr__subtitulo">{{ t('reservasDoHotel.detalhe.agora.falta') }}</h3>
        <ul class="ui-lista">
          <li v-for="l in linhas" :key="l.chave" class="ui-linha sr__linha">
            <span
              class="ui-ladrilho ui-ladrilho--p"
              :class="`ui-ladrilho--${l.tom}`"
              aria-hidden="true"
            >
              <i :class="l.icone" />
            </span>
            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo">{{ l.titulo }}</strong>
              <span class="ui-linha__meta">{{ l.meta }}</span>
            </span>
            <span class="ui-linha__fim sr__fim">
              <strong v-if="l.valor" class="ui-num sr__valor">{{ l.valor }}</strong>
              <Button
                v-if="l.acao"
                type="button"
                size="small"
                severity="secondary"
                outlined
                :icon="l.acao.icone"
                :label="l.acao.rotulo"
                @click="l.acao.fazer"
              />
            </span>
          </li>
        </ul>
      </div>
      <p v-else class="sr__tudo-certo">
        <i class="ph ph-check-circle" aria-hidden="true" />
        {{ nadaPendente }}
      </p>
    </template>
  </section>
</template>

<style scoped>
.sr__titulo {
  font-size: 18px;
}

.sr__descricao {
  color: var(--tinta);
  font-size: 14px;
}

.sr__falta {
  display: grid;
  gap: 4px;
}

.sr__subtitulo {
  margin: 14px 0 2px;
  padding-inline: 10px;
  color: var(--tinta-2);
  font-size: 12px;
  font-weight: 650;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.sr__linha {
  align-items: center;
  gap: 12px;
}

.sr__fim {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px 14px;
}

.sr__valor {
  color: var(--tinta);
  font-size: 15px;
  font-weight: 650;
}

.sr__tudo-certo {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 14px 0 0;
  padding-inline: 10px;
  color: var(--tinta);
  font-size: 14px;
}

.sr__tudo-certo i {
  color: var(--ok-tinta);
  font-size: 18px;
}
</style>
