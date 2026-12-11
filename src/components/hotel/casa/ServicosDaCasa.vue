<script setup lang="ts">
/**
 * Os serviços da casa (E7-01, guia e7 8): o que ela vende além da diária. Serviço não se apaga
 * (não há `DELETE`): sai de venda (`ativo: false`) e volta. Quem não vê dinheiro vê quais serviços
 * existem e se são por diária, sem o preço (o campo não vem).
 *
 * "Tirar de venda" e "Voltar a vender" mostram o estado novo junto com o fim do carregando (a
 * resposta da API vai direto para a lista; teste do hotel, 1.1) e avisam o que aconteceu. Com a
 * API do nome próprio (B7), o serviço `OUTRO` aparece com o nome que a casa escreveu.
 */
import Button from 'primevue/button'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import UiAtualizando from '@/components/ui/UiAtualizando.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  editarServico,
  KINDS_DE_SERVICO,
  servicosTemNome,
  type CasaDoHotel,
  type KindDeServico,
  type ServicoComNome,
} from '@/service/parceiro/hotel-casa-service'

import { salvarNaCasa, type MudancaDaCasa } from './mudancas-da-casa'
import ServicoGaveta from './ServicoGaveta.vue'
import { useAvisosDaCasa } from './useAvisosDaCasa'
import { ICONE_DO_SERVICO, useNomeDoServico, useRotulosDaCasa } from './useRotulosDaCasa'
import './casa.css'

const props = defineProps<{ casa: CasaDoHotel; podeEditar: boolean }>()
const emit = defineEmits<{ mudou: [mudanca?: MudancaDaCasa] }>()

const { t } = useI18n()
const rotulos = useRotulosDaCasa()
const nomeDoServico = useNomeDoServico()
const { avisar, avisarErro } = useAvisosDaCasa()
const { parceiroQuery } = useParceiroPortal()

const mexendo = ref<string | null>(null)

const servicos = computed(() => props.casa.servicos as ServicoComNome[])
const comNome = computed(() => servicosTemNome(props.casa.servicos))
const existentes = computed(() =>
  servicos.value
    .map((s) => s.kind)
    .filter((k): k is KindDeServico => (KINDS_DE_SERVICO as string[]).includes(k)),
)
/** Com o nome próprio, sempre dá para criar outro; sem ele, só enquanto faltar um tipo fixo. */
const podeCriar = computed(
  () => comNome.value || KINDS_DE_SERVICO.some((k) => !existentes.value.includes(k)),
)

function meta(s: ServicoComNome) {
  return [
    typeof s.precoCentavos === 'number' ? rotulos.dinheiro(s.precoCentavos) : '',
    s.porDiaria ? t('casaDoHotel.servico.porDiaria') : t('casaDoHotel.servico.porEstadia'),
  ]
    .filter(Boolean)
    .join(' · ')
}

async function alternar(s: ServicoComNome) {
  mexendo.value = s.id
  try {
    const novo = await editarServico(s.id, { ativo: !s.ativo }, parceiroQuery())
    /* O nome do `OUTRO` não vem se a API ainda não o manda na edição: fica o da lista. */
    const salvo = { ...s, ...novo } as ServicoComNome
    emit('mudou', salvarNaCasa('servicos', salvo as CasaDoHotel['servicos'][number]))
    avisar(
      salvo.ativo
        ? t('casaDoHotel.avisos.servicoVoltou', { nome: nomeDoServico(salvo) })
        : t('casaDoHotel.avisos.servicoSaiu', { nome: nomeDoServico(salvo) }),
    )
  } catch (err) {
    avisarErro(err)
  } finally {
    mexendo.value = null
  }
}

const aberta = ref(false)
const emEdicao = ref<ServicoComNome | null>(null)

function abrir(s: ServicoComNome | null) {
  emEdicao.value = s
  aberta.value = true
}

const nomesEmUso = computed(() =>
  servicos.value
    .filter((s) => s.kind === 'OUTRO' && s.id !== emEdicao.value?.id && s.nome)
    .map((s) => s.nome as string),
)

function aoSalvar(salvo: ServicoComNome) {
  const nome = nomeDoServico(salvo)
  emit('mudou', salvarNaCasa('servicos', salvo as CasaDoHotel['servicos'][number]))
  avisar(
    emEdicao.value
      ? t('casaDoHotel.avisos.servicoSalvo', { nome })
      : t('casaDoHotel.avisos.servicoCriado', { nome }),
  )
}
</script>

<template>
  <section class="ui-folha ui-cartao" aria-labelledby="servicos-titulo">
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-sparkle" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="servicos-titulo" class="ui-cartao__titulo">
          {{ t('casaDoHotel.servico.titulo') }}
        </h2>
        <p class="ui-cartao__descricao">{{ t('casaDoHotel.servico.descricao') }}</p>
      </span>
      <Button
        v-if="podeEditar && podeCriar"
        type="button"
        size="small"
        icon="ph ph-plus"
        :label="t('casaDoHotel.servico.novo')"
        data-novo-servico
        @click="abrir(null)"
      />
    </header>

    <UiVazioIlustrado
      v-if="!servicos.length"
      aninhado
      icone="ph ph-sparkle"
      :titulo="t('casaDoHotel.servico.vazio')"
      :texto="podeEditar ? t('casaDoHotel.servico.vazioTexto') : ''"
    >
      <template v-if="podeEditar && podeCriar" #acao>
        <Button
          type="button"
          icon="ph ph-plus"
          :label="t('casaDoHotel.servico.novo')"
          @click="abrir(null)"
        />
      </template>
    </UiVazioIlustrado>

    <UiAtualizando v-else :ativo="mexendo !== null">
      <ul class="ui-lista">
        <li
          v-for="s in servicos"
          :key="s.id"
          class="ui-linha ca__linha"
          :class="{ 'ca__linha--parada': !s.ativo }"
          data-servico
        >
          <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
            <i :class="ICONE_DO_SERVICO[s.kind] ?? ICONE_DO_SERVICO.OUTRO" />
          </span>
          <span class="ui-linha__texto">
            <span class="ca__nome">
              <strong class="ui-linha__titulo">{{ nomeDoServico(s) }}</strong>
              <span v-if="!s.ativo" class="ui-selo ui-selo--contorno" data-fora-de-venda>{{
                t('casaDoHotel.servico.foraDeVenda')
              }}</span>
            </span>
            <span class="ui-linha__meta">{{ meta(s) }}</span>
          </span>
          <span v-if="podeEditar" class="ui-linha__fim ca__acoes">
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-pencil-simple"
              :aria-label="t('casaDoHotel.planta.editarDe', { nome: nomeDoServico(s) })"
              :disabled="mexendo === s.id"
              @click="abrir(s)"
            />
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              :icon="s.ativo ? 'ph ph-pause-circle' : 'ph ph-play-circle'"
              :label="
                s.ativo
                  ? t('casaDoHotel.servico.tirarDeVenda')
                  : t('casaDoHotel.servico.voltarAVender')
              "
              :loading="mexendo === s.id"
              :disabled="mexendo !== null && mexendo !== s.id"
              data-alternar-venda
              @click="alternar(s)"
            />
          </span>
        </li>
      </ul>
    </UiAtualizando>

    <ServicoGaveta
      v-model:visible="aberta"
      :servico="emEdicao"
      :existentes="existentes"
      :com-nome="comNome"
      :nomes-em-uso="nomesEmUso"
      @salvo="aoSalvar"
    />
  </section>
</template>
