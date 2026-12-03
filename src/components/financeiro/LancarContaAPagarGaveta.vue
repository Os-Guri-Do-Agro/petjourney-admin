<script setup lang="ts">
/**
 * Lançar uma conta a pagar (PJ-9RZ3XY, guia "contas a pagar, DRE e fluxo", "Contas a pagar"), numa
 * gaveta em passos, um assunto por passo:
 *
 * 1. **A conta:** descrição, fornecedor (a lista abre ao clicar; ele já sugere a categoria),
 *    categoria do plano de contas (as de saída), o mês do resultado (competência), o número do
 *    documento e a observação.
 * 2. **Valor e vencimento:** o total e o jeito de pagar: à vista (um vencimento, com o código do
 *    boleto ou do Pix, se tiver), parcelado em N iguais (o centavo que sobra vai na última) ou
 *    boleto a boleto (cada parcela com a data, o valor e o código).
 * 3. **Conferir:** as parcelas como vão ficar, com o aviso do vencimento no fim de semana (a data
 *    não muda sozinha), e "Lançar".
 *
 * "Lançar" leva `Idempotency-Key` (o clique duplo lança uma conta só). O erro da API volta ao passo
 * do campo dele.
 */
import AutoComplete from 'primevue/autocomplete'
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { useListaAoClicar } from '@/components/cadastro/useListaAoClicar'
import {
  dividirEmParcelas,
  useAvisoDoVencimento,
  vencimentosMensais,
} from '@/components/financeiro/a-pagar'
import {
  centavosDeReais,
  dataDoDia,
  diaDaApi,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import {
  DESCRICAO_DA_CONTA_A_PAGAR_MAX,
  DOCUMENTO_DA_CONTA_A_PAGAR_MAX,
  ehPixCopiaECola,
  lancarContaAPagar,
  OBSERVACAO_DA_CONTA_A_PAGAR_MAX,
  PARCELAS_A_PAGAR_MAX,
  type ContaAPagar,
  type NovaContaAPagar,
  type ParcelaInformada,
} from '@/service/parceiro/financeiro-a-pagar-service'
import {
  GRUPOS_DO_DRE,
  listarFornecedores,
  type Categoria,
  type Fornecedor,
} from '@/service/parceiro/financeiro-service'

const props = withDefaults(
  defineProps<{
    /** O plano de contas (as de saída aparecem para escolher). */
    categorias?: Categoria[]
    /** `AAAA-MM-DD` de hoje na clínica (o padrão do mês e do vencimento). */
    hoje: string
  }>(),
  { categorias: () => [] },
)
const emit = defineEmits<{ lancada: [conta: ContaAPagar] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const { reais, intl } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()
const avisoDoVencimento = useAvisoDoVencimento()
const chaveador = criarChaveadorDeIdempotencia()

/* ---------------------------------------------------------------------------------- passos */

type IdDoPasso = 'conta' | 'valor' | 'conferir'
const PASSOS: IdDoPasso[] = ['conta', 'valor', 'conferir']
const passo = ref(0)
const ultimo = computed(() => passo.value === PASSOS.length - 1)

/* ------------------------------------------------------------------------------- os campos */

type Jeito = 'vista' | 'parcelado' | 'boletos'
type LinhaDeBoleto = {
  chave: number
  vencimento: Date | null
  valor: number | null
  codigo: string
}

const descricao = ref('')
const fornecedor = ref<Fornecedor | string | null>(null)
const categoria = ref<string | null>(null)
const competencia = ref<Date>(new Date())
const documento = ref('')
const observacao = ref('')
const valor = ref<number | null>(null)
const jeito = ref<Jeito>('vista')
const vencimento = ref<Date | null>(null)
const codigo = ref('')
const quantidade = ref<number>(3)
const primeiroVencimento = ref<Date | null>(null)
const boletos = ref<LinhaDeBoleto[]>([])
let proximaChave = 0

const tentou = ref<Record<IdDoPasso, boolean>>({ conta: false, valor: false, conferir: false })
const salvando = ref(false)
const erro = ref('')
const campoComErro = ref('')
const motivo = ref('')

function novaLinha(): LinhaDeBoleto {
  return { chave: ++proximaChave, vencimento: null, valor: null, codigo: '' }
}

function preparar() {
  passo.value = 0
  descricao.value = ''
  fornecedor.value = null
  categoria.value = null
  competencia.value = dataDoDia(props.hoje)
  documento.value = ''
  observacao.value = ''
  valor.value = null
  jeito.value = 'vista'
  vencimento.value = null
  codigo.value = ''
  quantidade.value = 3
  primeiroVencimento.value = null
  boletos.value = [novaLinha(), novaLinha()]
  tentou.value = { conta: false, valor: false, conferir: false }
  erro.value = ''
  campoComErro.value = ''
  motivo.value = ''
  chaveador.concluir()
}

watch(
  aberta,
  (agora) => {
    if (agora) preparar()
  },
  { immediate: true },
)

/* Trocar de passo volta a gaveta para o alto. */
watch(passo, async () => {
  await nextTick()
  document.querySelector('.lcp__passos')?.scrollIntoView?.({ block: 'start' })
})

/* -------------------------------------------------------------------------- o fornecedor */

const sugestoes = ref<Fornecedor[]>([])
const { campo: campoDoFornecedor, abrirLista } = useListaAoClicar()

async function buscarFornecedores(evento: { query: string }) {
  try {
    sugestoes.value = (
      await listarFornecedores({ busca: evento.query, situacao: 'ATIVOS' }, parceiroQuery())
    ).itens
  } catch {
    sugestoes.value = []
  }
}

const fornecedorEscolhido = computed(() =>
  fornecedor.value && typeof fornecedor.value === 'object' ? fornecedor.value : null,
)

/* O fornecedor sugere a categoria dele (sem passar por cima de uma escolhida). */
watch(fornecedorEscolhido, (agora) => {
  if (agora?.categoriaPadraoId && !categoria.value) categoria.value = agora.categoriaPadraoId
})

/** As de saída ativas, por grupo do DRE. */
const opcoesDeCategoria = computed(() =>
  GRUPOS_DO_DRE.filter((grupo) => grupo !== 'RECEITA')
    .map((grupo) => ({
      rotulo: t(`financeiro.planoDeContas.grupos.${grupo}.titulo`),
      itens: props.categorias
        .filter((c) => c.grupo === grupo && c.ativa)
        .map((c) => ({ valor: c.id, rotulo: c.nome })),
    }))
    .filter((grupo) => grupo.itens.length),
)

const nomeDaCategoria = computed(
  () => props.categorias.find((c) => c.id === categoria.value)?.nome ?? '',
)

/* ------------------------------------------------------------------------- os vencimentos */

const opcoesDeJeito = computed(() => [
  { valor: 'vista', rotulo: t('financeiro.aPagar.lancar.vista'), icone: 'ph ph-receipt' },
  { valor: 'parcelado', rotulo: t('financeiro.aPagar.lancar.parcelado'), icone: 'ph ph-stack' },
  { valor: 'boletos', rotulo: t('financeiro.aPagar.lancar.boletos'), icone: 'ph ph-barcode' },
])

const totalCentavos = computed(() => centavosDeReais(valor.value) ?? 0)
const somaDosBoletos = computed(() =>
  boletos.value.reduce((soma, linha) => soma + (centavosDeReais(linha.valor) ?? 0), 0),
)

type ParcelaDaPrevia = { numero: number; vencimento: string; valorCentavos: number; codigo: string }

/** As parcelas como a API vai gravar. */
const previa = computed<ParcelaDaPrevia[]>(() => {
  if (jeito.value === 'vista') {
    if (!vencimento.value) return []
    return [
      {
        numero: 1,
        vencimento: diaDaApi(vencimento.value),
        valorCentavos: totalCentavos.value,
        codigo: codigo.value.trim(),
      },
    ]
  }
  if (jeito.value === 'parcelado') {
    if (!primeiroVencimento.value || !quantidade.value) return []
    const datas = vencimentosMensais(diaDaApi(primeiroVencimento.value), quantidade.value)
    const valores = dividirEmParcelas(totalCentavos.value, quantidade.value)
    return datas.map((dia, i) => ({
      numero: i + 1,
      vencimento: dia,
      valorCentavos: valores[i] ?? 0,
      codigo: '',
    }))
  }
  return boletos.value
    .filter((linha) => linha.vencimento)
    .map((linha, i) => ({
      numero: i + 1,
      vencimento: diaDaApi(linha.vencimento!),
      valorCentavos: centavosDeReais(linha.valor) ?? 0,
      codigo: linha.codigo.trim(),
    }))
})

function adicionarBoleto() {
  if (boletos.value.length < PARCELAS_A_PAGAR_MAX) boletos.value = [...boletos.value, novaLinha()]
}

function tirarBoleto(chave: number) {
  boletos.value = boletos.value.filter((linha) => linha.chave !== chave)
}

function tipoDoCodigo(texto: string) {
  if (!texto.trim()) return ''
  return ehPixCopiaECola(texto)
    ? t('financeiro.aPagar.lancar.ehPix')
    : t('financeiro.aPagar.lancar.ehBoleto')
}

/* ------------------------------------------------------------------------- as conferências */

const faltaDescricao = computed(() => tentou.value.conta && !descricao.value.trim())
const faltaCategoria = computed(() => tentou.value.conta && !categoria.value)
const faltaValor = computed(() => tentou.value.valor && totalCentavos.value <= 0)
const faltaVencimento = computed(
  () =>
    tentou.value.valor &&
    ((jeito.value === 'vista' && !vencimento.value) ||
      (jeito.value === 'parcelado' && !primeiroVencimento.value)),
)
const boletosIncompletos = computed(
  () =>
    tentou.value.valor &&
    jeito.value === 'boletos' &&
    boletos.value.some((linha) => !linha.vencimento || !(centavosDeReais(linha.valor) ?? 0)),
)
const somaDiferente = computed(
  () =>
    jeito.value === 'boletos' &&
    totalCentavos.value > 0 &&
    somaDosBoletos.value !== totalCentavos.value,
)

function contaPronta() {
  tentou.value.conta = true
  return Boolean(descricao.value.trim() && categoria.value)
}

function valorPronto() {
  tentou.value.valor = true
  if (totalCentavos.value <= 0) return false
  if (jeito.value === 'vista') return Boolean(vencimento.value)
  if (jeito.value === 'parcelado') {
    return Boolean(primeiroVencimento.value) && quantidade.value >= 2
  }
  return (
    boletos.value.length > 0 &&
    !boletos.value.some((linha) => !linha.vencimento || !(centavosDeReais(linha.valor) ?? 0)) &&
    !somaDiferente.value
  )
}

/* --------------------------------------------------------------------------------- lançar */

function codigoDaParcela(texto: string): Partial<ParcelaInformada> {
  const limpo = texto.trim()
  if (!limpo) return {}
  return ehPixCopiaECola(limpo) ? { pixCopiaECola: limpo } : { linhaDigitavel: limpo }
}

function corpo(): NovaContaAPagar {
  const base: NovaContaAPagar = {
    descricao: descricao.value.trim(),
    categoriaId: categoria.value!,
    competencia: diaDaApi(
      new Date(competencia.value.getFullYear(), competencia.value.getMonth(), 1),
    ),
    valorTotalCentavos: totalCentavos.value,
    ...(fornecedorEscolhido.value ? { fornecedorId: fornecedorEscolhido.value.id } : {}),
    ...(documento.value.trim() ? { numeroDocumento: documento.value.trim() } : {}),
    ...(observacao.value.trim() ? { observacao: observacao.value.trim() } : {}),
  }
  if (jeito.value === 'parcelado') {
    return {
      ...base,
      parcelamento: {
        quantidade: quantidade.value,
        primeiroVencimento: diaDaApi(primeiroVencimento.value!),
      },
    }
  }
  if (jeito.value === 'vista') {
    return {
      ...base,
      parcelas: [{ vencimento: diaDaApi(vencimento.value!), ...codigoDaParcela(codigo.value) }],
    }
  }
  return {
    ...base,
    parcelas: boletos.value.map((linha) => ({
      vencimento: diaDaApi(linha.vencimento!),
      valorCentavos: centavosDeReais(linha.valor) ?? 0,
      ...codigoDaParcela(linha.codigo),
    })),
  }
}

const MOTIVOS = [
  'SOMA_DIFERENTE',
  'PARCELAS_DEMAIS',
  'VENCIMENTOS_FORA_DE_ORDEM',
  'FORMA',
  'VALOR_POR_PARCELA',
  'GRUPO_ERRADO',
  'INATIVA',
]

/** O erro volta ao passo do campo dele. */
function lerErro(err: unknown) {
  const lido = lerErroDoFinanceiro(err, t('financeiro.aPagar.lancar.erro'))
  erro.value = lido.mensagem
  const reason = lido.reason || String(lido.detalhes.reason ?? '')
  motivo.value = MOTIVOS.includes(reason) ? t(`financeiro.aPagar.lancar.motivo.${reason}`) : ''
  if (lido.codigo === 'CATEGORIA_INVALIDA') {
    campoComErro.value = 'categoria'
    passo.value = 0
  } else if (lido.codigo === 'FORNECEDOR_INATIVO') {
    campoComErro.value = 'fornecedor'
    passo.value = 0
  } else if (
    lido.codigo === 'CONTA_A_PAGAR_PARCELAMENTO_INVALIDO' ||
    (lido.status === 400 && !lido.codigo && /pix|linha/i.test(lido.mensagem))
  ) {
    campoComErro.value = 'vencimentos'
    if (lido.status === 400 && !lido.codigo)
      erro.value = t('financeiro.aPagar.lancar.codigoInvalido')
    passo.value = 1
  } else {
    campoComErro.value = ''
  }
}

async function avancar() {
  erro.value = ''
  campoComErro.value = ''
  motivo.value = ''
  const atual = PASSOS[passo.value]
  if (atual === 'conta') {
    if (contaPronta()) passo.value = 1
    return
  }
  if (atual === 'valor') {
    if (valorPronto()) passo.value = 2
    return
  }
  if (salvando.value) return
  salvando.value = true
  try {
    const pedido = corpo()
    const conta = await lancarContaAPagar(pedido, chaveador.para(pedido), parceiroQuery())
    chaveador.concluir()
    toast.add({ severity: 'success', summary: t('financeiro.aPagar.lancar.lancada'), life: 3000 })
    emit('lancada', conta)
    aberta.value = false
  } catch (err) {
    lerErro(err)
  } finally {
    salvando.value = false
  }
}

function voltar() {
  erro.value = ''
  campoComErro.value = ''
  passo.value = Math.max(0, passo.value - 1)
}

/** Os passos feitos voltam pelo número; os da frente, só pelo "Continuar". */
function irPara(indice: number) {
  if (indice < passo.value && !salvando.value) passo.value = indice
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.aPagar.lancar.titulo')"
    icone="ph ph-receipt"
    largura="34rem"
  >
    <ol class="lcp__passos" :aria-label="t('financeiro.aPagar.lancar.passos.rotulo')">
      <li
        v-for="(id, indice) in PASSOS"
        :key="id"
        class="lcp__passo"
        :class="{ 'lcp__passo--feito': indice < passo, 'lcp__passo--agora': indice === passo }"
      >
        <button
          type="button"
          class="lcp__ir"
          :disabled="indice >= passo || salvando"
          :aria-current="indice === passo ? 'step' : undefined"
          @click="irPara(indice)"
        >
          <span class="lcp__numero" aria-hidden="true">
            <i v-if="indice < passo" class="ph ph-check" />
            <template v-else>{{ indice + 1 }}</template>
          </span>
          <span class="lcp__nome">{{ t(`financeiro.aPagar.lancar.passos.${id}`) }}</span>
        </button>
      </li>
    </ol>

    <form id="lancar-a-pagar" class="eg" novalidate @submit.prevent="avancar">
      <!-- 1. A conta -->
      <template v-if="passo === 0">
        <section class="eg__grupo">
          <div class="eg__secao">
            <label class="eg__rotulo" for="lcp-descricao">{{
              t('financeiro.aPagar.lancar.descricao')
            }}</label>
            <InputText
              id="lcp-descricao"
              v-model="descricao"
              :maxlength="DESCRICAO_DA_CONTA_A_PAGAR_MAX"
              :placeholder="t('financeiro.aPagar.lancar.descricaoExemplo')"
              :invalid="faltaDescricao"
              :disabled="salvando"
            />
            <small v-if="faltaDescricao" class="eg__invalido">{{
              t('financeiro.aPagar.lancar.descricaoObrigatoria')
            }}</small>
          </div>

          <div class="eg__secao">
            <label class="eg__rotulo" for="lcp-fornecedor">{{
              t('financeiro.aPagar.lancar.fornecedor')
            }}</label>
            <AutoComplete
              ref="campoDoFornecedor"
              v-model="fornecedor"
              input-id="lcp-fornecedor"
              :suggestions="sugestoes"
              option-label="nome"
              force-selection
              :invalid="campoComErro === 'fornecedor'"
              :placeholder="t('financeiro.aPagar.lancar.fornecedorDica')"
              :disabled="salvando"
              data-campo-fornecedor
              @complete="buscarFornecedores"
              @click="abrirLista"
              @keydown.down="abrirLista"
            />
            <small v-if="campoComErro === 'fornecedor'" class="eg__invalido" role="alert">{{
              erro
            }}</small>
          </div>

          <div class="eg__secao">
            <label class="eg__rotulo" for="lcp-categoria">{{
              t('financeiro.aPagar.lancar.categoria')
            }}</label>
            <Select
              v-model="categoria"
              input-id="lcp-categoria"
              :options="opcoesDeCategoria"
              option-label="rotulo"
              option-value="valor"
              option-group-label="rotulo"
              option-group-children="itens"
              :placeholder="t('financeiro.aPagar.lancar.categoriaEscolha')"
              :invalid="faltaCategoria || campoComErro === 'categoria'"
              :disabled="salvando"
              data-campo-categoria
            />
            <small v-if="faltaCategoria" class="eg__invalido">{{
              t('financeiro.aPagar.lancar.categoriaObrigatoria')
            }}</small>
            <template v-else-if="campoComErro === 'categoria'">
              <small class="eg__invalido" role="alert">{{ erro }}</small>
              <p v-if="motivo" class="eg__dica" data-motivo>{{ motivo }}</p>
            </template>
          </div>
        </section>

        <section class="eg__grupo">
          <div class="eg__secao">
            <span id="lcp-competencia" class="eg__rotulo">{{
              t('financeiro.aPagar.lancar.competencia')
            }}</span>
            <DatePicker
              v-model="competencia"
              inline
              view="month"
              aria-labelledby="lcp-competencia"
              :disabled="salvando"
              class="lcp__mes"
            />
            <p class="eg__dica">
              {{
                t('financeiro.aPagar.lancar.competenciaDica', {
                  mes: rotulos.mes(diaDaApi(competencia)),
                })
              }}
            </p>
          </div>
          <div class="eg__secao">
            <label class="eg__rotulo" for="lcp-documento">{{
              t('financeiro.aPagar.lancar.documento')
            }}</label>
            <InputText
              id="lcp-documento"
              v-model="documento"
              :maxlength="DOCUMENTO_DA_CONTA_A_PAGAR_MAX"
              :placeholder="t('financeiro.aPagar.lancar.documentoExemplo')"
              :disabled="salvando"
            />
          </div>
          <div class="eg__secao">
            <label class="eg__rotulo" for="lcp-observacao">{{
              t('financeiro.aPagar.lancar.observacao')
            }}</label>
            <Textarea
              id="lcp-observacao"
              v-model="observacao"
              rows="2"
              auto-resize
              :maxlength="OBSERVACAO_DA_CONTA_A_PAGAR_MAX"
              :disabled="salvando"
            />
          </div>
        </section>
      </template>

      <!-- 2. Valor e vencimento -->
      <template v-else-if="passo === 1">
        <section class="eg__grupo">
          <div class="eg__secao">
            <label class="eg__rotulo" for="lcp-valor">{{
              t('financeiro.aPagar.lancar.valor')
            }}</label>
            <InputNumber
              v-model="valor"
              input-id="lcp-valor"
              mode="currency"
              currency="BRL"
              :locale="intl()"
              :min="0"
              :invalid="faltaValor"
              :disabled="salvando"
            />
            <small v-if="faltaValor" class="eg__invalido">{{
              t('financeiro.aPagar.lancar.valorObrigatorio')
            }}</small>
          </div>

          <div class="eg__secao">
            <span id="lcp-jeito" class="eg__rotulo">{{ t('financeiro.aPagar.lancar.jeito') }}</span>
            <SelectButton
              v-model="jeito"
              :options="opcoesDeJeito"
              option-label="rotulo"
              option-value="valor"
              :allow-empty="false"
              aria-labelledby="lcp-jeito"
              :disabled="salvando"
              data-jeito
            >
              <template #option="{ option }">
                <i :class="option.icone" aria-hidden="true" />
                <span>{{ option.rotulo }}</span>
              </template>
            </SelectButton>
            <p class="eg__dica">{{ t(`financeiro.aPagar.lancar.jeitoDica.${jeito}`) }}</p>
          </div>
        </section>

        <!-- À vista: um vencimento e, se tiver, o código. -->
        <section v-if="jeito === 'vista'" class="eg__grupo">
          <div class="eg__secao">
            <span id="lcp-vencimento" class="eg__rotulo">{{
              t('financeiro.aPagar.lancar.vencimento')
            }}</span>
            <DatePicker
              v-model="vencimento"
              inline
              aria-labelledby="lcp-vencimento"
              :disabled="salvando"
              class="lcp__calendario"
              data-vencimento
            />
            <small v-if="faltaVencimento" class="eg__invalido">{{
              t('financeiro.aPagar.lancar.vencimentoObrigatorio')
            }}</small>
            <p
              v-else-if="vencimento && avisoDoVencimento(diaDaApi(vencimento))"
              class="lcp__aviso"
              data-aviso-dia-util
            >
              <i class="ph ph-calendar-x" aria-hidden="true" />
              <span>{{ avisoDoVencimento(diaDaApi(vencimento)) }}</span>
            </p>
          </div>
          <div class="eg__secao">
            <label class="eg__rotulo" for="lcp-codigo">{{
              t('financeiro.aPagar.lancar.codigo')
            }}</label>
            <InputText
              id="lcp-codigo"
              v-model="codigo"
              :maxlength="560"
              :disabled="salvando"
              autocomplete="off"
            />
            <p class="eg__dica">
              {{ tipoDoCodigo(codigo) || t('financeiro.aPagar.lancar.codigoDica') }}
            </p>
          </div>
        </section>

        <!-- Parcelado: N iguais a partir de um dia. -->
        <section v-else-if="jeito === 'parcelado'" class="eg__grupo">
          <div class="eg__secao lcp__quantidade">
            <label class="eg__rotulo" for="lcp-quantidade">{{
              t('financeiro.aPagar.lancar.quantidade')
            }}</label>
            <InputNumber
              v-model="quantidade"
              input-id="lcp-quantidade"
              show-buttons
              button-layout="horizontal"
              :min="2"
              :max="PARCELAS_A_PAGAR_MAX"
              :step="1"
              increment-button-icon="ph ph-plus"
              decrement-button-icon="ph ph-minus"
              :disabled="salvando"
              data-quantidade
            />
          </div>
          <div class="eg__secao">
            <span id="lcp-primeiro" class="eg__rotulo">{{
              t('financeiro.aPagar.lancar.primeiroVencimento')
            }}</span>
            <DatePicker
              v-model="primeiroVencimento"
              inline
              aria-labelledby="lcp-primeiro"
              :disabled="salvando"
              class="lcp__calendario"
              data-primeiro-vencimento
            />
            <small v-if="faltaVencimento" class="eg__invalido">{{
              t('financeiro.aPagar.lancar.vencimentoObrigatorio')
            }}</small>
            <p v-else class="eg__dica">{{ t('financeiro.aPagar.lancar.parceladoDica') }}</p>
          </div>
        </section>

        <!-- Boleto a boleto: cada parcela com a data, o valor e o código. -->
        <section v-else class="eg__grupo">
          <h3 class="eg__grupo-titulo">{{ t('financeiro.aPagar.lancar.boletosTitulo') }}</h3>
          <ul class="lcp__boletos">
            <li
              v-for="(linha, indice) in boletos"
              :key="linha.chave"
              class="lcp__boleto"
              data-boleto
            >
              <span class="lcp__boleto-numero ui-num">{{ indice + 1 }}</span>
              <DatePicker
                v-model="linha.vencimento"
                show-icon
                icon-display="input"
                :manual-input="false"
                :placeholder="t('financeiro.aPagar.lancar.vencimento')"
                :aria-label="t('financeiro.aPagar.lancar.vencimentoDa', { n: indice + 1 })"
                :invalid="boletosIncompletos && !linha.vencimento"
                :disabled="salvando"
                class="lcp__boleto-data"
              />
              <InputNumber
                v-model="linha.valor"
                mode="currency"
                currency="BRL"
                :locale="intl()"
                :min="0"
                :aria-label="t('financeiro.aPagar.lancar.valorDa', { n: indice + 1 })"
                :invalid="boletosIncompletos && !linha.valor"
                :disabled="salvando"
                class="lcp__boleto-valor"
              />
              <Button
                type="button"
                severity="secondary"
                outlined
                icon="ph ph-trash"
                :aria-label="t('financeiro.aPagar.lancar.tirar', { n: indice + 1 })"
                :disabled="salvando || boletos.length <= 1"
                @click="tirarBoleto(linha.chave)"
              />
              <InputText
                v-model="linha.codigo"
                :maxlength="560"
                :placeholder="t('financeiro.aPagar.lancar.codigo')"
                :aria-label="t('financeiro.aPagar.lancar.codigoDa', { n: indice + 1 })"
                :disabled="salvando"
                class="lcp__boleto-codigo"
                autocomplete="off"
              />
              <small v-if="linha.codigo.trim()" class="eg__dica lcp__boleto-tipo">{{
                tipoDoCodigo(linha.codigo)
              }}</small>
            </li>
          </ul>
          <div class="lcp__boletos-pe">
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-plus"
              :label="t('financeiro.aPagar.lancar.adicionarParcela')"
              :disabled="salvando || boletos.length >= PARCELAS_A_PAGAR_MAX"
              data-adicionar-boleto
              @click="adicionarBoleto"
            />
            <span
              class="lcp__soma ui-num"
              :class="{ 'lcp__soma--diferente': somaDiferente }"
              data-soma
            >
              {{
                t('financeiro.aPagar.lancar.soma', {
                  soma: reais(somaDosBoletos),
                  total: reais(totalCentavos),
                })
              }}
            </span>
          </div>
          <small v-if="boletosIncompletos" class="eg__invalido">{{
            t('financeiro.aPagar.lancar.boletosIncompletos')
          }}</small>
          <small v-else-if="tentou.valor && somaDiferente" class="eg__invalido">{{
            t('financeiro.aPagar.lancar.somaDiferente')
          }}</small>
        </section>

        <div v-if="campoComErro === 'vencimentos'" class="lcp__erro" role="alert" data-erro-lancar>
          <p class="eg__erro">
            <i class="ph ph-warning-circle" aria-hidden="true" />
            <span>{{ erro }}</span>
          </p>
          <p v-if="motivo" class="eg__dica" data-motivo>{{ motivo }}</p>
        </div>
      </template>

      <!-- 3. Conferir -->
      <template v-else>
        <section class="eg__grupo lcp__resumo" data-resumo>
          <p class="lcp__resumo-titulo">{{ descricao }}</p>
          <p class="eg__dica">
            {{
              [
                fornecedorEscolhido?.nome,
                nomeDaCategoria,
                t('financeiro.aPagar.lancar.noResultadoDe', {
                  mes: rotulos.mes(diaDaApi(competencia)),
                }),
                documento.trim(),
              ]
                .filter(Boolean)
                .join(' · ')
            }}
          </p>
          <strong class="ui-num lcp__total">{{ reais(totalCentavos) }}</strong>
        </section>

        <section class="eg__grupo">
          <h3 class="eg__grupo-titulo">
            {{ t('financeiro.aPagar.lancar.parcelas', previa.length) }}
          </h3>
          <ul class="lcp__previa" data-previa>
            <li v-for="parcela in previa" :key="parcela.numero" class="lcp__parcela">
              <span class="lcp__parcela-numero ui-num">{{ parcela.numero }}</span>
              <span class="lcp__parcela-texto">
                <strong>{{ rotulos.dia(parcela.vencimento) }}</strong>
                <small v-if="avisoDoVencimento(parcela.vencimento)" class="lcp__aviso-curto">
                  <i class="ph ph-calendar-x" aria-hidden="true" />
                  {{ avisoDoVencimento(parcela.vencimento) }}
                </small>
                <small v-if="parcela.codigo" class="eg__dica">{{
                  tipoDoCodigo(parcela.codigo)
                }}</small>
              </span>
              <strong class="ui-num">{{ reais(parcela.valorCentavos) }}</strong>
            </li>
          </ul>
          <p class="eg__dica">{{ t('financeiro.aPagar.lancar.naoMuda') }}</p>
        </section>

        <p v-if="erro && !campoComErro" class="eg__erro" role="alert" data-erro-lancar>
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
        </p>
      </template>
    </form>

    <template #pe>
      <Button
        v-if="passo === 0"
        type="button"
        severity="secondary"
        outlined
        :label="t('cadastro.cancelar')"
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        v-else
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-arrow-left"
        :label="t('cadastro.novo.voltar')"
        :disabled="salvando"
        @click="voltar"
      />
      <Button
        type="submit"
        form="lancar-a-pagar"
        :icon="ultimo ? 'ph ph-check' : 'ph ph-arrow-right'"
        :icon-pos="ultimo ? 'left' : 'right'"
        :label="ultimo ? t('financeiro.aPagar.lancar.lancar') : t('cadastro.novo.continuar')"
        :loading="salvando"
        data-avancar
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
/* Os passos no alto, como no cadastro do paciente: número na bolinha, nome ao lado, ligados por um fio. */
.lcp__passos {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin: 0 0 1rem;
  padding: 0;
  list-style: none;
}

.lcp__passo {
  min-width: 0;
}

.lcp__passo:not(:last-child) .lcp__ir::after {
  flex: 1 0 10px;
  height: 2px;
  border-radius: 2px;
  background: var(--linha);
  content: '';
}

.lcp__passo--feito:not(:last-child) .lcp__ir::after {
  background: color-mix(in oklab, var(--p-primary-color) 55%, var(--linha));
}

.lcp__ir {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 8px;
  padding: 2px 6px 2px 2px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--tinta-3);
  font: inherit;
  font-size: 13.5px;
  font-weight: 600;
  text-align: start;
  cursor: default;
}

.lcp__passo--feito .lcp__ir {
  color: var(--tinta-2);
  cursor: pointer;
}

.lcp__passo--feito .lcp__ir:hover {
  background: color-mix(in oklab, var(--linha) 60%, transparent);
}

.lcp__ir:focus-visible {
  outline: 2px solid var(--p-primary-color);
  outline-offset: 2px;
}

.lcp__passo--agora .lcp__ir {
  color: var(--tinta);
  font-weight: 700;
}

.lcp__numero {
  display: grid;
  flex: none;
  width: 28px;
  height: 28px;
  place-items: center;
  border: 1.5px solid var(--linha);
  border-radius: 50%;
  font-family: var(--font-dados);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  font-weight: 700;
}

.lcp__passo--agora .lcp__numero {
  border-color: var(--p-primary-color);
  background: var(--p-primary-color);
  color: var(--p-primary-contrast-color);
}

.lcp__passo--feito .lcp__numero {
  border-color: color-mix(in oklab, var(--p-primary-color) 55%, var(--linha));
  background: color-mix(in oklab, var(--p-primary-color) 18%, transparent);
  color: var(--tinta);
  font-size: 15px;
}

.lcp__nome {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.lcp__calendario,
.lcp__mes {
  width: 100%;
}

.lcp__quantidade :deep(.p-inputnumber) {
  max-width: 12rem;
}

.lcp__aviso {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  padding: 0.6rem 0.8rem;
  border-radius: 0.75rem;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
  font-size: 0.9rem;
}

.lcp__aviso-curto {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--atencao-tinta);
  font-size: 0.8rem;
}

.lcp__boletos {
  display: grid;
  gap: 0.75rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.lcp__boleto {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) minmax(0, 9rem) auto;
  align-items: center;
  gap: 0.5rem;
  padding: 0.6rem;
  border-radius: 0.85rem;
  background: var(--superficie-2);
}

.lcp__boleto-numero {
  width: 1.5rem;
  color: var(--tinta-2);
  font-weight: 700;
  text-align: center;
}

.lcp__boleto-codigo {
  grid-column: 2 / -1;
}

.lcp__boleto-tipo {
  grid-column: 2 / -1;
  margin-top: -0.3rem;
}

.lcp__boleto-valor :deep(input),
.lcp__boleto-data :deep(input) {
  width: 100%;
  min-width: 0;
}

.lcp__boletos-pe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.lcp__soma {
  color: var(--tinta-2);
  font-size: 0.9rem;
  font-weight: 600;
}

.lcp__soma--diferente {
  color: var(--atencao-tinta);
}

.lcp__erro {
  display: grid;
  gap: 0.35rem;
}

.lcp__resumo {
  display: grid;
  gap: 0.25rem;
}

.lcp__resumo-titulo {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 700;
}

.lcp__total {
  font-size: 1.5rem;
}

.lcp__previa {
  display: grid;
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.lcp__parcela {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.75rem;
  padding: 0.55rem 0.75rem;
  border-radius: 0.75rem;
  background: var(--superficie-2);
}

.lcp__parcela-numero {
  display: grid;
  width: 1.75rem;
  height: 1.75rem;
  place-items: center;
  border-radius: 50%;
  background: var(--superficie);
  color: var(--tinta-2);
  font-size: 0.85rem;
  font-weight: 700;
}

.lcp__parcela-texto {
  display: grid;
  gap: 0.1rem;
}
</style>
