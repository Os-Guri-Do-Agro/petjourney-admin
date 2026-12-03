<script setup lang="ts">
/**
 * Desfazer a conciliação de um lote (PJ-B5LI85, guia "repasse, maquininhas, convênios e
 * conciliação", seção 5): os lançamentos da baixa são estornados hoje (nunca apagados) e as
 * parcelas voltam a ABERTA. Pede o motivo (10 a 300 letras) e vai de 25 em 25 parcelas.
 */
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import type { LoteConciliado } from '@/components/financeiro/conciliacao'
import { lerErroDoFinanceiro, useDinheiro } from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDaParcela } from '@/components/financeiro/useRotulosDaParcela'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  desfazerConciliacao,
  emPedacos,
  MOTIVO_DO_DESFAZER_MAX,
  MOTIVO_DO_DESFAZER_MIN,
  PARCELAS_POR_DESFAZER,
} from '@/service/parceiro/financeiro-recebiveis-service'

const props = defineProps<{ lote: LoteConciliado | null }>()
const visivel = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ mudou: [] }>()

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()
const daParcela = useRotulosDaParcela()

const marcadas = ref<string[]>([])
const motivo = ref('')
const tentou = ref(false)
const salvando = ref(false)
const erroDaAcao = ref('')
const progresso = ref<{ bloco: number; de: number } | null>(null)

watch(
  () => [visivel.value, props.lote] as const,
  ([aberta, lote]) => {
    if (!aberta) return
    marcadas.value = lote?.parcelas.map((p) => p.id) ?? []
    motivo.value = ''
    tentou.value = false
    erroDaAcao.value = ''
    progresso.value = null
  },
  { immediate: true },
)

const parcelas = computed(() => props.lote?.parcelas ?? [])
const escolhidas = computed(() => parcelas.value.filter((p) => marcadas.value.includes(p.id)))
const recebidoEscolhido = computed(() =>
  escolhidas.value.reduce((soma, p) => soma + p.recebidoCentavos, 0),
)
const tamanho = computed(() => motivo.value.trim().length)
const motivoCurto = computed(() => tentou.value && tamanho.value < MOTIVO_DO_DESFAZER_MIN)
const emBlocos = computed(() => escolhidas.value.length > PARCELAS_POR_DESFAZER)

async function desfazer() {
  tentou.value = true
  if (salvando.value || !escolhidas.value.length || tamanho.value < MOTIVO_DO_DESFAZER_MIN) return
  salvando.value = true
  erroDaAcao.value = ''
  const pedacos = emPedacos(
    escolhidas.value.map((p) => p.id),
    PARCELAS_POR_DESFAZER,
  )
  let feitas = 0
  try {
    for (const [i, ids] of pedacos.entries()) {
      progresso.value = { bloco: i + 1, de: pedacos.length }
      const feito = await desfazerConciliacao(
        { parcelaIds: ids, motivo: motivo.value.trim() },
        parceiroQuery(),
      )
      feitas += feito.parcelas
    }
    toast.add({
      severity: 'success',
      summary: t('financeiro.recebiveis.conciliacao.desfazer.feito.titulo'),
      detail: t('financeiro.recebiveis.conciliacao.desfazer.feito.texto', { n: feitas }, feitas),
      life: 5000,
    })
    emit('mudou')
    visivel.value = false
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.recebiveis.conciliacao.erro'))
    const reason = lido.reason || String(lido.detalhes.reason ?? '')
    let texto = lido.mensagem
    if (lido.codigo === 'CONCILIACAO_PARCELA_INVALIDA' && reason === 'NAO_LIQUIDADA') {
      texto = t('financeiro.recebiveis.conciliacao.desfazer.naoLiquidada')
    } else if (lido.codigo === 'OPERACAO_DEMOROU_DEMAIS') {
      texto = t('financeiro.recebiveis.conciliacao.demorou')
    } else if (lido.codigo === 'FINANCEIRO_PERIODO_FECHADO') {
      texto = t('financeiro.recebiveis.conciliacao.desfazer.periodoFechado')
    }
    erroDaAcao.value = feitas
      ? `${t('financeiro.recebiveis.conciliacao.desfazer.parcial', { n: feitas }, feitas)} ${texto}`
      : texto
    if (feitas || reason === 'NAO_LIQUIDADA') emit('mudou')
  } finally {
    salvando.value = false
    progresso.value = null
  }
}

const titulo = computed(() =>
  props.lote
    ? t('financeiro.recebiveis.conciliacao.desfazer.tituloDe', {
        nome: props.lote.nome || t('financeiro.recebiveis.cartao'),
        dia: rotulos.dia(props.lote.vencimento),
      })
    : t('financeiro.recebiveis.conciliacao.desfazer.titulo'),
)
</script>

<template>
  <CadastroGaveta
    v-model:visible="visivel"
    :titulo="titulo"
    icone="ph ph-arrow-counter-clockwise"
    largura="34rem"
  >
    <div v-if="lote" class="dc" data-desfazer>
      <p class="dc__aviso">
        <i class="ph ph-warning" aria-hidden="true" />
        <span>
          {{ t('financeiro.recebiveis.conciliacao.desfazer.aviso') }}
          <RouterLink to="/clinica/financeiro/caixa-e-banco" class="dc__link">{{
            t('financeiro.recebiveis.conciliacao.desfazer.verNoExtrato')
          }}</RouterLink>
        </span>
      </p>

      <p v-if="erroDaAcao" class="eg__erro" role="alert" data-erro-acao>
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erroDaAcao }}</span>
      </p>

      <form id="desfazer-conciliacao" class="eg dc__form" novalidate @submit.prevent="desfazer">
        <div class="eg__secao">
          <label class="eg__rotulo" for="dc-motivo">{{
            t('financeiro.recebiveis.conciliacao.desfazer.motivo')
          }}</label>
          <Textarea
            id="dc-motivo"
            v-model="motivo"
            rows="2"
            auto-resize
            :maxlength="MOTIVO_DO_DESFAZER_MAX"
            :invalid="motivoCurto"
            :placeholder="t('financeiro.recebiveis.conciliacao.desfazer.motivoExemplo')"
            :disabled="salvando"
            data-motivo
          />
          <small v-if="motivoCurto" class="eg__invalido">{{
            t('financeiro.recebiveis.conciliacao.desfazer.motivoCurto', {
              min: MOTIVO_DO_DESFAZER_MIN,
              max: MOTIVO_DO_DESFAZER_MAX,
            })
          }}</small>
          <small v-else class="eg__dica">{{ tamanho }}/{{ MOTIVO_DO_DESFAZER_MAX }}</small>
        </div>
        <p v-if="emBlocos" class="dc__blocos" data-blocos>
          <i class="ph ph-stack" aria-hidden="true" />
          <span>{{
            t('financeiro.recebiveis.conciliacao.desfazer.blocos', {
              n: escolhidas.length,
              max: PARCELAS_POR_DESFAZER,
            })
          }}</span>
        </p>
      </form>

      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">
          {{ t('financeiro.recebiveis.conciliacao.desfazer.parcelas') }}
        </h3>
        <ul class="ui-lista">
          <li
            v-for="p in parcelas"
            :key="p.id"
            class="ui-linha dc__linha"
            :class="{
              'dc__linha--fora': !marcadas.includes(p.id),
              'dc__linha--unica': parcelas.length === 1,
            }"
            :data-parcela="p.id"
          >
            <Checkbox
              v-if="parcelas.length > 1"
              v-model="marcadas"
              :value="p.id"
              :input-id="`dc-p-${p.id}`"
              :disabled="salvando"
              data-marcar
            />
            <label :for="parcelas.length > 1 ? `dc-p-${p.id}` : undefined" class="ui-linha__texto">
              <strong class="ui-linha__titulo">{{ daParcela.nome(p) }}</strong>
              <span class="ui-linha__meta">{{ daParcela.origem(p) }}</span>
              <span v-if="p.liquidadaEm" class="ui-linha__meta">{{
                t('financeiro.recebiveis.conciliacao.baixaEm', {
                  quando: rotulos.diaEHora(p.liquidadaEm),
                })
              }}</span>
            </label>
            <span class="dc__valores">
              <strong class="ui-num">{{ reais(p.recebidoCentavos) }}</strong>
              <small>{{ t('financeiro.recebiveis.conciliacao.recebido') }}</small>
            </span>
          </li>
        </ul>
      </section>
    </div>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-arrow-left"
        :label="t('cadastro.novo.voltar')"
        :disabled="salvando"
        @click="visivel = false"
      />
      <Button
        type="submit"
        form="desfazer-conciliacao"
        severity="danger"
        icon="ph ph-arrow-counter-clockwise"
        :label="
          progresso
            ? t('financeiro.recebiveis.conciliacao.blocos.progresso', progresso)
            : t(
                'financeiro.recebiveis.conciliacao.desfazer.sim',
                { n: escolhidas.length, valor: reais(recebidoEscolhido) },
                escolhidas.length,
              )
        "
        :loading="salvando"
        :disabled="!escolhidas.length"
        data-sim-desfazer
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.dc {
  display: grid;
  gap: 1rem;
}

.dc__aviso,
.dc__blocos {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  padding: 0.65rem 0.85rem;
  border-radius: 0.8rem;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
  font-size: 0.9rem;
}

.dc__blocos {
  background: var(--superficie-2);
  color: var(--tinta);
}

.dc__aviso i,
.dc__blocos i {
  margin-top: 2px;
}

.dc__link {
  color: inherit;
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 0.2em;
}

.dc__form {
  padding: 0.85rem 1rem;
  border: 1px solid var(--linha);
  border-radius: 0.9rem;
}

.dc__linha {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.75rem;
}

.dc__linha--unica {
  grid-template-columns: minmax(0, 1fr) auto;
}

.dc__linha label {
  cursor: pointer;
}

.dc__linha--fora .ui-linha__texto,
.dc__linha--fora .dc__valores {
  opacity: 0.55;
}

.dc__valores {
  display: grid;
  justify-items: end;
  gap: 0.1rem;
}

.dc__valores small {
  color: var(--tinta-2);
  font-size: 0.78rem;
}
</style>
