<script setup lang="ts">
/**
 * As tabelas de preço (E7-01, guia e7 4): a diária por porte e o segundo animal, com quantas
 * acomodações usam cada uma. Só quem vê dinheiro (`hotel.valores`) chega aqui. Apagar só a que
 * nenhuma acomodação usa (`TARIFA_EM_USO`).
 *
 * Cada ação devolve a mudança feita com a resposta da API (a lista muda junto com o fim do
 * carregando do botão) e avisa o que aconteceu; o erro vem no aviso, com a frase da API.
 */
import Button from 'primevue/button'
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import UiAtualizando from '@/components/ui/UiAtualizando.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  apagarTarifa,
  PORTES,
  type CasaDoHotel,
  type TarifaDaCasa,
} from '@/service/parceiro/hotel-casa-service'

import { salvarNaCasa, tirarDaCasa, type MudancaDaCasa } from './mudancas-da-casa'
import TarifaGaveta from './TarifaGaveta.vue'
import { useAvisosDaCasa } from './useAvisosDaCasa'
import { useRotulosDaCasa } from './useRotulosDaCasa'
import './casa.css'

const props = defineProps<{ casa: CasaDoHotel; podeEditar: boolean }>()
const emit = defineEmits<{ mudou: [mudanca?: MudancaDaCasa] }>()

const { t } = useI18n()
const rotulos = useRotulosDaCasa()
const { avisar, avisarErro } = useAvisosDaCasa()
const { parceiroQuery } = useParceiroPortal()

const mexendo = ref<string | null>(null)

function precos(tarifa: TarifaDaCasa) {
  return [
    ...PORTES.map(
      (porte) => `${rotulos.porte(porte)} ${rotulos.dinheiro(tarifa.diariaPorPorte[porte])}`,
    ),
    t('casaDoHotel.tarifa.segundo', { p: tarifa.acompanhantePercentual }),
  ].join(' · ')
}

async function apagar(tarifa: TarifaDaCasa) {
  mexendo.value = tarifa.id
  try {
    await apagarTarifa(tarifa.id, parceiroQuery())
    emit('mudou', tirarDaCasa('tarifas', tarifa.id))
    avisar(t('casaDoHotel.avisos.tarifaApagada', { nome: tarifa.nome }))
  } catch (err) {
    avisarErro(err)
  } finally {
    mexendo.value = null
  }
}

const aberta = ref(false)
const emEdicao = ref<TarifaDaCasa | null>(null)

function abrir(tarifa: TarifaDaCasa | null) {
  emEdicao.value = tarifa
  aberta.value = true
}

function aoSalvar(tarifa: TarifaDaCasa) {
  emit('mudou', salvarNaCasa('tarifas', tarifa))
  avisar(
    emEdicao.value
      ? t('casaDoHotel.avisos.tarifaSalva', { nome: tarifa.nome })
      : t('casaDoHotel.avisos.tarifaCriada', { nome: tarifa.nome }),
  )
}

const noLimite = () => (props.casa.tarifas?.length ?? 0) >= props.casa.limites.tarifas

/*
 * Veio do guia da Planta ("Nova tabela", 17/11/2026) com `?novo=1`: a gaveta abre já aqui, para
 * quem edita, e o pedido sai da URL (recarregar não reabre).
 */
const route = useRoute()
const router = useRouter()

onMounted(() => {
  if (route.query.novo !== '1') return
  if (props.podeEditar && !noLimite()) abrir(null)
  const query = { ...route.query }
  delete query.novo
  void router.replace({ query })
})
</script>

<template>
  <section class="ui-folha ui-cartao" aria-labelledby="tarifas-titulo">
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-currency-circle-dollar" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="tarifas-titulo" class="ui-cartao__titulo">{{ t('casaDoHotel.tarifa.titulo') }}</h2>
        <p class="ui-cartao__descricao">{{ t('casaDoHotel.tarifa.descricao') }}</p>
      </span>
      <Button
        v-if="podeEditar"
        type="button"
        size="small"
        icon="ph ph-plus"
        :label="t('casaDoHotel.tarifa.nova')"
        :disabled="(props.casa.tarifas?.length ?? 0) >= props.casa.limites.tarifas"
        @click="abrir(null)"
      />
    </header>

    <p v-if="(props.casa.tarifas?.length ?? 0) >= props.casa.limites.tarifas" class="ca__nota">
      {{ t('casaDoHotel.tarifa.noLimite', { limite: props.casa.limites.tarifas }) }}
    </p>
    <UiVazioIlustrado
      v-if="!props.casa.tarifas?.length"
      aninhado
      icone="ph ph-currency-circle-dollar"
      :titulo="t('casaDoHotel.tarifa.vazio')"
    >
      <template v-if="podeEditar" #acao>
        <Button
          type="button"
          icon="ph ph-plus"
          :label="t('casaDoHotel.tarifa.nova')"
          @click="abrir(null)"
        />
      </template>
    </UiVazioIlustrado>

    <UiAtualizando v-else :ativo="mexendo !== null">
      <ul class="ui-lista">
        <li v-for="tarifa in props.casa.tarifas" :key="tarifa.id" class="ui-linha" data-tarifa>
          <span class="ui-linha__texto">
            <strong class="ui-linha__titulo">{{ tarifa.nome }}</strong>
            <span class="ui-linha__meta">{{ precos(tarifa) }}</span>
            <span class="ui-linha__meta">{{
              t(
                'casaDoHotel.tarifa.usos',
                { total: tarifa.quantidadeDeAcomodacoes },
                tarifa.quantidadeDeAcomodacoes,
              )
            }}</span>
          </span>
          <span v-if="podeEditar" class="ui-linha__fim ca__acoes">
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-pencil-simple"
              :aria-label="t('casaDoHotel.planta.editarDe', { nome: tarifa.nome })"
              @click="abrir(tarifa)"
            />
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-trash"
              :aria-label="t('casaDoHotel.planta.apagarDe', { nome: tarifa.nome })"
              :title="
                tarifa.quantidadeDeAcomodacoes
                  ? t(
                      'casaDoHotel.tarifa.emUso',
                      { total: tarifa.quantidadeDeAcomodacoes },
                      tarifa.quantidadeDeAcomodacoes,
                    )
                  : undefined
              "
              :disabled="tarifa.quantidadeDeAcomodacoes > 0 || mexendo !== null"
              :loading="mexendo === tarifa.id"
              @click="apagar(tarifa)"
            />
          </span>
        </li>
      </ul>
    </UiAtualizando>

    <TarifaGaveta v-model:visible="aberta" :tarifa="emEdicao" @salvo="aoSalvar" />
  </section>
</template>
