<script setup lang="ts">
/**
 * A conta do cliente (PJ-R0S6GP): `/clinica/caixa/conta/:id`.
 *
 * - **O que está na conta:** os itens com o preço da tabela, o animal e o total. Com a conta ABERTA,
 *   a quantidade muda ali mesmo sem esperar a API (`useQuantidadesDaConta`: cada clique muda na
 *   hora, a gravação sai sozinha depois da pausa e o total acompanha), "Editar" abre preço,
 *   desconto e animal, e "Tirar" pede confirmação. "Lançar itens" abre a busca na tabela de preços.
 * - **Resumo:** subtotal, descontos, total, recebido e o que falta; embaixo, os botões que
 *   encerram a conta no mesmo tamanho (receber, Pix, fechar e cancelar).
 * - **Pagamentos:** os que já entraram (o estornado aparece riscado).
 *
 * Conta fechada ou cancelada é só leitura (a API recusa com `COMANDA_NAO_ABERTA`). Outra pessoa
 * mexendo na mesma conta (`FINANCEIRO_ALTERADO`) faz a tela reler a conta.
 */
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import Skeleton from 'primevue/skeleton'
import { useToast } from 'primevue/usetoast'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import ConfirmActionDialog from '@/components/common/ConfirmActionDialog.vue'
import CancelarContaGaveta from '@/components/financeiro/CancelarContaGaveta.vue'
import CobrarPixGaveta from '@/components/financeiro/CobrarPixGaveta.vue'
import DescontoGaveta from '@/components/financeiro/DescontoGaveta.vue'
import EstornoGaveta from '@/components/financeiro/EstornoGaveta.vue'
import MandarReciboGaveta from '@/components/financeiro/MandarReciboGaveta.vue'
import { useAbrirRecibo } from '@/components/financeiro/useAbrirRecibo'
import FecharContaGaveta from '@/components/financeiro/FecharContaGaveta.vue'
import ItemDaContaGaveta from '@/components/financeiro/ItemDaContaGaveta.vue'
import LancarItensGaveta from '@/components/financeiro/LancarItensGaveta.vue'
import NotaFiscalDaConta from '@/components/financeiro/NotaFiscalDaConta.vue'
import ReceberGaveta from '@/components/financeiro/ReceberGaveta.vue'
import {
  detalheDoTeto,
  lerErroDoFinanceiro,
  nomeDoClienteDaConta,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import {
  minimoDaQuantidade,
  totalEstimadoDaLinha,
  useQuantidadesDaConta,
  valoresEstimados,
} from '@/components/financeiro/useQuantidadesDaConta'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import AvisoDeCobrancaEmDobro from '@/components/orcamento/AvisoDeCobrancaEmDobro.vue'
import UiPagina from '@/components/ui/UiPagina.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  baixarReciboDaConta,
  baixarReciboDoPagamento,
  editarItemDaConta,
  obterConta,
  tirarItemDaConta,
  type ContaDoCliente,
  type ItemDaConta,
  type RecebimentoDaConta,
  type RecebimentoRegistrado,
  type ResumoDaConta,
  type TipoDeItem,
} from '@/service/parceiro/financeiro-service'

const props = defineProps<{ id: string }>()

const { t } = useI18n()
const toast = useToast()
const { store, parceiroQuery } = useParceiroPortal()
const { reais, intl } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const conta = ref<ContaDoCliente | null>(null)
const carregando = ref(true)
const erro = ref('')

/*
 * Cada leitura tem o seu número e cada mudança feita daqui (quantidade, tirar item) conta: a
 * resposta de uma leitura que começou antes de uma mudança não passa por cima do que a tela já
 * mostra (a conta da API de antes do clique trazia a quantidade velha de volta).
 */
let leitura = 0
let mudancas = 0

async function carregar() {
  const minha = ++leitura
  const marca = mudancas
  carregando.value = true
  erro.value = ''

  try {
    const lida = await obterConta(props.id, parceiroQuery())
    if (minha === leitura && (marca === mudancas || !conta.value)) conta.value = lida
  } catch (err) {
    if (minha === leitura)
      erro.value = lerErroDoFinanceiro(err, t('financeiro.contaDoCliente.erro')).mensagem
  } finally {
    if (minha === leitura) carregando.value = false
  }
}

onMounted(() => void carregar())
watch(
  () => props.id,
  () => void carregar(),
)

const aberta = computed(() => conta.value?.status === 'ABERTA')
/** A nota fiscal (PJ-45LH65): só na conta fechada e para quem emite (dono, financeiro, gestão). */
const mostrarNota = computed(
  () => conta.value?.status === 'FECHADA' && store.temPermissao('fiscal.emitir'),
)

const animais = computed(
  () => (conta.value?.pacientes ?? []) as unknown as { id: string; nome: string }[],
)

const titulo = computed(() =>
  conta.value ? t('financeiro.contaDoCliente.titulo', { numero: conta.value.numero }) : '',
)

const resumo = computed(() => {
  const c = conta.value
  if (!c) return ''
  return [
    nomeDoClienteDaConta(c, t),
    animais.value.map((a) => a.nome).join(', '),
    t(`financeiro.contasDoCliente.status.${c.status}`),
  ]
    .filter(Boolean)
    .join(' · ')
})

const ICONE_DO_TIPO: Record<TipoDeItem, string> = {
  SERVICO: 'ph ph-stethoscope',
  PROCEDIMENTO: 'ph ph-bandaids',
  VACINA: 'ph ph-syringe',
  PRODUTO: 'ph ph-package',
  DIARIA_HOTEL: 'ph ph-bed',
  OUTRO: 'ph ph-tag',
}

function metaDoItem(item: ItemDaConta) {
  return [
    item.pacienteNome,
    t('financeiro.contaDoCliente.cada', { valor: reais(item.precoUnitarioCentavos) }),
    item.descontoCentavos > 0
      ? t('financeiro.contaDoCliente.comDesconto', { valor: reais(item.descontoCentavos) })
      : '',
    item.profissionalNome,
  ]
    .filter(Boolean)
    .join(' · ')
}

function quantidadeEscrita(quantidade: number) {
  return new Intl.NumberFormat(intl(), { maximumFractionDigits: 3 }).format(quantidade)
}

function atualizarItem(id: string, mudanca: Partial<ItemDaConta>) {
  if (!conta.value) return
  conta.value = {
    ...conta.value,
    itens: conta.value.itens.map((i) => (i.id === id ? { ...i, ...mudanca } : i)),
  }
}

/** O resumo que as rotas de item devolvem atualiza os totais na hora, antes de reler a conta. */
function aplicarResumo(novo: ResumoDaConta) {
  if (!conta.value) return
  conta.value = { ...conta.value, ...novo }
}

function tratarErro(err: unknown, generico: string, detalhe?: string) {
  const lido = lerErroDoFinanceiro(err, generico)
  /* Tirar item ou baixar quantidade também passa pelo teto do desconto: o toast diz o quanto. */
  const detail =
    lido.codigo === 'DESCONTO_ACIMA_DO_LIVRE' ? detalheDoTeto(lido.detalhes, t, intl()) : detalhe
  toast.add({
    severity: 'error',
    summary: lido.mensagem,
    detail,
    life: 8000,
  })
  if (lido.codigo === 'COMANDA_NAO_ABERTA' || lido.codigo === 'FINANCEIRO_ALTERADO') void carregar()
}

/* ----------------------------------------------------------------- quantidade na própria linha */

/** O item que está saindo da conta ("Tirar"): a linha dele esmaece e não aceita outro clique. */
const salvandoItem = ref<string | null>(null)

/*
 * A quantidade muda na tela a cada clique e grava sozinha depois da pausa (teste do hotel, 16:
 * "tenho que esperar a requisição para poder fazer novamente"). O total da linha e os valores
 * acompanham na hora, estimados, e a resposta da API confirma; tudo gravado, a conta é relida sem
 * pressa para trazer o resto (desconto, arredondamento).
 */
const quantidades = useQuantidadesDaConta({
  linhas: () => conta.value?.itens ?? [],
  async gravar(itemId, quantidade) {
    mudancas += 1
    const resumo = await editarItemDaConta(props.id, itemId, { quantidade }, parceiroQuery())
    const item = conta.value?.itens.find((i) => i.id === itemId)
    if (item) {
      atualizarItem(itemId, {
        quantidade,
        totalCentavos: totalEstimadoDaLinha(item, quantidade),
      })
    }
    aplicarResumo(resumo)
  },
  falhou(itemId, err) {
    /* A linha já voltou ao gravado: o aviso diz o motivo (da API) e para quanto ela voltou. */
    const item = conta.value?.itens.find((i) => i.id === itemId)
    tratarErro(
      err,
      t('financeiro.contaDoCliente.erroAoMudar'),
      item
        ? t('financeiro.contaDoCliente.quantidadeVoltou', {
            item: item.descricao,
            quantidade: quantidadeEscrita(item.quantidade),
          })
        : undefined,
    )
  },
  sossegou: () => void carregar(),
})

/** Os valores com as quantidades da tela (estimados até a API confirmar). */
const valores = computed(() =>
  conta.value
    ? valoresEstimados(conta.value, quantidades.naTela.value)
    : { subtotalCentavos: 0, totalCentavos: 0, saldoCentavos: 0, estimado: false },
)

/*
 * Fechar, receber, dar desconto, lançar, cancelar, tirar ou abrir o recibo com uma quantidade
 * ainda por gravar: grava primeiro (o botão fica carregando) e só então segue. Nada sai da tela
 * com a quantidade velha.
 */
const aguardando = ref<string | null>(null)

async function depoisDeGravar(qual: string, seguir: () => void) {
  if (aguardando.value) return
  if (!quantidades.pendente.value) {
    seguir()
    return
  }
  aguardando.value = qual
  try {
    if (await quantidades.gravarAgora()) seguir()
  } finally {
    aguardando.value = null
  }
}

/* --------------------------------------------------------------------------------- tirar item */

const aTirar = ref<ItemDaConta | null>(null)
const confirmacaoAberta = ref(false)

/** O item como está na conta agora (depois de gravar a quantidade, a linha é outra). */
const atual = (item: ItemDaConta) => conta.value?.itens.find((i) => i.id === item.id) ?? item

function pedirParaTirar(item: ItemDaConta) {
  void depoisDeGravar(`tirar-${item.id}`, () => {
    aTirar.value = atual(item)
    confirmacaoAberta.value = true
  })
}

async function tirar() {
  const item = aTirar.value
  confirmacaoAberta.value = false
  if (!item) return

  salvandoItem.value = item.id
  mudancas += 1
  try {
    const resumo = await tirarItemDaConta(props.id, item.id, parceiroQuery())
    if (conta.value) {
      conta.value = { ...conta.value, itens: conta.value.itens.filter((i) => i.id !== item.id) }
    }
    aplicarResumo(resumo)
    toast.add({
      severity: 'success',
      summary: t('financeiro.contaDoCliente.tirado'),
      life: 3000,
    })
    await carregar()
  } catch (err) {
    tratarErro(err, t('financeiro.contaDoCliente.erroAoTirar'))
  } finally {
    salvandoItem.value = null
  }
}

/* ---------------------------------------------------------------------------------- gavetas */

const lancarAberta = ref(false)
const edicaoAberta = ref(false)
const emEdicao = ref<ItemDaConta | null>(null)

function editar(item: ItemDaConta) {
  void depoisDeGravar(`editar-${item.id}`, () => {
    emEdicao.value = atual(item)
    edicaoAberta.value = true
  })
}

const receberAberta = ref(false)
/* Cobrar por Pix (PJ-PHFQ98): onde dá para receber, dá para gerar o QR do que falta. */
const pixAberto = ref(false)
/* O "Mandar recibo" do Pix confirmado (PJ-M7ZAML) abre depois que a gaveta do Pix fecha. */
let reciboDoPixAMandar: RecebimentoDaConta | null = null

function aoConfirmarPix() {
  toast.add({
    severity: 'success',
    summary: t('financeiro.confirmarPix.confirmado'),
    life: 3000,
  })
  void carregar()
}

function mandarReciboDoPix(pagamento: { id: string; forma: 'PIX'; valorCentavos: number }) {
  reciboDoPixAMandar = pagamento as RecebimentoDaConta
}

function aoFecharPix() {
  if (!reciboDoPixAMandar) return
  mandarRecibo(reciboDoPixAMandar)
  reciboDoPixAMandar = null
}
const fecharAberta = ref(false)
const descontoAberto = ref(false)

/*
 * Estornar (PJ-MGEYFI): só quem gere o financeiro, em pagamento que ainda não foi estornado e que
 * não é ele mesmo um estorno. O estornado fica na lista, riscado; a linha do estorno vem negativa.
 */
const podeEstornar = computed(() => store.temPermissao('financeiro.gerir'))
const estornoAberto = ref(false)
const aEstornar = ref<RecebimentoDaConta | null>(null)

function estornavel(r: RecebimentoDaConta) {
  return podeEstornar.value && !r.estornado && !r.estornoDeId && r.valorCentavos > 0
}

function estornar(r: RecebimentoDaConta) {
  aEstornar.value = r
  estornoAberto.value = true
}

function aoEstornar() {
  toast.add({
    severity: 'success',
    summary: t('financeiro.estorno.feito'),
    life: 3000,
  })
  void carregar()
}

/*
 * Cancelar a conta (PJ-U19V0Y): a aberta, quem opera o caixa; a fechada, só quem gere o
 * financeiro. A cancelada não tem mais o botão. Pago e nota viva a API recusa com a frase.
 */
const podeCancelar = computed(
  () => aberta.value || (conta.value?.status === 'FECHADA' && podeEstornar.value),
)
const cancelarAberta = ref(false)

/*
 * O recibo (PJ-SZUKG4): o da conta inteira no cabeçalho e o de cada pagamento na linha dele (o
 * estorno não tem o próprio: o recibo do pagamento original já sai marcado como estornado).
 */
const { abrindo: abrindoRecibo, abrirRecibo } = useAbrirRecibo()

function reciboDaConta() {
  void depoisDeGravar('recibo', () => {
    if (conta.value) {
      const id = conta.value.id
      void abrirRecibo(`conta-${id}`, () => baixarReciboDaConta(id, parceiroQuery()))
    }
  })
}

function reciboDoPagamento(r: RecebimentoDaConta) {
  void abrirRecibo(r.id, () => baixarReciboDoPagamento(r.id, parceiroQuery()))
}

/* Mandar o recibo ao cliente (PJ-BOQJ7I): o link seguro, da conta ou de um pagamento. */
const mandarAberta = ref(false)
const pagamentoAMandar = ref<RecebimentoDaConta | null>(null)

function mandarRecibo(r: RecebimentoDaConta | null = null) {
  pagamentoAMandar.value = r
  mandarAberta.value = true
}

/** A resposta já diz que cancelou: a tela muda na hora; a releitura traz o motivo e a data. */
function aoCancelar(resumo: ResumoDaConta) {
  toast.add({
    severity: 'success',
    summary: t('financeiro.cancelarConta.feito'),
    life: 3000,
  })
  aplicarResumo(resumo)
  void carregar()
}

function tituloDoPagamento(r: RecebimentoDaConta) {
  return r.estornoDeId
    ? t('financeiro.estorno.linha', { forma: rotulos.forma(r.forma) })
    : rotulos.forma(r.forma)
}

function aoFechar() {
  void carregar()
}

/** O que falta e já está em parcelas do crediário: essas se baixam no "A receber", não aqui. */
const noCrediario = computed(() =>
  (conta.value?.parcelas ?? [])
    .filter((p) => p.tipo === 'CREDIARIO' && p.status === 'ABERTA')
    .reduce((soma, p) => soma + p.restanteCentavos, 0),
)

/** O que ainda se recebe na própria conta: o saldo fora do crediário (com a quantidade da tela). */
const aReceberNaConta = computed(() => Math.max(valores.value.saldoCentavos - noCrediario.value, 0))

/** Pode receber enquanto falta dinheiro fora do crediário e a conta não foi cancelada. */
const podeReceber = computed(
  () => Boolean(conta.value) && conta.value!.status !== 'CANCELADA' && aReceberNaConta.value > 0,
)

/** O pagamento entra na lista na hora; a releitura (ao fechar a gaveta) traz o resto. */
function aoReceber(registro: RecebimentoRegistrado) {
  if (registro.comanda) aplicarResumo(registro.comanda)
  if (conta.value && !conta.value.recebimentos.some((r) => r.id === registro.recebimento.id)) {
    conta.value = {
      ...conta.value,
      recebimentos: [...conta.value.recebimentos, registro.recebimento],
    }
  }
}

function aoMudar(novo: ResumoDaConta) {
  aplicarResumo(novo)
  void carregar()
}
</script>

<template>
  <UiPagina
    class="tela-conta"
    :titulo="titulo || t('financeiro.contaDoCliente.carregando')"
    :resumo="resumo"
    icone="ph ph-receipt"
    sem-abas
    :carregando="carregando && !conta"
    :erro="erro && !conta ? erro : ''"
    @tentar-de-novo="carregar"
  >
    <!--
      O voltar mora no lugar dos voltar (20/12/2026): entre as ações, ele ficava ao lado do que a folha
      passou a pôr sozinha em toda tela de detalhe, e a conta tinha dois.
    -->
    <template #voltar>
      <RouterLink to="/clinica/caixa">
        <i class="ph ph-arrow-left" aria-hidden="true" />
        {{ t('financeiro.contaDoCliente.voltar') }}
      </RouterLink>
    </template>

    <template #acoes>
      <Button
        v-if="conta && conta.itens.length"
        type="button"
        icon="ph ph-printer"
        severity="secondary"
        outlined
        :label="t('financeiro.recibo.botao')"
        :loading="aguardando === 'recibo' || abrindoRecibo === `conta-${conta.id}`"
        data-recibo-conta
        @click="reciboDaConta"
      />
      <Button
        v-if="conta && conta.itens.length"
        type="button"
        icon="ph ph-share-network"
        severity="secondary"
        outlined
        :label="t('financeiro.mandarRecibo.botao')"
        :loading="aguardando === 'mandar'"
        data-mandar-recibo-conta
        @click="depoisDeGravar('mandar', () => mandarRecibo())"
      />
      <Button
        v-if="aberta && conta?.itens.length"
        type="button"
        icon="ph ph-percent"
        severity="secondary"
        outlined
        :label="t('financeiro.desconto.botao')"
        :loading="aguardando === 'desconto'"
        @click="depoisDeGravar('desconto', () => (descontoAberto = true))"
      />
      <Button
        v-if="aberta"
        type="button"
        icon="ph ph-list-plus"
        :label="t('financeiro.contaDoCliente.lancar')"
        :loading="aguardando === 'lancar'"
        @click="depoisDeGravar('lancar', () => (lancarAberta = true))"
      />
    </template>

    <div v-if="conta" class="ct">
      <!--
        A possível cobrança em dobro (PJ-6S5B1U): esta conta e a de um orçamento aprovado com o mesmo
        item. Some na leitura seguinte a quem tirar o item repetido.
      -->
      <AvisoDeCobrancaEmDobro
        class="ct__aviso"
        :origem="conta.origem"
        :origem-id="conta.origemId"
        :releitura="`${conta.itens.length}:${conta.totalCentavos}`"
      />

      <!-- O que está na conta -->
      <section class="ui-folha ui-cartao ct__itens" aria-labelledby="ct-itens">
        <header class="ui-cartao__cabeca">
          <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-list-bullets" /></span>
          <span class="ui-cartao__titulos">
            <h2 id="ct-itens" class="ui-cartao__titulo">
              {{ t('financeiro.contaDoCliente.itens') }}
            </h2>
            <p class="ui-cartao__descricao">
              {{
                aberta
                  ? t('financeiro.contaDoCliente.itensDescricao')
                  : t('financeiro.contaDoCliente.soLeitura')
              }}
            </p>
          </span>
        </header>

        <UiVazioIlustrado
          v-if="!conta.itens.length"
          aninhado
          icone="ph ph-list-plus"
          :titulo="t('financeiro.contaDoCliente.semItens.titulo')"
          :texto="aberta ? t('financeiro.contaDoCliente.semItens.texto') : ''"
        >
          <template v-if="aberta" #acao>
            <Button
              type="button"
              icon="ph ph-list-plus"
              :label="t('financeiro.contaDoCliente.lancar')"
              @click="lancarAberta = true"
            />
          </template>
        </UiVazioIlustrado>

        <ul v-else class="ui-lista">
          <li
            v-for="item in conta.itens"
            :key="item.id"
            class="ui-linha ct__item"
            :class="{ 'ct__item--salvando': salvandoItem === item.id }"
          >
            <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
              <i :class="ICONE_DO_TIPO[item.tipo]" />
            </span>
            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo">{{ item.descricao }}</strong>
              <span class="ui-linha__meta">{{ metaDoItem(item) }}</span>
            </span>

            <!--
              O − / + nunca trava: cada clique muda na hora e a gravação sai sozinha depois da
              pausa. O campo só nasce de novo quando ficou vazio (volta ao número de antes).
              Nenhuma propriedade dele muda enquanto se digita (objeto novo a cada desenho, como
              o antigo `input-props`, apagava o que estava sendo digitado): o rótulo vai em texto.
            -->
            <InputNumber
              v-if="aberta"
              :key="`${item.id}:${quantidades.versaoDoCampo.value[item.id] ?? 0}`"
              :model-value="quantidades.quantidade(item)"
              class="ct__quantidade"
              :class="{
                'ct__quantidade--no-minimo':
                  quantidades.quantidade(item) <= minimoDaQuantidade(quantidades.quantidade(item)),
              }"
              show-buttons
              button-layout="horizontal"
              :min="minimoDaQuantidade(quantidades.quantidade(item))"
              :step="1"
              :max-fraction-digits="3"
              :locale="intl()"
              increment-button-icon="ph ph-plus"
              decrement-button-icon="ph ph-minus"
              :aria-label="t('financeiro.contaDoCliente.quantidadeDe', { item: item.descricao })"
              :disabled="salvandoItem === item.id"
              data-quantidade
              @update:model-value="(valor: number | null) => quantidades.mudar(item, valor)"
              @input="
                (evento: { value: unknown }) =>
                  quantidades.digitar(item, typeof evento.value === 'number' ? evento.value : null)
              "
            />
            <span v-else class="ct__vezes">× {{ quantidadeEscrita(item.quantidade) }}</span>

            <!-- O total acompanha o clique (estimado) e a resposta confirma; gravando, o sinal. -->
            <span
              class="ct__total"
              :class="{ 'ct__total--estimado': item.id in quantidades.naTela.value }"
              data-total-da-linha
            >
              <i
                v-if="quantidades.gravando(item.id)"
                class="ph ph-circle-notch ct__gravando"
                role="status"
                :aria-label="t('financeiro.contaDoCliente.gravandoQuantidade')"
              />
              <strong class="ui-num">{{ reais(quantidades.totalDaLinha(item)) }}</strong>
            </span>

            <span v-if="aberta" class="ct__acoes">
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-pencil-simple"
                :aria-label="t('financeiro.contaDoCliente.editarItem', { item: item.descricao })"
                :loading="aguardando === `editar-${item.id}`"
                :disabled="salvandoItem === item.id"
                @click="editar(item)"
              />
              <Button
                type="button"
                size="small"
                severity="danger"
                outlined
                icon="ph ph-trash"
                :aria-label="t('financeiro.contaDoCliente.tirarItem', { item: item.descricao })"
                :loading="aguardando === `tirar-${item.id}`"
                :disabled="salvandoItem === item.id"
                @click="pedirParaTirar(item)"
              />
            </span>
          </li>
        </ul>
      </section>

      <aside class="ct__lado">
        <!-- Resumo dos valores -->
        <section class="ui-folha ui-cartao" aria-labelledby="ct-resumo">
          <header class="ui-cartao__cabeca">
            <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-calculator" /></span>
            <span class="ui-cartao__titulos">
              <span class="ct__titulo-dos-valores">
                <h2 id="ct-resumo" class="ui-cartao__titulo">
                  {{ t('financeiro.contaDoCliente.resumoTitulo') }}
                </h2>
                <!--
                  Quantidade mudada e ainda não confirmada: os valores são a conta de cabeça. O
                  selo vai ao lado do título (curto) para não quebrar a linha de baixo.
                -->
                <span
                  v-if="quantidades.pendente.value"
                  class="ui-selo ui-selo--contorno ct__atualizando"
                  role="status"
                  data-valores-atualizando
                >
                  <i class="ph ph-circle-notch ct__gravando" aria-hidden="true" />
                  {{ t('financeiro.contaDoCliente.atualizandoValores') }}
                </span>
              </span>
              <p class="ui-cartao__descricao">
                {{
                  conta.status === 'CANCELADA' && conta.canceladaEm
                    ? t('financeiro.cancelarConta.canceladaEm', {
                        quando: rotulos.diaEHora(conta.canceladaEm),
                      })
                    : t('financeiro.contasDoCliente.abertaEm', {
                        quando: rotulos.diaEHora(conta.abertaEm),
                      })
                }}
              </p>
            </span>
          </header>

          <dl class="ct__valores" :class="{ 'ct__valores--estimados': valores.estimado }">
            <div>
              <dt>{{ t('financeiro.contaDoCliente.subtotal') }}</dt>
              <dd class="ui-num" data-subtotal>{{ reais(valores.subtotalCentavos) }}</dd>
            </div>
            <div v-if="conta.descontoCentavos > 0">
              <dt>{{ t('financeiro.contaDoCliente.descontos') }}</dt>
              <dd class="ui-num">- {{ reais(conta.descontoCentavos) }}</dd>
            </div>
            <div class="ct__valores--total">
              <dt>{{ t('financeiro.contaDoCliente.total') }}</dt>
              <dd class="ui-num" data-total>{{ reais(valores.totalCentavos) }}</dd>
            </div>
            <div>
              <dt>{{ t('financeiro.contaDoCliente.recebido') }}</dt>
              <dd class="ui-num">{{ reais(conta.recebidoCentavos) }}</dd>
            </div>
            <!-- A cancelada não deve nada: o "falta receber" sai. -->
            <div
              v-if="conta.status !== 'CANCELADA'"
              class="ct__valores--falta"
              :class="{
                'ct__valores--quitada': valores.totalCentavos > 0 && valores.saldoCentavos <= 0,
                'ct__valores--vazia': valores.totalCentavos <= 0,
              }"
            >
              <dt>{{ t('financeiro.contaDoCliente.falta') }}</dt>
              <dd class="ui-num" data-falta>{{ reais(Math.max(valores.saldoCentavos, 0)) }}</dd>
            </div>
          </dl>
          <p v-if="noCrediario > 0" class="ct__no-crediario">
            <i class="ph ph-calendar-dots" aria-hidden="true" />
            <span>{{
              t('financeiro.contaDoCliente.noCrediario', { valor: reais(noCrediario) })
            }}</span>
          </p>

          <!--
            O que encerra a conta, do mais comum ao mais raro, todos no mesmo tamanho: receber,
            cobrar por Pix, fechar e, por último, cancelar (contornado em vermelho, como o
            "Cancelar" da conta a pagar e da nota fiscal; a gaveta dele pede a confirmação). Antes
            o cancelar era uma pílula pequena solta no pé do cartão (teste do hotel, 16:
            "totalmente fora do padrão da tela").
          -->
          <div
            v-if="podeReceber || aberta || podeCancelar"
            class="ct__encerrar"
            data-acoes-da-conta
          >
            <Button
              v-if="podeReceber"
              type="button"
              icon="ph ph-hand-coins"
              :label="t('financeiro.receber.botao', { valor: reais(aReceberNaConta) })"
              :loading="aguardando === 'receber'"
              @click="depoisDeGravar('receber', () => (receberAberta = true))"
            />
            <Button
              v-if="podeReceber"
              type="button"
              icon="ph ph-pix-logo"
              severity="secondary"
              outlined
              :label="t('financeiro.cobrarPix.botao')"
              :loading="aguardando === 'pix'"
              data-cobrar-pix
              @click="depoisDeGravar('pix', () => (pixAberto = true))"
            />
            <Button
              v-if="aberta"
              type="button"
              icon="ph ph-lock-simple"
              :severity="podeReceber ? 'secondary' : undefined"
              :outlined="podeReceber"
              :label="t('financeiro.fechar.botao')"
              :loading="aguardando === 'fechar'"
              @click="depoisDeGravar('fechar', () => (fecharAberta = true))"
            />
            <Button
              v-if="podeCancelar"
              type="button"
              severity="danger"
              outlined
              class="ct__cancelar"
              icon="ph ph-prohibit"
              :label="t('financeiro.cancelarConta.botao')"
              :loading="aguardando === 'cancelar'"
              data-cancelar-conta
              @click="depoisDeGravar('cancelar', () => (cancelarAberta = true))"
            />
          </div>

          <p v-if="conta.descontoMotivo" class="ct__observacao">
            <i class="ph ph-percent" aria-hidden="true" />
            <span>{{
              t('financeiro.desconto.motivoNaConta', { motivo: conta.descontoMotivo })
            }}</span>
          </p>
          <p v-if="conta.observacao" class="ct__observacao">
            <i class="ph ph-note" aria-hidden="true" />
            <span>{{ conta.observacao }}</span>
          </p>
          <p v-if="conta.status === 'CANCELADA' && conta.motivoCancelamento" class="ct__observacao">
            <i class="ph ph-prohibit" aria-hidden="true" />
            <span>{{ conta.motivoCancelamento }}</span>
          </p>
        </section>

        <!-- A nota fiscal da conta fechada -->
        <NotaFiscalDaConta v-if="mostrarNota" :key="conta.id" :conta="conta" />

        <!-- Pagamentos -->
        <section
          v-if="conta.recebimentos.length"
          class="ui-folha ui-cartao"
          aria-labelledby="ct-pagos"
        >
          <header class="ui-cartao__cabeca">
            <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-hand-coins" /></span>
            <span class="ui-cartao__titulos">
              <h2 id="ct-pagos" class="ui-cartao__titulo">
                {{ t('financeiro.contaDoCliente.pagamentos') }}
              </h2>
            </span>
          </header>
          <ul class="ui-lista">
            <li
              v-for="r in conta.recebimentos"
              :key="r.id"
              class="ui-linha ct__pagamento"
              :class="{
                'ct__pagamento--estornado': r.estornado,
                'ct__pagamento--estorno': r.estornoDeId,
              }"
            >
              <span class="ui-linha__texto">
                <strong class="ui-linha__titulo ct__forma">
                  {{ tituloDoPagamento(r) }}
                  <span v-if="r.estornado" class="ui-selo ui-selo--contorno">{{
                    t('financeiro.estorno.estornado')
                  }}</span>
                </strong>
                <span class="ui-linha__meta">{{ rotulos.diaEHora(r.registradoEm) }}</span>
              </span>
              <strong class="ui-num">{{ reais(r.valorCentavos) }}</strong>
              <span v-if="!r.estornoDeId" class="ct__acoes-do-pagamento">
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-printer"
                  :label="t('financeiro.recibo.botao')"
                  :aria-label="
                    t('financeiro.recibo.doPagamento', {
                      forma: rotulos.forma(r.forma),
                      valor: reais(r.valorCentavos),
                    })
                  "
                  :loading="abrindoRecibo === r.id"
                  data-recibo-pagamento
                  @click="reciboDoPagamento(r)"
                />
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-share-network"
                  :label="t('financeiro.mandarRecibo.botaoCurto')"
                  :aria-label="
                    t('financeiro.mandarRecibo.doPagamento', {
                      forma: rotulos.forma(r.forma),
                      valor: reais(r.valorCentavos),
                    })
                  "
                  data-mandar-recibo-pagamento
                  @click="mandarRecibo(r)"
                />
                <Button
                  v-if="estornavel(r)"
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-arrow-counter-clockwise"
                  :label="t('financeiro.estorno.acao')"
                  :aria-label="
                    t('financeiro.estorno.acaoDe', {
                      forma: rotulos.forma(r.forma),
                      valor: reais(r.valorCentavos),
                    })
                  "
                  data-estornar
                  @click="estornar(r)"
                />
              </span>
            </li>
          </ul>
        </section>

        <!-- Crediário -->
        <section
          v-if="conta.parcelas.length"
          class="ui-folha ui-cartao"
          aria-labelledby="ct-crediario"
        >
          <header class="ui-cartao__cabeca">
            <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-calendar-dots" /></span>
            <span class="ui-cartao__titulos">
              <h2 id="ct-crediario" class="ui-cartao__titulo">
                {{ t('financeiro.fechar.crediario') }}
              </h2>
            </span>
          </header>
          <ul class="ui-lista">
            <li v-for="p in conta.parcelas" :key="p.id" class="ui-linha ct__pagamento">
              <span class="ui-linha__texto">
                <strong class="ui-linha__titulo">
                  {{ t('financeiro.fechar.parcelaDe', { n: p.numero, total: p.deTotal }) }}
                  <span v-if="p.status !== 'ABERTA'" class="ui-selo ui-selo--contorno">
                    {{ t(`financeiro.parcelas.status.${p.status}`) }}
                  </span>
                  <span v-else-if="p.diasDeAtraso > 0" class="ui-selo ui-selo--risco">
                    {{ t('financeiro.parcelas.atrasada', { n: p.diasDeAtraso }, p.diasDeAtraso) }}
                  </span>
                </strong>
                <span class="ui-linha__meta">
                  {{ t(`financeiro.parcelas.tipo.${p.tipo}`) }} ·
                  {{ t('financeiro.parcelas.vence', { dia: rotulos.dia(p.vencimento) }) }}
                </span>
              </span>
              <strong class="ui-num">{{ reais(p.valorCentavos) }}</strong>
            </li>
          </ul>
        </section>
      </aside>
    </div>

    <div v-else-if="carregando" class="ct">
      <section class="ui-folha ui-cartao ct__itens">
        <Skeleton width="60%" height="1.1rem" />
        <Skeleton width="100%" height="8rem" />
      </section>
    </div>

    <ConfirmActionDialog
      v-model:visible="confirmacaoAberta"
      :title="t('financeiro.contaDoCliente.tirarTitulo')"
      :message="aTirar ? t('financeiro.contaDoCliente.tirarTexto', { item: aTirar.descricao }) : ''"
      :confirm-label="t('financeiro.contaDoCliente.tirar')"
      :cancel-label="t('cadastro.cancelar')"
      @confirm="tirar"
    />

    <LancarItensGaveta
      v-if="conta"
      v-model:visible="lancarAberta"
      :conta="conta"
      @lancados="aoMudar"
      @mudou="carregar"
    />
    <ReceberGaveta
      v-if="conta"
      v-model:visible="receberAberta"
      :conta="conta"
      :a-receber="aReceberNaConta"
      @recebido="aoReceber"
      @mudou="carregar"
    />
    <CobrarPixGaveta
      v-if="conta"
      v-model:visible="pixAberto"
      :conta="conta"
      :a-receber="aReceberNaConta"
      @confirmada="aoConfirmarPix"
      @mandar-recibo="mandarReciboDoPix"
      @fechou="aoFecharPix"
      @mudou="carregar"
    />
    <MandarReciboGaveta
      v-if="conta"
      v-model:visible="mandarAberta"
      :conta="conta"
      :pagamento="pagamentoAMandar"
    />
    <CancelarContaGaveta
      v-if="conta && podeCancelar"
      v-model:visible="cancelarAberta"
      :conta="conta"
      @cancelada="aoCancelar"
    />
    <EstornoGaveta
      v-if="podeEstornar"
      v-model:visible="estornoAberto"
      :recebimento="aEstornar"
      @estornado="aoEstornar"
    />
    <DescontoGaveta
      v-if="conta"
      v-model:visible="descontoAberto"
      :conta="conta"
      @salvo="aoMudar"
      @mudou="carregar"
    />
    <FecharContaGaveta
      v-if="conta"
      v-model:visible="fecharAberta"
      :conta="conta"
      @fechada="aoFechar"
      @receber="receberAberta = true"
      @mudou="carregar"
    />
    <ItemDaContaGaveta
      v-if="conta && emEdicao"
      v-model:visible="edicaoAberta"
      :conta="conta"
      :item="emEdicao"
      @salvo="aoMudar"
      @mudou="carregar"
    />

    <!-- Os avisos da conta: ao lado da gaveta aberta, nunca por cima do X dela. -->
  </UiPagina>
</template>

<style scoped>
.ct {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 1.25rem;
}

.ct__aviso {
  flex: 1 1 100%;
}

.ct__itens {
  flex: 2 1 34rem;
  min-width: 0;
  container-type: inline-size;
}

.ct__lado {
  display: grid;
  flex: 1 1 18rem;
  gap: 1.25rem;
  min-width: 0;
}

.ct__item {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto auto;
  align-items: center;
  gap: 0.35rem 0.9rem;
}

.ct__item--salvando {
  opacity: 0.6;
}

.ct__quantidade :deep(input) {
  width: 3.5rem;
  text-align: center;
}

/* No 1, o − não desce mais (o passo para no 1): o botão fica apagado, sem sumir. */
.ct__quantidade--no-minimo :deep(.p-inputnumber-decrement-button) {
  opacity: 0.4;
  cursor: default;
}

.ct__vezes {
  color: var(--tinta-2);
  white-space: nowrap;
}

/*
 * A largura do total já guarda o lugar do sinal de "gravando" e de um total maior: o − / + não
 * anda debaixo do dedo enquanto se clica.
 */
.ct__total {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.4rem;
  min-width: 7.5rem;
  text-align: end;
}

/* No cartão estreito (1024), o nome do item precisa do espaço: guarda só o de um total comum. */
@container (max-width: 40rem) {
  .ct__total {
    min-width: 6.5rem;
  }
}

/* O total que a API ainda vai confirmar: a mesma tinta, um tom mais leve. */
.ct__total--estimado strong {
  color: var(--tinta-2);
}

/* O sinal discreto de "gravando": um traço girando, do tamanho do texto, sem travar nada. */
.ct__gravando {
  color: var(--tinta-2);
  font-size: 0.95rem;
  animation: ct-girar 900ms linear infinite;
}

@keyframes ct-girar {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .ct__gravando {
    animation: none;
  }
}

.ct__titulo-dos-valores {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.5rem;
}

.ct__atualizando {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  white-space: nowrap;
}

.ct__acoes {
  display: inline-flex;
  gap: 0.4rem;
}

.ct__valores {
  display: grid;
  gap: 0.35rem;
  margin: 0;
}

.ct__valores > div {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.35rem 0;
}

.ct__valores dt {
  color: var(--tinta-2);
}

.ct__valores dd {
  margin: 0;
}

/* Subtotal e total ainda por confirmar: um tom mais leve, como o total da linha. */
.ct__valores--estimados > div:not(.ct__valores--falta) dd {
  color: var(--tinta-2);
}

.ct__valores--total {
  border-top: 1px solid color-mix(in oklab, var(--tinta) 10%, transparent);
  font-weight: 650;
}

.ct__valores--falta {
  margin-top: 0.35rem;
  padding: 0.65rem 0.8rem !important;
  border-radius: 0.75rem;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
  font-size: 1.1rem;
  font-weight: 700;
}

.ct__valores--falta dt {
  color: inherit;
}

.ct__valores--quitada {
  background: var(--ok-fundo);
  color: var(--ok-tinta);
}

/* Conta ainda sem valor: nem "falta" nem "paga". */
.ct__valores--vazia {
  background: var(--superficie-2);
  color: var(--tinta-2);
}

.ct__no-crediario {
  display: flex;
  gap: 0.5rem;
  margin: 0.6rem 0 0;
  color: var(--tinta-2);
  font-size: 0.875rem;
}

/* Os botões que encerram a conta: a mesma largura e a mesma altura, um embaixo do outro. */
.ct__encerrar {
  display: grid;
  gap: 0.5rem;
  margin-top: 0.85rem;
}

.ct__encerrar :deep(.p-button) {
  width: 100%;
}

/* O cancelar fica um pouco afastado: é a saída rara, depois de tudo o que fecha a conta. */
.ct__encerrar .ct__cancelar {
  margin-top: 0.35rem;
}

.ct__observacao {
  display: flex;
  gap: 0.5rem;
  margin: 0.75rem 0 0;
  color: var(--tinta-2);
  font-size: 0.9rem;
}

.ct__pagamento {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.75rem;
}

/* "Recibo" e "Estornar" vão embaixo da data: os valores ficam alinhados à direita em toda linha. */
.ct__acoes-do-pagamento {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  grid-column: 1;
}

.ct__forma {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.ct__pagamento--estornado .ui-num {
  text-decoration: line-through;
  color: var(--tinta-3);
}

.ct__pagamento--estorno .ui-linha__titulo,
.ct__pagamento--estorno .ui-num {
  color: var(--tinta-2);
}

@media (max-width: 760px) {
  .ct__item {
    grid-template-columns: auto minmax(0, 1fr) auto;
  }
}
</style>
