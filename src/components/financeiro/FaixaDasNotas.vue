<script setup lang="ts">
/**
 * A faixa de situação das notas no topo da tela fiscal (PJ-GSJYRM, guia "nota fiscal de serviço",
 * seção 7: `GET /fiscal/resumo`). Só para quem lê o financeiro: o GESTOR emite notas, mas não vê a
 * faixa (a API dá 403 a ele), e a tela nem pede.
 *
 * O que pede ação vem antes, numa faixa da cor do assunto: rejeitadas nos últimos 30 dias em
 * vermelho, com o atalho para a lista filtrada; o emissor fora do ar (contingência) em amarelo, que
 * não pede nada (as notas saem sozinhas). Embaixo, uma linha discreta com as autorizadas e o ISS do
 * mês e as que estão emitindo agora.
 */
import Button from 'primevue/button'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDoFinanceiro, useDinheiro } from '@/components/financeiro/regras-do-financeiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { obterResumoFiscal, type ResumoFiscal } from '@/service/parceiro/financeiro-fiscal-service'

const emit = defineEmits<{ 'ver-rejeitadas': [] }>()

const { t } = useI18n()
const { store, parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()

const podeLer = computed(() => store.temPermissao('financeiro.ler'))
const resumo = ref<ResumoFiscal | null>(null)
const erro = ref('')

async function carregar() {
  if (!podeLer.value) return
  erro.value = ''
  try {
    resumo.value = await obterResumoFiscal(parceiroQuery())
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.notas.faixa.erro'))
    /* Sem a permissão (papel mudou com a tela aberta): a faixa só some. */
    if (lido.status === 403) {
      resumo.value = null
      return
    }
    erro.value = lido.mensagem
  }
}

onMounted(() => void carregar())
defineExpose({ carregar })

const numeros = computed(() => {
  const r = resumo.value
  if (!r) return []
  return [
    {
      id: 'autorizadas',
      rotulo: t('financeiro.notas.faixa.autorizadas'),
      valor: String(r.autorizadasNoMes),
    },
    { id: 'iss', rotulo: t('financeiro.notas.faixa.iss'), valor: reais(r.issNoMesCentavos) },
    { id: 'emitindo', rotulo: t('financeiro.notas.faixa.emitindo'), valor: String(r.emitindo) },
  ]
})
</script>

<template>
  <div v-if="podeLer && (resumo || erro)" class="fdn" data-faixa-fiscal>
    <p v-if="erro" class="eg__erro" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erro }}</span>
    </p>

    <template v-if="resumo">
      <div
        v-if="resumo.rejeitadas > 0"
        class="fdn__alerta fdn__alerta--risco"
        role="status"
        data-rejeitadas
      >
        <i class="ph ph-x-circle" aria-hidden="true" />
        <span>{{
          t('financeiro.notas.faixa.rejeitadas', { n: resumo.rejeitadas }, resumo.rejeitadas)
        }}</span>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-funnel"
          :label="t('financeiro.notas.faixa.verRejeitadas')"
          data-ver-rejeitadas
          @click="emit('ver-rejeitadas')"
        />
      </div>

      <p
        v-if="resumo.emContingencia > 0"
        class="fdn__alerta fdn__alerta--atencao"
        role="status"
        data-contingencia
      >
        <i class="ph ph-cloud-slash" aria-hidden="true" />
        <span>{{
          t(
            'financeiro.notas.faixa.contingencia',
            { n: resumo.emContingencia },
            resumo.emContingencia,
          )
        }}</span>
      </p>

      <dl class="ui-folha fdn__numeros" data-numeros>
        <div
          v-for="numero in numeros"
          :key="numero.id"
          class="fdn__numero"
          :data-numero="numero.id"
        >
          <dt>{{ numero.rotulo }}</dt>
          <dd class="ui-num">{{ numero.valor }}</dd>
        </div>
      </dl>
    </template>
  </div>
</template>

<style scoped>
.fdn {
  display: grid;
  gap: 0.6rem;
  margin-bottom: 1rem;
}

.fdn__alerta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  margin: 0;
  padding: 0.65rem 0.9rem;
  border-radius: 0.85rem;
  font-size: 0.925rem;
  font-weight: 600;
}

.fdn__alerta span {
  flex: 1 1 16rem;
}

.fdn__alerta i {
  font-size: 1.1rem;
}

.fdn__alerta--risco {
  background: var(--risco-fundo);
  color: var(--risco-tinta);
}

.fdn__alerta--atencao {
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
}

.fdn__numeros {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 2rem;
  margin: 0;
  padding: 0.75rem 1.1rem;
}

.fdn__numero {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
}

.fdn__numero dt {
  color: var(--tinta-2);
  font-size: 0.875rem;
}

.fdn__numero dd {
  margin: 0;
  color: var(--tinta);
  font-size: 1rem;
  font-weight: 700;
}
</style>
