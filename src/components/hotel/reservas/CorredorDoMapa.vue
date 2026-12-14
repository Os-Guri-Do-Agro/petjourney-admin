<script setup lang="ts">
/**
 * Um corredor da planta do mapa do hotel: o nome com o ícone da casa, quantas acomodações ele tem
 * e quantas estão livres para o animal do filtro, e os ladrilhos (`VagaNoMapa`) na ordem da casa.
 *
 * Pedido do Luís, 14/12/2026 ("bem melhor organizado, algo bem profissional"): os corredores vêm
 * um embaixo do outro, separados por um fio, sem uma caixa para cada um (a caixa é a da planta).
 * Assim os ladrilhos de todos os corredores caem na mesma grade.
 */
import { useI18n } from 'vue-i18n'

import type { ContaResumo } from '@/service/parceiro/financeiro-integracoes-service'
import type { AcomodacaoDaCasa } from '@/service/parceiro/hotel-casa-service'
import type { VagaDoMapa } from '@/service/parceiro/hotel-reservas-service'

import VagaNoMapa from './VagaNoMapa.vue'

defineProps<{
  id: string
  nome: string
  /** A classe do ícone do corredor (`ph ph-*`). */
  icone: string
  vagas: VagaDoMapa[]
  livres: number
  servem: number
  acomodacoes: Map<string, AcomodacaoDaCasa>
  hoje: string
  nomes: Map<string, string> | null
  contas: Record<string, ContaResumo | null> | null
  podeReservar: boolean
  /** No grupo dos que não servem para o animal o título do grupo já diz por quê. */
  semLugar?: boolean
}>()
const emit = defineEmits<{ reservar: [vaga: VagaDoMapa] }>()

const { t } = useI18n()
</script>

<template>
  <section class="cm" :aria-labelledby="`cm-${id}`">
    <header class="cm__cabeca">
      <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true"><i :class="icone" /></span>
      <h3 :id="`cm-${id}`" class="cm__nome">{{ nome }}</h3>
      <span v-if="livres" class="ui-selo ui-selo--ok cm__livres ui-num">
        <i class="ph ph-check-circle" aria-hidden="true" />
        {{ t('reservasDoHotel.mapa.livresNoCorredor', { n: livres }, livres) }}
      </span>
      <span class="cm__conta ui-num">
        {{ t('reservasDoHotel.mapa.acomodacoes', { n: vagas.length }, vagas.length) }}
        <template v-if="!semLugar && servem < vagas.length">
          ·
          {{
            t(
              'reservasDoHotel.mapa.naoServemNoCorredor',
              { n: vagas.length - servem },
              vagas.length - servem,
            )
          }}
        </template>
      </span>
    </header>
    <div class="cm__vagas">
      <VagaNoMapa
        v-for="v in vagas"
        :key="v.acomodacaoId"
        :vaga="v"
        :acomodacao="acomodacoes.get(v.acomodacaoId) ?? null"
        :hoje="hoje"
        :nomes="nomes"
        :contas="contas"
        :pode-reservar="podeReservar"
        :avisar-limite="!semLugar"
        @reservar="emit('reservar', $event)"
      />
    </div>
  </section>
</template>

<style scoped>
.cm {
  display: grid;
  min-width: 0;
  gap: 12px;
}

.cm__cabeca {
  display: flex;
  min-width: 0;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
}

.cm__nome {
  margin: 0;
  color: var(--tinta);
  font-size: 15px;
  font-weight: 650;
}

.cm__livres {
  flex: none;
}

.cm__conta {
  color: var(--tinta-2);
  font-size: 13px;
}

/*
 * Os ladrilhos do corredor do mesmo tamanho (pedido do Luís, 14/12/2026): toda linha da grade tem
 * a altura do maior ladrilho, e o que falta em cada um vira aviso (`VagaNoMapa`), não vão.
 */
.cm__vagas {
  display: grid;
  gap: 10px;
  grid-auto-rows: 1fr;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--ladrilho, 212px)), 1fr));
}
</style>
