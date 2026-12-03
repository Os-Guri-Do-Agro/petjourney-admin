<script setup lang="ts">
/**
 * O crédito (haver) do cliente, na ficha financeira dele: Caixa › A receber com o cliente escolhido
 * (PJ-316WWE, guia "financeiro da clínica (núcleo)": `GET /financeiro/clientes/:clienteId/haver` e
 * `POST .../adiantamentos`).
 *
 * O saldo e os últimos movimentos (adiantamento, troco deixado, uso em uma conta, estorno como
 * crédito, devolução). "Registrar adiantamento" abre a gaveta de receber no modo adiantamento: o
 * valor vira crédito. Usar o crédito é no pagamento da conta, com a forma "Crédito do cliente".
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import ReceberGaveta from '@/components/financeiro/ReceberGaveta.vue'
import { lerErroDoFinanceiro, useDinheiro } from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  obterHaverDoCliente,
  type MovimentoDoHaver,
  type TipoDeMovimentoDoHaver,
} from '@/service/parceiro/financeiro-service'

const props = defineProps<{ clienteId: string; clienteNome: string }>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const saldo = ref<number | null>(null)
const movimentos = ref<MovimentoDoHaver[]>([])
const carregando = ref(false)
const erro = ref('')
const todos = ref(false)

const ICONE: Record<TipoDeMovimentoDoHaver, string> = {
  ADIANTAMENTO: 'ph ph-arrow-down-left',
  TROCO_COMO_CREDITO: 'ph ph-coins',
  USO_EM_COMANDA: 'ph ph-receipt',
  ESTORNO_COMO_CREDITO: 'ph ph-arrow-counter-clockwise',
  DEVOLUCAO: 'ph ph-arrow-up-right',
  AJUSTE: 'ph ph-sliders-horizontal',
}

/* O que aparece de cara: os 5 mais recentes; o resto em "Ver todos". */
const MOSTRADOS = 5

const visiveis = computed(() =>
  todos.value ? movimentos.value : movimentos.value.slice(0, MOSTRADOS),
)

async function carregar() {
  carregando.value = true
  erro.value = ''

  try {
    const haver = await obterHaverDoCliente(props.clienteId, parceiroQuery())
    saldo.value = haver.saldoCentavos
    /* O contrato descreve o movimento só no texto: o formato vem do guia (id, tipo, valor, quando). */
    movimentos.value = haver.movimentos as unknown as MovimentoDoHaver[]
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.haver.erro')).mensagem
  } finally {
    carregando.value = false
  }
}

watch(
  () => props.clienteId,
  () => {
    saldo.value = null
    movimentos.value = []
    todos.value = false
    void carregar()
  },
  { immediate: true },
)

function rotuloDoTipo(tipo: TipoDeMovimentoDoHaver) {
  return t(`financeiro.haver.tipos.${tipo}`)
}

const adiantamentoAberto = ref(false)
const quem = computed(() => ({ clienteId: props.clienteId, clienteNome: props.clienteNome }))
</script>

<template>
  <section class="ui-folha ui-cartao hv" aria-labelledby="hv-titulo" data-haver>
    <header class="ui-cartao__cabeca hv__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-wallet" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="hv-titulo" class="ui-cartao__titulo">{{ t('financeiro.haver.titulo') }}</h2>
        <p class="ui-cartao__descricao">
          {{ t('financeiro.haver.descricao', { nome: clienteNome }) }}
        </p>
      </span>
      <Button
        type="button"
        size="small"
        icon="ph ph-plus"
        :label="t('financeiro.haver.registrar')"
        data-adiantamento
        @click="adiantamentoAberto = true"
      />
    </header>

    <div v-if="carregando && saldo === null" class="hv__carregando" aria-busy="true">
      <Skeleton width="8rem" height="1.6rem" />
      <Skeleton width="100%" height="2.5rem" />
    </div>

    <p v-else-if="erro && saldo === null" class="eg__erro" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erro }}</span>
      <Button
        type="button"
        size="small"
        severity="secondary"
        outlined
        :label="t('cadastro.tentarDeNovo')"
        @click="carregar"
      />
    </p>

    <template v-else>
      <p class="hv__saldo" data-saldo>
        <span>{{ t('financeiro.haver.saldo') }}</span>
        <strong class="ui-num">{{ reais(saldo ?? 0) }}</strong>
      </p>

      <p v-if="!movimentos.length" class="hv__vazio">{{ t('financeiro.haver.vazio') }}</p>

      <ul v-else class="ui-lista" data-movimentos>
        <li v-for="m in visiveis" :key="m.id" class="ui-linha hv__movimento">
          <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
            <i :class="ICONE[m.tipo] ?? 'ph ph-swap'" />
          </span>
          <span class="ui-linha__texto">
            <strong class="ui-linha__titulo">{{ rotuloDoTipo(m.tipo) }}</strong>
            <span class="ui-linha__meta">{{ rotulos.diaEHora(m.registradoEm) }}</span>
          </span>
          <strong class="ui-num" :class="{ hv__saida: m.valorCentavos < 0 }">
            {{ m.valorCentavos > 0 ? '+' : '' }}{{ reais(m.valorCentavos) }}
          </strong>
        </li>
      </ul>

      <Button
        v-if="movimentos.length > MOSTRADOS && !todos"
        type="button"
        size="small"
        severity="secondary"
        outlined
        class="hv__todos"
        :label="t('financeiro.haver.verTodos', { n: movimentos.length })"
        @click="todos = true"
      />

      <p class="eg__dica hv__dica">
        <i class="ph ph-info" aria-hidden="true" />
        <span>{{ t('financeiro.haver.usarDica') }}</span>
      </p>
    </template>

    <ReceberGaveta
      v-model:visible="adiantamentoAberto"
      :adiantamento="quem"
      @recebido="carregar"
      @mudou="carregar"
    />
  </section>
</template>

<style scoped>
.hv {
  display: grid;
  gap: 0.75rem;
}

.hv__cabeca {
  align-items: center;
}

.hv__cabeca > .p-button {
  margin-inline-start: auto;
}

.hv__carregando {
  display: grid;
  gap: 0.5rem;
}

.hv__saldo {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 1rem;
  margin: 0;
  padding: 0.75rem 1rem;
  border-radius: 0.85rem;
  background: var(--ok-fundo);
  color: var(--ok-tinta);
  font-weight: 600;
}

.hv__saldo strong {
  font-size: 1.25rem;
}

.hv__vazio {
  margin: 0;
  color: var(--tinta-2);
  font-size: 0.9rem;
}

.hv__movimento {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.25rem 0.75rem;
}

.hv__saida {
  color: var(--tinta-2);
}

.hv__todos {
  justify-self: start;
}

.hv__dica {
  display: flex;
  gap: 0.5rem;
  margin: 0;
}
</style>
