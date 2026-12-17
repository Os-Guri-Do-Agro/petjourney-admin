<script setup lang="ts">
/**
 * Montar o orçamento do tratamento (PJ-4DSDCA; guia `orcamento-aprovado.md`, "Criar"): novo, na
 * ficha do paciente, ou a edição do rascunho.
 *
 * Os itens vêm da tabela de preços da clínica (`orcamentos/tabela`, sem custo). Cada um vai para uma
 * fase (consulta, exames, cirurgia, internação, pós, outra), com o tipo, a quantidade, a data
 * sugerida e se é necessário (o responsável aprova junto ou recusa o orçamento inteiro). O preço é
 * o da tabela e segue a tabela até o envio; o campo de preço só aparece onde `podeTrocarPreco`. O
 * item avulso (fora da tabela) só para quem pode (`podeLancarAvulso`).
 *
 * Erros pela `codigo`: a linha da `ordem` (`ORCAMENTO_DADOS_INVALIDOS`, `PRECO_NAO_EDITAVEL`), as
 * linhas das `ordens` (`ORCAMENTO_ITEM_INDISPONIVEL`: o item foi desativado na tabela) e o campo do
 * texto que o PDF não imprime (`ORCAMENTO_TEXTO_NAO_IMPRIMIVEL`, que o envio devolve e a tela do
 * orçamento passa para cá).
 */
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import DatePicker from 'primevue/datepicker'
import IconField from 'primevue/iconfield'
import InputIcon from 'primevue/inputicon'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import Textarea from 'primevue/textarea'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import {
  centavosDeReais,
  dataDoDia,
  diaDaApi,
  reaisDeCentavos,
} from '@/components/financeiro/regras-do-financeiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import {
  criarOrcamento,
  editarOrcamento,
  faseDoKind,
  FASES_DO_ORCAMENTO,
  kindDaTabela,
  KINDS_DO_ITEM,
  LIMITES_DO_ORCAMENTO,
  lerErroDoOrcamento,
  tabelaDoOrcamento,
  totalDoItem,
  type FaseDoOrcamento,
  type ItemDaTabela,
  type ItemDoOrcamentoEntrada,
  type KindDoItem,
  type OrcamentoDetalhe,
} from '@/service/parceiro/orcamentos-service'

import { ICONE_DO_KIND, useRotulosDoOrcamento } from './useRotulosDoOrcamento'

/** O campo que o envio recusou (`ORCAMENTO_TEXTO_NAO_IMPRIMIVEL`): `titulo`, `observacao`, `itens.N.descricao`. */
export type CampoRecusado = { campo: string; mensagem: string }

const props = withDefaults(
  defineProps<{
    pacienteId: string
    pacienteNome?: string
    /** O rascunho a editar; sem ele, um orçamento novo. */
    orcamento?: OrcamentoDetalhe | null
    /** As linhas com o item desativado na tabela (o 409 do envio). */
    indisponiveis?: readonly number[]
    campoRecusado?: CampoRecusado | null
  }>(),
  { pacienteNome: '', orcamento: null, indisponiveis: () => [], campoRecusado: null },
)
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ salvo: [orcamento: OrcamentoDetalhe] }>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoOrcamento()
const L = LIMITES_DO_ORCAMENTO

type Linha = {
  chave: number
  itemCobravelId: string | null
  tipoDeAtendimentoId: string | null
  exameId: string | null
  descricao: string
  kind: KindDoItem
  fase: FaseDoOrcamento
  quantidade: number | null
  /** Em reais, como o campo de moeda. */
  preco: number | null
  /** O preço da tabela, em centavos (o que vale sem preço próprio). */
  precoDaTabela: number | null
  podeTrocarPreco: boolean
  obrigatorio: boolean
  dataSugerida: Date | null
}

const editando = computed(() => Boolean(props.orcamento))

const titulo = ref('')
const observacao = ref('')
const validadeDias = ref<number | null>(L.validadePadrao)
const linhas = ref<Linha[]>([])
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
/** As linhas que a API apontou, pela posição na lista enviada. */
const linhasComErro = ref<Map<number, string>>(new Map())
const campoComErro = ref<CampoRecusado | null>(null)
/** O texto do campo quando a marca chegou: a marca sai só quando a pessoa muda o texto. */
let textoMarcado = ''
let chave = 0
const chaveador = criarChaveadorDeIdempotencia()

/* ------------------------------------------------------------------------ a tabela de preços */

const termo = ref('')
const resultados = ref<ItemDaTabela[]>([])
const podeLancarAvulso = ref(false)
const buscando = ref(false)
let pedido = 0
let espera: ReturnType<typeof setTimeout> | undefined

async function buscar() {
  const atual = ++pedido
  buscando.value = true
  try {
    const tabela = await tabelaDoOrcamento({ q: termo.value }, parceiroQuery())
    if (atual !== pedido) return
    resultados.value = tabela.itens
    podeLancarAvulso.value = tabela.podeLancarAvulso
    /*
     * A edição chega antes da tabela: quem pode trocar o preço só se sabe por ela. Só na linha que
     * segue a tabela; a de preço próprio continua com o dela.
     */
    for (const linha of linhas.value) {
      if (linha.precoDaTabela === null) continue
      const daTabela = tabela.itens.find((item) => item.id === linha.itemCobravelId)
      if (!daTabela) continue
      linha.podeTrocarPreco = daTabela.podeTrocarPreco
      if (centavosDeReais(linha.preco) === linha.precoDaTabela) {
        linha.preco = reaisDeCentavos(daTabela.precoCentavos)
      }
      linha.precoDaTabela = daTabela.precoCentavos
    }
  } catch {
    if (atual === pedido) resultados.value = []
  } finally {
    if (atual === pedido) buscando.value = false
  }
}

watch(termo, () => {
  clearTimeout(espera)
  espera = setTimeout(() => void buscar(), 300)
})

/* ------------------------------------------------------------------------------- abrir */

function linhaDoOrcamento(item: OrcamentoDetalhe['itens'][number]): Linha {
  return {
    chave: ++chave,
    itemCobravelId: item.itemCobravelId,
    tipoDeAtendimentoId: item.tipoDeAtendimentoId,
    exameId: item.exameId,
    descricao: item.descricao,
    kind: item.kind,
    fase: item.fase,
    quantidade: item.quantidade,
    preco: reaisDeCentavos(item.precoUnitarioCentavos),
    precoDaTabela: item.precoDaTabela ? item.precoUnitarioCentavos : null,
    /* O avulso e o preço próprio já gravados continuam editáveis para quem os lançou. */
    podeTrocarPreco: !item.itemCobravelId || !item.precoDaTabela,
    obrigatorio: item.obrigatorio,
    dataSugerida: item.dataSugerida ? dataDoDia(item.dataSugerida) : null,
  }
}

watch(aberta, (agora) => {
  if (!agora) return
  const atual = props.orcamento
  titulo.value = atual?.titulo ?? ''
  observacao.value = atual?.observacao ?? ''
  validadeDias.value = atual?.validadeDias ?? L.validadePadrao
  linhas.value = atual
    ? [...atual.itens].sort((a, b) => a.ordem - b.ordem).map(linhaDoOrcamento)
    : []
  tentou.value = false
  erro.value = ''
  termo.value = ''
  chaveador.concluir()
  /* O que a tela do orçamento trouxe do envio: as linhas desativadas e o campo recusado. */
  const marcadas = new Map<number, string>()
  for (const ordem of props.indisponiveis) marcadas.set(ordem, t('orcamento.gaveta.indisponivel'))
  linhasComErro.value = marcadas
  campoComErro.value = props.campoRecusado
  textoMarcado =
    props.campoRecusado?.campo === 'titulo'
      ? titulo.value
      : props.campoRecusado?.campo === 'observacao'
        ? observacao.value
        : ''
  void buscar()
})

/* ------------------------------------------------------------------------------- as linhas */

const cheio = computed(() => linhas.value.length >= L.itens)

function adicionar(item: ItemDaTabela) {
  if (cheio.value) return
  const kind = kindDaTabela(item)
  linhas.value.push({
    chave: ++chave,
    itemCobravelId: item.id,
    tipoDeAtendimentoId: item.tipoDeAtendimentoId,
    exameId: null,
    descricao: item.nome,
    kind,
    fase: faseDoKind(kind),
    quantidade: 1,
    preco: reaisDeCentavos(item.precoCentavos),
    precoDaTabela: item.precoCentavos,
    podeTrocarPreco: item.podeTrocarPreco,
    obrigatorio: false,
    dataSugerida: null,
  })
}

function adicionarAvulso() {
  if (cheio.value) return
  linhas.value.push({
    chave: ++chave,
    itemCobravelId: null,
    tipoDeAtendimentoId: null,
    exameId: null,
    descricao: '',
    kind: 'OUTRO',
    fase: 'OUTRA',
    quantidade: 1,
    preco: null,
    precoDaTabela: null,
    podeTrocarPreco: true,
    obrigatorio: false,
    dataSugerida: null,
  })
}

function remover(linha: Linha) {
  linhas.value = linhas.value.filter((l) => l.chave !== linha.chave)
  /* As marcas eram pela posição: com a lista mudada, só valem de novo depois de salvar. */
  linhasComErro.value = new Map()
}

const opcoesDeFase = computed(() =>
  FASES_DO_ORCAMENTO.map((valor) => ({ valor, rotulo: rotulos.fase(valor) })),
)
const opcoesDeKind = computed(() =>
  KINDS_DO_ITEM.map((valor) => ({ valor, rotulo: rotulos.kind(valor) })),
)

function precoEmCentavos(linha: Linha) {
  return linha.podeTrocarPreco ? centavosDeReais(linha.preco) : linha.precoDaTabela
}

function totalDaLinha(linha: Linha) {
  return totalDoItem(linha.quantidade, precoEmCentavos(linha))
}

const total = computed(() => linhas.value.reduce((soma, linha) => soma + totalDaLinha(linha), 0))

function quantidadeInvalida(linha: Linha) {
  return !linha.quantidade || linha.quantidade < 1 || linha.quantidade > L.quantidade
}

function descricaoInvalida(linha: Linha) {
  const tamanho = [...linha.descricao.trim()].length
  return tamanho < 1 || tamanho > L.descricao
}

function precoInvalido(linha: Linha) {
  if (!linha.podeTrocarPreco) return false
  const centavos = centavosDeReais(linha.preco)
  return centavos === null || centavos < 0 || centavos > L.precoUnitarioCentavos
}

function linhaInvalida(linha: Linha) {
  return quantidadeInvalida(linha) || descricaoInvalida(linha) || precoInvalido(linha)
}

const validadeInvalida = computed(
  () =>
    !validadeDias.value || validadeDias.value < L.validadeMin || validadeDias.value > L.validadeMax,
)

/* ------------------------------------------------------------------------------- salvar */

function paraApi(linha: Linha): ItemDoOrcamentoEntrada {
  const item: ItemDoOrcamentoEntrada = {
    fase: linha.fase,
    kind: linha.kind,
    quantidade: linha.quantidade ?? 1,
  }
  if (linha.itemCobravelId) item.itemCobravelId = linha.itemCobravelId
  /* O exame e o tipo de atendimento só valem no tipo deles (a API recusa fora). */
  if (linha.kind === 'EXAME' && linha.exameId) item.exameId = linha.exameId
  if (linha.kind === 'ATENDIMENTO' && linha.tipoDeAtendimentoId) {
    item.tipoDeAtendimentoId = linha.tipoDeAtendimentoId
  }
  /* A descrição vai sempre: a de um item já gravado pode não ser mais o nome da tabela. */
  item.descricao = linha.descricao.trim()
  /* Sem preço próprio, vale o da tabela (e ele é refeito no envio). */
  const centavos = centavosDeReais(linha.preco)
  if (
    linha.podeTrocarPreco &&
    centavos !== null &&
    (!linha.itemCobravelId || centavos !== linha.precoDaTabela)
  ) {
    item.precoUnitarioCentavos = centavos
  }
  if (linha.obrigatorio) item.obrigatorio = true
  if (linha.dataSugerida) item.dataSugerida = diaDaApi(linha.dataSugerida)
  return item
}

function textoOuNulo(valor: string) {
  const limpo = valor.trim()
  return limpo ? limpo : null
}

async function salvar() {
  tentou.value = true
  erro.value = ''
  if (!linhas.value.length || linhas.value.some(linhaInvalida) || validadeInvalida.value) return

  const itens = linhas.value.map(paraApi)
  salvando.value = true
  try {
    let salvo: OrcamentoDetalhe
    if (props.orcamento) {
      salvo = await editarOrcamento(
        props.orcamento.id,
        {
          titulo: textoOuNulo(titulo.value),
          observacao: textoOuNulo(observacao.value),
          validadeDias: validadeDias.value ?? L.validadePadrao,
          itens,
        },
        parceiroQuery(),
      )
    } else {
      const corpo = {
        pacienteId: props.pacienteId,
        ...(textoOuNulo(titulo.value) ? { titulo: titulo.value.trim() } : {}),
        ...(textoOuNulo(observacao.value) ? { observacao: observacao.value.trim() } : {}),
        validadeDias: validadeDias.value ?? L.validadePadrao,
        itens,
      }
      salvo = await criarOrcamento(corpo, chaveador.para(corpo), parceiroQuery())
      chaveador.concluir()
    }
    aberta.value = false
    emit('salvo', salvo)
  } catch (err) {
    const lido = lerErroDoOrcamento(err, t('orcamento.gaveta.erro'))
    const marcadas = new Map<number, string>()
    if (lido.codigo === 'ORCAMENTO_ITEM_INDISPONIVEL') {
      for (const ordem of lido.ordens) marcadas.set(ordem, t('orcamento.gaveta.indisponivel'))
    } else if (lido.ordem !== null) {
      marcadas.set(lido.ordem, lido.mensagem)
    }
    linhasComErro.value = marcadas
    erro.value = lido.mensagem
  } finally {
    salvando.value = false
  }
}

/* ----------------------------------------------------------------------------- os campos */

function erroDoCampo(campo: string) {
  return campoComErro.value?.campo === campo ? campoComErro.value.mensagem : ''
}

function erroDaLinha(indice: number) {
  return linhasComErro.value.get(indice) ?? erroDoCampo(`itens.${indice}.descricao`)
}

/*
 * Mexeu no campo apontado: a marca sai (a API confere de novo no próximo envio). Pelo texto, não
 * pela mudança: abrir a gaveta também preenche o campo, e a marca precisa sobreviver a isso.
 */
watch(titulo, (agora) => {
  if (campoComErro.value?.campo === 'titulo' && agora !== textoMarcado) campoComErro.value = null
})
watch(observacao, (agora) => {
  if (campoComErro.value?.campo === 'observacao' && agora !== textoMarcado) {
    campoComErro.value = null
  }
})

const tituloDaGaveta = computed(() =>
  editando.value ? t('orcamento.gaveta.editar') : t('orcamento.gaveta.novo'),
)
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="tituloDaGaveta"
    icone="ph ph-receipt"
    largura="42rem"
  >
    <form id="orcamento-gaveta" class="eg" novalidate @submit.prevent="salvar">
      <p v-if="pacienteNome" class="eg__dica og__paciente">
        <i class="ph ph-paw-print" aria-hidden="true" />
        {{ t('orcamento.gaveta.para', { nome: pacienteNome }) }}
      </p>

      <!-- Os itens: a busca na tabela e o que vai no orçamento. -->
      <section class="eg__grupo" aria-labelledby="og-itens">
        <h3 id="og-itens" class="eg__grupo-titulo">
          {{ t('orcamento.gaveta.itens', { n: linhas.length }) }}
        </h3>

        <IconField>
          <InputIcon class="ph ph-magnifying-glass" />
          <InputText
            v-model="termo"
            type="search"
            class="og__busca"
            :placeholder="t('orcamento.gaveta.buscar')"
            :aria-label="t('orcamento.gaveta.buscar')"
            :disabled="salvando"
          />
        </IconField>

        <ul class="og__resultados" :aria-busy="buscando" :aria-label="t('orcamento.gaveta.tabela')">
          <li v-for="item in resultados" :key="item.id">
            <Button
              type="button"
              class="og__resultado"
              severity="secondary"
              text
              :disabled="cheio || salvando"
              :aria-label="t('orcamento.gaveta.adicionar', { item: item.nome })"
              @click="adicionar(item)"
            >
              <span class="og__resultado-texto">
                <strong>{{ item.nome }}</strong>
                <small>{{ t(`financeiro.precos.tipos.${item.tipo}`) }}</small>
              </span>
              <span class="ui-num">{{ rotulos.reais(item.precoCentavos) }}</span>
              <i class="ph ph-plus-circle og__mais" aria-hidden="true" />
            </Button>
          </li>
          <li v-if="!buscando && !resultados.length" class="og__nada">
            {{
              termo.trim() ? t('orcamento.gaveta.nadaNaBusca') : t('orcamento.gaveta.tabelaVazia')
            }}
          </li>
        </ul>

        <Button
          v-if="podeLancarAvulso"
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-plus"
          :label="t('orcamento.gaveta.avulso')"
          :disabled="cheio || salvando"
          class="og__avulso"
          @click="adicionarAvulso"
        />

        <p v-if="!linhas.length" class="eg__dica" :class="{ eg__invalido: tentou }">
          {{ t('orcamento.gaveta.escolha') }}
        </p>

        <ol v-else class="og__linhas">
          <li
            v-for="(linha, indice) in linhas"
            :key="linha.chave"
            class="og__linha"
            :class="{ 'og__linha--erro': erroDaLinha(indice) }"
            :data-ordem="indice"
          >
            <div class="og__topo">
              <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
                <i :class="ICONE_DO_KIND[linha.kind]" />
              </span>
              <InputText
                v-model="linha.descricao"
                :maxlength="L.descricao"
                :placeholder="t('orcamento.gaveta.descricao')"
                :aria-label="t('orcamento.gaveta.descricaoDo', { n: indice + 1 })"
                :invalid="
                  (tentou && descricaoInvalida(linha)) ||
                  Boolean(erroDoCampo(`itens.${indice}.descricao`))
                "
                :disabled="salvando"
                class="og__descricao"
              />
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-trash"
                :aria-label="
                  t('orcamento.gaveta.remover', {
                    item: linha.descricao || t('orcamento.gaveta.avulso'),
                  })
                "
                :disabled="salvando"
                @click="remover(linha)"
              />
            </div>

            <div class="og__campos">
              <label class="og__campo">
                <span class="og__rotulo">{{ t('orcamento.gaveta.fase') }}</span>
                <Select
                  v-model="linha.fase"
                  :options="opcoesDeFase"
                  option-label="rotulo"
                  option-value="valor"
                  :disabled="salvando"
                  fluid
                />
              </label>
              <label class="og__campo">
                <span class="og__rotulo">{{ t('orcamento.gaveta.tipo') }}</span>
                <Select
                  v-model="linha.kind"
                  :options="opcoesDeKind"
                  option-label="rotulo"
                  option-value="valor"
                  :disabled="salvando"
                  fluid
                />
              </label>
              <label class="og__campo">
                <span class="og__rotulo">{{ t('orcamento.gaveta.quantidade') }}</span>
                <InputNumber
                  v-model="linha.quantidade"
                  :min="1"
                  :max="L.quantidade"
                  :use-grouping="false"
                  :invalid="tentou && quantidadeInvalida(linha)"
                  :disabled="salvando"
                  fluid
                />
              </label>
              <label class="og__campo">
                <span class="og__rotulo">{{ t('orcamento.gaveta.dataSugerida') }}</span>
                <DatePicker
                  v-model="linha.dataSugerida"
                  show-icon
                  icon-display="input"
                  show-button-bar
                  :placeholder="t('orcamento.gaveta.semData')"
                  :disabled="salvando"
                  fluid
                />
              </label>
            </div>

            <div class="og__pe-da-linha">
              <label v-if="linha.podeTrocarPreco" class="og__campo og__campo--preco">
                <span class="og__rotulo">{{ t('orcamento.gaveta.preco') }}</span>
                <InputNumber
                  v-model="linha.preco"
                  mode="currency"
                  currency="BRL"
                  :locale="rotulos.intl()"
                  :min="0"
                  :max="L.precoUnitarioCentavos / 100"
                  :invalid="tentou && precoInvalido(linha)"
                  :disabled="salvando"
                  fluid
                />
              </label>
              <span v-else class="og__preco ui-num">
                {{ t('orcamento.gaveta.cada', { valor: rotulos.reais(linha.precoDaTabela) }) }}
              </span>

              <label class="og__obrigatorio">
                <Checkbox v-model="linha.obrigatorio" binary :disabled="salvando" />
                <span>{{ t('orcamento.gaveta.obrigatorio') }}</span>
              </label>

              <strong class="og__total-da-linha ui-num">{{
                rotulos.reais(totalDaLinha(linha))
              }}</strong>
            </div>

            <small v-if="erroDaLinha(indice)" class="eg__invalido og__erro-da-linha">
              <i class="ph ph-warning-circle" aria-hidden="true" />
              {{ erroDaLinha(indice) }}
            </small>
          </li>
        </ol>

        <p v-if="cheio" class="eg__aviso">
          <i class="ph ph-info" aria-hidden="true" />
          <span>{{ t('orcamento.gaveta.limite', { n: L.itens }) }}</span>
        </p>

        <p v-if="linhas.length" class="og__total">
          <span>{{ t('orcamento.total') }}</span>
          <strong class="ui-num">{{ rotulos.reais(total) }}</strong>
        </p>
        <p v-if="linhas.length" class="eg__dica">{{ t('orcamento.gaveta.precoCongela') }}</p>
      </section>

      <!-- O orçamento: o título, a validade e a orientação ao responsável. -->
      <section class="eg__grupo" aria-labelledby="og-dados">
        <h3 id="og-dados" class="eg__grupo-titulo">{{ t('orcamento.gaveta.dados') }}</h3>

        <div class="eg__secao">
          <label class="eg__rotulo" for="og-titulo">
            {{ t('orcamento.gaveta.titulo') }}
            <span class="eg__opcional">{{ t('orcamento.gaveta.opcional') }}</span>
          </label>
          <InputText
            id="og-titulo"
            v-model="titulo"
            :maxlength="L.titulo"
            :placeholder="t('orcamento.gaveta.tituloExemplo')"
            :invalid="Boolean(erroDoCampo('titulo'))"
            :disabled="salvando"
          />
          <small v-if="erroDoCampo('titulo')" class="eg__invalido">
            {{ erroDoCampo('titulo') }}
          </small>
        </div>

        <div class="eg__secao">
          <label class="eg__rotulo" for="og-validade">{{ t('orcamento.gaveta.validade') }}</label>
          <InputNumber
            v-model="validadeDias"
            input-id="og-validade"
            :min="L.validadeMin"
            :max="L.validadeMax"
            :suffix="` ${t('orcamento.gaveta.dias')}`"
            :use-grouping="false"
            :invalid="tentou && validadeInvalida"
            :disabled="salvando"
            class="og__validade"
          />
          <small v-if="tentou && validadeInvalida" class="eg__invalido">
            {{ t('orcamento.gaveta.validadeInvalida', { min: L.validadeMin, max: L.validadeMax }) }}
          </small>
          <small v-else class="eg__dica">{{ t('orcamento.gaveta.validadeDica') }}</small>
        </div>

        <div class="eg__secao">
          <label class="eg__rotulo" for="og-observacao">
            {{ t('orcamento.gaveta.observacao') }}
            <span class="eg__opcional">{{ t('orcamento.gaveta.opcional') }}</span>
          </label>
          <Textarea
            id="og-observacao"
            v-model="observacao"
            rows="3"
            auto-resize
            :maxlength="L.observacao"
            :placeholder="t('orcamento.gaveta.observacaoExemplo')"
            :invalid="Boolean(erroDoCampo('observacao'))"
            :disabled="salvando"
          />
          <small v-if="erroDoCampo('observacao')" class="eg__invalido">
            {{ erroDoCampo('observacao') }}
          </small>
          <small v-else class="eg__dica">{{ t('orcamento.gaveta.observacaoDica') }}</small>
        </div>
      </section>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
    </form>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('cadastro.cancelar')"
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="orcamento-gaveta"
        icon="ph ph-check"
        :label="editando ? t('orcamento.gaveta.salvar') : t('orcamento.gaveta.criar')"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.og__paciente {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.og__busca {
  width: 100%;
}

.og__resultados {
  display: grid;
  gap: 0.3rem;
  max-height: 13rem;
  margin: 0;
  padding: 0.25rem;
  overflow-y: auto;
  border-radius: 0.85rem;
  background: var(--superficie-2);
  list-style: none;
}

.og__resultado.p-button {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.75rem;
  width: 100%;
  padding: 0.5rem 0.7rem;
  border: 0;
  border-radius: 0.65rem;
  background: transparent;
  color: var(--tinta);
  font: inherit;
  text-align: start;
  transition: background 150ms ease-out;
}

.og__resultado.p-button:hover:not(:disabled),
.og__resultado.p-button:focus-visible {
  background: var(--superficie-1, color-mix(in oklab, var(--tinta) 6%, transparent));
  outline: none;
}

.og__resultado-texto {
  display: grid;
  min-width: 0;
}

.og__resultado-texto small {
  color: var(--tinta-3);
}

.og__mais {
  color: var(--musgo);
  font-size: 1.25rem;
}

.og__nada {
  padding: 0.6rem 0.7rem;
  color: var(--tinta-3);
  font-size: 0.9rem;
}

.og__avulso {
  justify-self: start;
}

/* Um item por linha, separado do vizinho por um fio: a caixa é da gaveta, não do item. */
.og__linhas {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.og__linha {
  display: grid;
  gap: 0.6rem;
  padding: 0.9rem 0;
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.og__linha:first-child {
  border-top: 0;
  padding-top: 0.3rem;
}

/* A linha que a API apontou: o fio de risco à margem, o resto igual. */
.og__linha--erro {
  padding-inline-start: 0.75rem;
  border-inline-start: 3px solid var(--risco-tinta);
}

.og__topo {
  display: flex;
  align-items: center;
  gap: 0.6rem;
}

.og__descricao {
  flex: 1;
  min-width: 0;
}

.og__campos {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr) 5rem minmax(0, 1fr);
  gap: 0.6rem;
}

/* A coluna interna também encolhe: sem ela, o Select largo empurra o campo vizinho. */
.og__campo {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 4px;
  min-width: 0;
}

.og__rotulo {
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 600;
}

.og__pe-da-linha {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0.6rem 1rem;
}

.og__campo--preco {
  width: 11rem;
}

/* O preço fixo e o total da linha ficam na altura do campo, não do rótulo. */
.og__preco,
.og__total-da-linha {
  display: inline-flex;
  align-items: center;
  min-height: 2.5rem;
}

.og__preco {
  color: var(--tinta-2);
  font-size: 13.5px;
}

.og__obrigatorio {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 2.5rem;
  color: var(--tinta);
  font-size: 14px;
  cursor: pointer;
}

.og__total-da-linha {
  margin-inline-start: auto;
  color: var(--tinta);
  font-size: 14.5px;
}

.og__erro-da-linha {
  display: flex;
  align-items: flex-start;
  gap: 6px;
}

.og__total {
  display: flex;
  justify-content: space-between;
  margin: 0;
  padding: 0.6rem 0.8rem;
  border-radius: 0.75rem;
  background: var(--superficie-2);
}

.og__validade {
  width: 10rem;
}

@media (prefers-reduced-motion: reduce) {
  .og__resultado.p-button {
    transition: none;
  }
}
</style>
