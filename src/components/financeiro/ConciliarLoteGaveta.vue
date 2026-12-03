<script setup lang="ts">
/**
 * Dar baixa no que caiu no banco (PJ-B5LI85, guia "repasse, maquininhas, convênios e conciliação",
 * seção 5), na gaveta pelo link (`?lote=<dia>~maq:<id>` ou `<dia>~conv:<id>`).
 *
 * A gaveta lê as parcelas abertas do lote e mostra o previsto (o líquido). A pessoa informa quanto
 * caiu, o dia e a conta; pode desmarcar as parcelas que não caíram. O previsto da tela vai sempre
 * junto:
 * - todas marcadas: pelo lote (a maquininha ou o convênio e o vencimento). Se o lote mudou (uma
 *   venda nova, uma parcela já liquidada), `FINANCEIRO_ALTERADO` com o previsto atual: a tela relê;
 * - só algumas: pelas parcelas escolhidas;
 * - mais de 50: em blocos de 50 pelas parcelas, com o previsto exato nos primeiros e a diferença no
 *   último.
 * Diferença acima de R$ 1,00 pede confirmação (`CONCILIACAO_DIVERGENTE`) e vira taxa no DRE.
 */
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import DatePicker from 'primevue/datepicker'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import Skeleton from 'primevue/skeleton'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { somarDias } from '@/components/financeiro/a-pagar'
import { lerChaveDoLote, type LoteDaConciliacao } from '@/components/financeiro/conciliacao'
import {
  centavosDeReais,
  dataDoDia,
  diaDaApi,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDaParcela } from '@/components/financeiro/useRotulosDaParcela'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  blocosDaLiquidacao,
  DIAS_PARA_TRAS_DO_CREDITO,
  DIFERENCA_SEM_CONFIRMAR_CENTAVOS,
  liquidarRecebiveis,
  PARCELAS_POR_LIQUIDACAO,
  todasAsParcelasDosRecebiveis,
  type Liquidar,
  type ParcelaDoRecebivel,
} from '@/service/parceiro/financeiro-recebiveis-service'
import {
  listarContasFinanceiras,
  type ContaFinanceira,
  type Maquininha,
} from '@/service/parceiro/financeiro-service'

const props = defineProps<{
  hoje: string
  /** Os lotes da lista: o nome da origem vem daqui. */
  lotes: LoteDaConciliacao[]
  /** As maquininhas: a conta onde o cartão cai vem da maquininha. */
  maquininhas: Maquininha[]
}>()

const emit = defineEmits<{ mudou: [] }>()

const { t } = useI18n()
const toast = useToast()
const route = useRoute()
const router = useRouter()
const { parceiroQuery } = useParceiroPortal()
const { reais, intl } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()
const daParcela = useRotulosDaParcela()

const chaveNoLink = computed(() => (typeof route.query.lote === 'string' ? route.query.lote : null))
const doLink = computed(() => (chaveNoLink.value ? lerChaveDoLote(chaveNoLink.value) : null))

const aberta = computed({
  get: () => Boolean(doLink.value),
  set: (valor: boolean) => {
    if (valor) return
    const query = { ...route.query }
    delete query.lote
    delete query.valor
    delete query.credito
    void router.replace({ query })
  },
})

/**
 * O extrato (PJ-0Y53MY) abre a gaveta com o que caiu (`?valor=` em centavos) e o dia
 * (`?credito=`) da linha quando o lote passa de 50 parcelas.
 */
function valorDoLink(): number | null {
  const bruto = route.query.valor
  if (typeof bruto !== 'string' || !/^\d+$/.test(bruto)) return null
  const centavos = Number(bruto)
  return centavos > 0 ? centavos : null
}

function creditoDoLink(): string | null {
  const bruto = route.query.credito
  if (typeof bruto !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(bruto)) return null
  if (bruto > props.hoje || bruto < somarDias(props.hoje, -DIAS_PARA_TRAS_DO_CREDITO)) return null
  return bruto
}

const doLote = computed(() => props.lotes.find((l) => l.chave === chaveNoLink.value) ?? null)

/* ---------------------------------------------------------------------------- as parcelas */

const parcelas = ref<ParcelaDoRecebivel[]>([])
const marcadas = ref<string[]>([])
const carregando = ref(false)
const erro = ref('')

let pedido = 0

/**
 * Relê as parcelas abertas do lote. Com `manterValor`, o que a pessoa digitou fica; se ela não
 * digitou, o valor acompanha o previsto novo (o lote que mudou).
 */
async function carregar(manterValor = false) {
  const lote = doLink.value
  if (!lote) return
  const atual = ++pedido
  carregando.value = true
  erro.value = ''
  try {
    const lidas = await todasAsParcelasDosRecebiveis(
      { de: lote.dia, ate: lote.dia, origem: lote.origem, status: 'ABERTA' },
      parceiroQuery(),
    )
    if (atual !== pedido) return
    parcelas.value = lidas
    marcadas.value = lidas.map((p) => p.id)
    if (!manterValor || !valorDigitado.value) valor.value = previsto.value / 100
  } catch (err) {
    if (atual !== pedido) return
    parcelas.value = []
    const lido = lerErroDoFinanceiro(err, t('financeiro.recebiveis.parcela.erro'))
    erro.value =
      lido.status === 403 ? t('financeiro.recebiveis.conciliacao.naoEncontrado') : lido.mensagem
  } finally {
    if (atual === pedido) carregando.value = false
  }
}

const escolhidas = computed(() => parcelas.value.filter((p) => marcadas.value.includes(p.id)))
const todas = computed(
  () => parcelas.value.length > 0 && escolhidas.value.length === parcelas.value.length,
)
const previsto = computed(() => escolhidas.value.reduce((soma, p) => soma + p.liquidoCentavos, 0))
const brutoEscolhido = computed(() =>
  escolhidas.value.reduce((soma, p) => soma + p.valorCentavos, 0),
)
const taxaEscolhida = computed(() => escolhidas.value.reduce((soma, p) => soma + p.taxaCentavos, 0))
const emBlocos = computed(() => escolhidas.value.length > PARCELAS_POR_LIQUIDACAO)
const quantosBlocos = computed(() => Math.ceil(escolhidas.value.length / PARCELAS_POR_LIQUIDACAO))

/* ------------------------------------------------------------------------------- o form */

const valor = ref<number | null>(null)
/** A pessoa mexeu no valor (até lá, ele acompanha o previsto). */
const valorDigitado = ref(false)
const dataDoCredito = ref<Date>(dataDoDia(props.hoje))
const observacao = ref('')
const tentou = ref(false)

/* Desmarcar parcelas ou o lote que mudou: sem nada digitado, o valor segue o previsto. */
watch(previsto, (novo) => {
  if (!valorDigitado.value) valor.value = novo / 100
})

const recebido = computed(() => centavosDeReais(valor.value))
const valorInvalido = computed(
  () => tentou.value && (recebido.value === null || recebido.value < 0),
)
const diferenca = computed(() => (recebido.value === null ? 0 : recebido.value - previsto.value))
const precisaConfirmar = computed(
  () => Math.abs(diferenca.value) > DIFERENCA_SEM_CONFIRMAR_CENTAVOS,
)

/** "Bate com o previsto", "Caiu R$ 0,50 a menos: passa direto" ou "Caiu R$ 3,00 a menos...". */
const textoDaDiferenca = computed(() => {
  if (recebido.value === null) return ''
  if (diferenca.value === 0) return t('financeiro.recebiveis.conciliacao.diferenca.bate')
  const valorDaDiferenca = reais(Math.abs(diferenca.value))
  const lado = diferenca.value < 0 ? 'menos' : 'mais'
  return precisaConfirmar.value
    ? t(`financeiro.recebiveis.conciliacao.diferenca.${lado}Confirmar`, { valor: valorDaDiferenca })
    : t(`financeiro.recebiveis.conciliacao.diferenca.${lado}Passa`, { valor: valorDaDiferenca })
})

/* ---------------------------------------------------------------------------- a conta */

const SEM_CONTA = 'padrao'
const contas = ref<ContaFinanceira[] | null>(null)
const contaId = ref<string>(SEM_CONTA)

async function lerContas() {
  if (contas.value) return
  try {
    contas.value = (await listarContasFinanceiras(parceiroQuery())).filter(
      (c) => c.ativa && (c.tipo === 'BANCO' || c.tipo === 'OUTRA'),
    )
  } catch {
    contas.value = []
  }
}

/** A conta já escolhida: a da maquininha, ou a conta bancária padrão. */
function contaPadrao() {
  const origem = doLink.value?.origem
  const lista = contas.value ?? []
  const maquininhaId = origem?.tipo === 'CARTAO' ? origem.maquininhaId : null
  const daMaquininha = maquininhaId
    ? props.maquininhas.find((m) => m.id === maquininhaId)?.contaFinanceiraId
    : null
  const achada =
    lista.find((c) => c.id === daMaquininha) ?? lista.find((c) => c.tipo === 'BANCO' && c.padrao)
  return achada?.id ?? SEM_CONTA
}

const opcoesDeConta = computed(() => [
  ...(contas.value?.length
    ? []
    : [{ valor: SEM_CONTA, rotulo: t('financeiro.recebiveis.conciliacao.contaPadrao') }]),
  ...(contas.value ?? []).map((c) => ({
    valor: c.id,
    rotulo:
      c.tipo === 'BANCO' && c.padrao
        ? t('financeiro.recebiveis.conciliacao.contaBancariaPadrao', { nome: c.nome })
        : c.nome,
  })),
])

const nomeDaConta = computed(() => contas.value?.find((c) => c.id === contaId.value)?.nome ?? '')

/* ------------------------------------------------------------------------- dar a baixa */

const modo = ref<'form' | 'confirmar'>('form')
const salvando = ref(false)
const erroDaAcao = ref('')
const progresso = ref<{ bloco: number; de: number } | null>(null)
/** A diferença que o servidor (ou a tela, nos blocos) pediu para confirmar. */
const divergencia = ref<{ previsto: number; informado: number; diferenca: number } | null>(null)

function limparAcao() {
  erroDaAcao.value = ''
}

function voltarParaOForm() {
  modo.value = 'form'
  divergencia.value = null
  limparAcao()
}

function comum() {
  const obs = observacao.value.trim()
  return {
    dataDoCredito: diaDaApi(dataDoCredito.value),
    ...(contaId.value !== SEM_CONTA ? { contaFinanceiraId: contaId.value } : {}),
    ...(obs && diferenca.value !== 0 ? { observacao: obs } : {}),
  }
}

/** O corpo de um pedido só: pelo lote (todas marcadas) ou pelas parcelas escolhidas. */
function corpoUnico(confirmar: boolean): Liquidar {
  const lote = doLink.value
  const base = {
    previstoCentavos: previsto.value,
    valorRecebidoCentavos: recebido.value ?? 0,
    confirmarDiferenca: confirmar,
    ...comum(),
  }
  if (todas.value && lote) {
    return lote.origem.tipo === 'CARTAO'
      ? { maquininhaId: lote.origem.maquininhaId, vencimento: lote.dia, ...base }
      : lote.origem.tipo === 'CONVENIO'
        ? { convenioId: lote.origem.convenioId, vencimento: lote.dia, ...base }
        : { parcelaIds: escolhidas.value.map((p) => p.id), ...base }
  }
  return { parcelaIds: escolhidas.value.map((p) => p.id), ...base }
}

async function darBaixa(confirmar = false) {
  tentou.value = true
  if (salvando.value || !escolhidas.value.length) return
  if (recebido.value === null || recebido.value < 0) return
  limparAcao()

  /* Nos blocos, a diferença vai no último: a tela pergunta antes de gravar o primeiro. */
  if (emBlocos.value && precisaConfirmar.value && !confirmar) {
    divergencia.value = {
      previsto: previsto.value,
      informado: recebido.value,
      diferenca: diferenca.value,
    }
    modo.value = 'confirmar'
    return
  }

  salvando.value = true
  try {
    if (emBlocos.value) {
      await darBaixaEmBlocos(confirmar)
    } else {
      const feito = await liquidarRecebiveis(corpoUnico(confirmar), parceiroQuery())
      concluir(feito.parcelas, feito.recebidoCentavos, feito.diferencaCentavos, feito.dataDoCredito)
    }
  } catch (err) {
    await tratarErro(err)
  } finally {
    salvando.value = false
    progresso.value = null
  }
}

async function darBaixaEmBlocos(confirmar: boolean) {
  const total = recebido.value ?? 0
  const lista = escolhidas.value
  const blocos = blocosDaLiquidacao(lista, total)
  const ultimo = blocos[blocos.length - 1]
  if (!ultimo || ultimo.valorRecebidoCentavos < 0) {
    erroDaAcao.value = t('financeiro.recebiveis.conciliacao.blocos.valorBaixo')
    return
  }
  let feitas = 0
  let previstoFeito = 0
  for (const [i, bloco] of blocos.entries()) {
    progresso.value = { bloco: i + 1, de: blocos.length }
    const eOUltimo = i === blocos.length - 1
    try {
      await liquidarRecebiveis(
        {
          parcelaIds: bloco.parcelaIds,
          previstoCentavos: bloco.previstoCentavos,
          valorRecebidoCentavos: bloco.valorRecebidoCentavos,
          confirmarDiferenca: eOUltimo ? confirmar : false,
          ...comum(),
          ...(eOUltimo ? {} : { observacao: undefined }),
        },
        parceiroQuery(),
      )
    } catch (err) {
      if (i === 0) throw err
      /* Parte já foi: o que falta continua aberto, com o valor que sobra para dar baixa. */
      const restante = total - previstoFeito
      await tratarErro(err)
      await carregar(true)
      valor.value = restante / 100
      valorDigitado.value = true
      erroDaAcao.value = `${t(
        'financeiro.recebiveis.conciliacao.blocos.parcial',
        { feitas, total: lista.length },
        feitas,
      )} ${erroDaAcao.value}`
      emit('mudou')
      return
    }
    feitas += bloco.parcelaIds.length
    previstoFeito += bloco.previstoCentavos
  }
  concluir(lista.length, total, total - previsto.value, diaDaApi(dataDoCredito.value))
}

function concluir(n: number, recebidoCentavos: number, diferencaCentavos: number, dia: string) {
  const partes = [
    t(
      'financeiro.recebiveis.conciliacao.feito.texto',
      {
        n,
        valor: reais(recebidoCentavos),
        dia: rotulos.dia(dia),
      },
      n,
    ),
  ]
  if (nomeDaConta.value) {
    partes.push(t('financeiro.recebiveis.conciliacao.feito.conta', { conta: nomeDaConta.value }))
  }
  if (diferencaCentavos !== 0) {
    partes.push(
      t('financeiro.recebiveis.conciliacao.feito.diferenca', {
        valor: reais(Math.abs(diferencaCentavos)),
      }),
    )
  }
  toast.add({
    severity: 'success',
    summary: t('financeiro.recebiveis.conciliacao.feito.titulo'),
    detail: partes.join(' '),
    life: 5000,
  })
  emit('mudou')
  aberta.value = false
}

async function tratarErro(err: unknown) {
  const lido = lerErroDoFinanceiro(err, t('financeiro.recebiveis.conciliacao.erro'))
  const detalhes = lido.detalhes
  const reason = lido.reason || String(detalhes.reason ?? '')
  const numero = (chave: string) => {
    const lidoNumero = Number(detalhes[chave])
    return Number.isFinite(lidoNumero) ? lidoNumero : null
  }
  switch (lido.codigo) {
    case 'CONCILIACAO_DIVERGENTE': {
      divergencia.value = {
        previsto: numero('previstoCentavos') ?? previsto.value,
        informado: numero('informadoCentavos') ?? recebido.value ?? 0,
        diferenca: numero('diferencaCentavos') ?? diferenca.value,
      }
      modo.value = 'confirmar'
      return
    }
    case 'FINANCEIRO_ALTERADO': {
      const novo = numero('previstoCentavos')
      modo.value = 'form'
      await carregar(true)
      erroDaAcao.value =
        novo !== null
          ? t('financeiro.recebiveis.conciliacao.alterado', { previsto: reais(novo) })
          : t('financeiro.recebiveis.conciliacao.alteradoSemValor')
      emit('mudou')
      return
    }
    case 'PARCELA_NAO_ABERTA': {
      modo.value = 'form'
      await carregar(true)
      erroDaAcao.value = t('financeiro.recebiveis.conciliacao.naoAberta')
      emit('mudou')
      return
    }
    case 'CONCILIACAO_PARCELA_INVALIDA': {
      modo.value = 'form'
      erroDaAcao.value = t(`financeiro.recebiveis.conciliacao.invalida.${reason}`, lido.mensagem)
      if (reason === 'NENHUMA_ABERTA') {
        await carregar(true)
        emit('mudou')
      }
      return
    }
    case 'OPERACAO_DEMOROU_DEMAIS':
      modo.value = 'form'
      erroDaAcao.value = t('financeiro.recebiveis.conciliacao.demorou')
      return
    case 'FINANCEIRO_LIMITE':
      modo.value = 'form'
      erroDaAcao.value = lido.mensagem
      await carregar(true)
      return
    case 'FINANCEIRO_PERIODO_FECHADO':
      modo.value = 'form'
      erroDaAcao.value = t('financeiro.recebiveis.conciliacao.periodoFechado')
      return
    case 'FINANCEIRO_CONTA_INVALIDA':
      modo.value = 'form'
      erroDaAcao.value = t(`financeiro.recebiveis.conciliacao.conta.${reason}`, lido.mensagem)
      return
    case 'FINANCEIRO_TAXA_EXCEDIDA': {
      const segundos = numero('tenteDeNovoEmSegundos')
      erroDaAcao.value =
        segundos !== null
          ? t('financeiro.recebiveis.conciliacao.esperar', { segundos }, segundos)
          : lido.mensagem
      return
    }
    default:
      erroDaAcao.value = lido.mensagem
  }
}

/* ------------------------------------------------------------------------------- abrir */

watch(
  chaveNoLink,
  (chave) => {
    voltarParaOForm()
    tentou.value = false
    valorDigitado.value = false
    observacao.value = ''
    dataDoCredito.value = dataDoDia(creditoDoLink() ?? props.hoje)
    parcelas.value = []
    marcadas.value = []
    if (!chave || !doLink.value) return
    const doExtrato = valorDoLink()
    if (doExtrato !== null) {
      valor.value = doExtrato / 100
      valorDigitado.value = true
    }
    void carregar(doExtrato !== null)
    void lerContas().then(() => {
      contaId.value = contaPadrao()
    })
  },
  { immediate: true },
)

/* ------------------------------------------------------------------------------ a tela */

const titulo = computed(() => {
  const lote = doLink.value
  if (!lote) return t('financeiro.recebiveis.conciliacao.gaveta.titulo')
  const nome =
    doLote.value?.grupo.maquininha?.nome ??
    doLote.value?.grupo.convenio?.nome ??
    parcelas.value[0]?.maquininha?.nome ??
    parcelas.value[0]?.convenio?.nome ??
    ''
  const dia = dataDoDia(lote.dia).toLocaleDateString(rotulos.intl(), {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
  return nome
    ? t('financeiro.recebiveis.conciliacao.gaveta.tituloDe', { nome, dia })
    : t('financeiro.recebiveis.conciliacao.gaveta.tituloDoDia', { dia })
})

const textoDaDivergencia = computed(() => {
  const d = divergencia.value
  if (!d) return ''
  return t(
    d.diferenca < 0
      ? 'financeiro.recebiveis.conciliacao.confirmar.menos'
      : 'financeiro.recebiveis.conciliacao.confirmar.mais',
    { valor: reais(Math.abs(d.diferenca)) },
  )
})

const minimoDoCredito = computed(() => dataDoDia(somarDias(props.hoje, -DIAS_PARA_TRAS_DO_CREDITO)))
</script>

<template>
  <CadastroGaveta v-model:visible="aberta" :titulo="titulo" icone="ph ph-bank" largura="36rem">
    <div v-if="carregando && !parcelas.length" class="cl" aria-busy="true">
      <Skeleton width="60%" height="1.2rem" />
      <Skeleton width="100%" height="5rem" />
      <Skeleton width="100%" height="3rem" />
    </div>

    <p v-else-if="erro" class="eg__erro" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erro }}</span>
    </p>

    <div v-else-if="!parcelas.length" class="cl" data-lote-vazio>
      <p class="eg__dica">{{ t('financeiro.recebiveis.conciliacao.gaveta.semAbertas') }}</p>
    </div>

    <div v-else class="cl" :data-lote="chaveNoLink">
      <!-- O previsto: o que a tela manda junto com a baixa -->
      <dl class="cl__totais" data-previsto-do-lote>
        <div>
          <dt>{{ t('financeiro.recebiveis.conciliacao.previsto') }}</dt>
          <dd class="ui-num cl__previsto" data-previsto>{{ reais(previsto) }}</dd>
        </div>
        <div>
          <dt>{{ t('financeiro.recebiveis.totais.parcelas') }}</dt>
          <dd class="ui-num" data-quantas>
            {{
              todas
                ? parcelas.length
                : t('financeiro.recebiveis.conciliacao.marcadasDe', {
                    n: escolhidas.length,
                    total: parcelas.length,
                  })
            }}
          </dd>
        </div>
        <div>
          <dt>{{ t('financeiro.recebiveis.conciliacao.brutoETaxa') }}</dt>
          <dd class="ui-num">
            {{
              t('financeiro.recebiveis.brutoMenosTaxa', {
                bruto: reais(brutoEscolhido),
                taxa: reais(taxaEscolhida),
              })
            }}
          </dd>
        </div>
      </dl>

      <div v-if="erroDaAcao" role="alert" data-erro-acao>
        <p class="eg__erro">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erroDaAcao }}</span>
        </p>
      </div>

      <!-- A diferença acima de R$ 1,00: a confirmação -->
      <section
        v-if="modo === 'confirmar' && divergencia"
        class="cl__confirmar"
        data-confirmar-diferenca
      >
        <span class="cl__confirmar-icone" aria-hidden="true"><i class="ph ph-scales" /></span>
        <span class="cl__confirmar-texto">
          <strong>{{ textoDaDivergencia }}</strong>
          <span>{{
            t('financeiro.recebiveis.conciliacao.confirmar.explica', {
              previsto: reais(divergencia.previsto),
              informado: reais(divergencia.informado),
            })
          }}</span>
        </span>
      </section>

      <form
        v-else
        id="conciliar-lote"
        class="eg cl__form"
        novalidate
        data-form-baixa
        @submit.prevent="darBaixa(false)"
      >
        <div class="eg__secao">
          <label class="eg__rotulo" for="cl-valor">{{
            t('financeiro.recebiveis.conciliacao.quantoCaiu')
          }}</label>
          <InputNumber
            v-model="valor"
            @input="valorDigitado = true"
            input-id="cl-valor"
            mode="currency"
            currency="BRL"
            :locale="intl()"
            :min="0"
            :invalid="valorInvalido"
            :disabled="salvando"
            data-valor
          />
          <small v-if="valorInvalido" class="eg__invalido">{{
            t('financeiro.recebiveis.conciliacao.valorInvalido')
          }}</small>
          <small v-else class="eg__dica">{{
            t('financeiro.recebiveis.conciliacao.quantoCaiuDica')
          }}</small>
        </div>

        <p
          v-if="textoDaDiferenca"
          class="cl__diferenca"
          :class="{
            'cl__diferenca--ok': diferenca === 0,
            'cl__diferenca--atencao': precisaConfirmar,
          }"
          data-diferenca
        >
          <i
            :class="
              diferenca === 0
                ? 'ph ph-check-circle'
                : precisaConfirmar
                  ? 'ph ph-warning'
                  : 'ph ph-info'
            "
            aria-hidden="true"
          />
          <span>{{ textoDaDiferenca }}</span>
        </p>

        <div v-if="diferenca !== 0" class="eg__secao">
          <label class="eg__rotulo" for="cl-observacao">{{
            t('financeiro.recebiveis.conciliacao.observacao')
          }}</label>
          <InputText
            id="cl-observacao"
            v-model="observacao"
            :maxlength="300"
            :placeholder="t('financeiro.recebiveis.conciliacao.observacaoExemplo')"
            :disabled="salvando"
            data-observacao
          />
        </div>

        <div class="eg__secao">
          <label class="eg__rotulo" for="cl-conta">{{
            t('financeiro.recebiveis.conciliacao.conta.rotulo')
          }}</label>
          <Select
            v-model="contaId"
            input-id="cl-conta"
            :options="opcoesDeConta"
            option-label="rotulo"
            option-value="valor"
            :loading="contas === null"
            :disabled="salvando || contas === null"
            data-conta
          />
        </div>

        <div class="eg__secao">
          <span id="cl-data" class="eg__rotulo">{{
            t('financeiro.recebiveis.conciliacao.quando')
          }}</span>
          <DatePicker
            v-model="dataDoCredito"
            inline
            :max-date="dataDoDia(hoje)"
            :min-date="minimoDoCredito"
            aria-labelledby="cl-data"
            :disabled="salvando"
            class="cl__calendario"
          />
        </div>

        <p v-if="emBlocos" class="cl__blocos" data-blocos>
          <i class="ph ph-stack" aria-hidden="true" />
          <span>{{
            t('financeiro.recebiveis.conciliacao.blocos.aviso', {
              n: escolhidas.length,
              blocos: quantosBlocos,
              max: PARCELAS_POR_LIQUIDACAO,
            })
          }}</span>
        </p>
      </form>

      <!-- As parcelas do lote: desmarque as que não caíram -->
      <section class="eg__grupo" data-parcelas-do-lote>
        <h3 class="eg__grupo-titulo">
          {{ t('financeiro.recebiveis.conciliacao.parcelasDoLote') }}
        </h3>
        <p v-if="parcelas.length > 1" class="eg__dica">
          {{ t('financeiro.recebiveis.conciliacao.desmarque') }}
        </p>
        <ul class="ui-lista">
          <li
            v-for="p in parcelas"
            :key="p.id"
            class="ui-linha cl__linha"
            :class="{
              'cl__linha--fora': !marcadas.includes(p.id),
              'cl__linha--unica': parcelas.length === 1,
            }"
            :data-parcela="p.id"
          >
            <Checkbox
              v-if="parcelas.length > 1"
              v-model="marcadas"
              :value="p.id"
              :input-id="`cl-p-${p.id}`"
              :disabled="salvando || modo === 'confirmar'"
              data-marcar
            />
            <label :for="parcelas.length > 1 ? `cl-p-${p.id}` : undefined" class="ui-linha__texto">
              <strong class="ui-linha__titulo">{{ daParcela.nome(p) }}</strong>
              <span class="ui-linha__meta">{{ daParcela.origem(p) }}</span>
              <span v-if="daParcela.rastro(p)" class="ui-linha__meta">{{
                daParcela.rastro(p)
              }}</span>
            </label>
            <span class="cl__valores">
              <strong class="ui-num">{{ reais(p.liquidoCentavos) }}</strong>
              <small class="ui-num">{{ daParcela.desconto(p) }}</small>
            </span>
          </li>
        </ul>
      </section>
    </div>

    <template #pe>
      <template v-if="modo === 'confirmar'">
        <Button
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-arrow-left"
          :label="t('financeiro.recebiveis.conciliacao.confirmar.corrigir')"
          :disabled="salvando"
          data-corrigir
          @click="voltarParaOForm"
        />
        <Button
          type="button"
          icon="ph ph-check"
          :label="t('financeiro.recebiveis.conciliacao.confirmar.sim')"
          :loading="salvando"
          data-confirmar
          @click="darBaixa(true)"
        />
      </template>
      <template v-else>
        <Button
          type="button"
          severity="secondary"
          outlined
          :label="t('financeiro.notas.detalhe.fechar')"
          :disabled="salvando"
          @click="aberta = false"
        />
        <Button
          v-if="parcelas.length"
          type="submit"
          form="conciliar-lote"
          icon="ph ph-check"
          :label="
            progresso
              ? t('financeiro.recebiveis.conciliacao.blocos.progresso', progresso)
              : t('financeiro.recebiveis.conciliacao.darBaixaDe', {
                  valor: reais(recebido ?? 0),
                })
          "
          :loading="salvando"
          :disabled="!escolhidas.length"
          data-dar-baixa
        />
      </template>
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.cl {
  display: grid;
  gap: 1rem;
}

.cl__totais {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0.5rem 2rem;
  margin: 0;
  padding: 0.85rem 1rem;
  border: 1px solid var(--linha);
  border-radius: 0.9rem;
}

.cl__totais div {
  display: grid;
  gap: 0.1rem;
}

.cl__totais dt {
  color: var(--tinta-2);
  font-size: 0.8rem;
}

.cl__totais dd {
  margin: 0;
  color: var(--tinta);
  font-weight: 700;
}

.cl__previsto {
  font-size: 1.25rem;
}

.cl__form {
  padding: 0.85rem 1rem;
  border: 1px solid var(--linha);
  border-radius: 0.9rem;
}

.cl__calendario {
  width: 100%;
}

.cl__diferenca,
.cl__blocos {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  padding: 0.6rem 0.8rem;
  border-radius: 0.75rem;
  background: var(--superficie-2);
  color: var(--tinta);
  font-size: 0.9rem;
}

.cl__diferenca i,
.cl__blocos i {
  margin-top: 2px;
}

.cl__diferenca--ok {
  background: var(--ok-fundo);
  color: var(--ok-tinta);
}

.cl__diferenca--atencao {
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
}

.cl__confirmar {
  display: flex;
  gap: 0.75rem;
  padding: 0.9rem 1rem;
  border-radius: 0.9rem;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
}

.cl__confirmar-icone {
  display: grid;
  flex: none;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 0.75rem;
  background: color-mix(in oklab, var(--atencao-tinta) 12%, transparent);
  font-size: 1.2rem;
}

.cl__confirmar-texto {
  display: grid;
  gap: 0.3rem;
  font-size: 0.92rem;
}

.cl__confirmar-texto strong {
  font-size: 1rem;
}

.cl__linha {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.75rem;
}

.cl__linha--unica {
  grid-template-columns: minmax(0, 1fr) auto;
}

.cl__linha label {
  cursor: pointer;
}

.cl__linha--fora .ui-linha__texto,
.cl__linha--fora .cl__valores {
  opacity: 0.55;
}

.cl__valores {
  display: grid;
  justify-items: end;
  gap: 0.1rem;
}

.cl__valores small {
  color: var(--tinta-2);
  font-size: 0.78rem;
}
</style>
