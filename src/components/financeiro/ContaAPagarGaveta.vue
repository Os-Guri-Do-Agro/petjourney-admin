<script setup lang="ts">
/**
 * Uma conta a pagar (PJ-9RZ3XY): o que é, quanto já saiu e quanto falta, e cada parcela com o
 * vencimento (e o aviso quando cai fora do dia útil, sem mudar a data), o valor, a situação e o
 * código do boleto ou do Pix para copiar.
 *
 * - **Editar** (financeiro.gerir): descrição, fornecedor, documento e observação; a categoria e o
 *   mês do resultado só sem parcela paga. Vai com a `versao` lida: outra pessoa mexeu antes,
 *   `FINANCEIRO_ALTERADO`, e a gaveta oferece recarregar.
 * - **A parcela:** vencimento e código; o valor só sem parcela paga. O número de parcelas não muda.
 * - **Cancelar a conta:** com o motivo (3 a 300 letras).
 * - **Pagar** (PJ-DBB4R0): na parcela aberta, o formulário de pagar (`PagarParcela`) no lugar da
 *   conta, com o total que sai no botão. **Estornar** o pagamento pede o motivo (10 a 300) e a
 *   parcela volta a aberta; o valor dela não muda mais (`TEVE_PAGAMENTO`).
 * - **O boleto e a nota** (PJ-KVI0J5): os anexos embaixo das parcelas.
 */
import AutoComplete from 'primevue/autocomplete'
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import Skeleton from 'primevue/skeleton'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { useListaAoClicar } from '@/components/cadastro/useListaAoClicar'
import { useAvisoDoVencimento } from '@/components/financeiro/a-pagar'
import AnexosDaContaAPagar from '@/components/financeiro/AnexosDaContaAPagar.vue'
import PagarParcela from '@/components/financeiro/PagarParcela.vue'
import {
  centavosDeReais,
  dataDoDia,
  diaDaApi,
  lerErroDoFinanceiro,
  reaisDeCentavos,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  cancelarContaAPagar,
  DESCRICAO_DA_CONTA_A_PAGAR_MAX,
  DOCUMENTO_DA_CONTA_A_PAGAR_MAX,
  editarContaAPagar,
  editarParcelaAPagar,
  ehPixCopiaECola,
  estornarPagamentoAPagar,
  MOTIVO_DO_CANCELAMENTO_A_PAGAR_MAX,
  MOTIVO_DO_CANCELAMENTO_A_PAGAR_MIN,
  MOTIVO_DO_ESTORNO_A_PAGAR_MAX,
  MOTIVO_DO_ESTORNO_A_PAGAR_MIN,
  OBSERVACAO_DA_CONTA_A_PAGAR_MAX,
  obterContaAPagar,
  type AnexoDaContaAPagar,
  type ContaAPagar,
  type EdicaoDaContaAPagar,
  type EdicaoDaParcelaAPagar,
  type ParcelaAPagar,
} from '@/service/parceiro/financeiro-a-pagar-service'
import {
  GRUPOS_DO_DRE,
  listarFornecedores,
  type Categoria,
  type Fornecedor,
} from '@/service/parceiro/financeiro-service'

const props = withDefaults(
  defineProps<{
    contaId: string | null
    categorias?: Categoria[]
    podeGerir: boolean
    /** `AAAA-MM-DD` de hoje na clínica (o dia padrão do pagamento). */
    hoje: string
  }>(),
  { categorias: () => [] },
)
const emit = defineEmits<{ mudou: [conta: ContaAPagar] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const { reais, intl } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()
const avisoDoVencimento = useAvisoDoVencimento()

const conta = ref<ContaAPagar | null>(null)
const carregando = ref(false)
const erroDaLeitura = ref('')
const modo = ref<'ver' | 'editar' | 'cancelar' | 'pagar' | 'estornar'>('ver')
const salvando = ref(false)
const erro = ref('')
const alterada = ref(false)
/** O porquê da recusa, quando a frase da API não diz o que fazer. */
const motivoDoErro = ref('')
/** O erro do "Editar parcela" aparece no bloco da parcela, perto do campo; o resto, no fim. */
const erroNaParcela = ref(false)

let pedido = 0
async function carregar() {
  const id = props.contaId
  if (!id) return
  const atual = ++pedido
  carregando.value = true
  erroDaLeitura.value = ''
  try {
    const lida = await obterContaAPagar(id, parceiroQuery())
    if (atual !== pedido) return
    conta.value = lida
  } catch (err) {
    if (atual !== pedido) return
    erroDaLeitura.value = lerErroDoFinanceiro(err, t('financeiro.aPagar.conta.erro')).mensagem
  } finally {
    if (atual === pedido) carregando.value = false
  }
}

function limpar() {
  erroNaParcela.value = false
  modo.value = 'ver'
  erro.value = ''
  alterada.value = false
  motivoDoErro.value = ''
  parcelaEmEdicao.value = null
  parcelaAlvo.value = null
}

const cancelada = computed(() => conta.value?.situacao === 'CANCELADA')
const temPaga = computed(() => conta.value?.parcelas.some((p) => p.situacao === 'PAGA') ?? false)
const podeMexer = computed(() => props.podeGerir && Boolean(conta.value) && !cancelada.value)

const SELO: Record<ParcelaAPagar['situacao'], string> = {
  ABERTA: 'ui-selo--contorno',
  VENCIDA: 'ui-selo--risco',
  PAGA: 'ui-selo--ok',
  CANCELADA: 'ui-selo--contorno',
}

function seloDaParcela(parcela: ParcelaAPagar) {
  if (parcela.situacao === 'VENCIDA') {
    return t('financeiro.aPagar.atraso', parcela.diasDeAtraso)
  }
  return t(`financeiro.aPagar.situacao.${parcela.situacao}`)
}

function aposSalvar(salva: ContaAPagar, aviso: string) {
  conta.value = salva
  toast.add({ severity: 'success', summary: aviso, life: 3000 })
  emit('mudou', salva)
}

function lerErro(err: unknown, generico: string) {
  if (modo.value !== 'ver') erroNaParcela.value = false
  const lido = lerErroDoFinanceiro(err, generico)
  erro.value = lido.mensagem
  alterada.value =
    lido.codigo === 'FINANCEIRO_ALTERADO' ||
    lido.codigo === 'CONTA_A_PAGAR_CANCELADA' ||
    lido.codigo === 'LANCAMENTO_JA_ESTORNADO'
  const reason = lido.reason || String(lido.detalhes.reason ?? '')
  motivoDoErro.value =
    lido.codigo === 'CONTA_A_PAGAR_NAO_EDITAVEL' &&
    ['TEVE_PAGAMENTO', 'COM_PAGAMENTO'].includes(reason)
      ? t(`financeiro.aPagar.conta.motivoDaRecusa.${reason}`)
      : ''
}

async function recarregar() {
  limpar()
  await carregar()
}

/** Anexou ou removeu: a conta guarda a lista nova e a lista de parcelas relê (o clipe). */
function aoMudarAnexos(anexos: AnexoDaContaAPagar[]) {
  if (!conta.value) return
  conta.value = { ...conta.value, anexos }
  emit('mudou', conta.value)
}

/* --------------------------------------------------------------------- pagar e estornar */

const parcelaAlvo = ref<ParcelaAPagar | null>(null)
const formulario = ref<InstanceType<typeof PagarParcela> | null>(null)

function pagar(parcela: ParcelaAPagar) {
  parcelaAlvo.value = parcela
  erro.value = ''
  motivoDoErro.value = ''
  modo.value = 'pagar'
}

function aoPagar(paga: ContaAPagar) {
  aposSalvar(paga, t('financeiro.aPagar.pagar.paga'))
  parcelaAlvo.value = null
  modo.value = 'ver'
}

const motivoDoEstorno = ref('')
const tentouEstornar = ref(false)
const estornoCurto = computed(
  () => motivoDoEstorno.value.trim().length < MOTIVO_DO_ESTORNO_A_PAGAR_MIN,
)

function pedirEstorno(parcela: ParcelaAPagar) {
  parcelaAlvo.value = parcela
  motivoDoEstorno.value = ''
  tentouEstornar.value = false
  erro.value = ''
  motivoDoErro.value = ''
  modo.value = 'estornar'
}

async function estornar() {
  const lancamentoId = parcelaAlvo.value?.pagamento?.lancamentoId
  tentouEstornar.value = true
  if (!lancamentoId || estornoCurto.value || salvando.value) return
  salvando.value = true
  erro.value = ''
  try {
    aposSalvar(
      await estornarPagamentoAPagar(lancamentoId, motivoDoEstorno.value.trim(), parceiroQuery()),
      t('financeiro.aPagar.pagar.estornado'),
    )
    parcelaAlvo.value = null
    modo.value = 'ver'
  } catch (err) {
    lerErro(err, t('financeiro.aPagar.pagar.erroAoEstornar'))
  } finally {
    salvando.value = false
  }
}

/* ----------------------------------------------------------------------- copiar o código */

async function copiar(texto: string) {
  try {
    await navigator.clipboard.writeText(texto)
    toast.add({ severity: 'success', summary: t('financeiro.aPagar.conta.copiado'), life: 2500 })
  } catch {
    toast.add({ severity: 'warn', summary: t('financeiro.mandarRecibo.naoCopiou'), life: 4000 })
  }
}

/* ------------------------------------------------------------------------- editar a conta */

const descricao = ref('')
const fornecedor = ref<Fornecedor | { id: string; nome: string } | string | null>(null)
const categoria = ref<string | null>(null)
const competencia = ref<Date>(new Date())
const documento = ref('')
const observacao = ref('')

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

const opcoesDeCategoria = computed(() =>
  GRUPOS_DO_DRE.filter((grupo) => grupo !== 'RECEITA')
    .map((grupo) => ({
      rotulo: t(`financeiro.planoDeContas.grupos.${grupo}.titulo`),
      itens: props.categorias
        .filter((c) => c.grupo === grupo && (c.ativa || c.id === categoria.value))
        .map((c) => ({ valor: c.id, rotulo: c.nome })),
    }))
    .filter((grupo) => grupo.itens.length),
)

function editar() {
  const c = conta.value
  if (!c) return
  descricao.value = c.descricao
  fornecedor.value = c.fornecedor ? { id: c.fornecedor.id, nome: c.fornecedor.nome } : null
  categoria.value = c.categoria.id
  competencia.value = dataDoDia(c.competencia)
  documento.value = c.numeroDocumento ?? ''
  observacao.value = c.observacao ?? ''
  erro.value = ''
  modo.value = 'editar'
}

const faltaDescricao = computed(() => modo.value === 'editar' && !descricao.value.trim())

async function salvarEdicao() {
  const c = conta.value
  if (!c || faltaDescricao.value || salvando.value) return
  const corpo: EdicaoDaContaAPagar = { versao: c.versao }
  if (descricao.value.trim() !== c.descricao) corpo.descricao = descricao.value.trim()
  const fornecedorId =
    fornecedor.value && typeof fornecedor.value === 'object' ? fornecedor.value.id : null
  if (fornecedorId !== (c.fornecedor?.id ?? null)) corpo.fornecedorId = fornecedorId
  if ((documento.value.trim() || null) !== (c.numeroDocumento ?? null)) {
    corpo.numeroDocumento = documento.value.trim() || null
  }
  if ((observacao.value.trim() || null) !== (c.observacao ?? null)) {
    corpo.observacao = observacao.value.trim() || null
  }
  if (!temPaga.value) {
    if (categoria.value && categoria.value !== c.categoria.id) corpo.categoriaId = categoria.value
    const mes = diaDaApi(new Date(competencia.value.getFullYear(), competencia.value.getMonth(), 1))
    if (mes.slice(0, 7) !== c.competencia.slice(0, 7)) corpo.competencia = mes
  }
  if (Object.keys(corpo).length === 1) {
    modo.value = 'ver'
    return
  }
  salvando.value = true
  erro.value = ''
  try {
    aposSalvar(
      await editarContaAPagar(c.id, corpo, parceiroQuery()),
      t('financeiro.aPagar.conta.salva'),
    )
    modo.value = 'ver'
  } catch (err) {
    lerErro(err, t('financeiro.aPagar.conta.erroAoSalvar'))
  } finally {
    salvando.value = false
  }
}

/* ----------------------------------------------------------------------- editar a parcela */

const parcelaEmEdicao = ref<string | null>(null)
const novoVencimento = ref<Date | null>(null)
const novoValor = ref<number | null>(null)
const novoCodigo = ref('')

function editarParcela(parcela: ParcelaAPagar) {
  parcelaEmEdicao.value = parcela.id
  novoVencimento.value = dataDoDia(parcela.vencimento)
  novoValor.value = reaisDeCentavos(parcela.valorCentavos)
  novoCodigo.value = parcela.pixCopiaECola ?? parcela.linhaDigitavel ?? ''
  erro.value = ''
}

async function salvarParcela(parcela: ParcelaAPagar) {
  const c = conta.value
  if (!c || !novoVencimento.value || salvando.value) return
  const corpo: EdicaoDaParcelaAPagar = {}
  const dia = diaDaApi(novoVencimento.value)
  if (dia !== parcela.vencimento) corpo.vencimento = dia
  const valor = centavosDeReais(novoValor.value)
  if (!temPaga.value && valor && valor !== parcela.valorCentavos) corpo.valorCentavos = valor
  const codigo = novoCodigo.value.trim()
  const antes = parcela.pixCopiaECola ?? parcela.linhaDigitavel ?? ''
  if (codigo !== antes) {
    if (!codigo) {
      corpo.linhaDigitavel = null
      corpo.pixCopiaECola = null
    } else if (ehPixCopiaECola(codigo)) {
      corpo.pixCopiaECola = codigo
      corpo.linhaDigitavel = null
    } else {
      corpo.linhaDigitavel = codigo
      corpo.pixCopiaECola = null
    }
  }
  if (!Object.keys(corpo).length) {
    parcelaEmEdicao.value = null
    return
  }
  salvando.value = true
  erro.value = ''
  erroNaParcela.value = true
  try {
    aposSalvar(
      await editarParcelaAPagar(c.id, parcela.id, corpo, parceiroQuery()),
      t('financeiro.aPagar.conta.parcelaSalva'),
    )
    parcelaEmEdicao.value = null
  } catch (err) {
    lerErro(err, t('financeiro.aPagar.conta.erroAoSalvar'))
  } finally {
    salvando.value = false
  }
}

/* ------------------------------------------------------------------------------- cancelar */

const motivo = ref('')
const motivoCurto = computed(() => motivo.value.trim().length < MOTIVO_DO_CANCELAMENTO_A_PAGAR_MIN)
const tentouCancelar = ref(false)

function pedirCancelamento() {
  motivo.value = ''
  tentouCancelar.value = false
  erro.value = ''
  modo.value = 'cancelar'
}

async function cancelar() {
  const c = conta.value
  tentouCancelar.value = true
  if (!c || motivoCurto.value || salvando.value) return
  salvando.value = true
  erro.value = ''
  try {
    aposSalvar(
      await cancelarContaAPagar(c.id, motivo.value.trim(), parceiroQuery()),
      t('financeiro.aPagar.conta.canceladaAviso'),
    )
    modo.value = 'ver'
  } catch (err) {
    lerErro(err, t('financeiro.aPagar.conta.erroAoCancelar'))
  } finally {
    salvando.value = false
  }
}

/* Pode montar já aberta (o link com `?conta=`): os watchers vêm depois de tudo que eles limpam. */
watch(
  aberta,
  (agora) => {
    if (!agora) return
    conta.value = null
    limpar()
    void carregar()
  },
  { immediate: true },
)
watch(
  () => props.contaId,
  () => {
    if (aberta.value) {
      conta.value = null
      limpar()
      void carregar()
    }
  },
)

const titulo = computed(() => conta.value?.descricao ?? t('financeiro.aPagar.conta.titulo'))
</script>

<template>
  <CadastroGaveta v-model:visible="aberta" :titulo="titulo" icone="ph ph-receipt" largura="34rem">
    <div v-if="carregando && !conta" class="eg" aria-busy="true">
      <Skeleton width="60%" height="1.2rem" />
      <Skeleton width="100%" height="6rem" />
      <Skeleton width="100%" height="10rem" />
    </div>

    <p v-else-if="erroDaLeitura && !conta" class="eg__erro" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erroDaLeitura }}</span>
    </p>

    <div v-else-if="conta" class="eg cap" :data-conta-a-pagar="conta.id">
      <!-- Editar os dados -->
      <form
        v-if="modo === 'editar'"
        id="editar-a-pagar"
        class="eg"
        novalidate
        @submit.prevent="salvarEdicao"
      >
        <section class="eg__grupo">
          <div class="eg__secao">
            <label class="eg__rotulo" for="cap-descricao">{{
              t('financeiro.aPagar.lancar.descricao')
            }}</label>
            <InputText
              id="cap-descricao"
              v-model="descricao"
              :maxlength="DESCRICAO_DA_CONTA_A_PAGAR_MAX"
              :invalid="faltaDescricao"
              :disabled="salvando"
            />
          </div>
          <div class="eg__secao">
            <label class="eg__rotulo" for="cap-fornecedor">{{
              t('financeiro.aPagar.lancar.fornecedor')
            }}</label>
            <AutoComplete
              ref="campoDoFornecedor"
              v-model="fornecedor"
              input-id="cap-fornecedor"
              :suggestions="sugestoes"
              option-label="nome"
              force-selection
              :disabled="salvando"
              @complete="buscarFornecedores"
              @click="abrirLista"
              @keydown.down="abrirLista"
            />
          </div>
          <div class="eg__secao">
            <label class="eg__rotulo" for="cap-categoria">{{
              t('financeiro.aPagar.lancar.categoria')
            }}</label>
            <p v-if="temPaga" class="cap__fixo">{{ conta.categoria.nome }}</p>
            <Select
              v-else
              v-model="categoria"
              input-id="cap-categoria"
              :options="opcoesDeCategoria"
              option-label="rotulo"
              option-value="valor"
              option-group-label="rotulo"
              option-group-children="itens"
              :disabled="salvando"
            />
            <p v-if="temPaga" class="eg__dica">{{ t('financeiro.aPagar.conta.comPagamento') }}</p>
          </div>
          <div v-if="!temPaga" class="eg__secao">
            <span id="cap-competencia" class="eg__rotulo">{{
              t('financeiro.aPagar.lancar.competencia')
            }}</span>
            <DatePicker
              v-model="competencia"
              inline
              view="month"
              aria-labelledby="cap-competencia"
              :disabled="salvando"
              class="cap__mes"
            />
          </div>
          <div class="eg__secao">
            <label class="eg__rotulo" for="cap-documento">{{
              t('financeiro.aPagar.lancar.documento')
            }}</label>
            <InputText
              id="cap-documento"
              v-model="documento"
              :maxlength="DOCUMENTO_DA_CONTA_A_PAGAR_MAX"
              :disabled="salvando"
            />
          </div>
          <div class="eg__secao">
            <label class="eg__rotulo" for="cap-observacao">{{
              t('financeiro.aPagar.lancar.observacao')
            }}</label>
            <Textarea
              id="cap-observacao"
              v-model="observacao"
              rows="2"
              auto-resize
              :maxlength="OBSERVACAO_DA_CONTA_A_PAGAR_MAX"
              :disabled="salvando"
            />
          </div>
        </section>
      </form>

      <!-- Pagar a parcela -->
      <PagarParcela
        v-else-if="modo === 'pagar' && parcelaAlvo"
        ref="formulario"
        :conta="conta"
        :parcela="parcelaAlvo"
        :hoje="hoje"
        @paga="aoPagar"
        @recarregar="recarregar"
      />

      <!-- Estornar o pagamento -->
      <section v-else-if="modo === 'estornar' && parcelaAlvo" class="eg__grupo" data-estornar>
        <h3 class="eg__grupo-titulo">{{ t('financeiro.aPagar.pagar.estornarTitulo') }}</h3>
        <p class="eg__dica">
          {{
            t('financeiro.aPagar.pagar.estornarDica', {
              n: parcelaAlvo.numero,
              valor: reais(parcelaAlvo.pagamento?.valorPagoCentavos ?? 0),
            })
          }}
        </p>
        <div class="eg__secao">
          <label class="eg__rotulo" for="cap-motivo-estorno">{{
            t('financeiro.aPagar.conta.motivo')
          }}</label>
          <Textarea
            id="cap-motivo-estorno"
            v-model="motivoDoEstorno"
            rows="3"
            auto-resize
            :maxlength="MOTIVO_DO_ESTORNO_A_PAGAR_MAX"
            :invalid="tentouEstornar && estornoCurto"
            :disabled="salvando"
          />
          <small v-if="tentouEstornar && estornoCurto" class="eg__invalido">{{
            t('financeiro.aPagar.pagar.motivoCurto')
          }}</small>
        </div>
      </section>

      <!-- Cancelar a conta -->
      <section v-else-if="modo === 'cancelar'" class="eg__grupo" data-cancelar-conta>
        <h3 class="eg__grupo-titulo">{{ t('financeiro.aPagar.conta.cancelarTitulo') }}</h3>
        <p class="eg__dica">{{ t('financeiro.aPagar.conta.cancelarDica') }}</p>
        <div class="eg__secao">
          <label class="eg__rotulo" for="cap-motivo">{{
            t('financeiro.aPagar.conta.motivo')
          }}</label>
          <Textarea
            id="cap-motivo"
            v-model="motivo"
            rows="3"
            auto-resize
            :maxlength="MOTIVO_DO_CANCELAMENTO_A_PAGAR_MAX"
            :invalid="tentouCancelar && motivoCurto"
            :disabled="salvando"
          />
          <small v-if="tentouCancelar && motivoCurto" class="eg__invalido">{{
            t('financeiro.aPagar.conta.motivoCurto')
          }}</small>
        </div>
      </section>

      <!-- Ver -->
      <template v-else>
        <section class="eg__grupo cap__cabeca">
          <span
            class="ui-selo"
            :class="
              cancelada
                ? 'ui-selo--contorno'
                : conta.situacao === 'PAGA'
                  ? 'ui-selo--ok'
                  : 'ui-selo--atencao'
            "
            data-situacao-da-conta
          >
            {{ t(`financeiro.aPagar.situacaoDaConta.${conta.situacao}`) }}
          </span>
          <p class="eg__dica">
            {{
              [
                conta.fornecedor?.nome,
                conta.categoria.nome,
                t('financeiro.aPagar.lancar.noResultadoDe', {
                  mes: rotulos.mes(conta.competencia),
                }),
                conta.numeroDocumento,
              ]
                .filter(Boolean)
                .join(' · ')
            }}
          </p>
          <p v-if="conta.observacao" class="cap__observacao">{{ conta.observacao }}</p>
          <p
            v-if="cancelada && conta.motivoCancelamento"
            class="cap__cancelada"
            data-motivo-cancelamento
          >
            {{ t('financeiro.aPagar.conta.canceladaPor', { motivo: conta.motivoCancelamento }) }}
          </p>
        </section>

        <dl class="cap__valores">
          <div>
            <dt>{{ t('financeiro.aPagar.conta.total') }}</dt>
            <dd class="ui-num">{{ reais(conta.valorTotalCentavos) }}</dd>
          </div>
          <div>
            <dt>{{ t('financeiro.aPagar.conta.pago') }}</dt>
            <dd class="ui-num">{{ reais(conta.pagoCentavos) }}</dd>
          </div>
          <div>
            <dt>{{ t('financeiro.aPagar.conta.emAberto') }}</dt>
            <dd class="ui-num" data-em-aberto>{{ reais(conta.emAbertoCentavos) }}</dd>
          </div>
        </dl>

        <section class="eg__grupo">
          <h3 class="eg__grupo-titulo">
            {{ t('financeiro.aPagar.lancar.parcelas', conta.parcelas.length) }}
          </h3>
          <ul class="cap__parcelas">
            <li
              v-for="parcela in conta.parcelas"
              :key="parcela.id"
              class="cap__parcela"
              :data-parcela="parcela.numero"
            >
              <div class="cap__parcela-linha">
                <span class="cap__parcela-numero ui-num">{{ parcela.numero }}</span>
                <span class="cap__parcela-texto">
                  <strong>{{
                    t('financeiro.aPagar.venceEm', { dia: rotulos.dia(parcela.vencimento) })
                  }}</strong>
                  <small
                    v-if="
                      parcela.situacao !== 'PAGA' &&
                      parcela.situacao !== 'CANCELADA' &&
                      avisoDoVencimento(parcela.vencimento, parcela)
                    "
                    class="cap__aviso"
                    data-aviso-dia-util
                  >
                    <i class="ph ph-calendar-x" aria-hidden="true" />
                    {{ avisoDoVencimento(parcela.vencimento, parcela) }}
                  </small>
                  <small v-if="parcela.pagamento" class="eg__dica">
                    {{
                      t('financeiro.aPagar.conta.pagaEm', {
                        dia: rotulos.dia(parcela.pagamento.dia),
                        valor: reais(parcela.pagamento.valorPagoCentavos),
                      })
                    }}
                  </small>
                </span>
                <span class="cap__parcela-valor">
                  <strong class="ui-num">{{ reais(parcela.valorCentavos) }}</strong>
                  <span class="ui-selo" :class="SELO[parcela.situacao]">{{
                    seloDaParcela(parcela)
                  }}</span>
                </span>
              </div>

              <div
                v-if="
                  (parcela.linhaDigitavel || parcela.pixCopiaECola) &&
                  parcelaEmEdicao !== parcela.id
                "
                class="cap__codigo"
                data-codigo
              >
                <span class="cap__codigo-tipo">{{
                  parcela.pixCopiaECola
                    ? t('financeiro.aPagar.lancar.ehPix')
                    : t('financeiro.aPagar.lancar.ehBoleto')
                }}</span>
                <span class="cap__codigo-texto ui-num">{{
                  parcela.pixCopiaECola ?? parcela.linhaDigitavel
                }}</span>
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-copy"
                  :label="t('financeiro.aPagar.conta.copiar')"
                  @click="copiar((parcela.pixCopiaECola ?? parcela.linhaDigitavel)!)"
                />
              </div>

              <!-- Editar a parcela -->
              <div
                v-if="parcelaEmEdicao === parcela.id"
                class="cap__editar-parcela"
                data-editar-parcela
              >
                <div class="eg__secao">
                  <span class="eg__rotulo">{{ t('financeiro.aPagar.lancar.vencimento') }}</span>
                  <DatePicker
                    v-model="novoVencimento"
                    show-icon
                    icon-display="input"
                    :manual-input="false"
                    :aria-label="t('financeiro.aPagar.lancar.vencimento')"
                    :disabled="salvando"
                  />
                </div>
                <div v-if="!temPaga" class="eg__secao">
                  <label class="eg__rotulo" :for="`cap-valor-${parcela.id}`">{{
                    t('financeiro.aPagar.conta.valorDaParcela')
                  }}</label>
                  <InputNumber
                    v-model="novoValor"
                    :input-id="`cap-valor-${parcela.id}`"
                    mode="currency"
                    currency="BRL"
                    :locale="intl()"
                    :min="0"
                    :disabled="salvando"
                  />
                  <p class="eg__dica">{{ t('financeiro.aPagar.conta.valorDica') }}</p>
                </div>
                <div class="eg__secao">
                  <label class="eg__rotulo" :for="`cap-codigo-${parcela.id}`">{{
                    t('financeiro.aPagar.lancar.codigo')
                  }}</label>
                  <InputText
                    :id="`cap-codigo-${parcela.id}`"
                    v-model="novoCodigo"
                    :maxlength="560"
                    :disabled="salvando"
                    autocomplete="off"
                  />
                </div>
                <div v-if="erro && erroNaParcela" class="cap__erro" role="alert" data-erro-conta>
                  <p class="eg__erro">
                    <i class="ph ph-warning-circle" aria-hidden="true" />
                    <span>{{ erro }}</span>
                  </p>
                  <p v-if="motivoDoErro" class="eg__dica" data-motivo>{{ motivoDoErro }}</p>
                </div>
                <div class="cap__acoes-da-parcela">
                  <Button
                    type="button"
                    size="small"
                    severity="secondary"
                    outlined
                    :label="t('cadastro.cancelar')"
                    :disabled="salvando"
                    @click="parcelaEmEdicao = null"
                  />
                  <Button
                    type="button"
                    size="small"
                    icon="ph ph-check"
                    :label="t('financeiro.precos.salvar')"
                    :loading="salvando"
                    data-salvar-parcela
                    @click="salvarParcela(parcela)"
                  />
                </div>
              </div>
              <div
                v-else-if="
                  podeMexer && (parcela.situacao === 'ABERTA' || parcela.situacao === 'VENCIDA')
                "
                class="cap__acoes-da-parcela"
              >
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-pencil-simple"
                  :label="t('financeiro.aPagar.conta.editarParcela')"
                  data-editar-a-parcela
                  @click="editarParcela(parcela)"
                />
                <Button
                  type="button"
                  size="small"
                  icon="ph ph-hand-coins"
                  :label="t('financeiro.aPagar.pagar.botao')"
                  data-pagar-parcela
                  @click="pagar(parcela)"
                />
              </div>
              <div
                v-else-if="podeMexer && parcela.situacao === 'PAGA' && parcela.pagamento"
                class="cap__acoes-da-parcela"
              >
                <Button
                  type="button"
                  size="small"
                  severity="danger"
                  outlined
                  icon="ph ph-arrow-counter-clockwise"
                  :label="t('financeiro.aPagar.pagar.estornar')"
                  data-estornar-pagamento
                  @click="pedirEstorno(parcela)"
                />
              </div>
            </li>
          </ul>
          <p class="eg__dica">{{ t('financeiro.aPagar.lancar.naoMuda') }}</p>
        </section>

        <AnexosDaContaAPagar
          :conta-id="conta.id"
          :anexos="conta.anexos"
          :pode-mexer="podeMexer"
          @mudou="aoMudarAnexos"
        />
      </template>

      <div v-if="erro && !erroNaParcela" class="cap__erro" role="alert" data-erro-conta>
        <p class="eg__erro">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
        </p>
        <p v-if="motivoDoErro" class="eg__dica" data-motivo>{{ motivoDoErro }}</p>
        <Button
          v-if="alterada"
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-arrow-clockwise"
          :label="t('financeiro.aPagar.conta.recarregar')"
          @click="recarregar"
        />
      </div>
    </div>

    <template #pe>
      <template v-if="modo === 'editar'">
        <Button
          type="button"
          severity="secondary"
          outlined
          :label="t('cadastro.cancelar')"
          :disabled="salvando"
          @click="modo = 'ver'"
        />
        <Button
          type="submit"
          form="editar-a-pagar"
          icon="ph ph-check"
          :label="t('financeiro.precos.salvar')"
          :loading="salvando"
          data-salvar-edicao
        />
      </template>
      <template v-else-if="modo === 'pagar'">
        <Button
          type="button"
          severity="secondary"
          outlined
          :label="t('financeiro.aPagar.conta.voltar')"
          :disabled="formulario?.salvando"
          @click="modo = 'ver'"
        />
        <Button
          type="button"
          icon="ph ph-check"
          :label="t('financeiro.aPagar.pagar.confirmar', { valor: reais(formulario?.total ?? 0) })"
          :loading="formulario?.salvando"
          :disabled="!formulario?.pronto"
          data-confirmar-pagamento
          @click="formulario?.confirmar()"
        />
      </template>
      <template v-else-if="modo === 'estornar'">
        <Button
          type="button"
          severity="secondary"
          outlined
          :label="t('financeiro.aPagar.conta.voltar')"
          :disabled="salvando"
          @click="modo = 'ver'"
        />
        <Button
          type="button"
          severity="danger"
          icon="ph ph-arrow-counter-clockwise"
          :label="t('financeiro.aPagar.pagar.confirmarEstorno')"
          :loading="salvando"
          data-confirmar-estorno
          @click="estornar"
        />
      </template>
      <template v-else-if="modo === 'cancelar'">
        <Button
          type="button"
          severity="secondary"
          outlined
          :label="t('financeiro.aPagar.conta.voltar')"
          :disabled="salvando"
          @click="modo = 'ver'"
        />
        <Button
          type="button"
          severity="danger"
          icon="ph ph-prohibit"
          :label="t('financeiro.aPagar.conta.confirmarCancelamento')"
          :loading="salvando"
          data-confirmar-cancelamento
          @click="cancelar"
        />
      </template>
      <template v-else>
        <Button
          v-if="podeMexer"
          type="button"
          severity="danger"
          outlined
          icon="ph ph-prohibit"
          :label="t('financeiro.aPagar.conta.cancelar')"
          data-cancelar
          @click="pedirCancelamento"
        />
        <Button
          v-if="podeMexer"
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-pencil-simple"
          :label="t('financeiro.aPagar.conta.editar')"
          data-editar-conta
          @click="editar"
        />
        <Button
          type="button"
          :label="t('financeiro.contaDaOrigem.fechar')"
          @click="aberta = false"
        />
      </template>
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.cap__cabeca {
  display: grid;
  gap: 0.35rem;
  justify-items: start;
}

.cap__observacao {
  margin: 0;
  color: var(--tinta-2);
  font-size: 0.9rem;
  white-space: pre-line;
}

.cap__cancelada {
  margin: 0;
  color: var(--tinta-2);
  font-size: 0.9rem;
}

.cap__fixo {
  margin: 0;
  padding: 0.55rem 0.75rem;
  border-radius: 0.6rem;
  background: var(--superficie-2);
  font-weight: 600;
}

.cap__mes {
  width: 100%;
}

.cap__valores {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.5rem;
  margin: 0;
}

.cap__valores div {
  display: grid;
  gap: 0.15rem;
  padding: 0.65rem 0.75rem;
  border-radius: 0.85rem;
  background: var(--superficie-2);
}

.cap__valores dt {
  color: var(--tinta-2);
  font-size: 0.8rem;
}

.cap__valores dd {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 700;
}

.cap__parcelas {
  display: grid;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.cap__parcela {
  display: grid;
  gap: 0.5rem;
  padding: 0.65rem 0.75rem;
  border-radius: 0.85rem;
  background: var(--superficie-2);
}

.cap__parcela-linha {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.75rem;
}

.cap__parcela-numero {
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

.cap__parcela-texto {
  display: grid;
  gap: 0.1rem;
}

.cap__parcela-valor {
  display: grid;
  justify-items: end;
  gap: 0.2rem;
}

.cap__aviso {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--atencao-tinta);
  font-size: 0.8rem;
}

.cap__codigo {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.5rem;
  padding-inline-start: 2.5rem;
}

.cap__codigo-tipo {
  color: var(--tinta-2);
  font-size: 0.8rem;
  font-weight: 600;
}

.cap__codigo-texto {
  overflow: hidden;
  font-size: 0.8rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cap__editar-parcela {
  display: grid;
  gap: 0.6rem;
  padding: 0.6rem 0 0 2.5rem;
}

.cap__acoes-da-parcela {
  display: flex;
  justify-content: flex-end;
  gap: 0.4rem;
}

.cap__erro {
  display: grid;
  gap: 0.4rem;
  justify-items: start;
}
</style>
