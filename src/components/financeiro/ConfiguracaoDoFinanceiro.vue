<script setup lang="ts">
/**
 * Configuração do financeiro (`/clinica/financeiro/configuracao`): o que se acerta uma vez e o balcão
 * usa todo dia, em abas (`?aba=`). Abre pelo botão "Configuração" do destino Financeiro.
 *
 * - Maquininhas (PJ-MZFI6G): as maquininhas de cartão e a grade de taxas de cada uma.
 * - Convênios (PJ-1C88SD): os planos que pagam depois, com o prazo e a glosa prevista.
 * - Chaves Pix (PJ-EZCHJX): a chave da clínica para o Pix; cadastrar e trocar a padrão é do DONO.
 * - Plano de contas (PJ-H2SV2Y): as categorias de cada grupo do DRE, com uma subcategoria por nível.
 * - Fechamento (PJ-8P3WFE): fechar o mês para o contador e reabrir com motivo, com o histórico. O
 *   aviso "Fechado até…" no alto das telas do Financeiro leva para cá.
 *
 * Ler é `financeiro.ler`; cadastrar e mudar, `financeiro.gerir` (cada aba decide os botões).
 */
import Button from 'primevue/button'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import ChavesPixDoFinanceiro from '@/components/financeiro/ChavesPixDoFinanceiro.vue'
import ConveniosDoFinanceiro from '@/components/financeiro/ConveniosDoFinanceiro.vue'
import FechamentoDoFinanceiro from '@/components/financeiro/FechamentoDoFinanceiro.vue'
import MaquininhasDoFinanceiro from '@/components/financeiro/MaquininhasDoFinanceiro.vue'
import PlanoDeContas from '@/components/financeiro/PlanoDeContas.vue'
import UiPagina from '@/components/ui/UiPagina.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import type { Aba } from '@/navegacao/espacos'

const ABAS = ['maquininhas', 'convenios', 'pix', 'categorias', 'fechamento'] as const
type AbaDaTela = (typeof ABAS)[number]

const ICONE: Record<AbaDaTela, string> = {
  maquininhas: 'ph ph-credit-card',
  convenios: 'ph ph-shield-plus',
  pix: 'ph ph-pix-logo',
  categorias: 'ph ph-tree-structure',
  fechamento: 'ph ph-lock-simple',
}

const CAMINHO = '/clinica/financeiro/configuracao'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { store } = useParceiroPortal()

const podeGerir = computed(() => store.temPermissao('financeiro.gerir'))

const maquininhas = ref<InstanceType<typeof MaquininhasDoFinanceiro> | null>(null)
const convenios = ref<InstanceType<typeof ConveniosDoFinanceiro> | null>(null)
const chavesPix = ref<InstanceType<typeof ChavesPixDoFinanceiro> | null>(null)
const planoDeContas = ref<InstanceType<typeof PlanoDeContas> | null>(null)
const fechamento = ref<InstanceType<typeof FechamentoDoFinanceiro> | null>(null)

const abaAtual = computed<AbaDaTela>(() => {
  const pedida = route.query.aba
  return typeof pedida === 'string' && (ABAS as readonly string[]).includes(pedida)
    ? (pedida as AbaDaTela)
    : 'maquininhas'
})

function destino(aba: AbaDaTela) {
  const query = { ...route.query }
  if (aba === 'maquininhas') delete query.aba
  else query.aba = aba
  return router.resolve({ path: CAMINHO, query }).fullPath
}

const abas = computed<Aba[]>(() =>
  ABAS.map((id) => ({
    rotulo: t(`financeiro.configuracao.abas.${id}`),
    icone: ICONE[id],
    to: destino(id),
  })),
)
</script>

<template>
  <UiPagina
    class="tela-config-financeiro"
    :titulo="t('financeiro.configuracao.titulo')"
    :resumo="t('financeiro.configuracao.resumo')"
    icone="ph ph-gear-six"
    :abas-da-tela="abas"
    :aba-atual="destino(abaAtual)"
  >
    <template v-if="podeGerir" #acoes>
      <Button
        v-if="abaAtual === 'maquininhas'"
        type="button"
        icon="ph ph-plus"
        :label="t('financeiro.maquininhas.nova')"
        @click="maquininhas?.novaMaquininha()"
      />
      <Button
        v-if="abaAtual === 'convenios'"
        type="button"
        icon="ph ph-plus"
        :label="t('financeiro.convenios.novo')"
        data-novo-convenio
        @click="convenios?.novoConvenio()"
      />
      <Button
        v-if="abaAtual === 'pix' && store.isDono"
        type="button"
        icon="ph ph-plus"
        :label="t('financeiro.pix.chaves.nova')"
        @click="chavesPix?.novaChave()"
      />
      <Button
        v-if="abaAtual === 'categorias'"
        type="button"
        icon="ph ph-plus"
        :label="t('financeiro.planoDeContas.nova')"
        data-nova-categoria
        @click="planoDeContas?.novaCategoria()"
      />
      <Button
        v-if="abaAtual === 'fechamento' && fechamento?.podeFechar"
        type="button"
        icon="ph ph-lock-simple"
        :label="t('financeiro.fechamento.fecharOMes')"
        data-fechar-o-mes
        @click="fechamento?.fecharOMes()"
      />
    </template>

    <MaquininhasDoFinanceiro
      v-if="abaAtual === 'maquininhas'"
      ref="maquininhas"
      :pode-gerir="podeGerir"
    />
    <ConveniosDoFinanceiro
      v-else-if="abaAtual === 'convenios'"
      ref="convenios"
      :pode-gerir="podeGerir"
    />
    <ChavesPixDoFinanceiro v-else-if="abaAtual === 'pix'" ref="chavesPix" :pode-gerir="podeGerir" />
    <PlanoDeContas
      v-else-if="abaAtual === 'categorias'"
      ref="planoDeContas"
      :pode-gerir="podeGerir"
    />
    <FechamentoDoFinanceiro
      v-else-if="abaAtual === 'fechamento'"
      ref="fechamento"
      :pode-gerir="podeGerir"
    />
  </UiPagina>
</template>
