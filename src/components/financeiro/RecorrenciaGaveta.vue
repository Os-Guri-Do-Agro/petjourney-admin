<script setup lang="ts">
/**
 * Criar ou editar uma conta recorrente (PJ-2PH1SL, guia "contas a pagar, DRE e fluxo", "Contas
 * recorrentes"), numa gaveta em passos, um assunto por passo:
 *
 * 1. **A conta:** descrição, fornecedor (a lista abre ao clicar; ele já sugere a categoria) e a
 *    categoria do plano de contas (as de saída).
 * 2. **Todo mês:** o valor, o dia do vencimento (mês sem o dia vence no último dia), o primeiro mês
 *    (este ou depois) e o último, se houver. Embaixo, o que vai aparecer em A pagar: as contas do mês
 *    corrente e do seguinte já nascem; as outras aparecem um mês antes de vencer.
 *
 * Editar vale só para os meses ainda não gerados (a tela avisa) e manda só o que mudou; o primeiro
 * mês não muda. Criar leva `Idempotency-Key` (o clique duplo cria uma só). O erro da API volta ao
 * passo do campo dele.
 */
import AutoComplete from 'primevue/autocomplete'
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import { useToast } from 'primevue/usetoast'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { useListaAoClicar } from '@/components/cadastro/useListaAoClicar'
import {
  mesesDaRecorrencia,
  somarMeses,
  useAvisoDoVencimento,
  vencimentoNoMes,
} from '@/components/financeiro/a-pagar'
import {
  centavosDeReais,
  dataDoDia,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import {
  criarRecorrencia,
  DESCRICAO_DA_RECORRENCIA_MAX,
  DIA_DA_RECORRENCIA_MAX,
  editarRecorrencia,
  type EdicaoDaRecorrencia,
  type NovaRecorrencia,
  type Recorrencia,
} from '@/service/parceiro/financeiro-a-pagar-service'
import {
  GRUPOS_DO_DRE,
  listarFornecedores,
  type Categoria,
  type Fornecedor,
} from '@/service/parceiro/financeiro-service'

const props = withDefaults(
  defineProps<{
    /** A recorrente em edição; `null` cria uma nova. */
    recorrencia?: Recorrencia | null
    /** O plano de contas (as de saída aparecem para escolher). */
    categorias?: Categoria[]
    /** `AAAA-MM-DD` de hoje na clínica (o mês corrente). */
    hoje: string
  }>(),
  { recorrencia: null, categorias: () => [] },
)
const emit = defineEmits<{ salva: [recorrencia: Recorrencia, criada: boolean]; mudou: [] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const { reais, intl } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()
const avisoDoVencimento = useAvisoDoVencimento()
const chaveador = criarChaveadorDeIdempotencia()

const editando = computed(() => Boolean(props.recorrencia))
const mesAtual = computed(() => props.hoje.slice(0, 7))

/* ---------------------------------------------------------------------------------- passos */

type IdDoPasso = 'conta' | 'mes'
const PASSOS: IdDoPasso[] = ['conta', 'mes']
const passo = ref(0)
const ultimo = computed(() => passo.value === PASSOS.length - 1)

/* ------------------------------------------------------------------------------- os campos */

type Fim = 'semFim' | 'comFim'

const descricao = ref('')
const fornecedor = ref<Fornecedor | { id: string; nome: string } | string | null>(null)
const categoria = ref<string | null>(null)
const valor = ref<number | null>(null)
const dia = ref<number | null>(null)
const inicio = ref<Date>(new Date())
const temFim = ref<Fim>('semFim')
const fim = ref<Date | null>(null)

const tentou = ref<Record<IdDoPasso, boolean>>({ conta: false, mes: false })
const salvando = ref(false)
const erro = ref('')
const campoComErro = ref('')

/** `AAAA-MM` de um `Date` (o dia não importa). */
function mesDe(data: Date) {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`
}

function dataDoMes(mes: string) {
  return dataDoDia(`${mes}-01`)
}

function preparar() {
  const r = props.recorrencia
  passo.value = 0
  descricao.value = r?.descricao ?? ''
  fornecedor.value = r?.fornecedor ? { id: r.fornecedor.id, nome: r.fornecedor.nome } : null
  categoria.value = r?.categoria.id ?? null
  valor.value = r ? r.valorCentavos / 100 : null
  dia.value = r?.diaDoVencimento ?? null
  inicio.value = dataDoMes(r?.inicio ?? mesAtual.value)
  temFim.value = r?.fim ? 'comFim' : 'semFim'
  fim.value = r?.fim ? dataDoMes(r.fim) : null
  tentou.value = { conta: false, mes: false }
  erro.value = ''
  campoComErro.value = ''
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
  document.querySelector('.rcg__passos')?.scrollIntoView?.({ block: 'start' })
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
  const padrao = agora && 'categoriaPadraoId' in agora ? agora.categoriaPadraoId : null
  if (typeof padrao === 'string' && padrao && !categoria.value) categoria.value = padrao
})

/** As de saída ativas, por grupo do DRE (a da recorrente em edição fica, mesmo desativada). */
const opcoesDeCategoria = computed(() =>
  GRUPOS_DO_DRE.filter((grupo) => grupo !== 'RECEITA')
    .map((grupo) => ({
      rotulo: t(`financeiro.planoDeContas.grupos.${grupo}.titulo`),
      itens: props.categorias
        .filter((c) => c.grupo === grupo && (c.ativa || c.id === props.recorrencia?.categoria.id))
        .map((c) => ({ valor: c.id, rotulo: c.nome })),
    }))
    .filter((grupo) => grupo.itens.length),
)

/* ------------------------------------------------------------------------------- os meses */

const minimoDoInicio = computed(() => dataDoMes(mesAtual.value))
const inicioEscolhido = computed(() =>
  props.recorrencia ? props.recorrencia.inicio : mesDe(inicio.value),
)
const minimoDoFim = computed(() =>
  dataDoMes(inicioEscolhido.value > mesAtual.value ? inicioEscolhido.value : mesAtual.value),
)
const fimEscolhido = computed(() =>
  temFim.value === 'comFim' && fim.value ? mesDe(fim.value) : null,
)

/* Mudar o início para depois do fim leva o fim junto. */
watch(inicio, (agora) => {
  if (fim.value && mesDe(fim.value) < mesDe(agora)) fim.value = new Date(agora)
})
watch(temFim, (agora) => {
  if (agora === 'comFim' && !fim.value) fim.value = dataDoMes(somarMeses(inicioEscolhido.value, 11))
})

const opcoesDeFim = computed(() => [
  { valor: 'semFim', rotulo: t('financeiro.recorrentes.form.semFim') },
  { valor: 'comFim', rotulo: t('financeiro.recorrentes.form.comFim') },
])

const valorCentavos = computed(() => centavosDeReais(valor.value) ?? 0)

function linhaDoMes(mes: string) {
  const vence = vencimentoNoMes(mes, dia.value ?? 1)
  return { mes, nome: rotulos.mes(mes), vence, aviso: avisoDoVencimento(vence) }
}

/** O que vai aparecer em A pagar (a mesma regra da API). */
const previa = computed(() => {
  if (!dia.value) return null
  if (props.recorrencia) {
    /* Editando: a próxima ainda não gerada é a que pega o que mudou. */
    const ultimoGerado = props.recorrencia.ultimoMesGerado
    const proxima = ultimoGerado
      ? somarMeses(ultimoGerado, 1)
      : inicioEscolhido.value > mesAtual.value
        ? inicioEscolhido.value
        : mesAtual.value
    const passouDoFim = fimEscolhido.value !== null && proxima > fimEscolhido.value
    return {
      agora: [],
      depois: passouDoFim ? null : linhaDoMes(proxima),
      ultimoGerado,
    }
  }
  const { agora, depois } = mesesDaRecorrencia(
    inicioEscolhido.value,
    fimEscolhido.value,
    mesAtual.value,
  )
  return {
    agora: agora.map(linhaDoMes),
    depois: depois ? linhaDoMes(depois) : null,
    ultimoGerado: null,
  }
})

/* ------------------------------------------------------------------------- as conferências */

const faltaDescricao = computed(() => tentou.value.conta && !descricao.value.trim())
const faltaCategoria = computed(() => tentou.value.conta && !categoria.value)
const faltaValor = computed(() => tentou.value.mes && valorCentavos.value <= 0)
const faltaDia = computed(
  () => tentou.value.mes && !(dia.value && dia.value >= 1 && dia.value <= DIA_DA_RECORRENCIA_MAX),
)
const faltaFim = computed(() => tentou.value.mes && temFim.value === 'comFim' && !fim.value)

function contaPronta() {
  tentou.value.conta = true
  return Boolean(descricao.value.trim() && categoria.value)
}

function mesPronto() {
  tentou.value.mes = true
  return Boolean(
    valorCentavos.value > 0 &&
    dia.value &&
    dia.value >= 1 &&
    dia.value <= DIA_DA_RECORRENCIA_MAX &&
    (temFim.value === 'semFim' || fim.value),
  )
}

/* --------------------------------------------------------------------------------- salvar */

function corpoNovo(): NovaRecorrencia {
  return {
    descricao: descricao.value.trim(),
    categoriaId: categoria.value!,
    valorCentavos: valorCentavos.value,
    diaDoVencimento: dia.value!,
    inicio: inicioEscolhido.value,
    ...(fornecedorEscolhido.value ? { fornecedorId: fornecedorEscolhido.value.id } : {}),
    ...(fimEscolhido.value ? { fim: fimEscolhido.value } : {}),
  }
}

/** Só o que mudou (o fornecedor tirado vai `null`; o fim tirado também). */
function corpoDaEdicao(r: Recorrencia): EdicaoDaRecorrencia {
  const corpo: EdicaoDaRecorrencia = {}
  if (descricao.value.trim() !== r.descricao) corpo.descricao = descricao.value.trim()
  if (categoria.value && categoria.value !== r.categoria.id) corpo.categoriaId = categoria.value
  const fornecedorId = fornecedorEscolhido.value?.id ?? null
  if (fornecedorId !== (r.fornecedor?.id ?? null)) corpo.fornecedorId = fornecedorId
  if (valorCentavos.value !== r.valorCentavos) corpo.valorCentavos = valorCentavos.value
  if (dia.value !== r.diaDoVencimento) corpo.diaDoVencimento = dia.value!
  if (fimEscolhido.value !== (r.fim ?? null)) corpo.fim = fimEscolhido.value
  return corpo
}

function lerErro(err: unknown) {
  const lido = lerErroDoFinanceiro(err, t('financeiro.recorrentes.form.erro'))
  const reason = lido.reason || String(lido.detalhes.reason ?? '')
  const mes = rotulos.mes(String(lido.detalhes.mesAtual ?? mesAtual.value))
  erro.value = lido.mensagem
  campoComErro.value = ''
  if (lido.codigo === 'RECORRENCIA_INVALIDA') {
    campoComErro.value = reason === 'INICIO_NO_PASSADO' ? 'inicio' : 'fim'
    if (['INICIO_NO_PASSADO', 'FIM_ANTES_DO_INICIO', 'FIM_NO_PASSADO'].includes(reason)) {
      erro.value = t(`financeiro.recorrentes.form.invalido.${reason}`, { mes })
    }
    passo.value = 1
  } else if (lido.codigo === 'RECORRENCIA_ENCERRADA') {
    erro.value = t('financeiro.recorrentes.form.jaEncerrada')
    emit('mudou')
  } else if (lido.codigo === 'CATEGORIA_INVALIDA') {
    campoComErro.value = 'categoria'
    passo.value = 0
  } else if (lido.codigo === 'FORNECEDOR_INATIVO') {
    campoComErro.value = 'fornecedor'
    passo.value = 0
  }
}

function avisoDeCriada(r: Recorrencia) {
  const meses = [...(r.contas ?? [])]
    .map((c) => c.competencia.slice(0, 7))
    .sort()
    .map((m) => rotulos.mes(m))
  return meses.length
    ? t(
        'financeiro.recorrentes.form.criadaTexto',
        { meses: meses.join(` ${t('financeiro.recorrentes.e')} `) },
        meses.length,
      )
    : t('financeiro.recorrentes.form.criadaSemConta')
}

async function avancar() {
  erro.value = ''
  campoComErro.value = ''
  if (passo.value === 0) {
    if (contaPronta()) passo.value = 1
    return
  }
  if (!mesPronto() || salvando.value) return
  salvando.value = true
  try {
    if (props.recorrencia) {
      const corpo = corpoDaEdicao(props.recorrencia)
      if (!Object.keys(corpo).length) {
        aberta.value = false
        return
      }
      const salva = await editarRecorrencia(props.recorrencia.id, corpo, parceiroQuery())
      toast.add({
        severity: 'success',
        summary: t('financeiro.recorrentes.form.salva'),
        detail: t('financeiro.recorrentes.form.salvaTexto'),
        life: 4000,
      })
      emit('salva', salva, false)
    } else {
      const corpo = corpoNovo()
      const criada = await criarRecorrencia(corpo, chaveador.para(corpo), parceiroQuery())
      chaveador.concluir()
      toast.add({
        severity: 'success',
        summary: t('financeiro.recorrentes.form.criada'),
        detail: avisoDeCriada(criada),
        life: 5000,
      })
      emit('salva', criada, true)
    }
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

/** O passo feito volta pelo número; o da frente, só pelo "Continuar". */
function irPara(indice: number) {
  if (indice < passo.value && !salvando.value) passo.value = indice
}

const titulo = computed(() =>
  props.recorrencia
    ? t('financeiro.recorrentes.form.tituloEditar', { descricao: props.recorrencia.descricao })
    : t('financeiro.recorrentes.form.titulo'),
)
</script>

<template>
  <CadastroGaveta v-model:visible="aberta" :titulo="titulo" icone="ph ph-repeat" largura="34rem">
    <ol class="rcg__passos" :aria-label="t('financeiro.recorrentes.form.passos.rotulo')">
      <li
        v-for="(id, indice) in PASSOS"
        :key="id"
        class="rcg__passo"
        :class="{ 'rcg__passo--feito': indice < passo, 'rcg__passo--agora': indice === passo }"
      >
        <button
          type="button"
          class="rcg__ir"
          :disabled="indice >= passo || salvando"
          :aria-current="indice === passo ? 'step' : undefined"
          @click="irPara(indice)"
        >
          <span class="rcg__numero" aria-hidden="true">
            <i v-if="indice < passo" class="ph ph-check" />
            <template v-else>{{ indice + 1 }}</template>
          </span>
          <span class="rcg__nome">{{ t(`financeiro.recorrentes.form.passos.${id}`) }}</span>
        </button>
      </li>
    </ol>

    <form id="recorrencia-form" class="eg" novalidate @submit.prevent="avancar">
      <!-- Editar: o que já foi gerado não muda -->
      <p v-if="editando && passo === 0" class="rcg__aviso" data-aviso-editar>
        <i class="ph ph-info" aria-hidden="true" />
        <span>{{
          recorrencia?.ultimoMesGerado
            ? t('financeiro.recorrentes.form.editarAviso', {
                mes: rotulos.mes(recorrencia.ultimoMesGerado),
              })
            : t('financeiro.recorrentes.form.editarAvisoSemConta')
        }}</span>
      </p>

      <!-- 1. A conta -->
      <section v-if="passo === 0" class="eg__grupo">
        <div class="eg__secao">
          <label class="eg__rotulo" for="rcg-descricao">{{
            t('financeiro.aPagar.lancar.descricao')
          }}</label>
          <InputText
            id="rcg-descricao"
            v-model="descricao"
            :maxlength="DESCRICAO_DA_RECORRENCIA_MAX"
            :placeholder="t('financeiro.recorrentes.form.descricaoExemplo')"
            :invalid="faltaDescricao"
            :disabled="salvando"
            data-campo-descricao
          />
          <small v-if="faltaDescricao" class="eg__invalido">{{
            t('financeiro.aPagar.lancar.descricaoObrigatoria')
          }}</small>
        </div>

        <div class="eg__secao">
          <label class="eg__rotulo" for="rcg-fornecedor">{{
            t('financeiro.aPagar.lancar.fornecedor')
          }}</label>
          <AutoComplete
            ref="campoDoFornecedor"
            v-model="fornecedor"
            input-id="rcg-fornecedor"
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
          <label class="eg__rotulo" for="rcg-categoria">{{
            t('financeiro.aPagar.lancar.categoria')
          }}</label>
          <Select
            v-model="categoria"
            input-id="rcg-categoria"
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
          <small v-else-if="campoComErro === 'categoria'" class="eg__invalido" role="alert">{{
            erro
          }}</small>
        </div>
      </section>

      <!-- 2. Todo mês -->
      <template v-else>
        <section class="eg__grupo">
          <div class="rcg__dupla">
            <div class="eg__secao">
              <label class="eg__rotulo" for="rcg-valor">{{
                t('financeiro.recorrentes.form.valor')
              }}</label>
              <InputNumber
                v-model="valor"
                input-id="rcg-valor"
                mode="currency"
                currency="BRL"
                :locale="intl()"
                :min="0"
                :invalid="faltaValor"
                :disabled="salvando"
                data-campo-valor
              />
              <small v-if="faltaValor" class="eg__invalido">{{
                t('financeiro.aPagar.lancar.valorObrigatorio')
              }}</small>
            </div>
            <div class="eg__secao">
              <label class="eg__rotulo" for="rcg-dia">{{
                t('financeiro.recorrentes.form.dia')
              }}</label>
              <InputNumber
                v-model="dia"
                input-id="rcg-dia"
                :min="1"
                :max="DIA_DA_RECORRENCIA_MAX"
                :use-grouping="false"
                :placeholder="t('financeiro.recorrentes.form.diaExemplo')"
                :invalid="faltaDia"
                :disabled="salvando"
                data-campo-dia
              />
              <small v-if="faltaDia" class="eg__invalido">{{
                t('financeiro.recorrentes.form.diaObrigatorio', { max: DIA_DA_RECORRENCIA_MAX })
              }}</small>
            </div>
          </div>
          <p class="eg__dica">{{ t('financeiro.recorrentes.form.diaDica') }}</p>
        </section>

        <section class="eg__grupo">
          <div class="eg__secao">
            <span id="rcg-inicio" class="eg__rotulo">{{
              t('financeiro.recorrentes.form.inicio')
            }}</span>
            <p v-if="editando" class="rcg__fixo" data-inicio-fixo>
              {{ rotulos.mes(inicioEscolhido) }}
              <small class="eg__dica">{{ t('financeiro.recorrentes.form.inicioFixo') }}</small>
            </p>
            <template v-else>
              <DatePicker
                v-model="inicio"
                inline
                view="month"
                :min-date="minimoDoInicio"
                aria-labelledby="rcg-inicio"
                :disabled="salvando"
                class="rcg__mes"
                data-campo-inicio
              />
              <p class="eg__dica">
                {{ t('financeiro.recorrentes.form.inicioDica', { mes: rotulos.mes(mesAtual) }) }}
              </p>
            </template>
            <small
              v-if="campoComErro === 'inicio'"
              class="eg__invalido"
              role="alert"
              data-erro-inicio
              >{{ erro }}</small
            >
          </div>

          <div class="eg__secao">
            <span id="rcg-fim" class="eg__rotulo">{{ t('financeiro.recorrentes.form.fim') }}</span>
            <SelectButton
              v-model="temFim"
              :options="opcoesDeFim"
              option-label="rotulo"
              option-value="valor"
              :allow-empty="false"
              aria-labelledby="rcg-fim"
              :disabled="salvando"
              data-campo-tem-fim
            />
            <DatePicker
              v-if="temFim === 'comFim'"
              v-model="fim"
              inline
              view="month"
              :min-date="minimoDoFim"
              aria-labelledby="rcg-fim"
              :disabled="salvando"
              class="rcg__mes"
              data-campo-fim
            />
            <small v-if="faltaFim" class="eg__invalido">{{
              t('financeiro.recorrentes.form.fimObrigatorio')
            }}</small>
            <small v-if="campoComErro === 'fim'" class="eg__invalido" role="alert" data-erro-fim>{{
              erro
            }}</small>
          </div>
        </section>

        <!-- O que vai aparecer em A pagar -->
        <section v-if="previa" class="eg__grupo rcg__previa" data-previa>
          <h3 class="rcg__previa-titulo">
            <i class="ph ph-calendar-check" aria-hidden="true" />
            {{
              editando
                ? t('financeiro.recorrentes.form.previa.tituloEditar')
                : t('financeiro.recorrentes.form.previa.titulo')
            }}
          </h3>
          <ul v-if="previa.agora.length" class="rcg__meses">
            <li
              v-for="linha in previa.agora"
              :key="linha.mes"
              class="rcg__mes-linha"
              data-mes-agora
            >
              <span class="rcg__mes-texto">
                <strong>{{ linha.nome }}</strong>
                <span>{{
                  t('financeiro.recorrentes.form.previa.vence', { dia: rotulos.dia(linha.vence) })
                }}</span>
                <small v-if="linha.aviso" class="rcg__aviso-curto">
                  <i class="ph ph-calendar-x" aria-hidden="true" />
                  {{ linha.aviso }}
                </small>
              </span>
              <strong class="ui-num">{{ reais(valorCentavos) }}</strong>
            </li>
          </ul>
          <p v-if="previa.agora.length" class="eg__dica" data-previa-agora>
            {{ t('financeiro.recorrentes.form.previa.agora', previa.agora.length) }}
          </p>
          <p v-if="previa.depois" class="eg__dica" data-previa-depois>
            {{
              t(
                editando
                  ? 'financeiro.recorrentes.form.previa.proxima'
                  : previa.agora.length
                    ? 'financeiro.recorrentes.form.previa.depois'
                    : 'financeiro.recorrentes.form.previa.primeira',
                {
                  mes: previa.depois.nome,
                  dia: rotulos.dia(previa.depois.vence),
                  antes: rotulos.mes(somarMeses(previa.depois.mes, -1)),
                },
              )
            }}
          </p>
          <p v-if="fimEscolhido" class="eg__dica" data-previa-fim>
            {{ t('financeiro.recorrentes.form.previa.ultima', { mes: rotulos.mes(fimEscolhido) }) }}
          </p>
        </section>
      </template>

      <p v-if="erro && !campoComErro" class="eg__erro" role="alert" data-erro-recorrencia>
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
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
        form="recorrencia-form"
        :icon="ultimo ? 'ph ph-check' : 'ph ph-arrow-right'"
        :icon-pos="ultimo ? 'left' : 'right'"
        :label="
          ultimo
            ? editando
              ? t('financeiro.recorrentes.form.salvar')
              : t('financeiro.recorrentes.form.criar')
            : t('cadastro.novo.continuar')
        "
        :loading="salvando"
        data-avancar
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
/* Os passos no alto, como no lançamento da conta: número na bolinha, nome ao lado, ligados por um fio. */
.rcg__passos {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin: 0 0 1rem;
  padding: 0;
  list-style: none;
}

.rcg__passo {
  min-width: 0;
}

.rcg__passo:not(:last-child) .rcg__ir::after {
  flex: 1 0 10px;
  height: 2px;
  border-radius: 2px;
  background: var(--linha);
  content: '';
}

.rcg__passo--feito:not(:last-child) .rcg__ir::after {
  background: color-mix(in oklab, var(--p-primary-color) 55%, var(--linha));
}

.rcg__ir {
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

.rcg__passo--feito .rcg__ir {
  color: var(--tinta-2);
  cursor: pointer;
}

.rcg__passo--feito .rcg__ir:hover {
  background: color-mix(in oklab, var(--linha) 60%, transparent);
}

.rcg__ir:focus-visible {
  outline: 2px solid var(--p-primary-color);
  outline-offset: 2px;
}

.rcg__passo--agora .rcg__ir {
  color: var(--tinta);
  font-weight: 700;
}

.rcg__numero {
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

.rcg__passo--agora .rcg__numero {
  border-color: var(--p-primary-color);
  background: var(--p-primary-color);
  color: var(--p-primary-contrast-color);
}

.rcg__passo--feito .rcg__numero {
  border-color: color-mix(in oklab, var(--p-primary-color) 55%, var(--linha));
  background: color-mix(in oklab, var(--p-primary-color) 18%, transparent);
  color: var(--tinta);
  font-size: 15px;
}

.rcg__nome {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rcg__aviso {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  padding: 0.6rem 0.8rem;
  border-radius: 0.75rem;
  background: var(--neutro-fundo);
  color: var(--neutro-tinta);
  font-size: 0.9rem;
}

.rcg__aviso i {
  margin-top: 2px;
}

.rcg__dupla {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 9rem);
  gap: 0.75rem;
}

.rcg__dupla :deep(input) {
  width: 100%;
  min-width: 0;
}

.rcg__mes {
  width: 100%;
}

/* O mês que já passou não se escolhe: fica apagado. */
.rcg__mes :deep(.p-datepicker-month[data-p-disabled='true']),
.rcg__mes :deep(.p-datepicker-month.p-disabled) {
  opacity: 0.4;
}

.rcg__fixo {
  display: grid;
  gap: 0.15rem;
  margin: 0;
  color: var(--tinta);
  font-weight: 600;
}

/* A prévia numa caixa com fio: é o que a pessoa confere antes de criar. */
.rcg__previa {
  gap: 0.6rem;
  padding: 0.85rem 1rem;
  border: 1px solid var(--linha);
  border-radius: 0.9rem;
}

.rcg__previa-titulo {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
}

.rcg__meses {
  display: grid;
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.rcg__mes-linha {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.75rem;
  padding: 0.55rem 0.75rem;
  border-radius: 0.75rem;
  background: var(--superficie-2);
}

.rcg__mes-texto {
  display: grid;
  gap: 0.1rem;
}

.rcg__mes-texto > span {
  color: var(--tinta-2);
  font-size: 0.88rem;
}

.rcg__aviso-curto {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--atencao-tinta);
  font-size: 0.8rem;
}
</style>
