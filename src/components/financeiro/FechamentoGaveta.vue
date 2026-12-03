<script setup lang="ts">
/**
 * O fechamento do repasse pelo link (`?fechamento=<id>`), de Repasses › Fechamentos (PJ-YYRYTI, guia
 * "repasse, maquininhas, convênios e conciliação", Fechamentos).
 *
 * Mostra o período, a situação, a base e o total, e as linhas (a linha negativa é estorno de algo já
 * repassado: vermelha). Os botões seguem a situação:
 * - ABERTO: Recalcular, Fechar (só depois que o período acabou: com fim hoje ou depois, "Você poderá
 *   fechar a partir de amanhã") e Cancelar. Fechar manda o total que a tela mostrou; se mudou
 *   (`FINANCEIRO_ALTERADO`), a tela relê e pede para conferir de novo.
 * - FECHADO: Pagar (com total maior que zero) e Cancelar.
 * - PAGO: Cancelar (estorna o pagamento no livro).
 * O cancelamento só vale no último do profissional (`REPASSE_FORA_DE_ORDEM` leva ao mais recente).
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { somarDias } from '@/components/financeiro/a-pagar'
import {
  dataDoDia,
  diaDaApi,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import {
  cancelarFechamento,
  fecharFechamento,
  FORMAS_DE_PAGAR_REPASSE,
  linhasDoFechamento,
  MOTIVO_DO_CANCELAMENTO_DO_REPASSE_MAX,
  MOTIVO_DO_CANCELAMENTO_DO_REPASSE_MIN,
  obterFechamento,
  pagarFechamento,
  recalcularFechamento,
  type Fechamento,
  type FormaDePagarRepasse,
  type LinhaDoFechamento,
  type StatusDoFechamento,
} from '@/service/parceiro/financeiro-repasse-service'
import {
  listarContasFinanceiras,
  type ContaFinanceira,
} from '@/service/parceiro/financeiro-service'

const emit = defineEmits<{ mudou: [] }>()

const { t } = useI18n()
const toast = useToast()
const route = useRoute()
const router = useRouter()
const { store, parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const podeGerir = computed(() => store.temPermissao('financeiro.gerir'))

const idNoLink = computed(() =>
  typeof route.query.fechamento === 'string' && route.query.fechamento
    ? route.query.fechamento
    : null,
)
const aberta = computed({
  get: () => Boolean(idNoLink.value),
  set: (valor: boolean) => {
    if (valor) return
    const query = { ...route.query }
    delete query.fechamento
    void router.replace({ query })
  },
})

const hoje = ref(diaDaApi(new Date()))
const fechamento = ref<Fechamento | null>(null)
const linhas = ref<LinhaDoFechamento[]>([])
const proximoCursor = ref<string | null>(null)
const carregando = ref(false)
const carregandoMais = ref(false)
const erro = ref('')

async function carregar(id: string) {
  carregando.value = true
  erro.value = ''
  hoje.value = diaDaApi(new Date())
  try {
    const [cabeca, pagina] = await Promise.all([
      obterFechamento(id, parceiroQuery()),
      linhasDoFechamento(id, null, parceiroQuery()),
    ])
    if (idNoLink.value !== id) return
    fechamento.value = cabeca
    linhas.value = pagina.itens
    proximoCursor.value = pagina.proximoCursor ?? null
  } catch (err) {
    if (idNoLink.value !== id) return
    fechamento.value = null
    const lido = lerErroDoFinanceiro(err, t('financeiro.repasse.fechamentos.detalhe.erro'))
    erro.value =
      lido.status === 403
        ? t('financeiro.repasse.fechamentos.detalhe.naoEncontrado')
        : lido.mensagem
  } finally {
    carregando.value = false
  }
}

async function carregarMais() {
  const f = fechamento.value
  if (!f || !proximoCursor.value) return
  carregandoMais.value = true
  try {
    const pagina = await linhasDoFechamento(f.id, proximoCursor.value, parceiroQuery())
    linhas.value = [...linhas.value, ...pagina.itens]
    proximoCursor.value = pagina.proximoCursor ?? null
  } catch (err) {
    if (err instanceof ApiError && err.codigo === 'CURSOR_INVALIDO') void carregar(f.id)
  } finally {
    carregandoMais.value = false
  }
}

/* ------------------------------------------------------------------------------- a tela */

const SELO: Record<StatusDoFechamento, string> = {
  ABERTO: 'ui-selo--atencao',
  FECHADO: 'ui-selo--contorno',
  PAGO: 'ui-selo--ok',
  CANCELADO: 'ui-selo--contorno',
}

const periodo = computed(() =>
  fechamento.value
    ? t('financeiro.repasse.fechamentos.periodo', {
        de: rotulos.dia(fechamento.value.inicio),
        ate: rotulos.dia(fechamento.value.fim),
      })
    : '',
)

/** Só fecha depois que o período acabou (fim antes de hoje). */
const emAndamento = computed(() => Boolean(fechamento.value && fechamento.value.fim >= hoje.value))
const podeFecharEm = computed(() =>
  fechamento.value ? somarDias(fechamento.value.fim, 1) : hoje.value,
)
/** "Você poderá fechar a partir de amanhã" (ou do dia, se o fim for depois de hoje). */
const textoEmAndamento = computed(() =>
  podeFecharEm.value === somarDias(hoje.value, 1)
    ? t('financeiro.repasse.fechamentos.detalhe.emAndamentoAmanha')
    : t('financeiro.repasse.fechamentos.detalhe.emAndamento', {
        dia: rotulos.dia(podeFecharEm.value),
      }),
)

function regraDaLinha(linha: LinhaDoFechamento) {
  const r = linha.regra
  if (!r) return ''
  const valor =
    r.modo === 'PERCENTUAL'
      ? t('financeiro.repasse.regras.percentualDoRecebido', {
          pct: ((r.percentualBp ?? 0) / 100).toLocaleString(rotulos.intl(), {
            maximumFractionDigits: 2,
          }),
        })
      : t('financeiro.repasse.regras.valorPorUnidade', { valor: reais(r.valorFixoCentavos ?? 0) })
  return `${valor} · ${t(`financeiro.repasse.regras.alvo.${r.alvo}`)}`
}

/* ------------------------------------------------------------------ recalcular e fechar */

const modo = ref<'ver' | 'fechar' | 'pagar' | 'cancelar'>('ver')
const salvando = ref(false)
const erroDaAcao = ref('')
const dicaDaAcao = ref('')
/** O fechamento mais recente, quando o cancelamento deste vem fora de ordem. */
const maisRecenteId = ref<string | null>(null)

function limparAcao() {
  erroDaAcao.value = ''
  dicaDaAcao.value = ''
  maisRecenteId.value = null
}

function irPara(novo: typeof modo.value) {
  limparAcao()
  modo.value = novo
}

async function recalcular() {
  const f = fechamento.value
  if (!f || salvando.value) return
  salvando.value = true
  limparAcao()
  try {
    await recalcularFechamento(f.id, parceiroQuery())
    await carregar(f.id)
    toast.add({
      severity: 'success',
      summary: t('financeiro.repasse.fechamentos.detalhe.recalculado'),
      life: 3000,
    })
    emit('mudou')
  } catch (err) {
    erroDaAcao.value = lerErroDoFinanceiro(err, t('financeiro.repasse.fechamentos.erro')).mensagem
  } finally {
    salvando.value = false
  }
}

async function fechar() {
  const f = fechamento.value
  if (!f || salvando.value) return
  salvando.value = true
  limparAcao()
  try {
    fechamento.value = await fecharFechamento(f.id, f.totalCentavos, parceiroQuery())
    toast.add({
      severity: 'success',
      summary: t('financeiro.repasse.fechamentos.detalhe.fechado'),
      life: 3000,
    })
    modo.value = 'ver'
    emit('mudou')
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.repasse.fechamentos.erro'))
    if (lido.codigo === 'FINANCEIRO_ALTERADO') {
      const novo = Number(lido.detalhes.totalCentavos)
      await carregar(f.id)
      modo.value = 'ver'
      erroDaAcao.value = Number.isFinite(novo)
        ? t('financeiro.repasse.fechamentos.detalhe.alterado', { total: reais(novo) })
        : t('financeiro.repasse.fechamentos.detalhe.alteradoSemTotal')
    } else if (lido.codigo === 'REPASSE_PERIODO_EM_ANDAMENTO') {
      erroDaAcao.value = textoEmAndamento.value
    } else if (lido.codigo === 'REPASSE_TOTAL_NEGATIVO') {
      erroDaAcao.value = t('financeiro.repasse.fechamentos.detalhe.negativo')
    } else if (lido.codigo === 'REPASSE_NAO_ABERTO') {
      await carregar(f.id)
      modo.value = 'ver'
      erroDaAcao.value = t('financeiro.repasse.fechamentos.detalhe.naoAberto')
    } else {
      erroDaAcao.value = lido.mensagem
    }
  } finally {
    salvando.value = false
  }
}

/* --------------------------------------------------------------------------------- pagar */

const forma = ref<FormaDePagarRepasse>('PIX')
const contas = ref<ContaFinanceira[] | null>(null)
const contaId = ref<string | null>(null)
const dataDoPagamento = ref<Date>(dataDoDia(hoje.value))

async function prepararPagamento() {
  irPara('pagar')
  forma.value = 'PIX'
  dataDoPagamento.value = dataDoDia(hoje.value)
  if (contas.value) return
  try {
    const lista = (await listarContasFinanceiras(parceiroQuery())).filter(
      (c) => c.ativa && (c.tipo === 'BANCO' || c.tipo === 'OUTRA'),
    )
    contas.value = lista
    contaId.value = (lista.find((c) => c.tipo === 'BANCO' && c.padrao) ?? lista[0])?.id ?? null
  } catch {
    contas.value = []
  }
}

const opcoesDeForma = computed(() =>
  FORMAS_DE_PAGAR_REPASSE.map((valor) => ({
    valor,
    rotulo: t(`financeiro.repasse.fechamentos.pagar.forma.${valor}`),
  })),
)
const opcoesDeConta = computed(() =>
  (contas.value ?? []).map((c) => ({
    valor: c.id,
    rotulo: c.padrao
      ? t('financeiro.repasse.fechamentos.pagar.contaPadrao', { nome: c.nome })
      : c.nome,
  })),
)
const emDinheiro = computed(() => forma.value === 'DINHEIRO')

async function pagar() {
  const f = fechamento.value
  if (!f || salvando.value) return
  salvando.value = true
  limparAcao()
  try {
    fechamento.value = await pagarFechamento(
      f.id,
      emDinheiro.value
        ? { forma: 'DINHEIRO' }
        : {
            forma: forma.value,
            ...(contaId.value ? { contaFinanceiraId: contaId.value } : {}),
            dataDoPagamento: diaDaApi(dataDoPagamento.value),
          },
      parceiroQuery(),
    )
    toast.add({
      severity: 'success',
      summary: t('financeiro.repasse.fechamentos.pagar.feito'),
      life: 3500,
    })
    modo.value = 'ver'
    emit('mudou')
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.repasse.fechamentos.erro'))
    const reason = lido.reason || String(lido.detalhes.reason ?? '')
    if (lido.codigo === 'CAIXA_NAO_ABERTO') {
      erroDaAcao.value = t('financeiro.repasse.fechamentos.pagar.caixaFechado')
    } else if (lido.codigo === 'SANGRIA_ACIMA_DO_SALDO') {
      erroDaAcao.value = t('financeiro.repasse.fechamentos.pagar.semDinheiro')
    } else if (lido.codigo === 'REPASSE_NAO_CONFERIDO') {
      erroDaAcao.value = t('financeiro.repasse.fechamentos.pagar.naoConferido')
    } else if (lido.codigo === 'FINANCEIRO_CONGELADO') {
      await carregar(f.id)
      modo.value = 'ver'
      erroDaAcao.value = t('financeiro.repasse.fechamentos.detalhe.congelado')
    } else if (lido.codigo === 'FINANCEIRO_CONTA_INVALIDA' && reason) {
      erroDaAcao.value = t(`financeiro.repasse.fechamentos.pagar.conta.${reason}`, lido.mensagem)
    } else {
      erroDaAcao.value = lido.mensagem
    }
  } finally {
    salvando.value = false
  }
}

/* ------------------------------------------------------------------------------ cancelar */

const motivo = ref('')
const tentouCancelar = ref(false)
const tamanho = computed(() => motivo.value.trim().length)
const motivoCurto = computed(
  () => tentouCancelar.value && tamanho.value < MOTIVO_DO_CANCELAMENTO_DO_REPASSE_MIN,
)

function prepararCancelamento() {
  irPara('cancelar')
  motivo.value = ''
  tentouCancelar.value = false
}

async function cancelar() {
  const f = fechamento.value
  tentouCancelar.value = true
  if (!f || salvando.value || tamanho.value < MOTIVO_DO_CANCELAMENTO_DO_REPASSE_MIN) return
  salvando.value = true
  limparAcao()
  try {
    fechamento.value = await cancelarFechamento(f.id, motivo.value.trim(), parceiroQuery())
    toast.add({
      severity: 'success',
      summary: t('financeiro.repasse.fechamentos.cancelar.feito'),
      life: 3500,
    })
    modo.value = 'ver'
    emit('mudou')
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.repasse.fechamentos.erro'))
    if (lido.codigo === 'REPASSE_FORA_DE_ORDEM') {
      erroDaAcao.value = t('financeiro.repasse.fechamentos.cancelar.foraDeOrdem')
      maisRecenteId.value =
        typeof lido.detalhes.fechamentoId === 'string' ? lido.detalhes.fechamentoId : null
    } else if (lido.codigo === 'FINANCEIRO_CONGELADO') {
      await carregar(f.id)
      modo.value = 'ver'
      erroDaAcao.value = t('financeiro.repasse.fechamentos.detalhe.congelado')
    } else {
      erroDaAcao.value = lido.mensagem
    }
  } finally {
    salvando.value = false
  }
}

function abrirMaisRecente() {
  if (!maisRecenteId.value) return
  void router.replace({ query: { ...route.query, fechamento: maisRecenteId.value } })
}

watch(
  idNoLink,
  (id) => {
    modo.value = 'ver'
    limparAcao()
    if (id) void carregar(id)
  },
  { immediate: true },
)

const titulo = computed(() => {
  const f = fechamento.value
  if (!f) return t('financeiro.repasse.fechamentos.detalhe.titulo')
  return t('financeiro.repasse.fechamentos.detalhe.tituloDe', { nome: f.profissional.nome })
})
</script>

<template>
  <CadastroGaveta v-model:visible="aberta" :titulo="titulo" icone="ph ph-handshake" largura="36rem">
    <div v-if="carregando && !fechamento" class="fg" aria-busy="true">
      <Skeleton width="60%" height="1.2rem" />
      <Skeleton width="100%" height="5rem" />
    </div>

    <p v-else-if="erro" class="eg__erro" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erro }}</span>
    </p>

    <div
      v-else-if="fechamento"
      class="fg"
      :data-fechamento="fechamento.id"
      :data-status="fechamento.status"
    >
      <!-- O cabeçalho -->
      <section class="fg__cabeca">
        <span class="fg__cabeca-texto">
          <span class="fg__linha-selos">
            <span class="ui-selo" :class="SELO[fechamento.status]" data-selo>{{
              t(`financeiro.repasse.fechamentos.status.${fechamento.status}`)
            }}</span>
          </span>
          <strong data-periodo>{{ periodo }}</strong>
          <span
            v-if="fechamento.status === 'CANCELADO' && fechamento.motivoCancelamento"
            class="fg__meta"
            >{{ fechamento.motivoCancelamento }}</span
          >
          <span v-else-if="fechamento.status === 'PAGO' && fechamento.pagoEm" class="fg__meta">{{
            t('financeiro.repasse.fechamentos.pagoEm', {
              quando: rotulos.diaEHora(fechamento.pagoEm),
            })
          }}</span>
        </span>
        <dl class="fg__totais">
          <div>
            <dt>{{ t('financeiro.repasse.fechamentos.base') }}</dt>
            <dd class="ui-num">{{ reais(fechamento.baseCentavos) }}</dd>
          </div>
          <div class="fg__total">
            <dt>{{ t('financeiro.repasse.fechamentos.total') }}</dt>
            <dd class="ui-num" :class="{ fg__negativo: fechamento.totalCentavos < 0 }" data-total>
              {{ reais(fechamento.totalCentavos) }}
            </dd>
          </div>
        </dl>
      </section>

      <p v-if="fechamento.status === 'ABERTO' && emAndamento" class="fg__aviso" data-em-andamento>
        <i class="ph ph-calendar-dots" aria-hidden="true" />
        <span>{{ textoEmAndamento }}</span>
      </p>

      <div v-if="erroDaAcao" class="fg__erro" role="alert" data-erro-acao>
        <p class="eg__erro">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erroDaAcao }}</span>
        </p>
        <p v-if="dicaDaAcao" class="eg__dica">{{ dicaDaAcao }}</p>
        <Button
          v-if="maisRecenteId"
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-arrow-square-out"
          :label="t('financeiro.repasse.fechamentos.cancelar.abrirMaisRecente')"
          data-mais-recente
          @click="abrirMaisRecente"
        />
      </div>

      <!-- Fechar: a confirmação com o total que vai junto -->
      <section v-if="modo === 'fechar'" class="fg__confirmar" data-confirmar-fechar>
        <i class="ph ph-lock-simple" aria-hidden="true" />
        <span>{{
          t('financeiro.repasse.fechamentos.detalhe.confirmarFechar', {
            total: reais(fechamento.totalCentavos),
          })
        }}</span>
      </section>

      <!-- Pagar -->
      <form
        v-else-if="modo === 'pagar'"
        id="pagar-repasse"
        class="eg fg__form"
        novalidate
        data-pagar
        @submit.prevent="pagar"
      >
        <div class="eg__secao">
          <span id="fg-forma" class="eg__rotulo">{{
            t('financeiro.repasse.fechamentos.pagar.como')
          }}</span>
          <SelectButton
            v-model="forma"
            :options="opcoesDeForma"
            option-label="rotulo"
            option-value="valor"
            :allow-empty="false"
            aria-labelledby="fg-forma"
            :disabled="salvando"
            data-forma
          />
        </div>
        <p v-if="emDinheiro" class="eg__dica" data-dinheiro>
          {{ t('financeiro.repasse.fechamentos.pagar.dinheiroDica') }}
        </p>
        <template v-else>
          <div class="eg__secao">
            <label class="eg__rotulo" for="fg-conta">{{
              t('financeiro.repasse.fechamentos.pagar.deOnde')
            }}</label>
            <Select
              v-model="contaId"
              input-id="fg-conta"
              :options="opcoesDeConta"
              option-label="rotulo"
              option-value="valor"
              :placeholder="t('financeiro.repasse.fechamentos.pagar.contaEscolha')"
              :loading="contas === null"
              :disabled="salvando || contas === null"
              data-conta
            />
          </div>
          <div class="eg__secao">
            <span id="fg-data" class="eg__rotulo">{{
              t('financeiro.repasse.fechamentos.pagar.quando')
            }}</span>
            <DatePicker
              v-model="dataDoPagamento"
              inline
              :max-date="dataDoDia(hoje)"
              :min-date="dataDoDia(fechamento.fim)"
              aria-labelledby="fg-data"
              :disabled="salvando"
              class="fg__calendario"
            />
          </div>
        </template>
      </form>

      <!-- Cancelar -->
      <form
        v-else-if="modo === 'cancelar'"
        id="cancelar-repasse"
        class="eg fg__form"
        novalidate
        data-cancelar-form
        @submit.prevent="cancelar"
      >
        <p class="fg__aviso">
          <i class="ph ph-warning" aria-hidden="true" />
          <span>{{
            fechamento.status === 'PAGO'
              ? t('financeiro.repasse.fechamentos.cancelar.avisoPago')
              : t('financeiro.repasse.fechamentos.cancelar.aviso')
          }}</span>
        </p>
        <div class="eg__secao">
          <label class="eg__rotulo" for="fg-motivo">{{
            t('financeiro.repasse.fechamentos.cancelar.motivo')
          }}</label>
          <Textarea
            id="fg-motivo"
            v-model="motivo"
            rows="2"
            auto-resize
            :maxlength="MOTIVO_DO_CANCELAMENTO_DO_REPASSE_MAX"
            :invalid="motivoCurto"
            :disabled="salvando"
          />
          <small v-if="motivoCurto" class="eg__invalido">{{
            t('financeiro.repasse.fechamentos.cancelar.motivoCurto', {
              min: MOTIVO_DO_CANCELAMENTO_DO_REPASSE_MIN,
              max: MOTIVO_DO_CANCELAMENTO_DO_REPASSE_MAX,
            })
          }}</small>
          <small v-else class="eg__dica"
            >{{ tamanho }}/{{ MOTIVO_DO_CANCELAMENTO_DO_REPASSE_MAX }}</small
          >
        </div>
      </form>

      <!-- As linhas -->
      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">
          {{
            t('financeiro.repasse.fechamentos.linhas', { n: fechamento.linhas }, fechamento.linhas)
          }}
        </h3>
        <p v-if="!linhas.length" class="eg__dica">
          {{ t('financeiro.repasse.fechamentos.semLinhas') }}
        </p>
        <ul v-else class="ui-lista fg__linhas">
          <li
            v-for="linha in linhas"
            :key="linha.id"
            class="ui-linha fg__linha"
            :class="{ 'fg__linha--estorno': linha.valorCentavos < 0 }"
            :data-linha="linha.id"
          >
            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo">
                {{ linha.descricao }}
                <span v-if="linha.quantidade !== 1" class="fg__qtd">× {{ linha.quantidade }}</span>
                <span v-if="linha.valorCentavos < 0" class="ui-selo ui-selo--risco" data-estorno>{{
                  t('financeiro.repasse.fechamentos.estorno')
                }}</span>
              </strong>
              <span class="ui-linha__meta">
                {{ t('financeiro.notas.contaNumero', { numero: linha.comanda.numero }) }}
                <template v-if="linha.comanda.competencia">
                  · {{ rotulos.dia(linha.comanda.competencia) }}</template
                >
                <template v-if="regraDaLinha(linha)"> · {{ regraDaLinha(linha) }}</template>
              </span>
            </span>
            <span class="fg__valores">
              <strong class="ui-num" :class="{ fg__negativo: linha.valorCentavos < 0 }">{{
                reais(linha.valorCentavos)
              }}</strong>
              <small class="ui-num">{{
                t('financeiro.repasse.fechamentos.sobre', { base: reais(linha.baseCentavos) })
              }}</small>
            </span>
          </li>
        </ul>
        <Button
          v-if="proximoCursor"
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-arrow-down"
          :label="t('financeiro.notas.carregarMais')"
          :loading="carregandoMais"
          @click="carregarMais"
        />
      </section>
    </div>

    <template #pe>
      <template v-if="fechamento && modo !== 'ver'">
        <Button
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-arrow-left"
          :label="t('cadastro.novo.voltar')"
          :disabled="salvando"
          @click="irPara('ver')"
        />
        <Button
          v-if="modo === 'fechar'"
          type="button"
          icon="ph ph-lock-simple"
          :label="t('financeiro.repasse.fechamentos.detalhe.simFechar')"
          :loading="salvando"
          data-sim-fechar
          @click="fechar"
        />
        <Button
          v-else-if="modo === 'pagar'"
          type="submit"
          form="pagar-repasse"
          icon="ph ph-hand-coins"
          :label="
            t('financeiro.repasse.fechamentos.pagar.botao', {
              total: reais(fechamento.totalCentavos),
            })
          "
          :loading="salvando"
          :disabled="!emDinheiro && contas === null"
          data-sim-pagar
        />
        <Button
          v-else
          type="submit"
          form="cancelar-repasse"
          severity="danger"
          icon="ph ph-prohibit"
          :label="t('financeiro.repasse.fechamentos.cancelar.sim')"
          :loading="salvando"
          data-sim-cancelar
        />
      </template>
      <template v-else-if="fechamento && podeGerir && fechamento.status !== 'CANCELADO'">
        <Button
          type="button"
          severity="danger"
          outlined
          icon="ph ph-prohibit"
          :label="t('financeiro.repasse.fechamentos.cancelar.botao')"
          :disabled="salvando"
          data-cancelar
          @click="prepararCancelamento"
        />
        <Button
          v-if="fechamento.status === 'ABERTO'"
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-arrows-clockwise"
          :label="t('financeiro.repasse.fechamentos.detalhe.recalcular')"
          :loading="salvando"
          data-recalcular
          @click="recalcular"
        />
        <Button
          v-if="fechamento.status === 'ABERTO' && !emAndamento"
          type="button"
          icon="ph ph-lock-simple"
          :label="t('financeiro.repasse.fechamentos.detalhe.fechar')"
          :disabled="salvando"
          data-fechar
          @click="irPara('fechar')"
        />
        <Button
          v-if="fechamento.status === 'FECHADO' && fechamento.totalCentavos > 0"
          type="button"
          icon="ph ph-hand-coins"
          :label="t('financeiro.repasse.fechamentos.pagar.abrir')"
          :disabled="salvando"
          data-pagar-abrir
          @click="prepararPagamento"
        />
      </template>
      <Button
        v-else
        type="button"
        severity="secondary"
        outlined
        :label="t('financeiro.notas.detalhe.fechar')"
        @click="aberta = false"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.fg {
  display: grid;
  gap: 1rem;
}

.fg__cabeca {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 1.25rem;
  padding: 0.85rem 1rem;
  border: 1px solid var(--linha);
  border-radius: 0.9rem;
}

.fg__cabeca-texto {
  display: grid;
  gap: 0.3rem;
  min-width: 0;
}

.fg__linha-selos {
  display: inline-flex;
  gap: 0.4rem;
}

[data-status='CANCELADO'] [data-selo] {
  text-decoration: line-through;
}

.fg__meta {
  color: var(--tinta-2);
  font-size: 0.875rem;
}

.fg__totais {
  display: flex;
  gap: 1.25rem;
  margin: 0;
}

.fg__totais div {
  display: grid;
  justify-items: end;
}

.fg__totais dt {
  color: var(--tinta-2);
  font-size: 0.8rem;
}

.fg__totais dd {
  margin: 0;
  color: var(--tinta);
  font-weight: 600;
}

.fg__total dd {
  font-size: 1.15rem;
  font-weight: 700;
}

.fg__negativo {
  color: var(--risco-tinta) !important;
}

.fg__aviso,
.fg__confirmar {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  padding: 0.65rem 0.85rem;
  border-radius: 0.8rem;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
  font-size: 0.9rem;
}

.fg__confirmar {
  background: var(--ok-fundo);
  color: var(--ok-tinta);
  font-weight: 600;
}

.fg__aviso i,
.fg__confirmar i {
  margin-top: 2px;
}

.fg__erro {
  display: grid;
  gap: 0.4rem;
  justify-items: start;
}

.fg__form {
  padding: 0.85rem 1rem;
  border: 1px solid var(--linha);
  border-radius: 0.9rem;
}

.fg__calendario {
  width: 100%;
}

.fg__linha {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.75rem;
}

.fg__linha--estorno {
  background: color-mix(in oklab, var(--risco-fundo) 45%, transparent);
}

.fg__qtd {
  color: var(--tinta-2);
  font-weight: 500;
}

.fg__valores {
  display: grid;
  justify-items: end;
  gap: 0.1rem;
}

.fg__valores small {
  color: var(--tinta-2);
  font-size: 0.78rem;
}
</style>
