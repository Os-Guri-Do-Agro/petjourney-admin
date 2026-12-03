<script setup lang="ts">
/**
 * O detalhe da nota fiscal pelo link (`?nota=<id>`), da lista de notas e da conta (PJ-E856TT, guia
 * "nota fiscal de serviço", seções 4 e 5): a situação, para quem saiu (o documento vem mascarado; a
 * nota de cliente que pediu a exclusão diz "Dados do cliente apagados a pedido dele"), os valores,
 * o ISS, o texto, o número e o link da consulta pública.
 *
 * O PDF e o XML vêm por um link de 15 minutos, pedido no toque (a aba abre antes, para o bloqueio de
 * pop-up não barrar). Logo depois de autorizar o arquivo ainda não chegou (`AINDA_NAO_BAIXADO`): a
 * tela oferece a consulta pública. Na nota emitindo, "Consultar agora" faz na hora o que estiver
 * pendente.
 *
 * Cancelar (PJ-KTUUW0, seção 5), na autorizada que a API deixa (`podeCancelar`): a justificativa
 * (15 a 255 letras, vai à prefeitura) e a confirmação "Isto não pode ser desfeito", na própria gaveta.
 * O emissor que recusa (fora do prazo) tem a mensagem dele; fora do ar, o pedido fica na fila.
 *
 * Corrigir e reenviar (PJ-NPLVYP, seção 3), na rejeitada que a API deixa (`podeReprocessar`): a
 * mensagem da prefeitura, "Abrir cadastro do cliente" (a gaveta do responsável abre por cima, para
 * corrigir o CPF sem sair daqui) e "Reenviar", que refaz a mesma nota com o cadastro e a
 * configuração de agora; emitindo de novo, a tela consulta a cada 10 s por até 1 minuto.
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import ClienteGaveta from '@/components/cadastro/ClienteGaveta.vue'
import {
  ICONE_DA_NOTA,
  LADRILHO_DA_NOTA,
  SELO_DA_NOTA,
  tituloDaNota,
} from '@/components/financeiro/fiscal'
import { lerErroDoFinanceiro, useDinheiro } from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  arquivoDaNota,
  atualizarNota,
  cancelarNota,
  CONSULTA_DA_NOTA_MAX_MS,
  CONSULTA_DA_NOTA_MS,
  JUSTIFICATIVA_MAX,
  JUSTIFICATIVA_MIN,
  obterNota,
  reprocessarNota,
  type NotaFiscal,
  type TipoDeArquivoDaNota,
} from '@/service/parceiro/financeiro-fiscal-service'
import { obterConta } from '@/service/parceiro/financeiro-service'
import { obterCliente, type Cliente } from '@/service/parceiro/pacientes-service'
import { abrirAbaVazia, levarAoArquivo } from '@/utils/arquivo-assinado'

const emit = defineEmits<{ mudou: [] }>()

const { t } = useI18n()
const toast = useToast()
const route = useRoute()
const router = useRouter()
const { parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const idNoLink = computed(() =>
  typeof route.query.nota === 'string' && route.query.nota ? route.query.nota : null,
)

const aberta = computed({
  get: () => Boolean(idNoLink.value),
  set: (valor: boolean) => {
    if (valor) return
    const query = { ...route.query }
    delete query.nota
    void router.replace({ query })
  },
})

const nota = ref<NotaFiscal | null>(null)
const carregando = ref(false)
const erro = ref('')
const consultando = ref(false)
const baixando = ref<TipoDeArquivoDaNota | null>(null)
/** A recusa do arquivo, com o link público quando o arquivo ainda não chegou. */
const erroDoArquivo = ref('')
const consultaPublica = ref<string | null>(null)

async function carregar(id: string) {
  carregando.value = true
  erro.value = ''
  erroDoArquivo.value = ''
  consultaPublica.value = null
  try {
    const lida = await obterNota(id, parceiroQuery())
    if (idNoLink.value === id) nota.value = lida
  } catch (err) {
    if (idNoLink.value === id) {
      nota.value = null
      const lido = lerErroDoFinanceiro(err, t('financeiro.notas.detalhe.erro'))
      /* De outra clínica ou que não existe (guia: "Não encontrado"). */
      erro.value =
        lido.codigo === 'OWNERSHIP_FORBIDDEN' || lido.status === 403 || lido.status === 404
          ? t('financeiro.notas.detalhe.naoEncontrada')
          : lido.mensagem
    }
  } finally {
    carregando.value = false
  }
}

watch(
  idNoLink,
  (id) => {
    if (id && id !== nota.value?.id) void carregar(id)
  },
  { immediate: true },
)

/* ------------------------------------------------------------------------ consultar agora */

/** Emitindo, ou com o cancelamento na fila: há o que o servidor fazer na hora. */
const temPendencia = computed(
  () =>
    nota.value?.status === 'EMITINDO' ||
    (nota.value?.status === 'AUTORIZADA' && Boolean(nota.value.cancelamentoPedidoEm)),
)

async function consultarAgora() {
  const n = nota.value
  if (!n || consultando.value) return
  consultando.value = true
  try {
    nota.value = await atualizarNota(n.id, parceiroQuery())
    toast.add({
      severity: nota.value.status === n.status ? 'info' : 'success',
      summary:
        nota.value.status === n.status
          ? t('financeiro.notas.detalhe.semNovidade')
          : t('financeiro.notas.detalhe.atualizada', {
              status: t(`financeiro.nota.status.${nota.value.status}`),
            }),
      life: 3500,
    })
    emit('mudou')
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: lerErroDoFinanceiro(err, t('financeiro.notas.detalhe.erroAoConsultar')).mensagem,
      life: 6000,
    })
  } finally {
    consultando.value = false
  }
}

/* --------------------------------------------------------------------------- PDF e XML */

const temArquivos = computed(
  () =>
    nota.value?.status === 'AUTORIZADA' ||
    (nota.value?.status === 'CANCELADA' && (nota.value.temPdf || nota.value.temXml)),
)

async function abrirArquivo(tipo: TipoDeArquivoDaNota) {
  const n = nota.value
  if (!n || baixando.value) return
  baixando.value = tipo
  erroDoArquivo.value = ''
  consultaPublica.value = null
  const janela = abrirAbaVazia()
  try {
    const arquivo = await arquivoDaNota(n.id, tipo, parceiroQuery())
    levarAoArquivo(janela, arquivo.url)
  } catch (err) {
    janela?.close()
    const lido = lerErroDoFinanceiro(err, t('financeiro.notas.arquivo.erro'))
    const reason = lido.reason || String(lido.detalhes.reason ?? '')
    if (lido.codigo === 'NOTA_FISCAL_ARQUIVO_INDISPONIVEL' && reason === 'AINDA_NAO_BAIXADO') {
      erroDoArquivo.value = t('financeiro.notas.arquivo.AINDA_NAO_BAIXADO')
      consultaPublica.value =
        typeof lido.detalhes.urlConsulta === 'string' ? lido.detalhes.urlConsulta : n.urlConsulta
    } else if (lido.codigo === 'NOTA_FISCAL_ARQUIVO_INDISPONIVEL' && reason === 'NAO_AUTORIZADA') {
      erroDoArquivo.value = t('financeiro.notas.arquivo.NAO_AUTORIZADA')
    } else if (lido.codigo === 'NOTA_FISCAL_ARQUIVO_INDISPONIVEL' && reason === 'ARMAZEM') {
      erroDoArquivo.value = t('financeiro.notas.arquivo.ARMAZEM')
    } else {
      erroDoArquivo.value = lido.mensagem
    }
  } finally {
    baixando.value = null
  }
}

/* ------------------------------------------------------------------------------ cancelar */

const modo = ref<'ver' | 'cancelar'>('ver')
const justificativa = ref('')
const tentouCancelar = ref(false)
const confirmando = ref(false)
const cancelando = ref(false)
const erroDoCancelamento = ref('')
const dicaDoCancelamento = ref('')
const levarAConfiguracao = ref(false)

const tamanho = computed(() => justificativa.value.trim().length)
const justificativaCurta = computed(() => tentouCancelar.value && tamanho.value < JUSTIFICATIVA_MIN)

function comecarCancelamento() {
  modo.value = 'cancelar'
  justificativa.value = ''
  tentouCancelar.value = false
  confirmando.value = false
  limparErroDoCancelamento()
}

function limparErroDoCancelamento() {
  erroDoCancelamento.value = ''
  dicaDoCancelamento.value = ''
  levarAConfiguracao.value = false
}

function voltarAoDetalhe() {
  if (cancelando.value) return
  if (confirmando.value) {
    confirmando.value = false
    return
  }
  modo.value = 'ver'
}

/** Primeiro a justificativa; depois a confirmação; só então o pedido. */
async function seguirCancelamento() {
  tentouCancelar.value = true
  limparErroDoCancelamento()
  if (tamanho.value < JUSTIFICATIVA_MIN || cancelando.value) return
  if (!confirmando.value) {
    confirmando.value = true
    return
  }
  const n = nota.value
  if (!n) return
  cancelando.value = true
  try {
    nota.value = await cancelarNota(n.id, justificativa.value.trim(), parceiroQuery())
    toast.add({ severity: 'success', summary: t('financeiro.notas.cancelar.feito'), life: 3500 })
    modo.value = 'ver'
    emit('mudou')
  } catch (err) {
    confirmando.value = false
    const lido = lerErroDoFinanceiro(err, t('financeiro.notas.cancelar.erro'))
    const reason = lido.reason || String(lido.detalhes.reason ?? '')
    if (lido.codigo === 'NOTA_FISCAL_PROVEDOR_INDISPONIVEL') {
      /* O pedido ficou na fila: a nota mostra o cancelamento pedido. */
      toast.add({ severity: 'warn', summary: t('financeiro.notas.cancelar.naFila'), life: 6000 })
      modo.value = 'ver'
      await carregar(n.id)
      emit('mudou')
      return
    }
    if (lido.codigo === 'NOTA_FISCAL_NAO_CANCELAVEL' && reason === 'RECUSADO_PELO_EMISSOR') {
      erroDoCancelamento.value =
        typeof lido.detalhes.mensagem === 'string' && lido.detalhes.mensagem
          ? lido.detalhes.mensagem
          : lido.mensagem
      dicaDoCancelamento.value = t('financeiro.notas.cancelar.foraDoPrazo')
    } else if (lido.codigo === 'NOTA_FISCAL_NAO_CANCELAVEL' && reason === 'NAO_AUTORIZADA') {
      erroDoCancelamento.value = t('financeiro.notas.cancelar.naoAutorizada')
    } else if (lido.codigo === 'FISCAL_CREDENCIAL_RECUSADA') {
      erroDoCancelamento.value = t('financeiro.notas.cancelar.tokenRecusado')
      levarAConfiguracao.value = true
    } else {
      erroDoCancelamento.value = lido.mensagem
    }
  } finally {
    cancelando.value = false
  }
}

/* --------------------------------------------------------------- corrigir e reenviar */

const reenviando = ref(false)
const erroDoReenvio = ref('')
/** Já saiu outra nota para a conta (`NOTA_FISCAL_JA_EMITIDA`): o link leva até ela. */
const outraNotaId = ref<string | null>(null)
const reenvioLevaAConfiguracao = ref(false)
const abrindoCliente = ref(false)
const clienteDaNota = ref<Cliente | null>(null)
const clienteAberto = ref(false)

/** O cadastro do responsável da conta, na gaveta dele, por cima da nota. */
async function abrirCadastroDoCliente() {
  const n = nota.value
  if (!n || abrindoCliente.value) return
  abrindoCliente.value = true
  try {
    const conta = await obterConta(n.comandaId, parceiroQuery())
    if (!conta.clienteId) {
      toast.add({
        severity: 'warn',
        summary: t('financeiro.notas.reenviar.semCliente'),
        life: 5000,
      })
      return
    }
    clienteDaNota.value = await obterCliente(conta.clienteId, parceiroQuery())
    /* A gaveta do responsável se preenche ao abrir: monta fechada e abre no tique seguinte. */
    await nextTick()
    clienteAberto.value = true
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: lerErroDoFinanceiro(err, t('financeiro.notas.reenviar.erroDoCliente')).mensagem,
      life: 6000,
    })
  } finally {
    abrindoCliente.value = false
  }
}

function aoSalvarCliente() {
  toast.add({
    severity: 'success',
    summary: t('financeiro.notas.reenviar.clienteSalvo'),
    life: 4000,
  })
}

let consulta: ReturnType<typeof setTimeout> | null = null
let comecouEm = 0

function pararConsulta() {
  if (consulta) clearTimeout(consulta)
  consulta = null
}

/** Emitindo de novo: consulta a cada 10 s por até 1 minuto (o servidor segue sozinho depois). */
function acompanhar() {
  pararConsulta()
  const n = nota.value
  if (!n || n.status !== 'EMITINDO' || n.emContingencia) return
  if (Date.now() - comecouEm >= CONSULTA_DA_NOTA_MAX_MS) return
  consulta = setTimeout(async () => {
    try {
      const lida = await obterNota(n.id, parceiroQuery())
      if (nota.value?.id !== n.id) return
      nota.value = lida
      if (lida.status !== 'EMITINDO') emit('mudou')
    } catch {
      /* A consulta seguinte tenta de novo. */
    }
    acompanhar()
  }, CONSULTA_DA_NOTA_MS)
}

async function reenviar() {
  const n = nota.value
  if (!n || reenviando.value) return
  reenviando.value = true
  erroDoReenvio.value = ''
  outraNotaId.value = null
  reenvioLevaAConfiguracao.value = false
  try {
    nota.value = await reprocessarNota(n.id, parceiroQuery())
    toast.add({ severity: 'success', summary: t('financeiro.notas.reenviar.feito'), life: 3500 })
    emit('mudou')
    comecouEm = Date.now()
    acompanhar()
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.notas.reenviar.erro'))
    const reason = lido.reason || String(lido.detalhes.reason ?? '')
    if (lido.codigo === 'NOTA_FISCAL_NAO_EMITIVEL' && reason === 'STATUS') {
      erroDoReenvio.value = t('financeiro.notas.reenviar.naoRejeitada')
      void carregar(n.id)
    } else if (lido.codigo === 'NOTA_FISCAL_JA_EMITIDA') {
      erroDoReenvio.value = t('financeiro.notas.reenviar.jaEmitida')
      outraNotaId.value =
        typeof lido.detalhes.notaFiscalId === 'string' ? lido.detalhes.notaFiscalId : null
    } else if (lido.codigo === 'NOTA_FISCAL_TOMADOR_ANONIMIZADO') {
      erroDoReenvio.value = t('financeiro.nota.recusa.NOTA_FISCAL_TOMADOR_ANONIMIZADO')
    } else if (lido.codigo === 'NOTA_FISCAL_SEM_TOMADOR') {
      erroDoReenvio.value = t('financeiro.nota.recusa.semTomador.DOCUMENTO')
    } else if (
      lido.codigo === 'FISCAL_SEM_CREDENCIAL' ||
      lido.codigo === 'FISCAL_NAO_CONFIGURADO'
    ) {
      erroDoReenvio.value = t(`financeiro.nota.recusa.${lido.codigo}`)
      reenvioLevaAConfiguracao.value = true
    } else {
      erroDoReenvio.value = lido.mensagem
    }
  } finally {
    reenviando.value = false
  }
}

onUnmounted(pararConsulta)

/* Outra nota ou a gaveta fechada: volta ao detalhe. */
watch(idNoLink, () => {
  modo.value = 'ver'
  confirmando.value = false
  erroDoReenvio.value = ''
  outraNotaId.value = null
  pararConsulta()
})

/* -------------------------------------------------------------------------------- a tela */

const titulo = computed(() => {
  const n = nota.value
  if (!n) return t('financeiro.notas.detalhe.titulo')
  return modo.value === 'cancelar'
    ? t('financeiro.notas.cancelar.titulo', { nota: tituloDaNota(n, t) })
    : tituloDaNota(n, t)
})

const situacao = computed(() => {
  const n = nota.value
  if (!n) return ''
  if (n.status === 'EMITINDO') {
    return n.emContingencia
      ? t('financeiro.nota.situacao.contingencia.texto')
      : t('financeiro.notas.detalhe.emitindo')
  }
  if (n.status === 'AUTORIZADA') {
    return n.cancelamentoPedidoEm
      ? t('financeiro.notas.detalhe.cancelamentoNaFila')
      : n.emitidaEm
        ? t('financeiro.nota.emitidaEm', { quando: rotulos.diaEHora(n.emitidaEm) })
        : ''
  }
  if (n.status === 'REJEITADA')
    return n.mensagemDoProvedor ?? t('financeiro.notas.detalhe.rejeitada')
  if (n.status === 'CANCELADA') {
    return [
      n.canceladaEm
        ? t('financeiro.nota.canceladaEm', { quando: rotulos.diaEHora(n.canceladaEm) })
        : '',
      n.motivoCancelamento ?? '',
    ]
      .filter(Boolean)
      .join(' · ')
  }
  return ''
})
</script>

<template>
  <CadastroGaveta v-model:visible="aberta" :titulo="titulo" icone="ph ph-invoice" largura="34rem">
    <div v-if="carregando && !nota" class="dn" aria-busy="true">
      <Skeleton width="60%" height="1.2rem" />
      <Skeleton width="100%" height="5rem" />
      <Skeleton width="100%" height="7rem" />
    </div>

    <p v-else-if="erro" class="eg__erro" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erro }}</span>
    </p>

    <div
      v-else-if="nota && modo === 'ver'"
      class="dn"
      :data-nota="nota.id"
      :data-status="nota.status"
    >
      <!-- A situação -->
      <section class="dn__situacao">
        <span class="ui-ladrilho" :class="LADRILHO_DA_NOTA[nota.status]" aria-hidden="true">
          <i :class="ICONE_DA_NOTA[nota.status]" />
        </span>
        <span class="dn__situacao-texto">
          <span class="dn__situacao-linha">
            <span class="ui-selo" :class="SELO_DA_NOTA[nota.status]" data-selo>{{
              t(`financeiro.nota.status.${nota.status}`)
            }}</span>
            <span v-if="nota.ambiente === 'HOMOLOGACAO'" class="ui-selo ui-selo--atencao">{{
              t('financeiro.fiscal.ambiente.HOMOLOGACAO')
            }}</span>
          </span>
          <span v-if="situacao" class="dn__situacao-meta" data-situacao>{{ situacao }}</span>
        </span>
        <Button
          v-if="temPendencia"
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-arrows-clockwise"
          :label="t('financeiro.notas.detalhe.consultarAgora')"
          :loading="consultando"
          data-consultar-agora
          @click="consultarAgora"
        />
      </section>

      <!-- A rejeitada: corrigir o cadastro e reenviar a mesma nota -->
      <section
        v-if="nota.status === 'REJEITADA' && (nota.podeReprocessar || !nota.anonimizada)"
        class="eg__grupo dn__rejeitada"
        data-rejeitada
      >
        <p class="eg__dica">{{ t('financeiro.notas.reenviar.dica') }}</p>
        <div class="dn__arquivos">
          <Button
            v-if="!nota.anonimizada"
            type="button"
            severity="secondary"
            outlined
            icon="ph ph-user-gear"
            :label="t('financeiro.notas.reenviar.abrirCadastro')"
            :loading="abrindoCliente"
            data-abrir-cadastro
            @click="abrirCadastroDoCliente"
          />
          <Button
            v-if="nota.podeReprocessar"
            type="button"
            icon="ph ph-paper-plane-tilt"
            :label="t('financeiro.notas.reenviar.botao')"
            :loading="reenviando"
            data-reenviar
            @click="reenviar"
          />
        </div>
        <div v-if="erroDoReenvio" class="dn__erro" role="alert" data-erro-reenvio>
          <p class="eg__erro">
            <i class="ph ph-warning-circle" aria-hidden="true" />
            <span>{{ erroDoReenvio }}</span>
          </p>
          <RouterLink
            v-if="outraNotaId"
            :to="{ query: { ...route.query, nota: outraNotaId } }"
            class="dn__link"
            data-outra-nota
          >
            <i class="ph ph-invoice" aria-hidden="true" />
            {{ t('financeiro.nota.verNota') }}
          </RouterLink>
          <RouterLink
            v-if="reenvioLevaAConfiguracao"
            to="/clinica/notas-fiscais/configuracao"
            class="dn__link"
          >
            <i class="ph ph-gear-six" aria-hidden="true" />
            {{ t('financeiro.nota.irParaConfiguracao') }}
          </RouterLink>
        </div>
      </section>

      <!-- PDF, XML e a consulta pública -->
      <section v-if="temArquivos || nota.urlConsulta" class="eg__grupo">
        <div class="dn__arquivos">
          <Button
            v-if="temArquivos"
            type="button"
            icon="ph ph-file-pdf"
            :label="t('financeiro.notas.arquivo.pdf')"
            :loading="baixando === 'pdf'"
            :disabled="baixando !== null"
            data-pdf
            @click="abrirArquivo('pdf')"
          />
          <Button
            v-if="temArquivos"
            type="button"
            severity="secondary"
            outlined
            icon="ph ph-file-code"
            :label="t('financeiro.notas.arquivo.xml')"
            :loading="baixando === 'xml'"
            :disabled="baixando !== null"
            data-xml
            @click="abrirArquivo('xml')"
          />
          <a
            v-if="nota.urlConsulta"
            :href="nota.urlConsulta"
            target="_blank"
            rel="noopener noreferrer"
            class="dn__link"
            data-consulta-publica
          >
            <i class="ph ph-arrow-square-out" aria-hidden="true" />
            {{ t('financeiro.nota.verNoPortal') }}
          </a>
        </div>
        <div v-if="erroDoArquivo" class="dn__erro" role="alert" data-erro-arquivo>
          <p class="eg__erro">
            <i class="ph ph-warning-circle" aria-hidden="true" />
            <span>{{ erroDoArquivo }}</span>
          </p>
          <a
            v-if="consultaPublica"
            :href="consultaPublica"
            target="_blank"
            rel="noopener noreferrer"
            class="dn__link"
            data-consulta-do-erro
          >
            <i class="ph ph-arrow-square-out" aria-hidden="true" />
            {{ t('financeiro.nota.verNoPortal') }}
          </a>
        </div>
        <p v-else-if="temArquivos" class="eg__dica">{{ t('financeiro.notas.arquivo.dica') }}</p>
      </section>

      <!-- Para quem -->
      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.nota.paraQuem') }}</h3>
        <p v-if="nota.anonimizada || !nota.tomador" class="dn__apagado" data-anonimizada>
          <i class="ph ph-user-minus" aria-hidden="true" />
          <span>{{ t('financeiro.notas.detalhe.anonimizada') }}</span>
        </p>
        <dl v-else class="dn__campos" data-tomador>
          <div>
            <dt>{{ t('financeiro.nota.nome') }}</dt>
            <dd>{{ nota.tomador.nome ?? '—' }}</dd>
          </div>
          <div>
            <dt>{{ nota.tomador.tipoDocumento ?? t('financeiro.nota.documento') }}</dt>
            <dd data-documento>{{ nota.tomador.documento ?? '—' }}</dd>
          </div>
          <div>
            <dt>{{ t('financeiro.nota.email') }}</dt>
            <dd>{{ nota.tomador.email ?? t('financeiro.nota.semEmail') }}</dd>
          </div>
        </dl>
      </section>

      <!-- Valores -->
      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.nota.valores') }}</h3>
        <dl class="dn__campos dn__valores" data-valores>
          <div>
            <dt>{{ t('financeiro.nota.servicos') }}</dt>
            <dd class="ui-num">{{ reais(nota.valorServicosCentavos) }}</dd>
          </div>
          <div v-if="nota.valorDescontoCentavos > 0">
            <dt>{{ t('financeiro.nota.desconto') }}</dt>
            <dd class="ui-num">- {{ reais(nota.valorDescontoCentavos) }}</dd>
          </div>
          <div>
            <dt>
              {{ t('financeiro.nota.iss', { pct: rotulos.percentual(nota.aliquotaIssBp) }) }}
              <span v-if="nota.issRetido" class="ui-selo ui-selo--contorno">{{
                t('financeiro.nota.retido')
              }}</span>
            </dt>
            <dd class="ui-num">{{ reais(nota.valorIssCentavos) }}</dd>
          </div>
        </dl>
      </section>

      <!-- O texto da nota -->
      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.notas.detalhe.texto') }}</h3>
        <p class="dn__discriminacao" data-discriminacao>{{ nota.discriminacao }}</p>
      </section>

      <!-- Os dados da nota -->
      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.notas.detalhe.dados') }}</h3>
        <dl class="dn__campos">
          <div v-if="nota.numero">
            <dt>{{ t('financeiro.notas.detalhe.numero') }}</dt>
            <dd>{{ nota.numero }}</dd>
          </div>
          <div v-if="nota.codigoVerificacao">
            <dt>{{ t('financeiro.notas.detalhe.codigoVerificacao') }}</dt>
            <dd>{{ nota.codigoVerificacao }}</dd>
          </div>
          <div v-if="nota.numeroRps">
            <dt>{{ t('financeiro.notas.detalhe.dps') }}</dt>
            <dd>
              {{
                t('financeiro.notas.detalhe.serieENumero', {
                  serie: nota.serie ?? '1',
                  numero: nota.numeroRps,
                })
              }}
            </dd>
          </div>
          <div>
            <dt>{{ t('financeiro.notas.detalhe.pedida') }}</dt>
            <dd>{{ rotulos.diaEHora(nota.criadoEm) }}</dd>
          </div>
          <div v-if="nota.comandaNumero">
            <dt>{{ t('financeiro.notas.detalhe.conta') }}</dt>
            <dd>
              <RouterLink
                :to="`/clinica/caixa/conta/${encodeURIComponent(nota.comandaId)}`"
                class="dn__conta"
                data-conta
              >
                {{ t('financeiro.notas.contaNumero', { numero: nota.comandaNumero }) }}
              </RouterLink>
            </dd>
          </div>
        </dl>
      </section>
    </div>

    <!-- Cancelar: a justificativa e, depois, a confirmação -->
    <form
      v-else-if="nota && modo === 'cancelar'"
      id="cancelar-nota"
      class="eg dn"
      novalidate
      data-cancelar-nota
      @submit.prevent="seguirCancelamento"
    >
      <div class="dn__situacao">
        <span class="ui-ladrilho" :class="LADRILHO_DA_NOTA[nota.status]" aria-hidden="true">
          <i :class="ICONE_DA_NOTA[nota.status]" />
        </span>
        <span class="dn__situacao-texto">
          <strong>{{ tituloDaNota(nota, t) }}</strong>
          <span class="dn__situacao-meta">{{
            [
              nota.anonimizada ? t('financeiro.notas.clienteApagado') : nota.tomador?.nome,
              reais(nota.valorServicosCentavos),
            ]
              .filter(Boolean)
              .join(' · ')
          }}</span>
        </span>
      </div>

      <p class="dn__aviso">
        <i class="ph ph-warning" aria-hidden="true" />
        <span>{{ t('financeiro.notas.cancelar.aviso') }}</span>
      </p>

      <div class="eg__secao">
        <label class="eg__rotulo" for="dn-justificativa">{{
          t('financeiro.notas.cancelar.justificativa')
        }}</label>
        <Textarea
          id="dn-justificativa"
          v-model="justificativa"
          rows="3"
          auto-resize
          :maxlength="JUSTIFICATIVA_MAX"
          :invalid="justificativaCurta"
          :placeholder="t('financeiro.notas.cancelar.justificativaExemplo')"
          :disabled="cancelando || confirmando"
          aria-describedby="dn-justificativa-ajuda"
        />
        <small v-if="justificativaCurta" id="dn-justificativa-ajuda" class="eg__invalido">{{
          t('financeiro.notas.cancelar.justificativaCurta', {
            min: JUSTIFICATIVA_MIN,
            max: JUSTIFICATIVA_MAX,
          })
        }}</small>
        <small v-else id="dn-justificativa-ajuda" class="eg__dica">
          {{ t('financeiro.notas.cancelar.vaiAPrefeitura') }} · {{ tamanho }}/{{
            JUSTIFICATIVA_MAX
          }}
        </small>
      </div>

      <div v-if="confirmando" class="dn__confirmar" role="alertdialog" data-confirmar-cancelamento>
        <i class="ph ph-warning-octagon" aria-hidden="true" />
        <span>{{ t('financeiro.notas.cancelar.confirmar', { numero: nota.numero ?? '' }) }}</span>
      </div>

      <div v-if="erroDoCancelamento" class="dn__erro" role="alert" data-erro-cancelamento>
        <p class="eg__erro">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erroDoCancelamento }}</span>
        </p>
        <p v-if="dicaDoCancelamento" class="eg__dica">{{ dicaDoCancelamento }}</p>
        <Button
          v-if="levarAConfiguracao"
          :as="RouterLink"
          to="/clinica/notas-fiscais/configuracao"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-gear-six"
          :label="t('financeiro.nota.irParaConfiguracao')"
          class="dn__ir"
        />
      </div>
    </form>

    <template #pe>
      <template v-if="modo === 'cancelar'">
        <Button
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-arrow-left"
          :label="t('cadastro.novo.voltar')"
          :disabled="cancelando"
          data-voltar
          @click="voltarAoDetalhe"
        />
        <Button
          type="submit"
          form="cancelar-nota"
          severity="danger"
          :icon="confirmando ? 'ph ph-prohibit' : 'ph ph-arrow-right'"
          :icon-pos="confirmando ? 'left' : 'right'"
          :label="confirmando ? t('financeiro.notas.cancelar.sim') : t('cadastro.novo.continuar')"
          :loading="cancelando"
          data-seguir-cancelamento
        />
      </template>
      <template v-else>
        <Button
          v-if="nota?.podeCancelar"
          type="button"
          severity="danger"
          outlined
          icon="ph ph-prohibit"
          :label="t('financeiro.notas.cancelar.botao')"
          data-cancelar
          @click="comecarCancelamento"
        />
        <Button
          type="button"
          severity="secondary"
          outlined
          :label="t('financeiro.notas.detalhe.fechar')"
          @click="aberta = false"
        />
      </template>
    </template>
  </CadastroGaveta>

  <!-- O cadastro do responsável, por cima da nota, para corrigir o CPF antes de reenviar -->
  <ClienteGaveta
    v-if="clienteDaNota"
    v-model:visible="clienteAberto"
    :cliente="clienteDaNota"
    @salvo="aoSalvarCliente"
  />
</template>

<style scoped>
.dn {
  display: grid;
  gap: 1.1rem;
}

.dn__situacao {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  padding: 0.85rem 1rem;
  border: 1px solid var(--linha);
  border-radius: 0.9rem;
}

.dn__situacao-texto {
  display: grid;
  flex: 1 1 14rem;
  gap: 0.3rem;
  min-width: 0;
}

.dn__situacao-linha {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.dn__situacao-meta {
  color: var(--tinta-2);
  font-size: 0.9rem;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

[data-status='CANCELADA'] [data-selo] {
  text-decoration: line-through;
}

.dn__arquivos {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem 0.9rem;
}

.dn__link,
.dn__conta {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--tinta);
  font-weight: 600;
}

.dn__erro {
  display: grid;
  gap: 0.4rem;
}

.dn__aviso,
.dn__confirmar {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  padding: 0.65rem 0.85rem;
  border-radius: 0.8rem;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
  font-size: 0.9rem;
}

.dn__confirmar {
  background: var(--risco-fundo);
  color: var(--risco-tinta);
  font-weight: 600;
}

.dn__aviso i,
.dn__confirmar i {
  margin-top: 2px;
}

.dn__ir {
  justify-self: start;
}

.dn__apagado {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  color: var(--tinta-2);
}

.dn__campos {
  display: grid;
  gap: 0.45rem;
  margin: 0;
}

.dn__campos > div {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
}

.dn__campos dt {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  color: var(--tinta-2);
}

.dn__campos dd {
  margin: 0;
  color: var(--tinta);
  text-align: end;
  overflow-wrap: anywhere;
}

.dn__discriminacao {
  margin: 0;
  padding: 0.7rem 0.85rem;
  border: 1px solid var(--linha);
  border-radius: 0.7rem;
  color: var(--tinta);
  font-size: 0.9rem;
  line-height: 1.5;
  white-space: pre-wrap;
}
</style>
