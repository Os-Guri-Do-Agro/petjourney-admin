<script setup lang="ts">
/**
 * Financeiro › Caixa e banco (PJ-4ZN63A, guia "financeiro da clínica (núcleo)", rota `/contas`).
 *
 * As contas da clínica: a gaveta do balcão, o cofre e os bancos. As três primeiras nascem sozinhas;
 * quem gere o financeiro (`financeiro.gerir`) cadastra outros bancos. A lista é a mesma que os
 * seletores de conta usam (no pagamento, na transferência, na conta a pagar); o saldo só vem para
 * quem lê o financeiro. A API não edita nem desativa conta: aqui é a lista e o cadastro.
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { nomeDoBanco } from '@/components/financeiro/bancos'
import BotaoDaConfiguracao from '@/components/financeiro/BotaoDaConfiguracao.vue'
import ContaFinanceiraGaveta from '@/components/financeiro/ContaFinanceiraGaveta.vue'
import { lerErroDoFinanceiro, useDinheiro } from '@/components/financeiro/regras-do-financeiro'
import UiPagina from '@/components/ui/UiPagina.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  listarContasFinanceiras,
  type ContaFinanceira,
  type TipoDeContaFinanceira,
} from '@/service/parceiro/financeiro-service'

const { t } = useI18n()
const { store, parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()

const podeGerir = computed(() => store.temPermissao('financeiro.gerir'))

const contas = ref<ContaFinanceira[]>([])
const carregando = ref(true)
const erro = ref('')

const ICONE: Record<TipoDeContaFinanceira, string> = {
  CAIXA: 'ph ph-cash-register',
  COFRE: 'ph ph-vault',
  BANCO: 'ph ph-bank',
  OUTRA: 'ph ph-wallet',
}

/** A gaveta primeiro, depois o cofre e os bancos; dentro do tipo, a padrão na frente. */
const ordenadas = computed(() => {
  const ordem: TipoDeContaFinanceira[] = ['CAIXA', 'COFRE', 'BANCO', 'OUTRA']

  return [...contas.value].sort(
    (a, b) =>
      ordem.indexOf(a.tipo) - ordem.indexOf(b.tipo) ||
      Number(b.padrao) - Number(a.padrao) ||
      a.nome.localeCompare(b.nome),
  )
})

async function carregar() {
  carregando.value = true
  erro.value = ''

  try {
    contas.value = await listarContasFinanceiras(parceiroQuery())
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.contas.erro')).mensagem
  } finally {
    carregando.value = false
  }
}

onMounted(() => void carregar())

function meta(conta: ContaFinanceira) {
  return [
    t(`financeiro.contas.tipos.${conta.tipo}`),
    nomeDoBanco(conta.banco),
    conta.agencia ? t('financeiro.contas.agenciaCurta', { agencia: conta.agencia }) : '',
    conta.numero ? t('financeiro.contas.numeroCurto', { numero: conta.numero }) : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

/* ----------------------------------------------------------------------------------- gaveta */

const gavetaAberta = ref(false)

/** A conta nova entra na lista; se virou a padrão do tipo, a antiga deixa de ser. */
function aoCriar(conta: ContaFinanceira) {
  if (conta.padrao) {
    contas.value = contas.value.map((atual) =>
      atual.tipo === conta.tipo ? { ...atual, padrao: false } : atual,
    )
  }

  contas.value = [...contas.value, conta]
  void carregar()
}
</script>

<template>
  <UiPagina
    class="tela-caixa-e-banco"
    :resumo="t('financeiro.contas.resumo')"
    :carregando="carregando && !contas.length"
    :erro="erro && !contas.length ? erro : ''"
    @tentar-de-novo="carregar"
  >
    <template #acoes>
      <BotaoDaConfiguracao />
      <Button
        v-if="podeGerir"
        type="button"
        icon="ph ph-plus"
        :label="t('financeiro.contas.nova')"
        @click="gavetaAberta = true"
      />
    </template>

    <section class="ui-folha ui-cartao cb" aria-labelledby="cb-titulo">
      <header class="ui-cartao__cabeca">
        <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-bank" /></span>
        <span class="ui-cartao__titulos">
          <h2 id="cb-titulo" class="ui-cartao__titulo">{{ t('financeiro.contas.titulo') }}</h2>
          <p class="ui-cartao__descricao">{{ t('financeiro.contas.descricao') }}</p>
        </span>
      </header>

      <p v-if="erro && contas.length" class="cb__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>

      <ul v-if="carregando && !contas.length" class="ui-lista" aria-busy="true">
        <li v-for="n in 3" :key="n" class="ui-linha cb__linha">
          <Skeleton shape="circle" size="2.25rem" />
          <span class="ui-linha__texto">
            <Skeleton width="10rem" height="0.95rem" />
            <Skeleton width="7rem" height="0.8rem" />
          </span>
        </li>
      </ul>

      <ul v-else class="ui-lista">
        <li
          v-for="conta in ordenadas"
          :key="conta.id"
          class="ui-linha cb__linha"
          :class="{ 'cb__linha--inativa': !conta.ativa }"
        >
          <span class="cb__icone" aria-hidden="true"><i :class="ICONE[conta.tipo]" /></span>
          <span class="ui-linha__texto">
            <strong class="ui-linha__titulo cb__nome">
              {{ conta.nome }}
              <span v-if="conta.padrao" class="ui-selo ui-selo--ok">
                {{ t('financeiro.contas.padrao') }}
              </span>
              <span v-if="!conta.ativa" class="ui-selo ui-selo--contorno">
                {{ t('financeiro.contas.desativada') }}
              </span>
            </strong>
            <span class="ui-linha__meta">{{ meta(conta) }}</span>
          </span>
          <span v-if="typeof conta.saldoCentavos === 'number'" class="cb__saldo">
            <span class="cb__saldo-rotulo">{{ t('financeiro.contas.saldo') }}</span>
            <strong class="ui-num" :class="{ 'cb__saldo--negativo': conta.saldoCentavos < 0 }">{{
              reais(conta.saldoCentavos)
            }}</strong>
          </span>
        </li>
      </ul>

      <p v-if="podeGerir && contas.length" class="cb__dica">
        <i class="ph ph-info" aria-hidden="true" />
        <span>{{ t('financeiro.contas.dicaGaveta') }}</span>
      </p>
    </section>

    <ContaFinanceiraGaveta v-model:visible="gavetaAberta" @criada="aoCriar" />
  </UiPagina>
</template>

<style scoped>
.cb__linha {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.25rem 1rem;
}

.cb__icone {
  display: inline-grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 0.75rem;
  background: var(--superficie-2);
  color: var(--musgo);
  font-size: 1.15rem;
}

.cb__nome {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.cb__saldo {
  display: grid;
  justify-items: end;
  gap: 0.1rem;
  white-space: nowrap;
}

.cb__saldo-rotulo {
  color: var(--tinta-3);
  font-size: 0.78rem;
}

.cb__saldo--negativo {
  color: var(--risco-tinta);
}

.cb__linha--inativa .ui-linha__titulo {
  color: var(--tinta-3);
}

.cb__erro,
.cb__dica {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  margin: 0.75rem 0 0;
  font-size: 0.875rem;
  color: var(--tinta-2);
}

.cb__erro {
  color: var(--risco-tinta);
}
</style>
