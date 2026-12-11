<script setup lang="ts">
/**
 * Uma reserva na lista (teste do Luís, 10/12/2026, 2.3: "melhorar visual e organização da lista de
 * reservas"). A linha se lê da esquerda para a direita como o balcão pergunta: quando entra, quem
 * é, quando sai, como está, quanto (só para quem vê dinheiro). O que falta (o sinal, um documento)
 * é um selo pequeno com o ícone; a origem vai discreta no fim da linha de baixo.
 *
 * A largura manda no desenho (`@container` da lista): larga, uma coluna por pergunta; estreita (a
 * gaveta aberta ao lado, o tablet), a saída e o dinheiro descem para debaixo do nome e os selos
 * perdem a palavra (o ícone e a dica ficam).
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { iniciais } from '@/components/cadastro/useRotulosDoCadastro'
import PetAvatar from '@/features/hotel/components/base/PetAvatar.vue'
import type { ItemDaLista, OrigemDaReserva } from '@/service/parceiro/hotel-reservas-service'
import { ESPECIE_DO_AVATAR } from '@/utils/parceiro/acesso-na-lista'

import { diaDoInstante, faltaSinal, somarDias, type FaltaDeDocumento } from './lista-de-reservas'
import { SELO_DO_STATUS, useRotulosDasReservas } from './useRotulosDasReservas'

const props = defineProps<{
  item: ItemDaLista
  /** `AAAA-MM-DD` da casa. */
  hoje: string
  /** `hora` quando o grupo já diz o dia da entrada; `dia` no grupo de antes de hoje e no histórico. */
  modo: 'hora' | 'dia'
  veDinheiro: boolean
  documento?: FaltaDeDocumento | null
}>()

const { t } = useI18n()
const rotulos = useRotulosDasReservas()

const ICONE_DA_ORIGEM: Record<OrigemDaReserva, string> = {
  BALCAO: 'ph ph-storefront',
  TELEFONE: 'ph ph-phone',
  WHATSAPP: 'ph ph-whatsapp-logo',
  APP: 'ph ph-device-mobile',
  LINK: 'ph ph-link',
  RETORNO: 'ph ph-arrow-u-up-left',
  INDICACAO: 'ph ph-handshake',
}

/** O animal principal primeiro: é o dele o retrato da linha. */
const animais = computed(() =>
  [...props.item.animais].sort((a, b) =>
    a.papel === b.papel ? 0 : a.papel === 'PRINCIPAL' ? -1 : 1,
  ),
)
const principal = computed(() => animais.value[0] ?? null)
const nomes = computed(() => animais.value.map((a) => a.nome).join(' e '))

const sobreOAnimal = computed(() => {
  const a = principal.value
  if (!a) return ''
  return [rotulos.especie(a.especie), a.porte ? rotulos.porte(a.porte) : '']
    .filter(Boolean)
    .join(' · ')
})

const selo = computed(() => SELO_DO_STATUS[props.item.status])
const semSinal = computed(() => faltaSinal(props.item))
const saida = computed(() =>
  t('reservasDoHotel.lista.sai', {
    quando: rotulos.quandoPerto(props.item.saidaPrevista, props.hoje),
  }),
)

/** Há quanto tempo está pendente: em horas até dois dias; dali em diante, em dias ("149 horas" não se lê). */
const pendente = computed(() => {
  const horas = props.item.pendenteHaHoras
  if (horas === null || horas === undefined) return null
  if (horas < 48) return t('reservasDoHotel.lista.pendenteHa', { n: horas }, horas)
  const dias = Math.floor(horas / 24)
  return t('reservasDoHotel.lista.pendenteHaDias', { n: dias }, dias)
})

/** O documento que falta: risco quando a entrada é hoje ou amanhã (o check-in vai travar). */
const doc = computed(() => {
  const falta = props.documento
  if (!falta) return null
  const perto = diaDoInstante(props.item.entradaPrevista) <= somarDias(props.hoje, 1)
  return {
    tom: falta === 'VENCE_DURANTE' || !perto ? 'atencao' : 'risco',
    icone:
      falta === 'AUSENTE'
        ? 'ph ph-file-dashed'
        : falta === 'VENCIDO'
          ? 'ph ph-file-x'
          : 'ph ph-clock-countdown',
    palavra: t(`reservasDoHotel.lista.documento.${falta}`),
    dica: t(`reservasDoHotel.lista.documento.dica.${falta}`),
  }
})

const dinheiro = computed(() => {
  if (!props.veDinheiro || typeof props.item.totalCentavos !== 'number') return null
  return {
    total: rotulos.dinheiro(props.item.totalCentavos),
    pago:
      typeof props.item.pagoCentavos === 'number'
        ? t('reservasDoHotel.lista.pago', { valor: rotulos.dinheiro(props.item.pagoCentavos) })
        : '',
  }
})
</script>

<template>
  <RouterLink
    :to="`/hotel/reserva/${item.id}`"
    class="ui-linha lrl"
    :class="{ 'lrl--dinheiro': veDinheiro, 'lrl--terminada': selo.tom === 'contorno' }"
  >
    <span class="lrl__quando">
      <template v-if="modo === 'hora'">
        <span class="ui-hora">{{ rotulos.hora(item.entradaPrevista) }}</span>
        <small>{{ t('reservasDoHotel.lista.entrada') }}</small>
      </template>
      <template v-else>
        <span class="ui-num lrl__dia">{{ rotulos.dia(item.entradaPrevista) }}</span>
        <small class="ui-num">{{ rotulos.hora(item.entradaPrevista) }}</small>
      </template>
    </span>

    <PetAvatar
      class="lrl__avatar"
      :nome="principal?.nome ?? ''"
      :iniciais="iniciais(principal?.nome ?? '')"
      :especie="principal ? (ESPECIE_DO_AVATAR[principal.especie] ?? null) : null"
      tamanho="md"
    />

    <span class="ui-linha__texto lrl__quem">
      <strong class="ui-linha__titulo">{{ nomes }}</strong>
      <span class="ui-linha__meta lrl__sobre">
        <span v-if="sobreOAnimal">{{ sobreOAnimal }}</span>
        <span class="lrl__acomodacao">
          <i class="ph ph-door" aria-hidden="true" />
          {{ item.acomodacao.nome }}
        </span>
        <span class="lrl__origem" :title="t('reservasDoHotel.lista.origem')">
          <i :class="ICONE_DA_ORIGEM[item.origem]" aria-hidden="true" />
          {{ rotulos.origem(item.origem) }}
        </span>
      </span>
      <!-- Estreita: a saída e o dinheiro descem para cá (larga, cada um tem a coluna dele). -->
      <span class="ui-linha__meta lrl__compacto">
        {{ saida }} · {{ rotulos.diarias(item.diarias) }}
        <template v-if="dinheiro"> · {{ dinheiro.total }}</template>
      </span>
    </span>

    <span class="lrl__saida">
      <span class="lrl__saida-quando">
        <i class="ph ph-sign-out" aria-hidden="true" />
        <span>{{ saida }}</span>
      </span>
      <small>{{ rotulos.diarias(item.diarias) }}</small>
    </span>

    <span class="lrl__estado">
      <span class="lrl__selos">
        <span class="ui-selo" :class="selo.tom ? `ui-selo--${selo.tom}` : ''">
          <i :class="selo.icone" aria-hidden="true" />
          {{ rotulos.status(item.status) }}
        </span>
        <span
          v-if="semSinal"
          class="ui-selo ui-selo--atencao lrl__falta"
          :title="t('reservasDoHotel.lista.semSinalDica')"
          :aria-label="t('reservasDoHotel.lista.semSinalDica')"
        >
          <i class="ph ph-coins" aria-hidden="true" />
          <span class="lrl__palavra">{{ t('reservasDoHotel.lista.semSinal') }}</span>
        </span>
        <span
          v-if="doc"
          class="ui-selo lrl__falta"
          :class="`ui-selo--${doc.tom}`"
          :title="doc.dica"
          :aria-label="doc.dica"
        >
          <i :class="doc.icone" aria-hidden="true" />
          <span class="lrl__palavra">{{ doc.palavra }}</span>
        </span>
      </span>
      <small v-if="pendente">{{ pendente }}</small>
      <small v-else-if="item.motivoCancelamento">{{
        rotulos.motivo(item.motivoCancelamento)
      }}</small>
    </span>

    <span v-if="dinheiro" class="lrl__dinheiro">
      <strong class="ui-num">{{ dinheiro.total }}</strong>
      <small v-if="dinheiro.pago" class="ui-num">{{ dinheiro.pago }}</small>
    </span>

    <i class="ph ph-caret-right ui-linha__seta lrl__seta" aria-hidden="true" />
  </RouterLink>
</template>

<style scoped>
/*
 * A linha em grade (o `.ui-linha` do kit é flex): larga, uma coluna por pergunta. As medidas
 * vêm da lista (`container-type` no `.lr__folha`).
 */
.trilha .ui-linha.lrl {
  display: grid;
  grid-template-areas: 'quando avatar quem saida estado seta';
  grid-template-columns: 4.75rem 2.5rem minmax(0, 1.5fr) minmax(0, 1fr) minmax(0, 1.15fr) 1rem;
  align-items: center;
  column-gap: 14px;
  row-gap: 6px;
}

.trilha .ui-linha.lrl.lrl--dinheiro {
  grid-template-areas: 'quando avatar quem saida estado dinheiro seta';
  grid-template-columns:
    4.75rem 2.5rem minmax(0, 1.5fr) minmax(0, 1fr) minmax(0, 1.15fr)
    8.5rem 1rem;
}

.lrl__quando {
  display: grid;
  grid-area: quando;
  gap: 1px;
}

.lrl__quando small {
  color: var(--tinta-2);
  font-size: 12px;
}

.lrl__dia {
  color: var(--tinta);
  font-size: 13.5px;
  font-weight: 650;
  white-space: nowrap;
}

.lrl__avatar {
  grid-area: avatar;
}

.lrl__quem {
  grid-area: quem;
}

.lrl__sobre {
  display: flex;
  min-width: 0;
  flex-wrap: wrap;
  align-items: center;
  column-gap: 10px;
}

.lrl__acomodacao,
.lrl__origem {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}

.lrl__acomodacao {
  color: var(--tinta);
  font-weight: 500;
}

/* A origem é discreta: um dado de canto, para quem procura de onde veio. */
.lrl__origem {
  color: var(--tinta-3);
  font-size: 12.5px;
}

.lrl__compacto {
  display: none;
}

.lrl__saida {
  display: grid;
  min-width: 0;
  grid-area: saida;
  gap: 1px;
}

.lrl__saida-quando {
  display: flex;
  min-width: 0;
  align-items: flex-start;
  gap: 6px;
  color: var(--tinta);
  font-size: 13.5px;
  font-weight: 500;
}

/* Cabe numa linha; se a coluna apertar, quebra no espaço em vez de invadir o estado. */
.lrl__saida-quando span {
  min-width: 0;
}

.lrl__saida-quando i {
  flex: none;
  margin-top: 1px;
  color: var(--tinta-2);
  font-size: 15px;
}

.lrl__saida small {
  padding-inline-start: 21px;
  color: var(--tinta-2);
  font-size: 12px;
}

.lrl__estado {
  display: grid;
  min-width: 0;
  grid-area: estado;
  justify-items: start;
  gap: 3px;
}

.lrl__estado small {
  color: var(--tinta-2);
  font-size: 12px;
}

.lrl__selos {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.lrl__dinheiro {
  display: grid;
  grid-area: dinheiro;
  justify-items: end;
  gap: 1px;
  text-align: end;
}

.lrl__dinheiro strong {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 650;
}

.lrl__dinheiro small {
  color: var(--tinta-2);
  font-size: 12px;
}

.lrl__seta {
  grid-area: seta;
}

/* A que terminou (encerrada, cancelada, não compareceu) fica um tom abaixo: o vivo se destaca. */
.lrl--terminada .ui-linha__titulo,
.lrl--terminada .lrl__saida-quando,
.lrl--terminada .lrl__dinheiro strong {
  color: var(--tinta-2);
}

/*
 * Entre a larga e a média (a tela de 1024, o menu largo em 1280): o dinheiro encolhe e o que falta
 * fica só no ícone (a dica continua), para a saída caber inteira e os selos numa linha.
 */
@container lista-de-reservas (max-width: 64rem) {
  .trilha .ui-linha.lrl {
    grid-template-columns: 4.75rem 2.5rem minmax(0, 1.3fr) minmax(0, 1fr) minmax(0, 1fr) 1rem;
  }

  .trilha .ui-linha.lrl.lrl--dinheiro {
    grid-template-columns:
      4.75rem 2.5rem minmax(0, 1.3fr) minmax(0, 1fr) minmax(0, 1fr)
      7rem 1rem;
  }

  .lrl__palavra {
    display: none;
  }

  .lrl__falta {
    padding: 0 7px;
  }
}

/* Média (o tablet, a tela com o menu largo): a saída e o dinheiro descem para debaixo do nome. */
@container lista-de-reservas (max-width: 52rem) {
  .trilha .ui-linha.lrl,
  .trilha .ui-linha.lrl.lrl--dinheiro {
    grid-template-areas: 'quando avatar quem estado seta';
    grid-template-columns: 4.5rem 2.5rem minmax(0, 1fr) minmax(0, auto) 1rem;
  }

  .lrl__saida,
  .lrl__dinheiro {
    display: none;
  }

  .lrl__compacto {
    display: block;
  }

  .lrl__estado {
    justify-items: end;
  }

  .lrl__selos {
    justify-content: flex-end;
  }

  .lrl__palavra {
    display: none;
  }

  .lrl__falta {
    padding: 0 7px;
  }
}

/* Estreita (a gaveta aberta ao lado): os selos vão para uma segunda linha, debaixo do nome. */
@container lista-de-reservas (max-width: 34rem) {
  .trilha .ui-linha.lrl,
  .trilha .ui-linha.lrl.lrl--dinheiro {
    grid-template-areas:
      'quando avatar quem seta'
      '. . estado seta';
    grid-template-columns: 4.25rem 2.5rem minmax(0, 1fr) 1rem;
  }

  .lrl__estado {
    justify-items: start;
  }

  .lrl__selos {
    justify-content: flex-start;
  }

  .lrl__origem {
    display: none;
  }
}
</style>
