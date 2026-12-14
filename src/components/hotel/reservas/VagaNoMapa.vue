<script setup lang="ts">
/**
 * Uma acomodação no mapa do hotel, no desenho do ladrilho do mapa da internação (`LeitoDoMapa`): o
 * nome, o estado num selo com ícone e, no corpo, o que o balcão precisa:
 *
 * - **livre e serve** para o animal do filtro: "Reservar aqui", que abre a Nova reserva já com ela
 *   e o período;
 * - **não serve**: o porquê com o limite dela ("Porte até Pequeno", "Só Gato", "Cabe 1 animal");
 * - **reservada** ou **ocupada**: quem (o nome só para quem lê o cadastro do paciente) e até quando,
 *   cada um abrindo a reserva, com a conta para quem opera o caixa;
 * - **parada**: em higienização ou fora de operação, com o motivo.
 *
 * Pedido do Luís, 14/12/2026: a borda tem a cor do estado (`estados-do-mapa.css`), para o mapa se
 * ler de relance; e o ladrilho ficou mais enxuto. Cada estadia é uma linha com o nome e a conta
 * lado a lado (a conta no tamanho do selo, não mais uma faixa na largura toda), o "até quando"
 * embaixo e um fio entre uma estadia e outra.
 *
 * Pedido do Luís, 14/12/2026 ("os cards do mesmo tamanho; mantém as informações, mas se não tem,
 * põe aviso no lugar, que assim não fica espaço em branco"): os ladrilhos de um corredor têm a
 * altura do maior (`CorredorDoMapa`), e o que sobra embaixo das estadias é um aviso no tom do
 * estado: "Nenhuma reserva no período", "Nenhuma outra reserva no período" ou, fora de operação,
 * "Não aceita reservas no período". Na livre, o "Reservar aqui" fica dentro dele.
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

import './estados-do-mapa.css'
import {
  LIMITES_DO_ANIMAL,
  RESERVAS_NO_LADRILHO,
  serveAoAnimal,
  tipoQueAcrescenta,
} from './mapa-do-hotel'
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
  /**
   * Num corredor que serve para o animal, a ocupada que não serviria diz por quê. No grupo dos
   * corredores que não servem, o título do grupo já diz.
   */
  avisarLimite?: boolean
}>()
const emit = defineEmits<{ reservar: [vaga: VagaDoMapa] }>()

const { t } = useI18n()
const rotulos = useRotulosDasReservas()
/* O motivo da parada é o da casa (o `motivo` das reservas é o do cancelamento). */
const casa = useRotulosDaCasa()

type Estado = 'serve' | 'naoServe' | 'reservada' | 'ocupada' | 'higienizacao' | 'fora'

const estado = computed<Estado>(() => {
  const v = props.vaga
  if (v.situacao === 'FORA_DE_OPERACAO') return 'fora'
  if (v.situacao === 'OCUPADA') return 'ocupada'
  if (v.situacao === 'RESERVADA') return 'reservada'
  if (v.situacao === 'HIGIENIZACAO') return 'higienizacao'
  return serveAoAnimal(v) ? 'serve' : 'naoServe'
})

/** Ocupada, reservada ou parada, e também fora do porte ou da espécie do filtro. */
const naoServeAlemDisso = computed(() => estado.value !== 'naoServe' && !serveAoAnimal(props.vaga))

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

/** O tipo embaixo do nome, menos quando o nome já começa por ele ("Baia 1", do tipo Baia). */
const tipo = computed(() =>
  tipoQueAcrescenta(props.vaga.nome, props.acomodacao?.tipoNome, casa.intl()),
)

/** Por que não serve, com o limite dela: "Porte até Pequeno · Só Gato". */
const porQueNaoServe = computed(() =>
  rotulos
    .porQueNaoServe(
      props.vaga.impedimentos.filter((i) => LIMITES_DO_ANIMAL.has(i)),
      props.acomodacao,
    )
    .join(' · '),
)

/** "de 14 de dez. a 19 de dez.": a reserva que ainda vai chegar, sem as horas (a ficha tem). */
function periodoCurto(entrada: string, saida: string) {
  return entrada.slice(0, 10) === saida.slice(0, 10)
    ? t('reservasDoHotel.mapa.periodoUmDia', { dia: rotulos.dia(entrada) })
    : t('reservasDoHotel.mapa.periodoDias', {
        de: rotulos.dia(entrada),
        ate: rotulos.dia(saida),
      })
}

/** Quem ocupa ou reservou, e até quando: uma linha por reserva (a API manda até 3). */
const quem = computed(() =>
  props.vaga.conflitos.map((c) => {
    const nome = props.nomes?.get(c.reservaId)
    return {
      id: c.reservaId,
      nome: nome || rotulos.status(c.status),
      /* A pendente não tem conta: no lugar dela, o selo diz que falta confirmar. */
      pendente: Boolean(nome) && c.status === 'PENDENTE',
      /* Quem está na casa sai "até" um dia; a próxima reserva da mesma acomodação ainda chega. */
      quando: c.soHigienizacao
        ? t('reservasDoHotel.mapa.soHigienizacao')
        : c.status === 'HOSPEDADO'
          ? t('reservasDoHotel.mapa.ate', { quando: rotulos.quandoPerto(c.saida, props.hoje) })
          : periodoCurto(c.entrada, c.saida),
      atrasada: c.atrasada,
    }
  }),
)

const motivoDaParada = computed(() => {
  const a = props.acomodacao
  if (estado.value !== 'fora' || !a?.motivoInativa) return ''
  return [casa.motivo(a.motivoInativa), a.detalheInativa ?? ''].filter(Boolean).join(' · ')
})

/**
 * O aviso no lugar do que o ladrilho não tem, para a altura igual à dos outros não virar vão. Com
 * 3 reservas não há aviso: a API manda só as 3 primeiras, e pode haver outra.
 */
const aviso = computed(() => {
  const n = props.vaga.conflitos.length
  if (n >= RESERVAS_NO_LADRILHO) return null
  if (n) return { icone: 'ph ph-calendar-blank', texto: t('reservasDoHotel.mapa.aviso.semOutra') }
  if (estado.value === 'fora')
    return { icone: 'ph ph-calendar-x', texto: t('reservasDoHotel.mapa.aviso.fora') }
  return { icone: 'ph ph-calendar-blank', texto: t('reservasDoHotel.mapa.aviso.semReserva') }
})
</script>

<template>
  <article
    class="vm"
    :class="[
      `vm--${estado}`,
      `estado-do-mapa--${estado}`,
      { 'vm--nao-serve-alem': naoServeAlemDisso },
    ]"
  >
    <header class="vm__topo">
      <span class="vm__nomes">
        <strong class="vm__nome ui-num">{{ vaga.nome }}</strong>
        <small v-if="tipo" class="vm__tipo">{{ tipo }}</small>
      </span>
      <span class="ui-selo vm__selo" :class="selo.tom ? `ui-selo--${selo.tom}` : ''">
        <i :class="selo.icone" aria-hidden="true" />
        {{ palavra }}
      </span>
    </header>

    <p v-if="estado === 'naoServe'" class="vm__porque">{{ porQueNaoServe }}</p>

    <p v-else-if="estado === 'fora' && motivoDaParada" class="vm__porque">{{ motivoDaParada }}</p>

    <p v-if="avisarLimite && naoServeAlemDisso && porQueNaoServe" class="vm__porque vm__limite">
      <i class="ph ph-prohibit" aria-hidden="true" />
      {{ t('reservasDoHotel.mapa.naoServe', { motivos: porQueNaoServe }) }}
    </p>

    <ul v-if="quem.length" class="vm__estadias">
      <li v-for="q in quem" :key="q.id">
        <RouterLink :to="`/hotel/reserva/${q.id}`" class="vm__reserva">
          <span class="vm__reserva-topo">
            <strong class="vm__pet">{{ q.nome }}</strong>
            <!-- No quadro, sem conta não há o que dizer: o "–" da coluna da lista aqui vira ruído. -->
            <ContaNaLinha v-if="contas?.[q.id]" :conta="contas[q.id] ?? null" class="vm__conta" />
            <span v-else-if="q.pendente" class="ui-selo ui-selo--atencao vm__conta">
              <i class="ph ph-hourglass-medium" aria-hidden="true" />
              {{ rotulos.status('PENDENTE') }}
            </span>
          </span>
          <span class="vm__quando">{{ q.quando }}</span>
          <span v-if="q.atrasada" class="vm__atrasada">
            <i class="ph ph-warning" aria-hidden="true" />
            {{ t('reservasDoHotel.grade.atrasada') }}
          </span>
        </RouterLink>
      </li>
    </ul>

    <div v-if="aviso" class="vm__aviso">
      <p class="vm__aviso-texto">
        <i :class="aviso.icone" aria-hidden="true" />
        {{ aviso.texto }}
      </p>
      <Button
        v-if="estado === 'serve' && podeReservar"
        type="button"
        size="small"
        icon="ph ph-calendar-plus"
        :label="t('reservasDoHotel.mapa.reservarAqui')"
        :aria-label="t('reservasDoHotel.mapa.reservarAquiNome', { acomodacao: vaga.nome })"
        @click="emit('reservar', vaga)"
      />
    </div>
  </article>
</template>

<style scoped>
.vm {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px 13px;
  border: 1.5px var(--estado-traco, solid) var(--estado-borda, var(--linha));
  border-radius: var(--raio-cartao-pequeno, 14px);
  background: var(--estado-fundo, var(--superficie));
  color: var(--tinta);
}

/* A livre que serve é a que se procura: a borda um pouco mais grossa e o chão tingido. */
.vm--serve {
  border-width: 2px;
}

/* Não serve para este animal: apagada, com o porquê. */
.vm--naoServe {
  background: color-mix(in oklab, var(--superficie) 60%, transparent);
}

/* Fora de operação: no lugar, hachurada. */
.vm--fora {
  background:
    repeating-linear-gradient(
      -45deg,
      transparent 0 9px,
      color-mix(in oklab, var(--linha) 75%, transparent) 9px 10px
    ),
    color-mix(in oklab, var(--superficie) 55%, transparent);
}

/* Ocupada ou reservada que também não serviria para o animal: a borda da situação, tracejada. */
.vm--nao-serve-alem {
  border-style: dashed;
}

.vm--naoServe .vm__nome,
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
  line-height: 1.3;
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

.vm__selo {
  flex: none;
}

.vm__porque {
  margin: 0;
  color: var(--tinta-2);
  font-size: 12.5px;
  line-height: 1.4;
}

.vm__limite {
  display: flex;
  align-items: baseline;
  gap: 5px;
}

.vm__limite i {
  flex: none;
  transform: translateY(1px);
}

/* As estadias: uma linha cada, com um fio entre elas. */
.vm__estadias {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.vm__estadias li + li {
  margin-top: 4px;
  padding-top: 4px;
  border-top: 1px solid var(--linha);
}

.vm__reserva {
  display: grid;
  min-width: 0;
  gap: 2px;
  padding: 5px 8px;
  margin-inline: -8px;
  border-radius: 9px;
  color: inherit;
  font-size: 12.5px;
  line-height: 1.35;
  text-decoration: none;
  transition: background-color 150ms ease-out;
}

.vm__reserva:hover {
  background: color-mix(in oklab, var(--superficie-3) 75%, transparent);
}

.vm__reserva:focus-visible {
  outline: 2px solid var(--pj-lugar, var(--musgo));
  outline-offset: -2px;
}

.vm__reserva-topo {
  display: flex;
  min-width: 0;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 3px 6px;
}

.vm__pet {
  min-width: 0;
  overflow: hidden;
  color: var(--tinta);
  font-size: 13.5px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vm__conta {
  flex: none;
  font-size: 11.5px;
}

.vm__quando {
  color: var(--tinta-2);
}

.vm__atrasada {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--risco-tinta);
  font-weight: 600;
}

/*
 * O aviso ocupa o resto da altura (o ladrilho tem a do maior do corredor), num poço no tom do
 * estado: lê como "aqui não tem mais nada", e não como vão.
 */
.vm__aviso {
  display: flex;
  min-height: 44px;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  background: color-mix(in oklab, var(--estado-borda, var(--linha)) 10%, transparent);
  text-align: center;
}

/* Na hachura do fora de operação, o poço é chão liso: o texto não briga com as listras. */
.vm--fora .vm__aviso {
  background: color-mix(in oklab, var(--estado-borda, var(--linha)) 10%, var(--superficie));
}

.vm__aviso-texto {
  margin: 0;
  color: var(--tinta-2);
  font-size: 12.5px;
  line-height: 1.35;
}

.vm__aviso-texto i {
  margin-inline-end: 4px;
  font-size: 14px;
  vertical-align: -2px;
}

@media (prefers-reduced-motion: reduce) {
  .vm__reserva {
    transition: none;
  }
}
</style>
