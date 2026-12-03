<script setup lang="ts">
/**
 * Transferir dinheiro entre as contas da clínica (PJ-C6OJS3; guia "Caixa e banco",
 * `POST /transferencias`): o depósito do cofre no banco é a rotina, e por isso a gaveta já abre do
 * cofre padrão para o banco padrão. De e Para listam só o banco, o cofre e as outras contas ativas: a
 * gaveta do balcão (CAIXA) mexe pela sangria e pelo suprimento. O Para nunca oferece a conta do De.
 *
 * A prévia mostra as duas pernas (quanto fica em cada conta hoje); a descrição se sugere sozinha
 * ("De Cofre para Itaú PJ") enquanto a pessoa não escreve outra. O cofre não fica negativo: a API
 * recusa com `CONTA_FINANCEIRA_SEM_SALDO` e a tela diz quanto ele tem.
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { somarDias } from '@/components/financeiro/a-pagar'
import {
  centavosDeReais,
  dataDoDia,
  diaDaApi,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import type { ContaFinanceira, TipoDeContaFinanceira } from '@/service/parceiro/financeiro-service'
import {
  DESCRICAO_DA_TRANSFERENCIA_MAX,
  DESCRICAO_DA_TRANSFERENCIA_MIN,
  DIAS_DO_EXTRATO_MAX,
  transferir,
  type Saldos,
} from '@/service/parceiro/financeiro-tesouraria-service'

const props = withDefaults(
  defineProps<{
    contas: ContaFinanceira[]
    hoje: string
    /** Os saldos de hoje: a prévia mostra quanto fica em cada conta. */
    saldosDeHoje?: Saldos | null
  }>(),
  { saldosDeHoje: null },
)
const emit = defineEmits<{ transferida: [] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const { reais, intl } = useDinheiro()

type Campo = 'origem' | 'destino' | 'valor' | 'dia' | ''

const origem = ref<string | null>(null)
const destino = ref<string | null>(null)
const valor = ref<number | null>(null)
const descricao = ref('')
/** A pessoa escreveu a descrição: a sugestão para de acompanhar o De e o Para. */
const descricaoEscrita = ref(false)
const dia = ref<Date>(dataDoDia(props.hoje))
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const campoComErro = ref<Campo>('')
const saldoDaConta = ref('')

const ICONE: Record<TipoDeContaFinanceira, string> = {
  CAIXA: 'ph ph-cash-register',
  COFRE: 'ph ph-vault',
  BANCO: 'ph ph-bank',
  OUTRA: 'ph ph-wallet',
}

/** O banco, o cofre e as outras contas ativas; a gaveta do balcão nunca. */
const movimentaveis = computed(() => props.contas.filter((c) => c.ativa && c.tipo !== 'CAIXA'))
const contaPorId = (id: string | null) => movimentaveis.value.find((c) => c.id === id) ?? null
const saldoDe = (id: string | null) =>
  props.saldosDeHoje?.contas.find((s) => s.contaId === id)?.saldoCentavos ?? null

const opcao = (c: ContaFinanceira) => ({
  valor: c.id,
  rotulo: c.nome,
  icone: ICONE[c.tipo],
  saldo: saldoDe(c.id),
})
const opcoesDeOrigem = computed(() => movimentaveis.value.map(opcao))
const opcoesDeDestino = computed(() =>
  movimentaveis.value.filter((c) => c.id !== origem.value).map(opcao),
)

/** A rotina: do cofre padrão para o banco padrão (ou o primeiro de cada). */
function padraoDo(tipo: TipoDeContaFinanceira) {
  const doTipo = movimentaveis.value.filter((c) => c.tipo === tipo)
  return (doTipo.find((c) => c.padrao) ?? doTipo[0])?.id ?? null
}

watch(
  aberta,
  (agora) => {
    if (!agora) return
    origem.value = padraoDo('COFRE')
    destino.value = padraoDo('BANCO')
    if (destino.value === origem.value) destino.value = null
    valor.value = null
    descricao.value = ''
    descricaoEscrita.value = false
    dia.value = dataDoDia(props.hoje)
    tentou.value = false
    erro.value = ''
    campoComErro.value = ''
    saldoDaConta.value = ''
    sugerirDescricao()
  },
  { immediate: true },
)

/* Escolher no De a conta que estava no Para tira ela do Para. */
watch(origem, (agora) => {
  if (agora && agora === destino.value) destino.value = null
})

function sugerirDescricao() {
  if (descricaoEscrita.value) return
  const de = contaPorId(origem.value)
  const para = contaPorId(destino.value)
  descricao.value =
    de && para
      ? t('financeiro.transferencia.descricaoSugerida', { de: de.nome, para: para.nome })
      : ''
}

watch([origem, destino], sugerirDescricao)

function aoEscrever(texto: string | undefined) {
  descricao.value = texto ?? ''
  descricaoEscrita.value = true
}

/* ---------------------------------------------------------------------------- a prévia */

const centavos = computed(() => Math.abs(centavosDeReais(valor.value) ?? 0))

/** As duas pernas: quanto fica no De e no Para, hoje, depois da transferência. */
const previa = computed(() => {
  if (!centavos.value) return []
  return [
    { conta: contaPorId(origem.value), sinal: -1 },
    { conta: contaPorId(destino.value), sinal: 1 },
  ].flatMap(({ conta, sinal }) => {
    const saldo = conta ? saldoDe(conta.id) : null
    if (!conta || saldo === null) return []
    return [
      { id: conta.id, nome: conta.nome, antes: saldo, depois: saldo + sinal * centavos.value },
    ]
  })
})

/* -------------------------------------------------------------------------- validar e mandar */

const faltaOrigem = computed(() => tentou.value && !origem.value)
const faltaDestino = computed(() => tentou.value && !destino.value)
const faltaValor = computed(() => tentou.value && centavos.value === 0)
const descricaoLimpa = computed(() => descricao.value.trim())
const faltaDescricao = computed(
  () => tentou.value && descricaoLimpa.value.length < DESCRICAO_DA_TRANSFERENCIA_MIN,
)

function campoDoErro(codigo: string, reason: string): Campo {
  if (codigo === 'CONTA_FINANCEIRA_SEM_SALDO') return 'valor'
  if (codigo === 'FINANCEIRO_CONTA_INVALIDA' && reason === 'MESMA_CONTA') return 'destino'
  if (codigo === 'FINANCEIRO_PERIODO_FECHADO' || codigo === 'LANCAMENTO_DATA_INVALIDA') return 'dia'
  return ''
}

async function confirmar() {
  tentou.value = true
  if (
    salvando.value ||
    !origem.value ||
    !destino.value ||
    centavos.value === 0 ||
    faltaDescricao.value
  ) {
    return
  }
  const de = contaPorId(origem.value)
  const para = contaPorId(destino.value)
  salvando.value = true
  erro.value = ''
  campoComErro.value = ''
  saldoDaConta.value = ''
  try {
    await transferir(
      {
        origemId: origem.value,
        destinoId: destino.value,
        valorCentavos: centavos.value,
        dia: diaDaApi(dia.value),
        descricao: descricaoLimpa.value,
      },
      parceiroQuery(),
    )
    toast.add({
      severity: 'success',
      summary: t('financeiro.transferencia.feita'),
      detail: t('financeiro.transferencia.feitaTexto', {
        valor: reais(centavos.value),
        de: de?.nome ?? '',
        para: para?.nome ?? '',
      }),
      life: 4000,
    })
    emit('transferida')
    aberta.value = false
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.transferencia.erro'))
    erro.value = lido.mensagem
    campoComErro.value = campoDoErro(lido.codigo, lido.reason)
    const saldo = lido.detalhes.saldoCentavos
    if (lido.codigo === 'CONTA_FINANCEIRA_SEM_SALDO' && typeof saldo === 'number' && de) {
      saldoDaConta.value = t('financeiro.aPagar.pagar.saldoDaConta', {
        conta: de.nome,
        valor: reais(saldo),
      })
    }
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.transferencia.titulo')"
    icone="ph ph-arrows-left-right"
    largura="30rem"
  >
    <form id="transferencia" class="eg" novalidate @submit.prevent="confirmar">
      <p class="eg__dica">{{ t('financeiro.transferencia.dica') }}</p>

      <div class="eg__secao">
        <label class="eg__rotulo" for="trf-origem">{{ t('financeiro.transferencia.de') }}</label>
        <Select
          v-model="origem"
          input-id="trf-origem"
          :options="opcoesDeOrigem"
          option-label="rotulo"
          option-value="valor"
          :placeholder="t('financeiro.transferencia.escolha')"
          :invalid="faltaOrigem || campoComErro === 'origem'"
          :disabled="salvando"
          data-campo-origem
        >
          <template #option="{ option }">
            <span class="trf__opcao">
              <i :class="option.icone" aria-hidden="true" />
              <span class="trf__opcao-nome">{{ option.rotulo }}</span>
              <span v-if="option.saldo !== null" class="trf__opcao-saldo ui-num">{{
                reais(option.saldo)
              }}</span>
            </span>
          </template>
        </Select>
        <small v-if="faltaOrigem" class="eg__invalido">{{
          t('financeiro.transferencia.escolhaDe')
        }}</small>
      </div>

      <div class="eg__secao">
        <label class="eg__rotulo" for="trf-destino">{{ t('financeiro.transferencia.para') }}</label>
        <Select
          v-model="destino"
          input-id="trf-destino"
          :options="opcoesDeDestino"
          option-label="rotulo"
          option-value="valor"
          :placeholder="t('financeiro.transferencia.escolha')"
          :invalid="faltaDestino || campoComErro === 'destino'"
          :disabled="salvando"
          data-campo-destino
        >
          <template #option="{ option }">
            <span class="trf__opcao">
              <i :class="option.icone" aria-hidden="true" />
              <span class="trf__opcao-nome">{{ option.rotulo }}</span>
              <span v-if="option.saldo !== null" class="trf__opcao-saldo ui-num">{{
                reais(option.saldo)
              }}</span>
            </span>
          </template>
        </Select>
        <small v-if="faltaDestino" class="eg__invalido">{{
          t('financeiro.transferencia.escolhaPara')
        }}</small>
        <small v-else-if="campoComErro === 'destino'" class="eg__invalido" role="alert">{{
          erro
        }}</small>
      </div>

      <div class="eg__secao">
        <label class="eg__rotulo" for="trf-valor">{{ t('financeiro.transferencia.valor') }}</label>
        <InputNumber
          v-model="valor"
          input-id="trf-valor"
          mode="currency"
          currency="BRL"
          :locale="intl()"
          :min="0"
          :invalid="faltaValor || campoComErro === 'valor'"
          :disabled="salvando"
          data-campo-valor
        />
        <small v-if="faltaValor" class="eg__invalido">{{
          t('financeiro.transferencia.valorObrigatorio')
        }}</small>
        <small v-else-if="campoComErro === 'valor'" class="eg__invalido" role="alert">{{
          erro
        }}</small>
        <p v-if="campoComErro === 'valor' && saldoDaConta" class="eg__dica" data-saldo-da-conta>
          {{ saldoDaConta }}
        </p>
        <ul v-if="previa.length" class="trf__previa ui-num" data-previa>
          <li v-for="perna in previa" :key="perna.id" :data-perna="perna.nome">
            <span class="trf__previa-nome">{{ perna.nome }}</span>
            <span>{{ reais(perna.antes) }}</span>
            <i class="ph ph-arrow-right" aria-hidden="true" />
            <strong :class="{ 'trf__previa--negativo': perna.depois < 0 }">{{
              reais(perna.depois)
            }}</strong>
          </li>
        </ul>
      </div>

      <div class="eg__secao">
        <label class="eg__rotulo" for="trf-descricao">{{
          t('financeiro.transferencia.descricao')
        }}</label>
        <InputText
          id="trf-descricao"
          :model-value="descricao"
          :maxlength="DESCRICAO_DA_TRANSFERENCIA_MAX"
          :invalid="faltaDescricao"
          :disabled="salvando"
          data-campo-descricao
          @update:model-value="aoEscrever"
        />
        <small v-if="faltaDescricao" class="eg__invalido">{{
          t('financeiro.ajuste.descricaoObrigatoria')
        }}</small>
      </div>

      <div class="eg__secao">
        <span id="trf-dia" class="eg__rotulo">{{ t('financeiro.saldoInicial.dia') }}</span>
        <DatePicker
          v-model="dia"
          inline
          :min-date="dataDoDia(somarDias(hoje, -DIAS_DO_EXTRATO_MAX))"
          :max-date="dataDoDia(hoje)"
          aria-labelledby="trf-dia"
          :disabled="salvando"
          class="trf__calendario"
          data-campo-dia
        />
        <small v-if="campoComErro === 'dia'" class="eg__invalido" role="alert" data-erro-dia>{{
          erro
        }}</small>
      </div>

      <p v-if="erro && !campoComErro" class="eg__erro" role="alert" data-erro-transferencia>
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
    </form>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('cadastro.cancelar')"
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="transferencia"
        icon="ph ph-arrows-left-right"
        :label="t('financeiro.transferencia.transferir')"
        :loading="salvando"
        data-transferir
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.trf__opcao {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
}

.trf__opcao-nome {
  flex: 1;
}

.trf__opcao-saldo {
  color: var(--tinta-3);
  font-size: 0.85rem;
}

.trf__previa {
  display: grid;
  gap: 0.3rem;
  margin: 0.35rem 0 0;
  padding: 0.55rem 0.75rem;
  border-radius: 0.75rem;
  background: var(--superficie-2);
  color: var(--tinta-2);
  font-size: 0.875rem;
  list-style: none;
}

.trf__previa li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.trf__previa-nome {
  flex: 1;
  min-width: 6rem;
}

.trf__previa strong {
  color: var(--tinta);
}

.trf__previa .trf__previa--negativo {
  color: var(--risco-tinta);
}

.trf__calendario {
  width: 100%;
}
</style>
