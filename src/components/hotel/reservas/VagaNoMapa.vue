<script setup lang="ts">
/**
 * Uma acomodação no mapa do hotel (teste do Luís, 10/12/2026, 0.0: "o mapa está feio"), no desenho
 * do ladrilho do mapa da internação (`LeitoDoMapa`): o nome, o estado em pastel com o ícone e, no
 * corpo, o que o balcão precisa:
 *
 * - **livre e serve** para o animal do filtro: contorno tracejado em verde e "Reservar aqui", que
 *   abre a Nova reserva já com ela e o período;
 * - **não serve**: o porquê com o limite dela ("porte até Pequeno", "só Gato", "cabe 1 animal");
 * - **reservada** ou **ocupada**: quem (o nome só para quem lê o cadastro do paciente) e até quando,
 *   cada um abrindo a reserva, com a conta para quem opera o caixa;
 * - **parada**: em higienização ou fora de operação, com o motivo.
 */
import Button from 'primevue/button'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import ContaNaLinha from '@/components/financeiro/ContaNaLinha.vue'
import { useRotulosDaCasa } from '@/components/hotel/casa/useRotulosDaCasa'
import type { ContaResumo } from '@/service/parceiro/financeiro-integracoes-service'
import type { AcomodacaoDaCasa } from '@/service/parceiro/hotel-casa-service'
import type { VagaDoMapa } from '@/service/parceiro/hotel-reservas-service'

import { useRotulosDasReservas } from './useRotulosDasReservas'

const props = defineProps<{
  vaga: VagaDoMapa
  /** O cadastro da acomodação (os limites e o motivo da parada), quando a casa foi lida. */
  acomodacao: AcomodacaoDaCasa | null
  /** `AAAA-MM-DD` da casa. */
  hoje: string
  /** Os nomes dos animais de cada reserva (só para quem lê o cadastro do paciente). */
  nomes: Map<string, string> | null
  /** As contas das reservas, para quem opera o caixa (PJ-BJO56S); `null` esconde. */
  contas: Record<string, ContaResumo | null> | null
  podeReservar: boolean
}>()
const emit = defineEmits<{ reservar: [vaga: VagaDoMapa] }>()

const { t } = useI18n()
const rotulos = useRotulosDasReservas()
/* O motivo da parada é o da casa (o `motivo` das reservas é o do cancelamento). */
const casa = useRotulosDaCasa()

type Estado = 'serve' | 'naoServe' | 'reservada' | 'ocupada' | 'higienizacao' | 'fora'

const LIMITES = new Set(['PORTE', 'ESPECIE', 'CAPACIDADE'])

const estado = computed<Estado>(() => {
  const v = props.vaga
  if (v.situacao === 'FORA_DE_OPERACAO') return 'fora'
  if (v.situacao === 'OCUPADA') return 'ocupada'
  if (v.situacao === 'RESERVADA') return 'reservada'
  if (v.situacao === 'HIGIENIZACAO') return 'higienizacao'
  return v.impedimentos.some((i) => LIMITES.has(i)) ? 'naoServe' : 'serve'
})

const SELO: Record<Estado, { tom: string; icone: string }> = {
  serve: { tom: 'ok', icone: 'ph ph-check-circle' },
  naoServe: { tom: 'contorno', icone: 'ph ph-prohibit' },
  reservada: { tom: 'lugar', icone: 'ph ph-calendar-check' },
  ocupada: { tom: '', icone: 'ph ph-paw-print' },
  higienizacao: { tom: 'atencao', icone: 'ph ph-broom' },
  fora: { tom: 'contorno', icone: 'ph ph-wrench' },
}

const selo = computed(() => SELO[estado.value])
const palavra = computed(() =>
  estado.value === 'serve'
    ? t('reservasDoHotel.mapa.estado.serve')
    : estado.value === 'naoServe'
      ? t('reservasDoHotel.mapa.estado.naoServe')
      : rotulos.vaga(props.vaga.situacao),
)

/** Por que não serve, com o limite dela: "Porte até Pequeno · Só Gato". */
const porQueNaoServe = computed(() =>
  rotulos
    .porQueNaoServe(
      props.vaga.impedimentos.filter((i) => LIMITES.has(i)),
      props.acomodacao,
    )
    .join(' · '),
)

/** Quem ocupa ou reservou, e até quando: uma linha por reserva (a API manda até 3). */
const quem = computed(() =>
  props.vaga.conflitos.map((c) => {
    const nome = props.nomes?.get(c.reservaId)
    return {
      id: c.reservaId,
      nome: nome || rotulos.status(c.status),
      quando: c.soHigienizacao
        ? t('reservasDoHotel.mapa.soHigienizacao')
        : estado.value === 'ocupada' || c.status === 'HOSPEDADO'
          ? t('reservasDoHotel.mapa.ate', { quando: rotulos.quandoPerto(c.saida, props.hoje) })
          : rotulos.periodo(c.entrada, c.saida),
      atrasada: c.atrasada,
    }
  }),
)

const motivoDaParada = computed(() => {
  const a = props.acomodacao
  if (estado.value !== 'fora' || !a?.motivoInativa) return ''
  return [casa.motivo(a.motivoInativa), a.detalheInativa ?? ''].filter(Boolean).join(' · ')
})
</script>

<template>
  <article class="vm" :class="`vm--${estado}`">
    <header class="vm__topo">
      <span class="vm__nomes">
        <strong class="vm__nome ui-num">{{ vaga.nome }}</strong>
        <small v-if="acomodacao" class="vm__tipo">{{ acomodacao.tipoNome }}</small>
      </span>
      <span class="ui-selo" :class="selo.tom ? `ui-selo--${selo.tom}` : ''">
        <i :class="selo.icone" aria-hidden="true" />
        {{ palavra }}
      </span>
    </header>

    <p v-if="estado === 'naoServe'" class="vm__porque">{{ porQueNaoServe }}</p>

    <p v-else-if="estado === 'fora' && motivoDaParada" class="vm__porque">{{ motivoDaParada }}</p>

    <ul v-if="quem.length" class="vm__quem">
      <li v-for="q in quem" :key="q.id">
        <RouterLink :to="`/hotel/reserva/${q.id}`" class="vm__reserva">
          <strong>{{ q.nome }}</strong>
          <span>{{ q.quando }}</span>
          <span v-if="q.atrasada" class="vm__atrasada">
            <i class="ph ph-warning" aria-hidden="true" />
            {{ t('reservasDoHotel.grade.atrasada') }}
          </span>
        </RouterLink>
        <!-- No quadro, sem conta não há o que dizer: o "–" da coluna da lista aqui vira ruído. -->
        <ContaNaLinha v-if="contas?.[q.id]" :conta="contas[q.id] ?? null" />
      </li>
    </ul>

    <Button
      v-if="estado === 'serve' && podeReservar"
      type="button"
      size="small"
      severity="secondary"
      outlined
      icon="ph ph-calendar-plus"
      :label="t('reservasDoHotel.mapa.reservarAqui')"
      :aria-label="t('reservasDoHotel.mapa.reservarAquiNome', { acomodacao: vaga.nome })"
      class="vm__reservar"
      @click="emit('reservar', vaga)"
    />
  </article>
</template>

<style scoped>
.vm {
  display: flex;
  min-width: 0;
  min-height: 118px;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid var(--linha);
  border-radius: var(--raio-cartao-pequeno, 14px);
  background: var(--superficie);
  box-shadow: var(--sombra-cartao);
  color: var(--tinta);
}

/* Livre e serve: o contorno tracejado em verde, como o leito vago da internação. */
.vm--serve {
  border-style: dashed;
  border-color: color-mix(in oklab, var(--ok) 50%, var(--linha-media));
  background: color-mix(in oklab, var(--ok-fundo) 22%, var(--superficie));
  box-shadow: none;
}

/* Não serve para este animal: apagada, com o porquê. */
.vm--naoServe {
  border-style: dashed;
  border-color: var(--linha-media);
  background: color-mix(in oklab, var(--superficie) 60%, transparent);
  box-shadow: none;
}

.vm--naoServe .vm__nome {
  color: var(--tinta-2);
}

/* Fora de operação: no lugar, hachurada. */
.vm--fora {
  border-style: dashed;
  border-color: var(--linha-media);
  background:
    repeating-linear-gradient(
      -45deg,
      transparent 0 9px,
      color-mix(in oklab, var(--linha) 75%, transparent) 9px 10px
    ),
    color-mix(in oklab, var(--superficie) 55%, transparent);
  box-shadow: none;
}

.vm--fora .vm__nome {
  color: var(--tinta-2);
}

.vm__topo {
  display: flex;
  min-width: 0;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.vm__nomes {
  display: grid;
  min-width: 0;
  gap: 1px;
}

.vm__nome {
  overflow: hidden;
  font-size: 15px;
  font-weight: 650;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vm__tipo {
  overflow: hidden;
  color: var(--tinta-2);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vm__porque {
  margin: 0;
  color: var(--tinta-2);
  font-size: 12.5px;
  line-height: 1.4;
}

.vm__quem {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.vm__quem li {
  display: grid;
  gap: 4px;
}

.vm__reserva {
  display: grid;
  min-width: 0;
  gap: 1px;
  padding: 6px 8px;
  margin-inline: -8px;
  border-radius: 8px;
  color: inherit;
  font-size: 12.5px;
  text-decoration: none;
  transition: background-color 150ms ease-out;
}

.vm__reserva:hover {
  background: var(--superficie-2);
}

.vm__reserva:focus-visible {
  outline: 2px solid var(--pj-lugar, var(--musgo));
  outline-offset: -2px;
}

.vm__reserva strong {
  overflow: hidden;
  font-size: 13.5px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vm__reserva span {
  color: var(--tinta-2);
}

.vm__reserva .vm__atrasada {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--risco-tinta);
  font-weight: 600;
}

.vm__reservar {
  align-self: flex-start;
  margin-top: auto;
}

@media (prefers-reduced-motion: reduce) {
  .vm__reserva {
    transition: none;
  }
}
</style>
