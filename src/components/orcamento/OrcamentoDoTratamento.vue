<script setup lang="ts">
/**
 * Um orçamento do tratamento (PJ-4DSDCA; guia `orcamento-aprovado.md`), em
 * `/clinica/orcamentos/:orcamentoId`.
 *
 * Os itens por fase, com o tipo, a quantidade, o preço, a data sugerida e o que é necessário; o
 * total embaixo. O que cada situação deixa fazer segue a tabela do guia: o rascunho se edita, se
 * envia e se cancela; o enviado e o vencido se revisam (versão nova, com os itens copiados) e se
 * cancelam; o recusado se revisa; o aprovado se cancela. O PDF é o da versão enviada.
 *
 * O envio congela os preços. O item da tabela desativado antes do envio (409
 * `ORCAMENTO_ITEM_INDISPONIVEL`) marca a linha pela `ordem`; o texto que o PDF não imprime (422
 * `ORCAMENTO_TEXTO_NAO_IMPRIMIVEL`) abre a edição com o campo marcado. Item sem preço bloqueia o
 * envio na tela. Outra pessoa mexeu antes (situação ou resposta): a frase da API e a tela relê.
 *
 * Depois da resposta do responsável (PJ-6S5B1U): a decisão de cada item, as respostas por versão e
 * a conta do aprovado no caixa. Com `caixa.operar` ou `financeiro.ler`, a conta vem com número,
 * total e recebido; sem elas, só "Conta aberta no caixa". A clínica que ainda não usa o financeiro
 * ganha "Abrir conta" (`caixa.operar`, POST da integração com `refazer`). A conta que pode cobrar
 * o mesmo item de outra conta do paciente mostra o aviso de cobrança em dobro.
 *
 * Tudo pede `orcamento.emitir` (o veterinário, o gestor e o dono).
 */
import Button from 'primevue/button'
import Menu from 'primevue/menu'
import type { MenuItem } from 'primevue/menuitem'
import Select from 'primevue/select'
import { useToast } from 'primevue/usetoast'
import { computed, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import UiPagina from '@/components/ui/UiPagina.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { acertarContaDoOrcamento } from '@/service/parceiro/financeiro-integracoes-service'
import {
  acoesDoOrcamento,
  enviarOrcamento,
  itensPorFase,
  lerErroDoOrcamento,
  nomeDoPdf,
  obterOrcamento,
  pdfDoOrcamento,
  revisarOrcamento,
  type DecisaoDoOrcamento,
  type ItemDoOrcamento,
  type OrcamentoDetalhe,
} from '@/service/parceiro/orcamentos-service'

import AvisoDeCobrancaEmDobro from './AvisoDeCobrancaEmDobro.vue'
import CancelarOrcamentoGaveta from './CancelarOrcamentoGaveta.vue'
import OrcamentoGaveta, { type CampoRecusado } from './OrcamentoGaveta.vue'
import { ICONE_DO_KIND, TOM_DO_STATUS, useRotulosDoOrcamento } from './useRotulosDoOrcamento'

const props = defineProps<{ orcamentoId: string }>()

const { t } = useI18n()
const toast = useToast()
const { store, parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoOrcamento()

const podeEmitir = computed(
  () =>
    Boolean(store.modulo('CLINICA')?.podeEscrever) &&
    store.temPermissao('orcamento.emitir') &&
    !store.aguardaCrmv('orcamento.emitir'),
)

/* ------------------------------------------------------------------------------- a leitura */

const orcamento = ref<OrcamentoDetalhe | null>(null)
const carregando = ref(false)
const erro = ref('')
/** A versão vista: a atual, ou uma anterior (só leitura). */
const versaoVista = ref<number | null>(null)
/** As ordens das linhas com o item desativado na tabela (o 409 do envio). */
const indisponiveis = ref<number[]>([])
/** A linha que o envio recusou por outro motivo (`ORCAMENTO_DADOS_INVALIDOS` com `ordem`). */
const linhaComErro = ref<{ ordem: number; mensagem: string } | null>(null)
/** O envio saiu, mas o responsável não usa o app: o PDF vai por outro canal. */
const semApp = ref(false)
let pedido = 0
/* A conta do aprovado a caminho: a tela relê sozinha algumas vezes (mais embaixo). */
let releituras = 0
let espera: ReturnType<typeof setTimeout> | undefined

function limparMarcas() {
  indisponiveis.value = []
  linhaComErro.value = null
}

async function carregar(versao: number | null = null) {
  const meu = ++pedido
  carregando.value = true
  erro.value = ''
  try {
    const lido = await obterOrcamento(props.orcamentoId, versao, parceiroQuery())
    if (meu !== pedido) return
    orcamento.value = lido
    versaoVista.value = lido.versaoLida
  } catch (err) {
    if (meu !== pedido) return
    erro.value = lerErroDoOrcamento(err, t('orcamento.erroAoCarregar')).mensagem
  } finally {
    if (meu === pedido) carregando.value = false
  }
}

watch(
  () => props.orcamentoId,
  () => {
    orcamento.value = null
    limparMarcas()
    semApp.value = false
    releituras = 0
    void carregar()
  },
  { immediate: true },
)

const naVersaoAtual = computed(
  () => !orcamento.value || orcamento.value.versaoLida === orcamento.value.versao,
)

const opcoesDeVersao = computed(() => {
  const atual = orcamento.value
  if (!atual || atual.versao < 2) return []
  return Array.from({ length: atual.versao }, (_, i) => atual.versao - i).map((versao) => ({
    valor: versao,
    rotulo:
      versao === atual.versao
        ? t('orcamento.versaoAtual', { versao })
        : t('orcamento.versao', { versao }),
  }))
})

function verVersao(versao: number) {
  if (!orcamento.value || versao === orcamento.value.versaoLida) return
  void carregar(versao === orcamento.value.versao ? null : versao)
}

/* ------------------------------------------------------------------------------- o topo */

const titulo = computed(() =>
  orcamento.value ? rotulos.titulo(orcamento.value) : t('orcamento.titulo'),
)

const resumo = computed(() => {
  const atual = orcamento.value
  if (!atual) return ''
  return [atual.pacienteNome, rotulos.numero(atual)].filter(Boolean).join(' · ')
})

const acoes = computed(() =>
  orcamento.value && naVersaoAtual.value
    ? acoesDoOrcamento(orcamento.value)
    : { editar: false, enviar: false, revisar: false, cancelar: false, pdf: false },
)

/* ------------------------------------------------------------------------------- os itens */

const grupos = computed(() => itensPorFase(orcamento.value?.itens ?? []))

/** O total da versão lida: o `totalCentavos` do orçamento é o da versão atual. */
const totalDaVersao = computed(() => {
  const atual = orcamento.value
  if (!atual) return 0
  if (naVersaoAtual.value) return atual.totalCentavos
  return atual.itens.reduce((soma, item) => soma + item.totalCentavos, 0)
})

/** Item sem preço bloqueia o envio (estado do guia): o rascunho pode ficar incompleto, o envio não. */
const semPreco = computed(
  () => orcamento.value?.itens.filter((item) => item.precoUnitarioCentavos <= 0) ?? [],
)

const bloqueioDoEnvio = computed(() => {
  const atual = orcamento.value
  if (!atual) return ''
  if (!atual.itens.length) return t('orcamento.detalhe.semItens')
  if (semPreco.value.length) return t('orcamento.detalhe.semPreco', { n: semPreco.value.length })
  return ''
})

function metaDoItem(item: ItemDoOrcamento) {
  return [
    rotulos.kind(item.kind),
    t('orcamento.detalhe.quantidadeVezesPreco', {
      quantidade: item.quantidade,
      preco: rotulos.reais(item.precoUnitarioCentavos),
    }),
    item.dataSugerida
      ? t('orcamento.detalhe.sugerido', { data: rotulos.dia(item.dataSugerida) })
      : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

function marcaDoItem(item: ItemDoOrcamento) {
  if (indisponiveis.value.includes(item.ordem)) return t('orcamento.gaveta.indisponivel')
  if (linhaComErro.value?.ordem === item.ordem) return linhaComErro.value.mensagem
  if (item.precoUnitarioCentavos <= 0 && orcamento.value?.status === 'RASCUNHO') {
    return t('orcamento.detalhe.itemSemPreco')
  }
  return ''
}

/* ------------------------------------------------------------------------------- as ações */

const agindo = ref<string | null>(null)
const editando = ref(false)
const cancelando = ref(false)
const campoRecusado = ref<CampoRecusado | null>(null)

const CONFLITOS = ['ORCAMENTO_STATUS_INVALIDO', 'ORCAMENTO_JA_RESPONDIDO']

function aoConflito(mensagem: string) {
  toast.add({ severity: 'warn', summary: mensagem, life: 6000 })
  void carregar()
}

function abrirEdicao() {
  campoRecusado.value = null
  editando.value = true
}

function aoSalvar(salvo: OrcamentoDetalhe) {
  orcamento.value = salvo
  versaoVista.value = salvo.versaoLida
  limparMarcas()
  campoRecusado.value = null
  toast.add({ severity: 'success', summary: t('orcamento.detalhe.salvo'), life: 4000 })
}

async function enviar() {
  const atual = orcamento.value
  if (!atual || bloqueioDoEnvio.value) return
  agindo.value = 'enviar'
  try {
    const enviado = await enviarOrcamento(atual.id, parceiroQuery())
    orcamento.value = enviado
    versaoVista.value = enviado.versaoLida
    limparMarcas()
    semApp.value = !enviado.responsavelNoApp
    toast.add({
      severity: 'success',
      summary: enviado.responsavelNoApp
        ? t('orcamento.detalhe.enviado')
        : t('orcamento.detalhe.enviadoSemApp'),
      life: 5000,
    })
  } catch (err) {
    const lido = lerErroDoOrcamento(err, t('orcamento.detalhe.erroAoEnviar'))
    if (CONFLITOS.includes(lido.codigo)) {
      aoConflito(lido.mensagem)
      return
    }
    if (lido.codigo === 'ORCAMENTO_ITEM_INDISPONIVEL') {
      limparMarcas()
      indisponiveis.value = lido.ordens
      return
    }
    if (lido.codigo === 'ORCAMENTO_TEXTO_NAO_IMPRIMIVEL' && lido.campo) {
      /* O campo certo: a edição abre com ele marcado e a frase da API embaixo. */
      campoRecusado.value = { campo: lido.campo, mensagem: lido.mensagem }
      editando.value = true
      return
    }
    /* Preço ou valor fora do teto numa linha: a linha fica marcada com a frase da API. */
    if (lido.ordem !== null) linhaComErro.value = { ordem: lido.ordem, mensagem: lido.mensagem }
    toast.add({ severity: 'error', summary: lido.mensagem, life: 7000 })
  } finally {
    agindo.value = null
  }
}

async function revisar() {
  const atual = orcamento.value
  if (!atual) return
  agindo.value = 'revisar'
  try {
    const revisado = await revisarOrcamento(atual.id, parceiroQuery())
    orcamento.value = revisado
    versaoVista.value = revisado.versaoLida
    limparMarcas()
    semApp.value = false
    toast.add({
      severity: 'success',
      summary: t('orcamento.detalhe.revisado', { versao: revisado.versao }),
      life: 5000,
    })
  } catch (err) {
    const lido = lerErroDoOrcamento(err, t('orcamento.detalhe.erroAoRevisar'))
    if (CONFLITOS.includes(lido.codigo)) {
      aoConflito(lido.mensagem)
      return
    }
    toast.add({ severity: 'error', summary: lido.mensagem, life: 7000 })
  } finally {
    agindo.value = null
  }
}

/** O PDF baixa com o nome da API (`orcamento-12-v2.pdf`): ele é para imprimir ou mandar. */
async function baixarPdf() {
  const atual = orcamento.value
  if (!atual) return
  agindo.value = 'pdf'
  try {
    const pdf = await pdfDoOrcamento(atual.id, parceiroQuery())
    const endereco = URL.createObjectURL(pdf)
    const link = document.createElement('a')
    link.href = endereco
    link.download = nomeDoPdf(atual)
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(endereco), 60_000)
  } catch (err) {
    const lido = lerErroDoOrcamento(err, t('orcamento.detalhe.erroNoPdf'))
    toast.add({ severity: 'error', summary: lido.mensagem, life: 7000 })
  } finally {
    agindo.value = null
  }
}

function aoCancelar(cancelado: OrcamentoDetalhe) {
  orcamento.value = cancelado
  versaoVista.value = cancelado.versaoLida
  semApp.value = false
  limparMarcas()
  toast.add({ severity: 'success', summary: t('orcamento.detalhe.cancelado'), life: 4000 })
}

const menu = ref<InstanceType<typeof Menu> | null>(null)
const itensDoMenu = computed<MenuItem[]>(() => [
  {
    label: t('orcamento.cancelar.titulo'),
    icon: 'ph ph-x-circle',
    command: () => (cancelando.value = true),
  },
])

/* ------------------------------------------------- a resposta e a conta do aprovado (PJ-6S5B1U) */

const respondido = computed(
  () => orcamento.value?.status === 'APROVADO' || orcamento.value?.status === 'APROVADO_PARCIAL',
)
const operaCaixa = computed(() => store.temPermissao('caixa.operar'))

/** "Aprovado" e "Recusado" no item da versão respondida. */
const TOM_DA_DECISAO: Record<NonNullable<ItemDoOrcamento['decisao']>, string> = {
  APROVADO: 'ui-selo--ok',
  RECUSADO: 'ui-selo--risco',
}

/** "Versão 2 · Aprovado em parte · R$ 510,00": o recusado não tem valor aprovado. */
function textoDaResposta(decisao: DecisaoDoOrcamento) {
  return [
    t('orcamento.versao', { versao: decisao.versao }),
    rotulos.status(decisao.decisao),
    decisao.decisao === 'RECUSADO' ? '' : rotulos.reais(decisao.totalAprovadoCentavos),
  ]
    .filter(Boolean)
    .join(' · ')
}

/**
 * A conta do aprovado: com os valores (quem lê o caixa), aberta sem valores (o veterinário), sem o
 * financeiro (a clínica ainda não usa: "Abrir conta") ou a caminho (a conta abre segundos depois
 * da aprovação; a tela relê sozinha algumas vezes).
 */
type EstadoDaConta = 'valores' | 'semValores' | 'semFinanceiro' | 'emInstantes'
const estadoDaConta = computed<EstadoDaConta | null>(() => {
  const atual = orcamento.value
  if (!atual || !naVersaoAtual.value) return null
  if (atual.conta) return 'valores'
  if (!respondido.value) return null
  if (atual.contaAberta) return 'semValores'
  return atual.usaFinanceiro ? 'emInstantes' : 'semFinanceiro'
})

const DESCRICAO_DA_CONTA: Record<EstadoDaConta, string> = {
  valores: 'orcamento.conta.descricao',
  semValores: 'orcamento.conta.abertaSemValores',
  semFinanceiro: 'orcamento.conta.semFinanceiro',
  emInstantes: 'orcamento.conta.emInstantes',
}

/** A conta que já fechou ou foi cancelada (o cancelamento do orçamento tira os itens) diz isso. */
const descricaoDaConta = computed(() => {
  const estado = estadoDaConta.value
  if (!estado) return ''
  const status = orcamento.value?.conta?.status
  if (status === 'FECHADA') return t('orcamento.conta.fechada')
  if (status === 'CANCELADA') return t('orcamento.conta.cancelada')
  return t(DESCRICAO_DA_CONTA[estado])
})

const TOM_DA_CONTA: Record<NonNullable<OrcamentoDetalhe['conta']>['status'], string> = {
  ABERTA: 'ui-selo--lugar',
  FECHADA: 'ui-selo--ok',
  CANCELADA: 'ui-selo--contorno',
}

const RELEITURA_DA_CONTA_MS = 5000
const RELEITURAS_DA_CONTA = 3

/* Pelo orçamento lido também: a cada leitura que ainda não trouxe a conta, a próxima espera. */
watch([estadoDaConta, orcamento], ([estado]) => {
  clearTimeout(espera)
  if (estado !== 'emInstantes' || releituras >= RELEITURAS_DA_CONTA) return
  espera = setTimeout(() => {
    releituras += 1
    void carregar()
  }, RELEITURA_DA_CONTA_MS)
})
onUnmounted(() => clearTimeout(espera))

/** Sem o financeiro, a recepção abre a conta do aprovado (o POST com `refazer`). */
async function abrirConta() {
  const atual = orcamento.value
  if (!atual) return
  agindo.value = 'conta'
  try {
    await acertarContaDoOrcamento(atual.id, { refazer: true }, parceiroQuery())
    toast.add({ severity: 'success', summary: t('orcamento.conta.aberta'), life: 4000 })
    await carregar()
  } catch (err) {
    const lido = lerErroDoOrcamento(err, t('orcamento.conta.erroAoAbrir'))
    toast.add({ severity: 'error', summary: lido.mensagem, life: 7000 })
  } finally {
    agindo.value = null
  }
}

/* ------------------------------------------------------------------------------- o lado */

const situacaoEmFrase = computed(() => {
  const atual = orcamento.value
  if (!atual) return ''
  switch (atual.status) {
    case 'RASCUNHO':
      return t('orcamento.detalhe.frase.RASCUNHO')
    case 'ENVIADO':
      return atual.validadeAte
        ? t('orcamento.detalhe.frase.ENVIADO', { data: rotulos.validoAte(atual.validadeAte) })
        : t('orcamento.status.ENVIADO')
    case 'VENCIDO':
      return t('orcamento.detalhe.frase.VENCIDO')
    case 'RECUSADO':
      return t('orcamento.detalhe.frase.RECUSADO')
    case 'CANCELADO':
      return t('orcamento.detalhe.frase.CANCELADO')
    default:
      return t(`orcamento.detalhe.frase.${atual.status}`, {
        data: atual.decididoEm ? rotulos.instante(atual.decididoEm) : '',
      })
  }
})
</script>

<template>
  <UiPagina
    class="tela-orcamento"
    :titulo="titulo"
    :resumo="resumo"
    icone="ph ph-receipt"
    :carregando="carregando && !orcamento"
    :erro="!orcamento ? erro : ''"
    @tentar-de-novo="carregar()"
  >
    <template #voltar>
      <RouterLink
        v-if="orcamento"
        :to="`/clinica/ficha/${orcamento.pacienteId}`"
        class="od__voltar"
      >
        <i class="ph ph-arrow-left" aria-hidden="true" />
        {{ t('orcamento.detalhe.voltarPara', { nome: orcamento.pacienteNome }) }}
      </RouterLink>
    </template>

    <template v-if="orcamento && podeEmitir" #acoes>
      <Button
        v-if="acoes.editar"
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-pencil-simple"
        :label="t('orcamento.detalhe.editar')"
        :disabled="agindo !== null"
        @click="abrirEdicao"
      />
      <Button
        v-if="acoes.enviar"
        type="button"
        icon="ph ph-paper-plane-tilt"
        :label="t('orcamento.detalhe.enviar')"
        :loading="agindo === 'enviar'"
        :disabled="agindo !== null || Boolean(bloqueioDoEnvio)"
        :title="bloqueioDoEnvio || undefined"
        @click="enviar"
      />
      <Button
        v-if="acoes.revisar"
        type="button"
        :severity="orcamento.status === 'ENVIADO' ? 'secondary' : undefined"
        :outlined="orcamento.status === 'ENVIADO'"
        icon="ph ph-pencil-line"
        :label="t('orcamento.detalhe.revisar')"
        :loading="agindo === 'revisar'"
        :disabled="agindo !== null"
        @click="revisar"
      />
      <Button
        v-if="acoes.pdf"
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-file-pdf"
        :label="t('orcamento.detalhe.pdf')"
        :loading="agindo === 'pdf'"
        :disabled="agindo !== null"
        @click="baixarPdf"
      />
      <Button
        v-if="acoes.cancelar"
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-dots-three"
        :aria-label="t('orcamento.detalhe.maisAcoes')"
        aria-haspopup="menu"
        :disabled="agindo !== null"
        @click="menu?.toggle($event)"
      />
    </template>

    <div v-if="orcamento" class="od">
      <!-- O envio saiu, mas o responsável não tem o app: o PDF por outro canal. -->
      <section v-if="semApp" class="ui-folha ui-cartao" role="status">
        <header class="ui-cartao__cabeca ui-cartao__cabeca--atencao">
          <span class="ui-ladrilho" aria-hidden="true"
            ><i class="ph ph-device-mobile-slash"
          /></span>
          <span class="ui-cartao__titulos">
            <h2 class="ui-cartao__titulo">{{ t('orcamento.detalhe.semApp.titulo') }}</h2>
            <p class="ui-cartao__descricao">{{ t('orcamento.detalhe.semApp.texto') }}</p>
          </span>
          <span class="ui-cartao__acoes">
            <Button
              type="button"
              size="small"
              icon="ph ph-file-pdf"
              :label="t('orcamento.detalhe.pdf')"
              :loading="agindo === 'pdf'"
              :disabled="agindo !== null"
              @click="baixarPdf"
            />
          </span>
        </header>
      </section>

      <!-- O item da tabela foi desativado antes do envio: trocar ou tirar e enviar de novo. -->
      <section v-if="indisponiveis.length" class="ui-folha ui-cartao" role="alert">
        <header class="ui-cartao__cabeca ui-cartao__cabeca--risco">
          <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-prohibit" /></span>
          <span class="ui-cartao__titulos">
            <h2 class="ui-cartao__titulo">{{ t('orcamento.detalhe.indisponivel.titulo') }}</h2>
            <p class="ui-cartao__descricao">{{ t('orcamento.detalhe.indisponivel.texto') }}</p>
          </span>
          <span v-if="podeEmitir && acoes.editar" class="ui-cartao__acoes">
            <Button
              type="button"
              size="small"
              icon="ph ph-pencil-simple"
              :label="t('orcamento.detalhe.editar')"
              @click="abrirEdicao"
            />
          </span>
        </header>
      </section>

      <div class="od__colunas">
        <!-- Os itens, por fase: um assunto, uma caixa. -->
        <section class="ui-folha ui-cartao" aria-labelledby="od-itens">
          <header class="ui-cartao__cabeca">
            <span class="ui-cartao__titulos">
              <h2 id="od-itens" class="ui-cartao__titulo">{{ t('orcamento.detalhe.itens') }}</h2>
              <p class="ui-cartao__descricao">
                {{
                  naVersaoAtual
                    ? situacaoEmFrase
                    : t('orcamento.detalhe.versaoAntiga', { versao: orcamento.versaoLida })
                }}
              </p>
            </span>
            <span v-if="opcoesDeVersao.length" class="ui-cartao__acoes">
              <Select
                :model-value="versaoVista"
                :options="opcoesDeVersao"
                option-label="rotulo"
                option-value="valor"
                :aria-label="t('orcamento.detalhe.escolherVersao')"
                :disabled="carregando"
                size="small"
                @update:model-value="verVersao"
              />
            </span>
          </header>

          <p v-if="!orcamento.itens.length" class="ui-cartao__corpo od__sem-itens">
            {{ t('orcamento.detalhe.semItens') }}
          </p>

          <div v-for="grupo in grupos" :key="grupo.fase" class="od__fase">
            <h3 class="od__fase-titulo">{{ rotulos.fase(grupo.fase) }}</h3>
            <ol class="ui-lista">
              <li
                v-for="item in grupo.itens"
                :key="item.id"
                class="ui-linha od__item"
                :class="{ 'od__item--marcado': marcaDoItem(item) }"
                :data-ordem="item.ordem"
              >
                <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
                  <i :class="ICONE_DO_KIND[item.kind]" />
                </span>
                <span class="ui-linha__texto">
                  <strong class="ui-linha__titulo od__titulo">
                    {{ item.descricao }}
                    <span v-if="item.obrigatorio" class="ui-selo ui-selo--contorno">
                      {{ t('orcamento.detalhe.obrigatorio') }}
                    </span>
                  </strong>
                  <span class="ui-linha__meta">{{ metaDoItem(item) }}</span>
                  <span v-if="marcaDoItem(item)" class="ui-linha__meta od__marca">
                    <i class="ph ph-warning-circle" aria-hidden="true" />
                    {{ marcaDoItem(item) }}
                  </span>
                </span>
                <span class="ui-linha__fim">
                  <span
                    v-if="item.decisao"
                    class="ui-selo"
                    :class="TOM_DA_DECISAO[item.decisao]"
                    data-decisao
                  >
                    {{ t(`orcamento.detalhe.decisao.${item.decisao}`) }}
                  </span>
                  <strong
                    class="ui-num od__valor"
                    :class="{ 'od__valor--recusado': item.decisao === 'RECUSADO' }"
                    >{{ rotulos.reais(item.totalCentavos) }}</strong
                  >
                </span>
              </li>
            </ol>
          </div>

          <footer class="ui-cartao__pe od__pe">
            <span>{{ t('orcamento.total') }}</span>
            <strong class="ui-cartao__total">{{ rotulos.reais(totalDaVersao) }}</strong>
            <template v-if="naVersaoAtual && orcamento.totalAprovadoCentavos !== null">
              <span>{{ t('orcamento.detalhe.totalAprovado') }}</span>
              <strong class="ui-num od__aprovado" data-total-aprovado>{{
                rotulos.reais(orcamento.totalAprovadoCentavos)
              }}</strong>
            </template>
          </footer>
        </section>

        <div class="od__lado">
          <!-- O orçamento: para quem, a situação, a validade e a orientação ao responsável. -->
          <section class="ui-folha ui-cartao" aria-labelledby="od-sobre">
            <header class="ui-cartao__cabeca">
              <span class="ui-cartao__titulos">
                <h2 id="od-sobre" class="ui-cartao__titulo">{{ t('orcamento.detalhe.sobre') }}</h2>
              </span>
              <span class="ui-cartao__acoes">
                <span class="ui-selo" :class="TOM_DO_STATUS[orcamento.status]">
                  {{ rotulos.status(orcamento.status) }}
                </span>
              </span>
            </header>
            <dl class="ui-cartao__corpo od__dados">
              <div>
                <dt>{{ t('orcamento.detalhe.paciente') }}</dt>
                <dd>
                  <RouterLink :to="`/clinica/ficha/${orcamento.pacienteId}`">
                    {{ orcamento.pacienteNome }}
                  </RouterLink>
                </dd>
              </div>
              <!-- O cancelado que nunca saiu não tem validade a mostrar. -->
              <div v-if="orcamento.validadeAte || orcamento.status === 'RASCUNHO'">
                <dt>{{ t('orcamento.detalhe.validade') }}</dt>
                <dd>
                  {{
                    orcamento.validadeAte
                      ? t('orcamento.detalhe.validoAte', {
                          data: rotulos.validoAte(orcamento.validadeAte),
                        })
                      : t(
                          'orcamento.detalhe.diasDepoisDoEnvio',
                          { n: orcamento.validadeDias },
                          orcamento.validadeDias,
                        )
                  }}
                </dd>
              </div>
              <div v-if="orcamento.enviadoEm">
                <dt>{{ t('orcamento.detalhe.enviadoEm') }}</dt>
                <dd>{{ rotulos.instante(orcamento.enviadoEm) }}</dd>
              </div>
              <div v-if="orcamento.decisoes.length">
                <dt>{{ t('orcamento.detalhe.respostas') }}</dt>
                <dd>
                  <ul class="od__respostas">
                    <li v-for="decisao in orcamento.decisoes" :key="decisao.hash">
                      <span>{{ textoDaResposta(decisao) }}</span>
                      <small>{{
                        t('orcamento.detalhe.respondidaEm', {
                          data: rotulos.instante(decisao.decididoEm),
                        })
                      }}</small>
                    </li>
                  </ul>
                </dd>
              </div>
              <div v-if="orcamento.observacao">
                <dt>{{ t('orcamento.detalhe.observacao') }}</dt>
                <dd class="od__texto">{{ orcamento.observacao }}</dd>
              </div>
              <div v-if="orcamento.status === 'CANCELADO'">
                <dt>{{ t('orcamento.detalhe.canceladoEm') }}</dt>
                <dd>
                  {{ orcamento.canceladoEm ? rotulos.instante(orcamento.canceladoEm) : '' }}
                  <span v-if="orcamento.motivoCancelamento" class="od__texto od__motivo">
                    {{ orcamento.motivoCancelamento }}
                  </span>
                </dd>
              </div>
              <div>
                <dt>{{ t('orcamento.detalhe.criadoEm') }}</dt>
                <dd>{{ rotulos.instante(orcamento.criadoEm) }}</dd>
              </div>
            </dl>
            <!-- Como o responsável responde: só enquanto a resposta ainda vai acontecer. -->
            <p
              v-if="orcamento.status === 'RASCUNHO' || orcamento.status === 'ENVIADO'"
              class="od__nota"
            >
              <i class="ph ph-device-mobile" aria-hidden="true" />
              {{ t('orcamento.detalhe.comoAprova') }}
            </p>
          </section>

          <!-- A conta do aprovado no caixa: a recepção cobra como qualquer conta. -->
          <section
            v-if="estadoDaConta"
            class="ui-folha ui-cartao"
            aria-labelledby="od-conta"
            data-conta-do-orcamento
          >
            <header class="ui-cartao__cabeca">
              <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-cash-register" /></span>
              <span class="ui-cartao__titulos">
                <h2 id="od-conta" class="ui-cartao__titulo">{{ t('orcamento.conta.titulo') }}</h2>
                <p class="ui-cartao__descricao">{{ descricaoDaConta }}</p>
              </span>
              <span v-if="orcamento.conta" class="ui-cartao__acoes">
                <span class="ui-selo" :class="TOM_DA_CONTA[orcamento.conta.status]">
                  {{ t(`financeiro.contasDoCliente.status.${orcamento.conta.status}`) }}
                </span>
              </span>
            </header>
            <dl v-if="orcamento.conta" class="ui-cartao__corpo od__dados od__conta">
              <div>
                <dt>{{ t('orcamento.conta.numero') }}</dt>
                <dd>{{ t('orcamento.numero', { numero: orcamento.conta.numero }) }}</dd>
              </div>
              <div>
                <dt>{{ t('orcamento.conta.total') }}</dt>
                <dd class="ui-num">{{ rotulos.reais(orcamento.conta.totalCentavos) }}</dd>
              </div>
              <div>
                <dt>{{ t('orcamento.conta.recebido') }}</dt>
                <dd class="ui-num">{{ rotulos.reais(orcamento.conta.recebidoCentavos) }}</dd>
              </div>
            </dl>
            <!-- A conta do aprovado pode cobrar o mesmo item de outra conta do paciente. -->
            <div v-if="orcamento.conta" class="od__dobro">
              <AvisoDeCobrancaEmDobro
                compacto
                origem="ORCAMENTO"
                :origem-id="orcamento.id"
                :releitura="orcamento.conta.totalCentavos"
              />
            </div>
            <footer
              v-if="
                (orcamento.conta && operaCaixa) ||
                (estadoDaConta === 'semFinanceiro' && operaCaixa) ||
                estadoDaConta === 'emInstantes'
              "
              class="ui-cartao__pe od__pe-da-conta"
            >
              <Button
                v-if="orcamento.conta && operaCaixa"
                :as="RouterLink"
                :to="`/clinica/caixa/conta/${encodeURIComponent(orcamento.conta.comandaId)}`"
                severity="secondary"
                outlined
                size="small"
                icon="ph ph-arrow-right"
                icon-pos="right"
                :label="t('orcamento.conta.ver')"
                data-ver-conta
              />
              <Button
                v-else-if="estadoDaConta === 'semFinanceiro'"
                type="button"
                size="small"
                icon="ph ph-plus"
                :label="t('orcamento.conta.abrir')"
                :loading="agindo === 'conta'"
                :disabled="agindo !== null"
                data-abrir-conta
                @click="abrirConta"
              />
              <Button
                v-else
                type="button"
                severity="secondary"
                outlined
                size="small"
                icon="ph ph-arrow-clockwise"
                :label="t('orcamento.conta.atualizar')"
                :loading="carregando"
                @click="carregar()"
              />
            </footer>
          </section>
        </div>
      </div>
    </div>

    <template #sempre>
      <Menu ref="menu" :model="itensDoMenu" popup />
      <template v-if="orcamento && podeEmitir">
        <OrcamentoGaveta
          v-model:visible="editando"
          :paciente-id="orcamento.pacienteId"
          :paciente-nome="orcamento.pacienteNome"
          :orcamento="orcamento"
          :indisponiveis="indisponiveis"
          :campo-recusado="campoRecusado"
          @salvo="aoSalvar"
        />
        <CancelarOrcamentoGaveta
          v-model:visible="cancelando"
          :orcamento="orcamento"
          @feito="aoCancelar"
          @conflito="aoConflito"
        />
      </template>
    </template>
  </UiPagina>
</template>

<style scoped>
.od {
  display: grid;
  gap: 16px;
  container-type: inline-size;
}

.od__voltar {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: inherit;
  font-size: 13.5px;
  text-decoration: none;
  opacity: 0.88;
}

.od__voltar:hover {
  opacity: 1;
}

.od__colunas {
  display: grid;
  gap: 16px;
  align-items: start;
}

/* Na tela larga, os itens à esquerda; o orçamento ao lado. */
@container (min-width: 1000px) {
  .od__colunas {
    grid-template-columns: minmax(0, 1.8fr) minmax(300px, 1fr);
  }
}

.od__lado {
  display: grid;
  gap: 16px;
}

.od__sem-itens {
  margin: 0;
  color: var(--tinta-2);
}

/* A fase é um subtítulo dentro da caixa: o fio da lista separa os itens, não uma caixa por fase. */
.od__fase + .od__fase {
  border-top: 1px solid var(--linha-suave);
}

/* O recuo é o da linha da lista (10px no tema do app): o subtítulo começa onde o ícone começa. */
.od__fase-titulo {
  margin: 0;
  padding: 14px 10px 2px;
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 650;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.od__titulo {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
}

/* A linha que a API apontou: o fio de risco à margem e a frase embaixo. */
.od__item--marcado {
  box-shadow: inset 3px 0 0 var(--risco-tinta);
}

[dir='rtl'] .od__item--marcado {
  box-shadow: inset -3px 0 0 var(--risco-tinta);
}

.od__marca {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--risco-tinta);
}

.od__valor {
  color: var(--tinta);
  font-size: 14.5px;
}

/* O item recusado fica na lista, sem peso: não vai para a conta. */
.od__valor--recusado {
  color: var(--tinta-3);
  font-weight: 500;
  text-decoration: line-through;
}

.od__respostas {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.od__respostas li {
  display: grid;
}

.od__respostas small {
  color: var(--tinta-2);
  font-size: 12.5px;
}

.od__aprovado {
  color: var(--tinta);
  font-size: 15px;
}

.od__conta {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

/* O aviso chega depois da leitura da conta; vazio, não ocupa lugar. */
.od__dobro {
  display: grid;
  gap: 8px;
  margin-top: 14px;
}

.od__dobro:empty {
  display: none;
}

.od__pe-da-conta {
  display: flex;
  justify-content: flex-end;
}

/* Total e aprovado em duas linhas, rótulo à esquerda e valor à direita. */
.od__pe {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: baseline;
  row-gap: 6px;
}

.od__dados {
  display: grid;
  gap: 14px;
  margin: 0;
}

.od__dados div {
  display: grid;
  gap: 2px;
}

.od__dados dt {
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 600;
}

.od__dados dd {
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
}

.od__texto {
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.od__motivo {
  display: block;
  color: var(--tinta-2);
}

/* A caixa já dá o respiro: a nota só se separa dos dados por um fio. */
.od__nota {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 16px 0 0;
  padding: 14px 0 0;
  border-top: 1px solid var(--linha-suave);
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
}

.od__nota i {
  margin-top: 2px;
}
</style>
