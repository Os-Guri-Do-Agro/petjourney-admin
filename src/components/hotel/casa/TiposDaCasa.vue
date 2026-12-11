<script setup lang="ts">
/**
 * Os tipos de acomodação (E7-01, guia e7 3): como a casa chama cada tipo de vaga e o desenho dele,
 * na ordem do mapa. Apagar só o que nenhuma acomodação usa (o último também pode sair).
 *
 * Cada ação devolve a mudança feita com a resposta da API (a lista muda junto com o fim do
 * carregando do botão) e avisa o que aconteceu; subir e descer deslizam a linha para o lugar novo.
 */
import Button from 'primevue/button'
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import UiAtualizando from '@/components/ui/UiAtualizando.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  apagarAgrupamento,
  moverAgrupamento,
  type CasaDoHotel,
  type TipoDaCasa,
} from '@/service/parceiro/hotel-casa-service'

import AgrupamentoGaveta from './AgrupamentoGaveta.vue'
import './casa.css'
import { ordenarNaCasa, salvarNaCasa, tirarDaCasa, type MudancaDaCasa } from './mudancas-da-casa'
import { useAvisosDaCasa } from './useAvisosDaCasa'
import { ICONE_DA_CASA } from './useRotulosDaCasa'

const props = defineProps<{ casa: CasaDoHotel; podeEditar: boolean }>()
const emit = defineEmits<{ mudou: [mudanca?: MudancaDaCasa] }>()

const { t } = useI18n()
const { avisar, avisarErro } = useAvisosDaCasa()
const { parceiroQuery } = useParceiroPortal()

/** O botão clicado (`id:acao`): só ele carrega; os outros esperam. */
const mexendo = ref<string | null>(null)

async function mover(tipo: TipoDaCasa, direcao: 'SOBE' | 'DESCE') {
  mexendo.value = `${tipo.id}:${direcao}`
  try {
    const { itens } = await moverAgrupamento('tipos', tipo.id, direcao, parceiroQuery())
    emit('mudou', ordenarNaCasa('tipos', itens))
  } catch (err) {
    avisarErro(err)
  } finally {
    mexendo.value = null
  }
}

async function apagar(tipo: TipoDaCasa) {
  mexendo.value = `${tipo.id}:APAGAR`
  try {
    await apagarAgrupamento('tipos', tipo.id, parceiroQuery())
    emit('mudou', tirarDaCasa('tipos', tipo.id))
    avisar(t('casaDoHotel.avisos.tipoApagado', { nome: tipo.nome }))
  } catch (err) {
    avisarErro(err)
  } finally {
    mexendo.value = null
  }
}

const aberta = ref(false)
const emEdicao = ref<TipoDaCasa | null>(null)

function abrir(tipo: TipoDaCasa | null) {
  emEdicao.value = tipo
  aberta.value = true
}

function aoSalvar(tipo: TipoDaCasa) {
  emit('mudou', salvarNaCasa('tipos', tipo))
  avisar(
    emEdicao.value
      ? t('casaDoHotel.avisos.tipoSalvo', { nome: tipo.nome })
      : t('casaDoHotel.avisos.tipoCriado', { nome: tipo.nome }),
  )
}

const noLimite = () => props.casa.tipos.length >= props.casa.limites.tipos

/*
 * Veio do guia da Planta ("Novo tipo", 17/11/2026) com `?novo=1`: a gaveta abre já aqui, para quem
 * edita, e o pedido sai da URL (recarregar não reabre).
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
  <section class="ui-folha ui-cartao" aria-labelledby="tipos-titulo">
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-shapes" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="tipos-titulo" class="ui-cartao__titulo">{{ t('casaDoHotel.tipo.titulo') }}</h2>
        <p class="ui-cartao__descricao">{{ t('casaDoHotel.tipo.descricao') }}</p>
      </span>
      <Button
        v-if="podeEditar"
        type="button"
        size="small"
        icon="ph ph-plus"
        :label="t('casaDoHotel.tipo.novo')"
        :disabled="props.casa.tipos.length >= props.casa.limites.tipos"
        @click="abrir(null)"
      />
    </header>

    <p v-if="props.casa.tipos.length >= props.casa.limites.tipos" class="ca__nota">
      {{ t('casaDoHotel.tipo.noLimite', { limite: props.casa.limites.tipos }) }}
    </p>
    <UiVazioIlustrado
      v-if="!props.casa.tipos.length"
      aninhado
      icone="ph ph-shapes"
      :titulo="t('casaDoHotel.tipo.vazioTitulo')"
      :texto="t('casaDoHotel.tipo.vazioTexto')"
    >
      <template v-if="podeEditar" #acao>
        <Button
          type="button"
          icon="ph ph-plus"
          :label="t('casaDoHotel.tipo.novo')"
          @click="abrir(null)"
        />
      </template>
    </UiVazioIlustrado>

    <UiAtualizando v-else :ativo="mexendo !== null">
      <TransitionGroup tag="ul" name="ca-mover" class="ui-lista">
        <li v-for="(tipo, indice) in props.casa.tipos" :key="tipo.id" class="ui-linha">
          <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
            <i :class="ICONE_DA_CASA[tipo.icone]" />
          </span>
          <span class="ui-linha__texto">
            <strong class="ui-linha__titulo">{{ tipo.nome }}</strong>
            <span class="ui-linha__meta">{{
              t(
                'casaDoHotel.tipo.usos',
                { total: tipo.quantidadeDeAcomodacoes },
                tipo.quantidadeDeAcomodacoes,
              )
            }}</span>
          </span>
          <span v-if="podeEditar" class="ui-linha__fim ca__acoes">
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-arrow-up"
              :aria-label="t('casaDoHotel.planta.subir', { nome: tipo.nome })"
              :loading="mexendo === `${tipo.id}:SOBE`"
              :disabled="indice === 0 || (mexendo !== null && mexendo !== `${tipo.id}:SOBE`)"
              @click="mover(tipo, 'SOBE')"
            />
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-arrow-down"
              :aria-label="t('casaDoHotel.planta.descer', { nome: tipo.nome })"
              :loading="mexendo === `${tipo.id}:DESCE`"
              :disabled="
                indice === props.casa.tipos.length - 1 ||
                (mexendo !== null && mexendo !== `${tipo.id}:DESCE`)
              "
              @click="mover(tipo, 'DESCE')"
            />
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-pencil-simple"
              :aria-label="t('casaDoHotel.planta.editarDe', { nome: tipo.nome })"
              @click="abrir(tipo)"
            />
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-trash"
              :aria-label="t('casaDoHotel.planta.apagarDe', { nome: tipo.nome })"
              :title="
                tipo.quantidadeDeAcomodacoes
                  ? t(
                      'casaDoHotel.tipo.emUso',
                      { total: tipo.quantidadeDeAcomodacoes },
                      tipo.quantidadeDeAcomodacoes,
                    )
                  : undefined
              "
              :disabled="
                tipo.quantidadeDeAcomodacoes > 0 ||
                (mexendo !== null && mexendo !== `${tipo.id}:APAGAR`)
              "
              :loading="mexendo === `${tipo.id}:APAGAR`"
              @click="apagar(tipo)"
            />
          </span>
        </li>
      </TransitionGroup>
    </UiAtualizando>

    <AgrupamentoGaveta
      v-model:visible="aberta"
      qual="tipos"
      :item="emEdicao"
      @salvo="(item) => aoSalvar(item as TipoDaCasa)"
    />
  </section>
</template>
