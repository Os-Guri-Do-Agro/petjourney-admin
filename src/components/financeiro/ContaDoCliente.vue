<script setup lang="ts">
/**
 * A conta do cliente (PJ-R0S6GP): `/clinica/caixa/conta/:id`.
 *
 * - **O que está na conta:** os itens com o preço da tabela, o animal e o total. Com a conta ABERTA,
 *   a quantidade muda ali mesmo (o total recalcula na hora), "Editar" abre preço, desconto e animal,
 *   e "Tirar" pede confirmação. "Lançar itens" abre a busca na tabela de preços.
 * - **Resumo:** subtotal, descontos, total, recebido e o que falta.
 * - **Pagamentos:** os que já entraram (o estornado aparece riscado).
 *
 * Conta fechada ou cancelada é só leitura (a API recusa com `COMANDA_NAO_ABERTA`). Outra pessoa
 * mexendo na mesma conta (`FINANCEIRO_ALTERADO`) faz a tela reler a conta.
 */
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import Skeleton from 'primevue/skeleton'
import { useToast } from 'primevue/usetoast'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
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
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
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

async function carregar() {
  carregando.value = true
  erro.value = ''

  try {
    conta.value = await obterConta(props.id, parceiroQuery())
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.contaDoCliente.erro')).mensagem
  } finally {
    carregando.value = false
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

function tratarErro(err: unknown, generico: string) {
  const lido = lerErroDoFinanceiro(err, generico)
  /* Tirar item ou baixar quantidade também passa pelo teto do desconto: o toast diz o quanto. */
  const detail =
    lido.codigo === 'DESCONTO_ACIMA_DO_LIVRE' ? detalheDoTeto(lido.detalhes, t, intl()) : undefined
  toast.add({ severity: 'error', summary: lido.mensagem, detail, life: 8000 })
  if (lido.codigo === 'COMANDA_NAO_ABERTA' || lido.codigo === 'FINANCEIRO_ALTERADO') void carregar()
}

/* ----------------------------------------------------------------- quantidade na própria linha */

const quantidades = ref<Record<string, number | null>>({})
const salvandoItem = ref<string | null>(null)
const esperas = new Map<string, ReturnType<typeof setTimeout>>()
/** A última quantidade pedida de cada item: o mesmo valor não vai duas vezes (clique e saída do campo). */
const pedidas = new Map<string, number>()

watch(
  conta,
  (agora) => {
    quantidades.value = Object.fromEntries((agora?.itens ?? []).map((i) => [i.id, i.quantidade]))
    pedidas.clear()
  },
  { immediate: true },
)

/** Espera a pessoa parar de clicar no − / + antes de mandar. */
function mudarQuantidade(item: ItemDaConta, valor: number | null) {
  quantidades.value[item.id] = valor
  clearTimeout(esperas.get(item.id))
  if (!valor || valor <= 0 || valor === (pedidas.get(item.id) ?? item.quantidade)) return
  esperas.set(
    item.id,
    setTimeout(() => void salvarQuantidade(item, valor), 600),
  )
}

async function salvarQuantidade(item: ItemDaConta, quantidade: number) {
  salvandoItem.value = item.id
  pedidas.set(item.id, quantidade)
  try {
    const resumo = await editarItemDaConta(props.id, item.id, { quantidade }, parceiroQuery())
    /* A linha muda junto com o total; a releitura traz o resto (desconto, arredondamento). */
    atualizarItem(item.id, {
      quantidade,
      totalCentavos: Math.round(quantidade * item.precoUnitarioCentavos) - item.descontoCentavos,
    })
    aplicarResumo(resumo)
    await carregar()
  } catch (err) {
    pedidas.delete(item.id)
    quantidades.value[item.id] = item.quantidade
    tratarErro(err, t('financeiro.contaDoCliente.erroAoMudar'))
  } finally {
    salvandoItem.value = null
  }
}

onUnmounted(() => esperas.forEach((espera) => clearTimeout(espera)))

/* --------------------------------------------------------------------------------- tirar item */

const aTirar = ref<ItemDaConta | null>(null)
const confirmacaoAberta = ref(false)

function pedirParaTirar(item: ItemDaConta) {
  aTirar.value = item
  confirmacaoAberta.value = true
}

async function tirar() {
  const item = aTirar.value
  confirmacaoAberta.value = false
  if (!item) return

  salvandoItem.value = item.id
  try {
    const resumo = await tirarItemDaConta(props.id, item.id, parceiroQuery())
    if (conta.value) {
      conta.value = { ...conta.value, itens: conta.value.itens.filter((i) => i.id !== item.id) }
    }
    aplicarResumo(resumo)
    toast.add({ severity: 'success', summary: t('financeiro.contaDoCliente.tirado'), life: 3000 })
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
  emEdicao.value = item
  edicaoAberta.value = true
}

const receberAberta = ref(false)
/* Cobrar por Pix (PJ-PHFQ98): onde dá para receber, dá para gerar o QR do que falta. */
const pixAberto = ref(false)
/* O "Mandar recibo" do Pix confirmado (PJ-M7ZAML) abre depois que a gaveta do Pix fecha. */
let reciboDoPixAMandar: RecebimentoDaConta | null = null

function aoConfirmarPix() {
  toast.add({ severity: 'success', summary: t('financeiro.confirmarPix.confirmado'), life: 3000 })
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
  toast.add({ severity: 'success', summary: t('financeiro.estorno.feito'), life: 3000 })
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
  if (conta.value) {
    const id = conta.value.id
    void abrirRecibo(`conta-${id}`, () => baixarReciboDaConta(id, parceiroQuery()))
  }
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
  toast.add({ severity: 'success', summary: t('financeiro.cancelarConta.feito'), life: 3000 })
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

/** O que ainda se recebe na própria conta: o saldo fora do crediário. */
const aReceberNaConta = computed(() =>
  Math.max((conta.value?.saldoCentavos ?? 0) - noCrediario.value, 0),
)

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
    <template #acoes>
      <Button
        :as="RouterLink"
        to="/clinica/caixa"
        icon="ph ph-arrow-left"
        severity="secondary"
        outlined
        :label="t('financeiro.contaDoCliente.voltar')"
      />
      <Button
        v-if="conta && conta.itens.length"
        type="button"
        icon="ph ph-printer"
        severity="secondary"
        outlined
        :label="t('financeiro.recibo.botao')"
        :loading="abrindoRecibo === `conta-${conta.id}`"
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
        data-mandar-recibo-conta
        @click="mandarRecibo()"
      />
      <Button
        v-if="aberta && conta?.itens.length"
        type="button"
        icon="ph ph-percent"
        severity="secondary"
        outlined
        :label="t('financeiro.desconto.botao')"
        @click="descontoAberto = true"
      />
      <Button
        v-if="aberta"
        type="button"
        icon="ph ph-list-plus"
        :label="t('financeiro.contaDoCliente.lancar')"
        @click="lancarAberta = true"
      />
    </template>

    <div v-if="conta" class="ct">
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

            <InputNumber
              v-if="aberta"
              :model-value="quantidades[item.id] ?? item.quantidade"
              class="ct__quantidade"
              show-buttons
              button-layout="horizontal"
              :min="0.001"
              :step="1"
              :max-fraction-digits="3"
              :locale="intl()"
              increment-button-icon="ph ph-plus"
              decrement-button-icon="ph ph-minus"
              :input-props="{
                'aria-label': t('financeiro.contaDoCliente.quantidadeDe', { item: item.descricao }),
              }"
              :disabled="salvandoItem === item.id"
              @update:model-value="(valor: number | null) => mudarQuantidade(item, valor)"
            />
            <span v-else class="ct__vezes">× {{ quantidadeEscrita(item.quantidade) }}</span>

            <strong class="ui-num ct__total">{{ reais(item.totalCentavos) }}</strong>

            <span v-if="aberta" class="ct__acoes">
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-pencil-simple"
                :aria-label="t('financeiro.contaDoCliente.editarItem', { item: item.descricao })"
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
              <h2 id="ct-resumo" class="ui-cartao__titulo">
                {{ t('financeiro.contaDoCliente.resumoTitulo') }}
              </h2>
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

          <dl class="ct__valores">
            <div>
              <dt>{{ t('financeiro.contaDoCliente.subtotal') }}</dt>
              <dd class="ui-num">{{ reais(conta.subtotalCentavos) }}</dd>
            </div>
            <div v-if="conta.descontoCentavos > 0">
              <dt>{{ t('financeiro.contaDoCliente.descontos') }}</dt>
              <dd class="ui-num">- {{ reais(conta.descontoCentavos) }}</dd>
            </div>
            <div class="ct__valores--total">
              <dt>{{ t('financeiro.contaDoCliente.total') }}</dt>
              <dd class="ui-num">{{ reais(conta.totalCentavos) }}</dd>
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
                'ct__valores--quitada': conta.totalCentavos > 0 && conta.saldoCentavos <= 0,
                'ct__valores--vazia': conta.totalCentavos <= 0,
              }"
            >
              <dt>{{ t('financeiro.contaDoCliente.falta') }}</dt>
              <dd class="ui-num">{{ reais(Math.max(conta.saldoCentavos, 0)) }}</dd>
            </div>
          </dl>
          <p v-if="noCrediario > 0" class="ct__no-crediario">
            <i class="ph ph-calendar-dots" aria-hidden="true" />
            <span>{{
              t('financeiro.contaDoCliente.noCrediario', { valor: reais(noCrediario) })
            }}</span>
          </p>

          <Button
            v-if="podeReceber"
            type="button"
            class="ct__receber"
            icon="ph ph-hand-coins"
            :label="t('financeiro.receber.botao', { valor: reais(aReceberNaConta) })"
            @click="receberAberta = true"
          />
          <Button
            v-if="podeReceber"
            type="button"
            class="ct__fechar"
            icon="ph ph-pix-logo"
            severity="secondary"
            outlined
            :label="t('financeiro.cobrarPix.botao')"
            data-cobrar-pix
            @click="pixAberto = true"
          />
          <Button
            v-if="aberta"
            type="button"
            class="ct__fechar"
            icon="ph ph-lock-simple"
            :severity="podeReceber ? 'secondary' : undefined"
            :outlined="podeReceber"
            :label="t('financeiro.fechar.botao')"
            @click="fecharAberta = true"
          />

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

          <Button
            v-if="podeCancelar"
            type="button"
            size="small"
            severity="danger"
            outlined
            class="ct__cancelar"
            icon="ph ph-prohibit"
            :label="t('financeiro.cancelarConta.botao')"
            data-cancelar-conta
            @click="cancelarAberta = true"
          />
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
  </UiPagina>
</template>

<style scoped>
.ct {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 1.25rem;
}

.ct__itens {
  flex: 2 1 34rem;
  min-width: 0;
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

.ct__vezes {
  color: var(--tinta-2);
  white-space: nowrap;
}

.ct__total {
  min-width: 6.5rem;
  text-align: end;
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

.ct__receber,
.ct__fechar {
  width: 100%;
  margin-top: 0.85rem;
}

.ct__receber + .ct__fechar {
  margin-top: 0.5rem;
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

.ct__cancelar {
  justify-self: start;
  margin-top: 0.25rem;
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
