<script setup lang="ts">
/**
 * Receber na conta (PJ-EI7W7R, `POST /financeiro/comandas/:id/recebimentos`).
 *
 * - **Quanto e como:** o valor vem com o que falta; a forma em cartões (dinheiro, cartão, Pix,
 *   transferência, convênio, crédito do cliente...). Pagamento misto é receber de novo o resto.
 * - **Dinheiro:** pede o caixa de quem recebe aberto (dá para abrir ali mesmo, com o fundo de
 *   troco); o "valor entregue" mostra o troco na hora, e o troco pode ficar como crédito do cliente.
 * - **Cartão:** maquininha, bandeira e parcelas; sem maquininha (ou sem a taxa da combinação,
 *   `MAQUININHA_SEM_TAXA`), a tela diz a quem pedir.
 * - **Pix, transferência, boleto, outro:** a conta onde o dinheiro cai (a lista que a recepção vê
 *   sem saldo). **Convênio:** qual. **Crédito do cliente:** o haver dele.
 * - **Sem cobrar duas vezes:** cada pagamento ganha uma `chaveIdempotencia` nova; só a queda de
 *   rede reenvia a MESMA chave com o MESMO corpo ("Tentar de novo"), e a API devolve
 *   `repetido: true` com o pagamento que já existia. Mudou qualquer campo, a chave é outra.
 *
 * Depois de registrar, a gaveta mostra o resultado: o troco, o que ainda falta e "Receber o resto".
 *
 * **Baixa de parcela do crediário** (PJ-QSSABI, `POST /financeiro/a-receber/:id/baixar`): com
 * `parcela` no lugar da `conta`, o mesmo formulário baixa a parcela. Juros e multa entram no valor
 * (vêm com o sugerido de hoje); sem `financeiro.gerir`, o sugerido é o teto do campo e a API
 * recusa o que passar (`ENCARGOS_ACIMA_DO_CALCULADO`).
 *
 * **Adiantamento** (PJ-316WWE, `POST /financeiro/clientes/:clienteId/adiantamentos`): com
 * `adiantamento`, o valor entra como crédito (haver) do cliente. Sem crédito do cliente nem convênio.
 */
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import Textarea from 'primevue/textarea'
import ToggleSwitch from 'primevue/toggleswitch'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import {
  centavosDeReais,
  lerErroDoFinanceiro,
  reaisDeCentavos,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  abrirCaixa,
  BANDEIRAS,
  baixarParcela,
  registrarAdiantamento,
  FORMAS_DE_RECEBER,
  listarContasFinanceiras,
  listarConvenios,
  listarMaquininhas,
  obterCaixaAtual,
  obterHaverDoCliente,
  PARCELAS_MAX,
  receberNaConta,
  type Bandeira,
  type ContaDoCliente,
  type ContaFinanceira,
  type Convenio,
  type FormaDePagamento,
  type Maquininha,
  type NovoRecebimento,
  type ParcelaAReceber,
  type RecebimentoRegistrado,
} from '@/service/parceiro/financeiro-service'

const props = defineProps<{
  /** A conta onde o pagamento entra. */
  conta?: ContaDoCliente | null
  /** Ou a parcela do crediário que se baixa (no lugar da conta). */
  parcela?: ParcelaAReceber | null
  /** Ou o adiantamento de um cliente, que vira crédito (haver). */
  adiantamento?: { clienteId: string; clienteNome: string } | null
  /**
   * O que se recebe na conta: o saldo fora do crediário (padrão: o saldo inteiro). No adiantamento,
   * o valor que já vem preenchido (o sinal da reserva cancelada que vira crédito).
   */
  aReceber?: number
  /** No adiantamento: a forma que já vem escolhida (o crédito entra como o sinal entrou). */
  formaInicial?: FormaDePagamento | null
}>()
const emit = defineEmits<{ recebido: [registro: RecebimentoRegistrado]; mudou: [] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const { store, parceiroQuery } = useParceiroPortal()
const { reais, intl } = useDinheiro()

const ehParcela = computed(() => Boolean(props.parcela))
const ehAdiantamento = computed(() => Boolean(props.adiantamento))
const clienteId = computed(
  () => props.conta?.clienteId ?? props.parcela?.clienteId ?? props.adiantamento?.clienteId ?? null,
)
const saldoAReceber = computed(() =>
  props.parcela
    ? props.parcela.restanteCentavos
    : (props.aReceber ?? props.conta?.saldoCentavos ?? 0),
)
const rotulos = useRotulosDoFinanceiro()

const ICONE_DA_FORMA: Record<FormaDePagamento, string> = {
  DINHEIRO: 'ph ph-money',
  CARTAO_CREDITO: 'ph ph-credit-card',
  CARTAO_DEBITO: 'ph ph-cardholder',
  PIX: 'ph ph-pix-logo',
  TRANSFERENCIA: 'ph ph-bank',
  CONVENIO: 'ph ph-shield-plus',
  CREDITO_DO_CLIENTE: 'ph ph-wallet',
  BOLETO: 'ph ph-barcode',
  OUTRO: 'ph ph-dots-three-circle',
}

/* -------------------------------------------------------------------------------- o formulário */

const etapa = ref<'receber' | 'feito'>('receber')
const valor = ref<number | null>(null)
const forma = ref<FormaDePagamento>('DINHEIRO')
const entregue = ref<number | null>(null)
const trocoComoCredito = ref(false)
const maquininhaId = ref<string | null>(null)
const bandeira = ref<Bandeira | null>(null)
const parcelas = ref<number | null>(1)
const nsu = ref('')
const autorizacao = ref('')
const contaFinanceiraId = ref<string | null>(null)
const convenioId = ref<string | null>(null)
const observacao = ref('')
/* Os encargos da parcela (em reais, como o valor): parte do valor que é juros e multa. */
const juros = ref<number | null>(null)
const multa = ref<number | null>(null)

const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const codigoDoErro = ref('')
const saldoDoErro = ref<number | null>(null)
const semConexao = ref(false)
/* O erro aparece no fim do formulário: a gaveta rola até ele para ninguém perder a mensagem. */
const blocoDoErro = ref<HTMLElement | null>(null)
watch(
  () => erro.value,
  async (agora) => {
    if (!agora) return
    await nextTick()
    blocoDoErro.value?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  },
)

/** A recusa dos encargos acima do sugerido: até quanto vai cada um. */
const encargosNoErro = ref('')
const resultado = ref<RecebimentoRegistrado | null>(null)

/* O que a gaveta precisa saber: o caixa de quem recebe, as maquininhas, as contas, os convênios e o haver. */
const caixaAberto = ref<boolean | null>(null)
const maquininhas = ref<Maquininha[]>([])
const contas = ref<ContaFinanceira[]>([])
const convenios = ref<Convenio[]>([])
const haver = ref<number | null>(null)

/**
 * O que a própria gaveta preenche (a maquininha, a conta e o convênio que chegam depois de abrir)
 * não conta como a pessoa mexer: não apaga a mensagem de um erro.
 */
let preenchendo = false

/** A chave do pagamento: nasce a cada tentativa nova e só volta igual no reenvio do mesmo pedido. */
let chave: string | null = null
let corpoDaChave = ''

function novaChave() {
  chave = crypto.randomUUID()
  corpoDaChave = ''
}

function limparErro() {
  erro.value = ''
  encargosNoErro.value = ''
  codigoDoErro.value = ''
  saldoDoErro.value = null
  semConexao.value = false
}

/** A parcela vem com o sugerido de hoje nos encargos, e o valor já soma os dois. */
function encargosDoPreparo() {
  if (!props.parcela) {
    juros.value = null
    multa.value = null
    return
  }
  preenchendo = true
  juros.value = reaisDeCentavos(props.parcela.jurosSugeridosCentavos)
  multa.value = reaisDeCentavos(props.parcela.multaSugeridaCentavos)
  valor.value = reaisDeCentavos(
    props.parcela.restanteCentavos +
      props.parcela.jurosSugeridosCentavos +
      props.parcela.multaSugeridaCentavos,
  )
  preenchendo = false
}

function prepararFormulario() {
  etapa.value = 'receber'
  valor.value = ehAdiantamento.value
    ? props.aReceber
      ? reaisDeCentavos(props.aReceber)
      : null
    : reaisDeCentavos(Math.max(saldoAReceber.value, 0))
  /* O adiantamento não aceita crédito do cliente nem convênio. */
  forma.value =
    ehAdiantamento.value &&
    props.formaInicial &&
    props.formaInicial !== 'CREDITO_DO_CLIENTE' &&
    props.formaInicial !== 'CONVENIO'
      ? props.formaInicial
      : 'DINHEIRO'
  entregue.value = null
  trocoComoCredito.value = false
  bandeira.value = null
  parcelas.value = 1
  nsu.value = ''
  autorizacao.value = ''
  observacao.value = ''
  encargosDoPreparo()
  tentou.value = false
  resultado.value = null
  limparErro()
  novaChave()
}

async function carregarApoio() {
  const q = parceiroQuery()
  const [caixa, listaDeMaquininhas, listaDeContas, listaDeConvenios, doCliente] =
    await Promise.allSettled([
      obterCaixaAtual(q),
      listarMaquininhas({}, q),
      listarContasFinanceiras(q),
      listarConvenios({}, q),
      clienteId.value ? obterHaverDoCliente(clienteId.value, q) : Promise.resolve(null),
    ])

  caixaAberto.value = caixa.status === 'fulfilled' ? Boolean(caixa.value.sessao) : null
  maquininhas.value =
    listaDeMaquininhas.status === 'fulfilled' ? listaDeMaquininhas.value.filter((m) => m.ativa) : []
  contas.value =
    listaDeContas.status === 'fulfilled'
      ? listaDeContas.value.filter((c) => c.ativa && (c.tipo === 'BANCO' || c.tipo === 'OUTRA'))
      : []
  convenios.value =
    listaDeConvenios.status === 'fulfilled' ? listaDeConvenios.value.filter((c) => c.ativo) : []
  haver.value = doCliente.status === 'fulfilled' ? (doCliente.value?.saldoCentavos ?? null) : null

  preenchendo = true
  maquininhaId.value = maquininhas.value.length === 1 ? maquininhas.value[0]!.id : null
  contaFinanceiraId.value =
    contas.value.find((c) => c.tipo === 'BANCO' && c.padrao)?.id ?? contas.value[0]?.id ?? null
  convenioId.value = convenios.value.length === 1 ? convenios.value[0]!.id : null
  preenchendo = false
}

/* Pode montar já aberta (a parcela escolhida na lista): o preparo roda também na montagem. */
watch(
  aberta,
  (agora) => {
    if (agora) {
      prepararFormulario()
      void carregarApoio()
      return
    }
    /* Fechou depois de registrar: a conta precisa reler os pagamentos. */
    if (resultado.value) emit('mudou')
  },
  { immediate: true },
)

/* A pessoa mexeu no pagamento: a mensagem do erro anterior sai. */
watch(
  [
    valor,
    forma,
    entregue,
    trocoComoCredito,
    maquininhaId,
    bandeira,
    parcelas,
    contaFinanceiraId,
    convenioId,
    juros,
    multa,
  ],
  () => {
    if (!salvando.value && !preenchendo) limparErro()
  },
  { flush: 'sync' },
)

/* Mudou o encargo: o valor acompanha a diferença (a baixa parcial digitada continua parcial). */
watch(
  [juros, multa],
  ([jurosAgora, multaAgora], [jurosAntes, multaAntes]) => {
    if (preenchendo || !ehParcela.value) return
    const diferenca =
      (centavosDeReais(jurosAgora) ?? 0) -
      (centavosDeReais(jurosAntes) ?? 0) +
      (centavosDeReais(multaAgora) ?? 0) -
      (centavosDeReais(multaAntes) ?? 0)
    if (diferenca)
      valor.value = reaisDeCentavos(Math.max((valorCentavos.value ?? 0) + diferenca, 0))
  },
  { flush: 'sync' },
)

const opcoesDeForma = computed(() =>
  FORMAS_DE_RECEBER.filter(
    (valor) => !ehAdiantamento.value || (valor !== 'CREDITO_DO_CLIENTE' && valor !== 'CONVENIO'),
  ).map((valor) => ({
    valor,
    rotulo: rotulos.forma(valor),
    icone: ICONE_DA_FORMA[valor],
    desligada: valor === 'CREDITO_DO_CLIENTE' && !clienteId.value,
  })),
)

const ehCartao = computed(() => forma.value === 'CARTAO_CREDITO' || forma.value === 'CARTAO_DEBITO')
const usaConta = computed(() => ['PIX', 'TRANSFERENCIA', 'BOLETO', 'OUTRO'].includes(forma.value))

const opcoesDeMaquininha = computed(() =>
  maquininhas.value.map((m) => ({
    valor: m.id,
    rotulo: `${m.nome} · ${rotulos.adquirente(m.adquirente)}`,
  })),
)
const opcoesDeBandeira = computed(() =>
  BANDEIRAS.map((valor) => ({ valor, rotulo: rotulos.bandeira(valor) })),
)
const opcoesDeConta = computed(() => contas.value.map((c) => ({ valor: c.id, rotulo: c.nome })))
const opcoesDeConvenio = computed(() =>
  convenios.value.map((c) => ({ valor: c.id, rotulo: c.nome })),
)

const valorCentavos = computed(() => centavosDeReais(valor.value))
const entregueCentavos = computed(() => centavosDeReais(entregue.value))
const troco = computed(() =>
  forma.value === 'DINHEIRO' &&
  entregueCentavos.value !== null &&
  valorCentavos.value !== null &&
  entregueCentavos.value > valorCentavos.value
    ? entregueCentavos.value - valorCentavos.value
    : 0,
)

const valorInvalido = computed(
  () => tentou.value && (!valorCentavos.value || valorCentavos.value <= 0),
)
const entregueCurto = computed(
  () =>
    tentou.value &&
    forma.value === 'DINHEIRO' &&
    entregueCentavos.value !== null &&
    valorCentavos.value !== null &&
    entregueCentavos.value < valorCentavos.value,
)
const faltaMaquininha = computed(() => tentou.value && ehCartao.value && !maquininhaId.value)
const faltaConvenio = computed(
  () => tentou.value && forma.value === 'CONVENIO' && !convenioId.value,
)

const geraFinanceiro = computed(() => store.temPermissao('financeiro.ler'))

/** Sem `financeiro.gerir`, juros e multa vão até o sugerido de hoje: o campo já para no teto. */
const encargosLivres = computed(() => store.temPermissao('financeiro.gerir'))
const jurosMax = computed(() =>
  props.parcela && !encargosLivres.value
    ? (reaisDeCentavos(props.parcela.jurosSugeridosCentavos) ?? 0)
    : undefined,
)
const multaMax = computed(() =>
  props.parcela && !encargosLivres.value
    ? (reaisDeCentavos(props.parcela.multaSugeridaCentavos) ?? 0)
    : undefined,
)
const jurosCentavos = computed(() => centavosDeReais(juros.value) ?? 0)
const multaCentavos = computed(() => centavosDeReais(multa.value) ?? 0)

/* --------------------------------------------------------------------------- abrir o caixa aqui */

const fundo = ref<number | null>(null)
const abrindoCaixa = ref(false)

async function abrirMeuCaixa() {
  const fundoDeTrocoCentavos = centavosDeReais(fundo.value) ?? 0
  abrindoCaixa.value = true
  try {
    await abrirCaixa({ fundoDeTrocoCentavos }, parceiroQuery())
    caixaAberto.value = true
    limparErro()
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.caixa.erroAoAbrir'))
    if (lido.codigo === 'CAIXA_JA_ABERTO') caixaAberto.value = true
    else erro.value = lido.mensagem
  } finally {
    abrindoCaixa.value = false
  }
}

/* ------------------------------------------------------------------------------------ receber */

function corpo(): NovoRecebimento {
  const base: NovoRecebimento = {
    forma: forma.value,
    valorCentavos: valorCentavos.value ?? 0,
    chaveIdempotencia: chave ?? crypto.randomUUID(),
    ...(observacao.value.trim() ? { observacao: observacao.value.trim() } : {}),
  }

  if (forma.value === 'DINHEIRO') {
    return {
      ...base,
      ...(entregueCentavos.value ? { valorEntregueCentavos: entregueCentavos.value } : {}),
      ...(troco.value > 0 && trocoComoCredito.value ? { trocoComoCredito: true } : {}),
    }
  }

  if (ehCartao.value) {
    return {
      ...base,
      maquininhaId: maquininhaId.value ?? undefined,
      ...(bandeira.value ? { bandeira: bandeira.value } : {}),
      ...(forma.value === 'CARTAO_CREDITO' ? { parcelas: parcelas.value ?? 1 } : {}),
      ...(nsu.value.trim() ? { nsu: nsu.value.trim() } : {}),
      ...(autorizacao.value.trim() ? { autorizacao: autorizacao.value.trim() } : {}),
    }
  }

  if (usaConta.value && contaFinanceiraId.value)
    return { ...base, contaFinanceiraId: contaFinanceiraId.value }
  if (forma.value === 'CONVENIO') return { ...base, convenioId: convenioId.value ?? undefined }
  return base
}

async function receber() {
  tentou.value = true
  if (valorInvalido.value || entregueCurto.value || faltaMaquininha.value || faltaConvenio.value)
    return

  /* O mesmo pedido depois da queda de rede vai com a mesma chave; qualquer outro, com uma nova. */
  const pedido = corpo()
  const semChave = JSON.stringify({ ...pedido, chaveIdempotencia: undefined })
  if (!chave || (corpoDaChave && corpoDaChave !== semChave)) novaChave()
  corpoDaChave = semChave
  pedido.chaveIdempotencia = chave!

  limparErro()
  salvando.value = true

  try {
    resultado.value = props.adiantamento
      ? await registrarAdiantamento(props.adiantamento.clienteId, pedido, parceiroQuery())
      : props.parcela
        ? await baixarParcela(
            props.parcela.id,
            { ...pedido, jurosCentavos: jurosCentavos.value, multaCentavos: multaCentavos.value },
            parceiroQuery(),
          )
        : await receberNaConta(props.conta!.id, pedido, parceiroQuery())
    etapa.value = 'feito'
    emit('recebido', resultado.value)
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.receber.erro'))
    erro.value = lido.mensagem
    codigoDoErro.value = lido.codigo

    if (lido.status === 0) {
      /* Sem rede: o pedido pode ter chegado. "Tentar de novo" manda a mesma chave. */
      semConexao.value = true
    } else {
      /* A API recusou: nada foi gravado; o próximo envio é outro pedido. */
      novaChave()
      if (lido.codigo === 'CAIXA_NAO_ABERTO') caixaAberto.value = false
      if (
        lido.codigo === 'RECEBIMENTO_ACIMA_DO_SALDO' &&
        typeof lido.detalhes.saldoCentavos === 'number'
      ) {
        saldoDoErro.value = lido.detalhes.saldoCentavos
      }
      if (
        lido.codigo === 'COMANDA_NAO_ABERTA' ||
        lido.codigo === 'FINANCEIRO_ALTERADO' ||
        lido.codigo === 'PARCELA_NAO_ABERTA'
      )
        emit('mudou')
      if (lido.reason === 'ENCARGOS_ACIMA_DO_CALCULADO') {
        encargosNoErro.value = t('financeiro.aReceber.encargosAte', {
          juros: reais(Number(lido.detalhes.jurosMaxCentavos ?? 0)),
          multa: reais(Number(lido.detalhes.multaMaxCentavos ?? 0)),
        })
      }
    }
  } finally {
    salvando.value = false
  }
}

function usarOSaldo() {
  if (saldoDoErro.value !== null) valor.value = reaisDeCentavos(saldoDoErro.value)
}

/* ------------------------------------------------------------------------------------ depois */

/** Depois: na conta, o saldo que a API devolve; na parcela, o restante menos o que não era encargo. */
const saldoDepois = computed(() => {
  if (!resultado.value || props.adiantamento) return null
  if (props.parcela) {
    const principal =
      resultado.value.recebimento.valorCentavos - jurosCentavos.value - multaCentavos.value
    return Math.max(props.parcela.restanteCentavos - principal, 0)
  }
  return resultado.value.comanda?.saldoCentavos ?? null
})

function receberOResto() {
  emit('mudou')
  const saldo = saldoDepois.value ?? 0
  prepararFormulario()
  valor.value = reaisDeCentavos(Math.max(saldo, 0))
  void carregarApoio()
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="
      adiantamento
        ? t('financeiro.haver.adiantamentoTitulo', { nome: adiantamento.clienteNome })
        : parcela
          ? t('financeiro.aReceber.baixarTitulo', { n: parcela.numero, total: parcela.deTotal })
          : t('financeiro.receber.titulo')
    "
    icone="ph ph-hand-coins"
    largura="34rem"
  >
    <!-- Receber -->
    <form v-if="etapa === 'receber'" id="receber" class="eg" novalidate @submit.prevent="receber">
      <p v-if="adiantamento" class="eg__dica rc__dica-adiantamento">
        <i class="ph ph-info" aria-hidden="true" />
        <span>{{ t('financeiro.haver.adiantamentoDica') }}</span>
      </p>
      <p v-else class="rc__falta">
        <span>{{
          parcela ? t('financeiro.aReceber.restanteDaParcela') : t('financeiro.receber.falta')
        }}</span>
        <strong class="ui-num">{{ reais(Math.max(saldoAReceber, 0)) }}</strong>
      </p>
      <p v-if="parcela && parcela.diasDeAtraso > 0" class="eg__aviso" data-atraso>
        <i class="ph ph-clock-countdown" aria-hidden="true" />
        <span>{{
          t('financeiro.aReceber.atrasoNaBaixa', { n: parcela.diasDeAtraso }, parcela.diasDeAtraso)
        }}</span>
      </p>

      <div class="eg__secao">
        <label class="eg__rotulo" for="rc-valor">{{ t('financeiro.receber.valor') }}</label>
        <InputNumber
          v-model="valor"
          input-id="rc-valor"
          mode="currency"
          currency="BRL"
          :locale="intl()"
          :min="0"
          :invalid="valorInvalido"
          :disabled="salvando"
        />
        <small v-if="valorInvalido" class="eg__invalido">{{
          t('financeiro.receber.valorObrigatorio')
        }}</small>
        <p class="eg__dica">
          {{
            adiantamento
              ? t('financeiro.haver.valorDica')
              : parcela
                ? t('financeiro.aReceber.parcialDica')
                : t('financeiro.receber.mistoDica')
          }}
        </p>
      </div>

      <!-- Os encargos da parcela: parte do valor; o sugerido de hoje é o teto sem financeiro.gerir. -->
      <div v-if="parcela" class="eg__linha" data-encargos>
        <div class="eg__secao">
          <label class="eg__rotulo" for="rc-multa">{{ t('financeiro.aReceber.multa') }}</label>
          <InputNumber
            v-model="multa"
            input-id="rc-multa"
            mode="currency"
            currency="BRL"
            :locale="intl()"
            :min="0"
            :max="multaMax"
            :disabled="salvando"
          />
          <small class="eg__dica">{{
            t('financeiro.aReceber.sugerido', { valor: reais(parcela.multaSugeridaCentavos) })
          }}</small>
        </div>
        <div class="eg__secao">
          <label class="eg__rotulo" for="rc-juros">{{ t('financeiro.aReceber.juros') }}</label>
          <InputNumber
            v-model="juros"
            input-id="rc-juros"
            mode="currency"
            currency="BRL"
            :locale="intl()"
            :min="0"
            :max="jurosMax"
            :disabled="salvando"
          />
          <small class="eg__dica">{{
            t('financeiro.aReceber.sugerido', { valor: reais(parcela.jurosSugeridosCentavos) })
          }}</small>
        </div>
      </div>

      <div class="eg__secao">
        <span id="rc-forma" class="eg__rotulo">{{ t('financeiro.receber.forma') }}</span>
        <SelectButton
          v-model="forma"
          class="rc__formas"
          :options="opcoesDeForma"
          option-label="rotulo"
          option-value="valor"
          option-disabled="desligada"
          :allow-empty="false"
          aria-labelledby="rc-forma"
          :disabled="salvando"
        >
          <template #option="{ option }">
            <i :class="option.icone" aria-hidden="true" />
            <span>{{ option.rotulo }}</span>
          </template>
        </SelectButton>
      </div>

      <!-- Dinheiro -->
      <section v-if="forma === 'DINHEIRO'" class="eg__grupo">
        <div v-if="caixaAberto === false" class="rc__aviso">
          <p class="eg__aviso">
            <i class="ph ph-lock-key" aria-hidden="true" />
            <span>{{ t('financeiro.receber.caixaFechado') }}</span>
          </p>
          <div class="rc__abrir">
            <InputNumber
              v-model="fundo"
              mode="currency"
              currency="BRL"
              :locale="intl()"
              :min="0"
              :placeholder="t('financeiro.caixa.fundo')"
              :input-props="{ 'aria-label': t('financeiro.caixa.fundo') }"
              :disabled="abrindoCaixa"
            />
            <Button
              type="button"
              icon="ph ph-lock-key-open"
              :label="t('financeiro.caixa.abrir')"
              :loading="abrindoCaixa"
              @click="abrirMeuCaixa"
            />
          </div>
        </div>

        <div class="eg__secao">
          <label class="eg__rotulo" for="rc-entregue">
            {{ t('financeiro.receber.entregue') }}
            <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
          </label>
          <InputNumber
            v-model="entregue"
            input-id="rc-entregue"
            mode="currency"
            currency="BRL"
            :locale="intl()"
            :min="0"
            :invalid="entregueCurto"
            :disabled="salvando"
          />
          <small v-if="entregueCurto" class="eg__invalido">{{
            t('financeiro.receber.entregueCurto')
          }}</small>
        </div>

        <p v-if="troco > 0" class="rc__troco" aria-live="polite">
          <span>{{ t('financeiro.receber.troco') }}</span>
          <strong class="ui-num">{{ reais(troco) }}</strong>
        </p>

        <div v-if="troco > 0 && clienteId" class="eg__chave">
          <span class="rc__chave-texto">
            <label class="eg__rotulo" for="rc-credito">{{
              t('financeiro.receber.trocoComoCredito')
            }}</label>
            <span class="eg__dica">{{ t('financeiro.receber.trocoComoCreditoDica') }}</span>
          </span>
          <ToggleSwitch v-model="trocoComoCredito" input-id="rc-credito" :disabled="salvando" />
        </div>
      </section>

      <!-- Cartão -->
      <section v-if="ehCartao" class="eg__grupo">
        <p v-if="!maquininhas.length" class="eg__aviso">
          <i class="ph ph-credit-card" aria-hidden="true" />
          <span>
            {{
              geraFinanceiro
                ? t('financeiro.receber.semMaquininhaFinanceiro')
                : t('financeiro.receber.semMaquininha')
            }}
            <RouterLink
              v-if="geraFinanceiro"
              to="/clinica/financeiro/configuracao"
              class="rc__link"
            >
              {{ t('financeiro.receber.irParaMaquininhas') }}
            </RouterLink>
          </span>
        </p>
        <template v-else>
          <div class="eg__secao">
            <label class="eg__rotulo" for="rc-maquininha">{{
              t('financeiro.receber.maquininha')
            }}</label>
            <Select
              v-model="maquininhaId"
              input-id="rc-maquininha"
              :options="opcoesDeMaquininha"
              option-label="rotulo"
              option-value="valor"
              :placeholder="t('financeiro.receber.escolhaMaquininha')"
              :invalid="faltaMaquininha"
              :disabled="salvando"
            />
          </div>
          <div class="eg__linha">
            <div class="eg__secao">
              <label class="eg__rotulo" for="rc-bandeira">
                {{ t('financeiro.maquininhas.colunas.bandeira') }}
                <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
              </label>
              <Select
                v-model="bandeira"
                input-id="rc-bandeira"
                :options="opcoesDeBandeira"
                option-label="rotulo"
                option-value="valor"
                show-clear
                :disabled="salvando"
              />
            </div>
            <div v-if="forma === 'CARTAO_CREDITO'" class="eg__secao">
              <label class="eg__rotulo" for="rc-parcelas">{{
                t('financeiro.receber.parcelas')
              }}</label>
              <InputNumber
                v-model="parcelas"
                input-id="rc-parcelas"
                :min="1"
                :max="PARCELAS_MAX"
                :suffix="t('financeiro.receber.vezesSufixo')"
                :disabled="salvando"
              />
            </div>
          </div>
          <div class="eg__linha">
            <div class="eg__secao">
              <label class="eg__rotulo" for="rc-nsu">
                {{ t('financeiro.receber.nsu') }}
                <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
              </label>
              <InputText id="rc-nsu" v-model="nsu" maxlength="40" :disabled="salvando" />
            </div>
            <div class="eg__secao">
              <label class="eg__rotulo" for="rc-autorizacao">
                {{ t('financeiro.receber.autorizacao') }}
                <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
              </label>
              <InputText
                id="rc-autorizacao"
                v-model="autorizacao"
                maxlength="40"
                :disabled="salvando"
              />
            </div>
          </div>
        </template>
      </section>

      <!-- Pix, transferência, boleto, outro -->
      <div v-if="usaConta" class="eg__secao">
        <label class="eg__rotulo" for="rc-conta">{{ t('financeiro.receber.contaOndeCai') }}</label>
        <Select
          v-model="contaFinanceiraId"
          input-id="rc-conta"
          :options="opcoesDeConta"
          option-label="rotulo"
          option-value="valor"
          :disabled="salvando"
        />
      </div>

      <!-- Convênio -->
      <div v-if="forma === 'CONVENIO'" class="eg__secao">
        <label class="eg__rotulo" for="rc-convenio">{{ t('financeiro.receber.convenio') }}</label>
        <p v-if="!convenios.length" class="eg__aviso">
          <i class="ph ph-shield-plus" aria-hidden="true" />
          <span>{{ t('financeiro.receber.semConvenio') }}</span>
        </p>
        <Select
          v-else
          v-model="convenioId"
          input-id="rc-convenio"
          :options="opcoesDeConvenio"
          option-label="rotulo"
          option-value="valor"
          :invalid="faltaConvenio"
          :disabled="salvando"
        />
      </div>

      <!-- Crédito do cliente -->
      <p v-if="forma === 'CREDITO_DO_CLIENTE'" class="rc__troco">
        <span>{{ t('financeiro.receber.haver') }}</span>
        <strong class="ui-num">{{ haver === null ? '…' : reais(haver) }}</strong>
      </p>

      <div class="eg__secao">
        <label class="eg__rotulo" for="rc-observacao">
          {{ t('financeiro.caixa.observacao') }}
          <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
        </label>
        <Textarea
          id="rc-observacao"
          v-model="observacao"
          rows="2"
          auto-resize
          maxlength="300"
          :disabled="salvando"
        />
      </div>

      <div v-if="erro" ref="blocoDoErro" class="rc__erro" role="alert">
        <p class="eg__erro">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
        </p>
        <p v-if="encargosNoErro" class="eg__dica">{{ encargosNoErro }}</p>
        <Button
          v-if="semConexao"
          type="submit"
          form="receber"
          size="small"
          icon="ph ph-arrow-clockwise"
          :label="t('financeiro.receber.tentarDeNovo')"
          :loading="salvando"
        />
        <Button
          v-if="codigoDoErro === 'RECEBIMENTO_ACIMA_DO_SALDO' && saldoDoErro !== null"
          type="button"
          size="small"
          severity="secondary"
          outlined
          :label="t('financeiro.receber.usarSaldo', { valor: reais(saldoDoErro) })"
          @click="usarOSaldo"
        />
        <RouterLink
          v-if="codigoDoErro === 'MAQUININHA_SEM_TAXA' && geraFinanceiro"
          to="/clinica/financeiro/configuracao"
          class="rc__link"
        >
          {{ t('financeiro.receber.irParaTaxas') }}
        </RouterLink>
      </div>
    </form>

    <!-- Feito: o troco e o que ainda falta -->
    <section v-else-if="resultado" class="rc__feito" aria-live="polite">
      <span class="rc__selo" aria-hidden="true"><i class="ph ph-check-circle" /></span>
      <h3 class="rc__titulo">
        {{
          resultado.repetido
            ? t('financeiro.receber.repetido')
            : adiantamento
              ? t('financeiro.haver.registrado')
              : t('financeiro.receber.registrado')
        }}
      </h3>
      <p class="rc__linha">
        {{ rotulos.forma(resultado.recebimento.forma) }}
        <template v-if="resultado.recebimento.forma === 'CARTAO_CREDITO'">
          ·
          {{
            t(
              'financeiro.receber.emParcelas',
              { n: resultado.recebimento.parcelas },
              resultado.recebimento.parcelas,
            )
          }}
        </template>
        <template v-if="resultado.recebimento.bandeira"
          >· {{ rotulos.bandeira(resultado.recebimento.bandeira) }}</template
        >
        · <strong class="ui-num">{{ reais(resultado.recebimento.valorCentavos) }}</strong>
      </p>

      <p v-if="resultado.recebimento.trocoCentavos > 0" class="rc__troco rc__troco--grande">
        <span>{{
          trocoComoCredito
            ? t('financeiro.receber.trocoVirouCredito')
            : t('financeiro.receber.devolvaTroco')
        }}</span>
        <strong class="ui-num">{{ reais(resultado.recebimento.trocoCentavos) }}</strong>
      </p>

      <p
        v-if="saldoDepois !== null"
        class="rc__falta"
        :class="{ 'rc__falta--zerada': saldoDepois <= 0 }"
      >
        <span>{{
          saldoDepois > 0
            ? parcela
              ? t('financeiro.aReceber.aindaFaltaNaParcela')
              : t('financeiro.receber.aindaFalta')
            : parcela
              ? t('financeiro.aReceber.parcelaPaga')
              : t('financeiro.receber.contaPaga')
        }}</span>
        <strong class="ui-num">{{ reais(Math.max(saldoDepois, 0)) }}</strong>
      </p>
    </section>

    <template #pe>
      <template v-if="etapa === 'receber'">
        <Button
          type="button"
          :label="t('cadastro.cancelar')"
          severity="secondary"
          outlined
          :disabled="salvando"
          @click="aberta = false"
        />
        <Button
          type="submit"
          form="receber"
          icon="ph ph-check"
          :label="t('financeiro.receber.confirmar', { valor: reais(valorCentavos ?? 0) })"
          :loading="salvando"
        />
      </template>
      <template v-else>
        <Button
          v-if="(saldoDepois ?? 0) > 0 && !parcela"
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-plus"
          :label="t('financeiro.receber.receberResto')"
          @click="receberOResto"
        />
        <Button
          type="button"
          icon="ph ph-check"
          :label="t('financeiro.caixa.concluir')"
          @click="aberta = false"
        />
      </template>
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.rc__dica-adiantamento {
  display: flex;
  gap: 0.5rem;
  margin: 0;
}

.rc__falta,
.rc__troco {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin: 0;
  padding: 0.7rem 0.85rem;
  border-radius: 0.85rem;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
  font-weight: 650;
}

.rc__falta--zerada {
  background: var(--ok-fundo);
  color: var(--ok-tinta);
}

.rc__troco {
  background: var(--superficie-2);
  color: var(--tinta);
}

.rc__troco--grande {
  width: 100%;
  font-size: 1.15rem;
}

.rc__formas {
  display: grid !important;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.4rem;
}

.rc__formas :deep(.p-togglebutton) {
  justify-content: flex-start;
  border-radius: 0.75rem !important;
}

.rc__formas :deep(.p-togglebutton-content) {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.rc__aviso {
  display: grid;
  gap: 0.6rem;
  padding: 0.75rem;
  border-radius: 0.85rem;
  background: var(--atencao-fundo);
}

.rc__abrir {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
}

.rc__chave-texto {
  display: grid;
  gap: 0.2rem;
}

.rc__erro {
  display: grid;
  gap: 0.6rem;
  justify-items: start;
}

.rc__link {
  color: var(--musgo);
  font-weight: 650;
}

.rc__feito {
  display: grid;
  justify-items: center;
  gap: 0.85rem;
  padding: 1rem 0.25rem;
  text-align: center;
}

.rc__selo {
  display: inline-grid;
  place-items: center;
  width: 3rem;
  height: 3rem;
  border-radius: 1rem;
  background: var(--ok-fundo);
  color: var(--ok-tinta);
  font-size: 1.5rem;
}

.rc__titulo {
  margin: 0;
  font-size: 1.1rem;
  font-weight: 650;
}

.rc__linha {
  margin: 0;
  color: var(--tinta-2);
}

.rc__feito .rc__falta {
  width: 100%;
}

@media (max-width: 560px) {
  .rc__formas {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
