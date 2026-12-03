<script setup lang="ts">
/**
 * Financeiro › Caixa e banco: a tesouraria da clínica.
 *
 * - **Saldos** (PJ-Y3MAIU, `GET /saldos?ate`): o saldo de cada conta (a gaveta do balcão, o cofre e
 *   os bancos) ao fim de um dia, padrão hoje, e o total. O número é o mesmo do saldo da lista de
 *   contas. O banco ou o cofre sem lançamento mostra o atalho "Informar saldo inicial".
 * - **Ajustar o saldo** (PJ-3BCTOP): cada banco e o cofre têm "Ajustar saldo", o mesmo formulário do
 *   saldo inicial, que também lança a diferença do extrato (entrou ou saiu, categoria opcional). A
 *   gaveta do balcão não tem: ela mexe pela sangria e pelo suprimento.
 * - **Transferir** (PJ-C6OJS3): leva dinheiro de uma conta para outra (o depósito do cofre no banco);
 *   o extrato mostra as duas pernas e o "Estornar" de uma desfaz as duas.
 * - **O extrato** (`GET /extrato`): o livro de uma conta ou de todas, com o saldo corrido.
 * - **As contas** (PJ-4ZN63A): quem gere o financeiro cadastra outros bancos; a API não edita nem
 *   desativa conta.
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import Skeleton from 'primevue/skeleton'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { somarDias } from '@/components/financeiro/a-pagar'
import { nomeDoBanco } from '@/components/financeiro/bancos'
import AjusteDeSaldoGaveta, {
  type TipoDeAjuste,
} from '@/components/financeiro/AjusteDeSaldoGaveta.vue'
import BotaoDaConfiguracao from '@/components/financeiro/BotaoDaConfiguracao.vue'
import ContaFinanceiraGaveta from '@/components/financeiro/ContaFinanceiraGaveta.vue'
import ExtratoDoLivro from '@/components/financeiro/ExtratoDoLivro.vue'
import {
  dataDoDia,
  diaDaApi,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import TransferenciaGaveta from '@/components/financeiro/TransferenciaGaveta.vue'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import UiPagina from '@/components/ui/UiPagina.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  listarContasFinanceiras,
  type ContaFinanceira,
  type TipoDeContaFinanceira,
} from '@/service/parceiro/financeiro-service'
import {
  DIAS_DO_EXTRATO_MAX,
  listarExtrato,
  obterSaldos,
  type Saldos,
} from '@/service/parceiro/financeiro-tesouraria-service'

const { t } = useI18n()
const { store, parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const podeGerir = computed(() => store.temPermissao('financeiro.gerir'))

const contas = ref<ContaFinanceira[]>([])
const saldos = ref<Saldos | null>(null)
/** Os saldos de hoje (o "até" pode estar noutro dia): a gaveta do ajuste mostra como fica. */
const saldosDeHoje = ref<Saldos | null>(null)
/** Hoje na clínica (o "até" que a API devolve sem o dia pedido). */
const hoje = ref<string | null>(null)
const ate = ref<Date | null>(null)
const carregando = ref(true)
const carregandoSaldos = ref(false)
const erro = ref('')
/** Os bancos e o cofre sem nenhum lançamento: ganham o atalho do saldo inicial. */
const semLancamento = ref<Set<string>>(new Set())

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

const saldoDe = (id: string) => saldos.value?.contas.find((s) => s.contaId === id)?.saldoCentavos

/** Sem lançamento no último ano (o extrato vai até 366 dias): o saldo inicial ainda não veio. */
async function conferirSemLancamento(dia: string) {
  const candidatas = contas.value.filter(
    (c) => c.ativa && c.tipo !== 'CAIXA' && (saldoDe(c.id) ?? 0) === 0,
  )
  const vazias = await Promise.all(
    candidatas.map(async (c) => {
      try {
        const extrato = await listarExtrato(
          { contaId: c.id, de: somarDias(dia, -DIAS_DO_EXTRATO_MAX + 1), ate: dia, limit: 1 },
          parceiroQuery(),
        )
        return extrato.itens.length ? null : c.id
      } catch {
        return null
      }
    }),
  )
  semLancamento.value = new Set(vazias.filter((id): id is string => Boolean(id)))
}

async function carregar() {
  carregando.value = true
  erro.value = ''

  try {
    const [lista, deHoje] = await Promise.all([
      listarContasFinanceiras(parceiroQuery()),
      obterSaldos(null, parceiroQuery()),
    ])
    contas.value = lista
    hoje.value = deHoje.ate
    saldosDeHoje.value = deHoje
    if (!ate.value || diaDaApi(ate.value) === deHoje.ate) {
      saldos.value = deHoje
      ate.value = dataDoDia(deHoje.ate)
    } else {
      await lerSaldos()
    }
    void conferirSemLancamento(deHoje.ate)
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.contas.erro')).mensagem
  } finally {
    carregando.value = false
  }
}

let pedido = 0
async function lerSaldos() {
  if (!ate.value) return
  const atual = ++pedido
  carregandoSaldos.value = true
  try {
    const lidos = await obterSaldos(diaDaApi(ate.value), parceiroQuery())
    if (atual === pedido) saldos.value = lidos
  } catch (err) {
    if (atual === pedido)
      erro.value = lerErroDoFinanceiro(err, t('financeiro.saldos.erro')).mensagem
  } finally {
    if (atual === pedido) carregandoSaldos.value = false
  }
}

/* Escolher outro dia em "até": os saldos voltam àquele dia. */
watch(ate, (agora, antes) => {
  if (antes && agora && diaDaApi(agora) !== diaDaApi(antes)) void lerSaldos()
})

onMounted(() => void carregar())

const ehHoje = computed(() =>
  Boolean(ate.value && hoje.value && diaDaApi(ate.value) === hoje.value),
)

function voltarParaHoje() {
  if (hoje.value) ate.value = dataDoDia(hoje.value)
}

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

/* -------------------------------------------------------------------------------- extrato */

const contaDoExtrato = ref<string | null>(null)
const extrato = ref<InstanceType<typeof ExtratoDoLivro> | null>(null)

async function verExtrato(conta: ContaFinanceira) {
  contaDoExtrato.value = conta.id
  await nextTick()
  document.querySelector('[data-extrato]')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
}

/* ---------------------------------------------------------------------------------- gavetas */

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

const ajusteAberto = ref(false)
const contaDoAjuste = ref<ContaFinanceira | null>(null)
const tipoDoAjuste = ref<TipoDeAjuste>('DIFERENCA')

/** O banco e o cofre ativos se ajustam aqui; a gaveta do balcão, não. */
const ajustavel = (conta: ContaFinanceira) =>
  podeGerir.value && conta.ativa && conta.tipo !== 'CAIXA'

function ajustar(conta: ContaFinanceira, tipo: TipoDeAjuste) {
  contaDoAjuste.value = conta
  tipoDoAjuste.value = tipo
  ajusteAberto.value = true
}

/** Transferir pede duas contas que se movem (o banco, o cofre, as outras; a gaveta não). */
const transferenciaAberta = ref(false)
const podeTransferir = computed(
  () => podeGerir.value && contas.value.filter((c) => c.ativa && c.tipo !== 'CAIXA').length >= 2,
)

const saldoDeHojeDoAjuste = computed(() => {
  const id = contaDoAjuste.value?.id
  return saldosDeHoje.value?.contas.find((s) => s.contaId === id)?.saldoCentavos ?? null
})

function aoMexerNoLivro() {
  void carregar()
  void extrato.value?.recarregar()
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
        v-if="podeTransferir"
        type="button"
        icon="ph ph-arrows-left-right"
        :label="t('financeiro.transferencia.atalho')"
        data-transferir-entre-contas
        @click="transferenciaAberta = true"
      />
      <Button
        v-if="podeGerir"
        type="button"
        icon="ph ph-plus"
        :label="t('financeiro.contas.nova')"
        @click="gavetaAberta = true"
      />
    </template>

    <div class="cb__caixas">
      <section class="ui-folha ui-cartao cb" aria-labelledby="cb-titulo" data-saldos>
        <header class="ui-cartao__cabeca cb__cabeca">
          <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-bank" /></span>
          <span class="ui-cartao__titulos">
            <h2 id="cb-titulo" class="ui-cartao__titulo">{{ t('financeiro.saldos.titulo') }}</h2>
            <p class="ui-cartao__descricao">
              {{
                ate
                  ? t('financeiro.saldos.descricao', { dia: rotulos.dia(diaDaApi(ate)) })
                  : t('financeiro.contas.descricao')
              }}
            </p>
          </span>
          <span v-if="ate" class="cb__ate">
            <DatePicker
              v-model="ate"
              :manual-input="false"
              show-icon
              icon-display="input"
              :max-date="hoje ? dataDoDia(hoje) : undefined"
              :aria-label="t('financeiro.saldos.ate')"
              class="cb__ate-campo"
              data-ate
            />
            <Button
              v-if="!ehHoje"
              type="button"
              size="small"
              severity="secondary"
              outlined
              :label="t('financeiro.saldos.hoje')"
              data-voltar-hoje
              @click="voltarParaHoje"
            />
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

        <ul v-else class="ui-lista" :class="{ 'cb__lista--velha': carregandoSaldos }">
          <li
            v-for="conta in ordenadas"
            :key="conta.id"
            class="ui-linha cb__linha"
            :class="{ 'cb__linha--inativa': !conta.ativa }"
            :data-conta="conta.nome"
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
              <span class="cb__acoes">
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-list-bullets"
                  :label="t('financeiro.saldos.verExtrato')"
                  data-ver-extrato
                  @click="verExtrato(conta)"
                />
                <Button
                  v-if="ajustavel(conta) && semLancamento.has(conta.id)"
                  type="button"
                  size="small"
                  icon="ph ph-flag"
                  :label="t('financeiro.saldoInicial.atalho')"
                  data-saldo-inicial
                  @click="ajustar(conta, 'INICIAL')"
                />
                <Button
                  v-else-if="ajustavel(conta)"
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-scales"
                  :label="t('financeiro.ajuste.atalho')"
                  data-ajustar-saldo
                  @click="ajustar(conta, 'DIFERENCA')"
                />
              </span>
            </span>
            <span v-if="typeof saldoDe(conta.id) === 'number'" class="cb__saldo">
              <span class="cb__saldo-rotulo">{{ t('financeiro.contas.saldo') }}</span>
              <strong
                class="ui-num"
                :class="{ 'cb__saldo--negativo': (saldoDe(conta.id) ?? 0) < 0 }"
                data-saldo
                >{{ reais(saldoDe(conta.id)) }}</strong
              >
            </span>
          </li>
        </ul>

        <p v-if="saldos && contas.length" class="cb__total ui-num" data-total>
          <span>{{ t('financeiro.saldos.total') }}</span>
          <strong :class="{ 'cb__saldo--negativo': saldos.totalCentavos < 0 }">{{
            reais(saldos.totalCentavos)
          }}</strong>
        </p>

        <p v-if="podeGerir && contas.length" class="cb__dica">
          <i class="ph ph-info" aria-hidden="true" />
          <span>{{ t('financeiro.contas.dicaGaveta') }}</span>
        </p>
      </section>

      <ExtratoDoLivro
        v-if="hoje && contas.length"
        ref="extrato"
        v-model:conta="contaDoExtrato"
        :contas="ordenadas"
        :hoje="hoje"
        :pode-gerir="podeGerir"
        @mudou="carregar"
      />
    </div>

    <ContaFinanceiraGaveta v-model:visible="gavetaAberta" @criada="aoCriar" />
    <AjusteDeSaldoGaveta
      v-if="hoje"
      v-model:visible="ajusteAberto"
      :conta="contaDoAjuste"
      :hoje="hoje"
      :tipo-inicial="tipoDoAjuste"
      :saldo-de-hoje="saldoDeHojeDoAjuste"
      @lancado="aoMexerNoLivro"
    />
    <TransferenciaGaveta
      v-if="hoje"
      v-model:visible="transferenciaAberta"
      :contas="ordenadas"
      :hoje="hoje"
      :saldos-de-hoje="saldosDeHoje"
      @transferida="aoMexerNoLivro"
    />
  </UiPagina>
</template>

<style scoped>
.cb__caixas {
  display: grid;
  gap: 1rem;
}

.cb__cabeca {
  flex-wrap: wrap;
}

.cb__ate {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin-inline-start: auto;
}

.cb__ate-campo {
  width: 11rem;
}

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

.cb__acoes {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.35rem;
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

.cb__lista--velha {
  opacity: 0.6;
}

.cb__total {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  margin: 0.5rem 0 0;
  padding: 0.75rem 0.9rem;
  border-radius: 0.85rem;
  background: var(--superficie-2);
  font-weight: 600;
}

.cb__total strong {
  font-size: 1.15rem;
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
