<script setup lang="ts">
/**
 * Criar e editar um modelo de plano (PJ-VQD00P; guia `plano-cronico.md`, "Modelos"): o nome, as
 * espécies, o diagnóstico que sugere o modelo no atendimento, a descrição e os passos (até 12).
 * Cada passo tem o tipo, de onde contar (o início do plano ou o passo anterior), os dias, a
 * tolerância, a repetição, os exames (só no exame de controle) e a instrução, que **vai ao
 * responsável** no app.
 *
 * O total de passos que o modelo vira no plano é contado na tela, enquanto a pessoa monta: acima de
 * 60 a tela avisa, e a API responde 400 `PLANO_PASSOS_DEMAIS` com a frase dela. Editar manda a
 * `versao`: se outra pessoa (ou outra aba) salvou antes, 409 `PLANO_MODELO_ALTERADO`, e a gaveta
 * relê o modelo com a frase da API em cima.
 */
import AutoComplete from 'primevue/autocomplete'
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import MultiSelect from 'primevue/multiselect'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import Textarea from 'primevue/textarea'
import ToggleSwitch from 'primevue/toggleswitch'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useListaAoClicar } from '@/components/cadastro/useListaAoClicar'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import {
  buscarDiagnosticos,
  ESPECIES_DO_CATALOGO,
  lerPacote,
  type Diagnostico,
  type Exame,
} from '@/service/parceiro/catalogos-service'
import {
  criarModeloDePlano,
  editarModeloDePlano,
  KINDS_DO_PASSO,
  LIMITES_DO_PLANO,
  obterModeloDePlano,
  passosNoPlano,
  type AncoraDoPasso,
  type EscopoDoModelo,
  type EspecieDoModelo,
  type KindDoPasso,
  type ModeloDePlano,
  type PassoDefinicao,
} from '@/service/parceiro/planos-service'

import { ICONE_DO_KIND, useRotulosDoPlano } from './useRotulosDoPlano'

const props = defineProps<{ escopo: EscopoDoModelo; modelo: ModeloDePlano | null }>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ salvou: [modelo: ModeloDePlano]; mudou: [] }>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoPlano()
const chaveador = criarChaveadorDeIdempotencia()
const L = LIMITES_DO_PLANO

/* --------------------------------------------------------------------------- o formulário */

type PassoNaTela = {
  /** Só para o `v-for`: o passo não tem id no modelo. */
  chave: number
  kind: KindDoPasso
  ancora: AncoraDoPasso
  diasApos: number | null
  toleranciaDias: number | null
  repete: boolean
  repeteACadaDias: number | null
  repeticoes: number | null
  exameIds: string[]
  instrucao: string
}

let proximaChave = 1

function passoVazio(kind: KindDoPasso = 'RETORNO'): PassoNaTela {
  return {
    chave: proximaChave++,
    kind,
    ancora: 'INICIO_DO_PLANO',
    diasApos: null,
    toleranciaDias: L.toleranciaPadrao,
    repete: false,
    repeteACadaDias: null,
    repeticoes: null,
    exameIds: [],
    instrucao: '',
  }
}

const nome = ref('')
const especies = ref<EspecieDoModelo[]>([])
/** O código do diagnóstico que sugere o modelo; o objeto é o que o campo mostra. */
const diagnostico = ref<Diagnostico | string | null>(null)
const descricao = ref('')
const passos = ref<PassoNaTela[]>([])
const versao = ref<number | null>(null)

const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const erroNoNome = ref('')
/** O passo que a API apontou (`PLANO_PASSO_INVALIDO` com `indice`). */
const passoApontado = ref<number | null>(null)

const emEdicao = computed(() => Boolean(props.modelo))

function preencher(modelo: ModeloDePlano | null) {
  nome.value = modelo?.nome ?? ''
  especies.value = [...(modelo?.especies ?? [])]
  diagnostico.value = modelo?.diagnosticoCodigo ?? null
  if (modelo?.diagnosticoCodigo) void resolverDiagnostico(modelo.diagnosticoCodigo)
  descricao.value = modelo?.descricao ?? ''
  versao.value = modelo?.versao ?? null
  passos.value = modelo
    ? modelo.passos.map((passo) => ({
        chave: proximaChave++,
        kind: passo.kind,
        ancora: passo.ancora,
        diasApos: passo.diasApos,
        toleranciaDias: passo.toleranciaDias,
        repete: Boolean(passo.repeteACadaDias && passo.repeticoes),
        repeteACadaDias: passo.repeteACadaDias,
        repeticoes: passo.repeticoes,
        exameIds: [...passo.exameIds],
        instrucao: passo.instrucao ?? '',
      }))
    : [passoVazio()]
}

watch(aberta, (agora) => {
  if (!agora) return
  tentou.value = false
  erro.value = ''
  erroNoNome.value = ''
  passoApontado.value = null
  chaveador.concluir()
  preencher(props.modelo)
  void carregarExames()
})

/* ------------------------------------------------------------------------------ as opções */

const opcoesDeEspecie = computed(() =>
  ESPECIES_DO_CATALOGO.map((valor) => ({ valor, rotulo: rotulos.especie(valor) })),
)

const opcoesDeKind = computed(() =>
  KINDS_DO_PASSO.map((valor) => ({
    valor,
    rotulo: rotulos.kind(valor),
    icone: ICONE_DO_KIND[valor],
  })),
)

const opcoesDeAncora = computed(() =>
  (['INICIO_DO_PLANO', 'PASSO_ANTERIOR'] as const).map((valor) => ({
    valor,
    rotulo: t(`planoCronico.modelo.ancora.${valor}`),
  })),
)

const exames = ref<Exame[]>([])
const erroDosExames = ref('')
let examesLidos = false

async function carregarExames() {
  if (examesLidos) return
  erroDosExames.value = ''
  try {
    const pacote = await lerPacote(parceiroQuery())
    exames.value = pacote.exames.filter((exame) => exame.ativo)
    examesLidos = true
  } catch (err) {
    erroDosExames.value = lerErroDoCadastro(err, t('planoCronico.modelo.examesErro')).mensagem
  }
}

/** O exame que o modelo tem e o catálogo não lista mais (desativado) continua na escolha. */
function opcoesDeExame(passo: PassoNaTela) {
  const ativos = exames.value.map((exame) => ({ valor: exame.id, rotulo: exame.nome }))
  const faltam = passo.exameIds
    .filter((id) => !exames.value.some((exame) => exame.id === id))
    .map((id) => ({ valor: id, rotulo: t('planoCronico.modelo.exameForaDoCatalogo') }))

  return [...ativos, ...faltam]
}

/* --------------------------------------------------------------------------- diagnóstico */

const sugestoes = ref<Diagnostico[]>([])
const { campo: campoDoDiagnostico, abrirLista } = useListaAoClicar()

async function buscar(evento: { query: string }) {
  if (evento.query.trim().length < 2) {
    sugestoes.value = []
    return
  }
  try {
    sugestoes.value = await buscarDiagnosticos({ q: evento.query, limite: 8 }, parceiroQuery())
  } catch {
    sugestoes.value = []
  }
}

/** Só vale o código do catálogo: o texto digitado sem escolher não liga o modelo a nada. */
const diagnosticoCodigo = computed(() => {
  const valor = diagnostico.value
  if (!valor) return null
  if (typeof valor === 'string') {
    return props.modelo?.diagnosticoCodigo === valor ? valor : null
  }

  return valor.codigo
})

const digitouSemEscolher = computed(
  () =>
    typeof diagnostico.value === 'string' &&
    diagnostico.value.trim() !== '' &&
    diagnosticoCodigo.value === null,
)

/** O modelo guarda só o código: a descrição vem do catálogo, para o campo mostrar "UR-03 · ...". */
async function resolverDiagnostico(codigo: string) {
  try {
    const achados = await buscarDiagnosticos({ q: codigo, limite: 5 }, parceiroQuery())
    const achado = achados.find((item) => item.codigo === codigo)
    if (achado && diagnostico.value === codigo) diagnostico.value = achado
  } catch {
    /* Fica o código, que continua valendo. */
  }
}

function rotuloDoDiagnostico(item: Diagnostico | string) {
  return typeof item === 'string' ? item : `${item.codigo} · ${item.descricao}`
}

/* --------------------------------------------------------------------------------- passos */

function adicionarPasso() {
  if (passos.value.length >= L.passosDoModelo) return
  passos.value = [...passos.value, passoVazio()]
}

function removerPasso(indice: number) {
  passos.value = passos.value.filter((_, i) => i !== indice)
  /* O primeiro passo não tem anterior: conta do início. */
  const primeiro = passos.value[0]
  if (primeiro) primeiro.ancora = 'INICIO_DO_PLANO'
}

function moverPasso(indice: number, passo: -1 | 1) {
  const lista = [...passos.value]
  const alvo = indice + passo
  if (alvo < 0 || alvo >= lista.length) return
  ;[lista[indice], lista[alvo]] = [lista[alvo]!, lista[indice]!]
  if (lista[0]) lista[0].ancora = 'INICIO_DO_PLANO'
  passos.value = lista
}

function trocarKind(passo: PassoNaTela, kind: KindDoPasso) {
  passo.kind = kind
  if (kind !== 'EXAME_DE_CONTROLE') passo.exameIds = []
}

function alternarRepeticao(passo: PassoNaTela, liga: boolean) {
  passo.repete = liga
  if (liga) {
    passo.repeteACadaDias ??= passo.diasApos && passo.diasApos > 0 ? passo.diasApos : 30
    passo.repeticoes ??= L.repeticoesMin
  }
}

const totalNoPlano = computed(() =>
  passosNoPlano(
    passos.value.map((passo) => ({ repeticoes: passo.repete ? passo.repeticoes : null })),
  ),
)
const passouDoTeto = computed(() => totalNoPlano.value > L.passosDoPlano)

/* ----------------------------------------------------------------------------- validação */

const nomeValido = computed(() => {
  const tamanho = [...nome.value.trim()].length
  return tamanho >= 1 && tamanho <= L.nome
})

/** O que falta em cada passo, na ordem: a frase do primeiro problema, ou vazio. */
function problemaDoPasso(passo: PassoNaTela, indice: number): string {
  if (passo.diasApos === null || passo.diasApos < 0 || passo.diasApos > L.diasAposMax) {
    return t('planoCronico.modelo.invalido.dias', { max: L.diasAposMax })
  }
  if (
    passo.toleranciaDias === null ||
    passo.toleranciaDias < 0 ||
    passo.toleranciaDias > L.toleranciaMax
  ) {
    return t('planoCronico.modelo.invalido.tolerancia', { max: L.toleranciaMax })
  }
  if (indice === 0 && passo.ancora === 'PASSO_ANTERIOR') {
    return t('planoCronico.modelo.invalido.ancora')
  }
  if (passo.repete) {
    if (
      !passo.repeteACadaDias ||
      passo.repeteACadaDias < 1 ||
      passo.repeteACadaDias > L.repeteACadaDiasMax
    ) {
      return t('planoCronico.modelo.invalido.aCada', { max: L.repeteACadaDiasMax })
    }
    if (
      !passo.repeticoes ||
      passo.repeticoes < L.repeticoesMin ||
      passo.repeticoes > L.repeticoesMax
    ) {
      return t('planoCronico.modelo.invalido.vezes', {
        min: L.repeticoesMin,
        max: L.repeticoesMax,
      })
    }
  }
  if (
    passo.kind === 'EXAME_DE_CONTROLE' &&
    (passo.exameIds.length < L.examesMin || passo.exameIds.length > L.examesMax)
  ) {
    return t('planoCronico.modelo.invalido.exames', { min: L.examesMin, max: L.examesMax })
  }

  return ''
}

const problemas = computed(() => passos.value.map(problemaDoPasso))
const formularioValido = computed(
  () =>
    nomeValido.value &&
    passos.value.length > 0 &&
    problemas.value.every((problema) => !problema) &&
    [...descricao.value].length <= L.descricao,
)

/* ---------------------------------------------------------------------------------- salvar */

function passoDoCorpo(passo: PassoNaTela): PassoDefinicao {
  return {
    kind: passo.kind,
    ancora: passo.ancora,
    diasApos: passo.diasApos ?? 0,
    toleranciaDias: passo.toleranciaDias ?? L.toleranciaPadrao,
    repeteACadaDias: passo.repete ? passo.repeteACadaDias : null,
    repeticoes: passo.repete ? passo.repeticoes : null,
    ...(passo.kind === 'EXAME_DE_CONTROLE' ? { exameIds: [...passo.exameIds] } : {}),
    instrucao: passo.instrucao.trim() || null,
  }
}

function corpo() {
  return {
    nome: nome.value.trim(),
    especies: [...especies.value],
    diagnosticoCodigo: diagnosticoCodigo.value,
    descricao: descricao.value.trim() || null,
    passos: passos.value.map(passoDoCorpo),
  }
}

async function reler() {
  const modelo = props.modelo
  if (!modelo) return
  try {
    const atual = await obterModeloDePlano(props.escopo, modelo.id, parceiroQuery())
    preencher(atual)
  } catch {
    /* A frase da API já está na tela; a lista relê pelo `mudou`. */
  }
}

async function salvar() {
  tentou.value = true
  erro.value = ''
  erroNoNome.value = ''
  passoApontado.value = null
  if (!formularioValido.value) return

  salvando.value = true
  const pedido = corpo()

  try {
    const salvo = props.modelo
      ? await editarModeloDePlano(
          props.escopo,
          props.modelo.id,
          { versao: versao.value ?? props.modelo.versao, ...pedido },
          parceiroQuery(),
        )
      : await criarModeloDePlano(props.escopo, pedido, chaveador.para(pedido), parceiroQuery())
    chaveador.concluir()
    aberta.value = false
    emit('salvou', salvo)
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cadastro.erros.salvar'))
    if (lido.codigo === 'PLANO_MODELO_NOME_EM_USO') {
      erroNoNome.value = lido.mensagem
      return
    }
    erro.value = lido.mensagem
    const indice = (err as { detalhes?: Record<string, unknown> }).detalhes?.indice
    if (lido.codigo === 'PLANO_PASSO_INVALIDO' && typeof indice === 'number') {
      passoApontado.value = indice
    }
    if (lido.codigo === 'PLANO_MODELO_ALTERADO') {
      emit('mudou')
      await reler()
    }
  } finally {
    salvando.value = false
  }
}

const titulo = computed(() =>
  emEdicao.value ? t('planoCronico.modelo.editar') : t('planoCronico.modelo.novo'),
)
</script>

<template>
  <CadastroGaveta v-model:visible="aberta" :titulo="titulo" icone="ph ph-path" largura="40rem">
    <form id="modelo-de-plano" class="eg mg" novalidate @submit.prevent="salvar">
      <p v-if="erro" class="eg__erro mg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>

      <!-- O modelo: o que o veterinário procura na hora de aplicar. -->
      <section class="eg__grupo" aria-labelledby="mg-modelo">
        <h3 id="mg-modelo" class="eg__grupo-titulo">{{ t('planoCronico.modelo.oModelo') }}</h3>

        <div class="eg__secao">
          <label class="eg__rotulo" for="mg-nome">{{ t('planoCronico.modelo.nome') }}</label>
          <InputText
            id="mg-nome"
            v-model="nome"
            :maxlength="L.nome"
            :placeholder="t('planoCronico.modelo.nomeExemplo')"
            :invalid="(tentou && !nomeValido) || Boolean(erroNoNome)"
            :disabled="salvando"
          />
          <small v-if="erroNoNome" class="eg__invalido">{{ erroNoNome }}</small>
          <small v-else-if="tentou && !nomeValido" class="eg__invalido">
            {{ t('planoCronico.modelo.nomeObrigatorio', { max: L.nome }) }}
          </small>
        </div>

        <div class="eg__secao">
          <label class="eg__rotulo" for="mg-especies">
            {{ t('planoCronico.modelo.especies') }}
          </label>
          <MultiSelect
            v-model="especies"
            input-id="mg-especies"
            :options="opcoesDeEspecie"
            option-label="rotulo"
            option-value="valor"
            display="chip"
            :placeholder="t('planoCronico.modelos.todasAsEspecies')"
            :show-toggle-all="false"
            :disabled="salvando"
            class="mg__largo"
          />
          <small class="eg__dica">{{ t('planoCronico.modelo.especiesDica') }}</small>
        </div>

        <div class="eg__secao">
          <label class="eg__rotulo" for="mg-diagnostico">
            {{ t('planoCronico.modelo.diagnostico') }}
            <span class="eg__opcional">{{ t('planoCronico.modelo.opcional') }}</span>
          </label>
          <AutoComplete
            ref="campoDoDiagnostico"
            v-model="diagnostico"
            input-id="mg-diagnostico"
            :suggestions="sugestoes"
            :option-label="rotuloDoDiagnostico"
            :placeholder="t('planoCronico.modelo.diagnosticoExemplo')"
            :disabled="salvando"
            force-selection
            fluid
            @complete="buscar"
            @focus="abrirLista"
          />
          <small v-if="digitouSemEscolher" class="eg__invalido">
            {{ t('planoCronico.modelo.diagnosticoEscolha') }}
          </small>
          <small v-else class="eg__dica">{{ t('planoCronico.modelo.diagnosticoDica') }}</small>
        </div>

        <div class="eg__secao">
          <label class="eg__rotulo" for="mg-descricao">
            {{ t('planoCronico.modelo.descricao') }}
            <span class="eg__opcional">{{ t('planoCronico.modelo.opcional') }}</span>
          </label>
          <Textarea
            id="mg-descricao"
            v-model="descricao"
            rows="2"
            auto-resize
            :maxlength="L.descricao"
            :disabled="salvando"
          />
        </div>
      </section>

      <!-- Os passos: cada um com quando acontece e o que vai ao responsável. -->
      <section class="eg__grupo mg__passos" aria-labelledby="mg-passos">
        <div class="mg__passos-cabeca">
          <h3 id="mg-passos" class="eg__grupo-titulo">{{ t('planoCronico.modelo.osPassos') }}</h3>
          <span
            class="ui-selo mg__total"
            :class="{ 'ui-selo--atencao': passouDoTeto }"
            aria-live="polite"
          >
            <i
              :class="passouDoTeto ? 'ph ph-warning-circle' : 'ph ph-list-numbers'"
              aria-hidden="true"
            />
            {{
              t(
                'planoCronico.modelo.totalNoPlano',
                { total: totalNoPlano, max: L.passosDoPlano },
                totalNoPlano,
              )
            }}
          </span>
        </div>
        <small class="eg__dica">{{ t('planoCronico.modelo.passosDica') }}</small>
        <p v-if="passouDoTeto" class="eg__aviso">
          <i class="ph ph-warning" aria-hidden="true" />
          <span>{{ t('planoCronico.modelo.passouDoTeto', { max: L.passosDoPlano }) }}</span>
        </p>

        <ol class="mg__lista">
          <li
            v-for="(passo, indice) in passos"
            :key="passo.chave"
            class="mg__passo"
            :class="{ 'mg__passo--apontado': passoApontado === indice }"
          >
            <div class="mg__passo-cabeca">
              <span class="mg__numero ui-num" aria-hidden="true">{{ indice + 1 }}</span>
              <Select
                :model-value="passo.kind"
                :options="opcoesDeKind"
                option-label="rotulo"
                option-value="valor"
                :aria-label="t('planoCronico.modelo.tipoDoPasso', { numero: indice + 1 })"
                :disabled="salvando"
                class="mg__kind"
                @update:model-value="trocarKind(passo, $event)"
              >
                <template #value="{ value }">
                  <span v-if="value" class="mg__kind-valor">
                    <i :class="ICONE_DO_KIND[value as KindDoPasso]" aria-hidden="true" />
                    {{ rotulos.kind(value as KindDoPasso) }}
                  </span>
                </template>
                <template #option="{ option }">
                  <span class="mg__kind-valor">
                    <i :class="option.icone" aria-hidden="true" />
                    {{ option.rotulo }}
                  </span>
                </template>
              </Select>
              <span class="mg__passo-acoes">
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-arrow-up"
                  :aria-label="t('planoCronico.modelo.subirPasso', { numero: indice + 1 })"
                  :disabled="indice === 0 || salvando"
                  @click="moverPasso(indice, -1)"
                />
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-arrow-down"
                  :aria-label="t('planoCronico.modelo.descerPasso', { numero: indice + 1 })"
                  :disabled="indice === passos.length - 1 || salvando"
                  @click="moverPasso(indice, 1)"
                />
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-trash"
                  :aria-label="t('planoCronico.modelo.tirarPasso', { numero: indice + 1 })"
                  :disabled="passos.length === 1 || salvando"
                  @click="removerPasso(indice)"
                />
              </span>
            </div>

            <div class="mg__campos">
              <div class="eg__secao mg__ancora">
                <span :id="`mg-ancora-${passo.chave}`" class="eg__rotulo">
                  {{ t('planoCronico.modelo.contarDe') }}
                </span>
                <SelectButton
                  v-model="passo.ancora"
                  :options="opcoesDeAncora"
                  option-label="rotulo"
                  option-value="valor"
                  :option-disabled="
                    (opcao: { valor: AncoraDoPasso }) =>
                      indice === 0 && opcao.valor === 'PASSO_ANTERIOR'
                  "
                  :allow-empty="false"
                  :aria-labelledby="`mg-ancora-${passo.chave}`"
                  :disabled="salvando"
                />
              </div>
              <div class="eg__secao">
                <label class="eg__rotulo" :for="`mg-dias-${passo.chave}`">
                  {{ t('planoCronico.modelo.diasDepois') }}
                </label>
                <InputNumber
                  v-model="passo.diasApos"
                  :input-id="`mg-dias-${passo.chave}`"
                  :min="0"
                  :max="L.diasAposMax"
                  :invalid="tentou && Boolean(problemas[indice]) && passo.diasApos === null"
                  :disabled="salvando"
                  fluid
                />
              </div>
              <div class="eg__secao">
                <label class="eg__rotulo" :for="`mg-tolerancia-${passo.chave}`">
                  {{ t('planoCronico.modelo.tolerancia') }}
                </label>
                <InputNumber
                  v-model="passo.toleranciaDias"
                  :input-id="`mg-tolerancia-${passo.chave}`"
                  :min="0"
                  :max="L.toleranciaMax"
                  :disabled="salvando"
                  fluid
                />
              </div>
            </div>
            <small v-if="passo.ancora === 'PASSO_ANTERIOR'" class="eg__dica">
              {{ t('planoCronico.modelo.ancoraDica.PASSO_ANTERIOR') }}
            </small>

            <label class="mg__chave">
              <ToggleSwitch
                :model-value="passo.repete"
                :disabled="salvando"
                @update:model-value="alternarRepeticao(passo, $event)"
              />
              <span>{{ t('planoCronico.modelo.repetir') }}</span>
            </label>
            <div v-if="passo.repete" class="mg__campos mg__campos--repete">
              <div class="eg__secao">
                <label class="eg__rotulo" :for="`mg-acada-${passo.chave}`">
                  {{ t('planoCronico.modelo.aCada') }}
                </label>
                <InputNumber
                  v-model="passo.repeteACadaDias"
                  :input-id="`mg-acada-${passo.chave}`"
                  :min="1"
                  :max="L.repeteACadaDiasMax"
                  :disabled="salvando"
                  fluid
                />
              </div>
              <div class="eg__secao">
                <label class="eg__rotulo" :for="`mg-vezes-${passo.chave}`">
                  {{ t('planoCronico.modelo.vezes') }}
                </label>
                <InputNumber
                  v-model="passo.repeticoes"
                  :input-id="`mg-vezes-${passo.chave}`"
                  :min="L.repeticoesMin"
                  :max="L.repeticoesMax"
                  :disabled="salvando"
                  fluid
                />
              </div>
              <p class="eg__dica mg__repete-frase">{{ rotulos.passo(passoDoCorpo(passo)) }}</p>
            </div>

            <div v-if="passo.kind === 'EXAME_DE_CONTROLE'" class="eg__secao">
              <label class="eg__rotulo" :for="`mg-exames-${passo.chave}`">
                {{ t('planoCronico.modelo.exames') }}
              </label>
              <MultiSelect
                v-model="passo.exameIds"
                :input-id="`mg-exames-${passo.chave}`"
                :options="opcoesDeExame(passo)"
                option-label="rotulo"
                option-value="valor"
                display="chip"
                filter
                :selection-limit="L.examesMax"
                :show-toggle-all="false"
                :placeholder="t('planoCronico.modelo.examesEscolha')"
                :invalid="
                  tentou &&
                  (passo.exameIds.length < L.examesMin || passo.exameIds.length > L.examesMax)
                "
                :disabled="salvando"
                class="mg__largo"
              />
              <small v-if="erroDosExames" class="eg__invalido">{{ erroDosExames }}</small>
            </div>

            <div class="eg__secao">
              <label class="eg__rotulo" :for="`mg-instrucao-${passo.chave}`">
                {{ t('planoCronico.modelo.instrucao') }}
                <span class="eg__opcional">{{ t('planoCronico.modelo.opcional') }}</span>
              </label>
              <Textarea
                :id="`mg-instrucao-${passo.chave}`"
                v-model="passo.instrucao"
                rows="1"
                auto-resize
                :maxlength="L.instrucao"
                :placeholder="t('planoCronico.modelo.instrucaoExemplo')"
                :aria-describedby="`mg-instrucao-dica-${passo.chave}`"
                :disabled="salvando"
              />
              <small :id="`mg-instrucao-dica-${passo.chave}`" class="eg__dica mg__vai-ao-app">
                <i class="ph ph-device-mobile" aria-hidden="true" />
                {{ t('planoCronico.modelo.instrucaoVaiAoApp') }}
              </small>
            </div>

            <small v-if="tentou && problemas[indice]" class="eg__invalido" role="alert">
              {{ problemas[indice] }}
            </small>
          </li>
        </ol>

        <Button
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-plus"
          class="mg__adicionar"
          :label="t('planoCronico.modelo.adicionarPasso')"
          :disabled="passos.length >= L.passosDoModelo || salvando"
          @click="adicionarPasso"
        />
        <small v-if="passos.length >= L.passosDoModelo" class="eg__dica">
          {{ t('planoCronico.modelo.passosNoMaximo', { max: L.passosDoModelo }) }}
        </small>
      </section>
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
        form="modelo-de-plano"
        icon="ph ph-check"
        :label="emEdicao ? t('cadastro.salvar') : t('planoCronico.modelo.criar')"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.mg__erro {
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--risco-fundo);
}

.mg__largo {
  width: 100%;
}

.mg__passos-cabeca {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
}

.mg__total {
  gap: 6px;
}

.mg__lista {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Um passo por vez, separado do vizinho por um fio: a caixa é da gaveta, não do passo. */
.mg__passo {
  display: grid;
  gap: 12px;
  padding: 16px 0;
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.mg__passo:first-child {
  padding-top: 4px;
  border-top: 0;
}

.mg__passo--apontado .mg__numero {
  background: var(--risco-fundo);
  color: var(--risco-tinta);
}

.mg__passo-cabeca {
  display: flex;
  align-items: center;
  gap: 10px;
}

.mg__numero {
  display: inline-grid;
  flex: 0 0 auto;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--superficie-2, var(--app-veu));
  color: var(--tinta);
  font-size: 13px;
  font-weight: 650;
}

.mg__kind {
  flex: 1 1 auto;
  min-width: 0;
}

.mg__kind-valor {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.mg__passo-acoes {
  display: inline-flex;
  flex: 0 0 auto;
  gap: 6px;
}

/* De onde contar fica no tamanho dos dois botões; os dois números dividem o resto. */
.mg__campos {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) minmax(0, 1fr);
  gap: 10px;
}

.mg__ancora :deep(.p-selectbutton) {
  display: flex;
}

.mg__ancora :deep(.p-togglebutton) {
  white-space: nowrap;
}

.mg__chave {
  display: inline-flex;
  align-items: center;
  justify-self: start;
  gap: 10px;
  color: var(--tinta);
  font-size: 14px;
  cursor: pointer;
}

.mg__campos--repete {
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.6fr);
  align-items: end;
}

.mg__repete-frase {
  align-self: center;
  margin: 0;
}

.mg__vai-ao-app {
  display: flex;
  align-items: center;
  gap: 6px;
}

.mg__adicionar {
  justify-self: start;
}

@media (max-width: 720px) {
  .mg__campos {
    grid-template-columns: 1fr 1fr;
  }

  .mg__ancora {
    grid-column: 1 / -1;
  }
}
</style>
