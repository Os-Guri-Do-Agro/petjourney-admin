<script setup lang="ts">
/**
 * Criar e editar um modelo de plano (PJ-VQD00P; guia `plano-cronico.md`, "Modelos"): o nome, as
 * espécies, o diagnóstico que sugere o modelo no atendimento, a descrição e os passos (até 12).
 * Cada passo tem o tipo, de onde contar (o início do plano ou o passo anterior), os dias, a
 * tolerância, a repetição, os exames (só no exame de controle) e a instrução, que **vai ao
 * responsável** no app.
 *
 * Dois assuntos com um fio entre eles: o modelo (nome, espécies, diagnóstico, descrição) e os
 * passos. Cada passo é uma linha que se lê pela frase dele, e um só fica aberto com os campos, numa
 * grade de quatro colunas (o redesenho do teste de 18/12/2026).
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

/*
 * Um passo aberto por vez (teste de 18/12/2026, "muito bagunçadas as informações"): os outros
 * ficam recolhidos na frase deles ("Retorno · 15 dias depois do início · tolerância de 7 dias"), e
 * a lista se lê como o plano. O modelo novo abre com o primeiro passo aberto; o que se edita abre
 * com todos recolhidos, para a pessoa ver o plano antes de mexer.
 */
const aberto = ref<number | null>(null)

function alternarPasso(passo: PassoNaTela) {
  aberto.value = aberto.value === passo.chave ? null : passo.chave
}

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
  aberto.value = modelo ? null : (passos.value[0]?.chave ?? null)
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
  const novo = passoVazio()
  passos.value = [...passos.value, novo]
  aberto.value = novo.chave
}

function removerPasso(indice: number) {
  if (passos.value[indice]?.chave === aberto.value) aberto.value = null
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

/** A frase do passo: a repetição só conta com a chave ligada. */
function resumoDoPasso(passo: PassoNaTela) {
  return rotulos.resumoDoPasso({
    ...passo,
    repeteACadaDias: passo.repete ? passo.repeteACadaDias : null,
    repeticoes: passo.repete ? passo.repeticoes : null,
  })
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
  if (!formularioValido.value) {
    /* O passo com problema abre, para a pessoa ver o campo; os recolhidos mostram a frase dele. */
    const comProblema = passos.value[problemas.value.findIndex(Boolean)]
    if (comProblema) aberto.value = comProblema.chave
    return
  }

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
      aberto.value = passos.value[indice]?.chave ?? aberto.value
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
      <section class="mg__assunto" aria-labelledby="mg-modelo">
        <h3 id="mg-modelo" class="mg__assunto-titulo">{{ t('planoCronico.modelo.oModelo') }}</h3>

        <div class="mg__grade">
          <div class="eg__secao mg__meia">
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

          <!-- Sem espécie escolhida, o campo diz "Todas as espécies": a regra já está nele. -->
          <div class="eg__secao mg__meia">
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
          </div>

          <div class="eg__secao mg__inteira">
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

          <div class="eg__secao mg__inteira">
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
        </div>
      </section>

      <!-- Os passos: cada um uma linha que se lê pela frase dele; o aberto mostra os campos. -->
      <section class="mg__assunto mg__assunto--passos" aria-labelledby="mg-passos">
        <div class="mg__assunto-cabeca">
          <h3 id="mg-passos" class="mg__assunto-titulo">{{ t('planoCronico.modelo.osPassos') }}</h3>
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
        <p v-if="passouDoTeto" class="eg__aviso">
          <i class="ph ph-warning" aria-hidden="true" />
          <span>{{ t('planoCronico.modelo.passouDoTeto', { max: L.passosDoPlano }) }}</span>
        </p>

        <ol class="mg__lista">
          <li
            v-for="(passo, indice) in passos"
            :key="passo.chave"
            class="mg__passo"
            :class="{
              'mg__passo--aberto': aberto === passo.chave,
              'mg__passo--problema':
                passoApontado === indice || (tentou && Boolean(problemas[indice])),
            }"
          >
            <!-- A linha inteira abre e fecha; a seta é o mesmo controle para o teclado. -->
            <div class="mg__passo-cabeca" @click="alternarPasso(passo)">
              <span class="mg__numero ui-num" aria-hidden="true">{{ indice + 1 }}</span>
              <span class="mg__passo-texto">
                <strong class="mg__passo-titulo">
                  <i :class="ICONE_DO_KIND[passo.kind]" aria-hidden="true" />
                  {{ rotulos.kind(passo.kind) }}
                </strong>
                <span :id="`mg-resumo-${passo.chave}`" class="mg__passo-resumo">
                  {{ resumoDoPasso(passo) }}
                </span>
              </span>
              <span class="mg__passo-acoes" @click.stop>
                <template v-if="aberto === passo.chave">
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
                </template>
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  :icon="aberto === passo.chave ? 'ph ph-caret-up' : 'ph ph-caret-down'"
                  :aria-label="
                    aberto === passo.chave
                      ? t('planoCronico.modelo.fecharPasso', { numero: indice + 1 })
                      : t('planoCronico.modelo.abrirPasso', { numero: indice + 1 })
                  "
                  :aria-expanded="aberto === passo.chave"
                  :aria-controls="`mg-corpo-${passo.chave}`"
                  :aria-describedby="`mg-resumo-${passo.chave}`"
                  @click="alternarPasso(passo)"
                />
              </span>
            </div>

            <small
              v-if="tentou && problemas[indice]"
              class="eg__invalido mg__problema"
              role="alert"
            >
              {{ problemas[indice] }}
            </small>

            <Transition name="mg-abre">
              <div v-if="aberto === passo.chave" :id="`mg-corpo-${passo.chave}`" class="mg__corpo">
                <div class="mg__grade">
                  <div class="eg__secao mg__meia mg__base">
                    <span class="eg__rotulo" aria-hidden="true">
                      {{ t('planoCronico.modelo.tipo') }}
                    </span>
                    <Select
                      :model-value="passo.kind"
                      :options="opcoesDeKind"
                      option-label="rotulo"
                      option-value="valor"
                      :aria-label="t('planoCronico.modelo.tipoDoPasso', { numero: indice + 1 })"
                      :disabled="salvando"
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
                  </div>

                  <div class="eg__secao mg__base">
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
                  <div class="eg__secao mg__base">
                    <label class="eg__rotulo" :for="`mg-tolerancia-${passo.chave}`">
                      {{ t('planoCronico.modelo.tolerancia') }}
                    </label>
                    <InputNumber
                      v-model="passo.toleranciaDias"
                      :input-id="`mg-tolerancia-${passo.chave}`"
                      :min="0"
                      :max="L.toleranciaMax"
                      :aria-describedby="`mg-tolerancia-dica-${passo.chave}`"
                      :disabled="salvando"
                      fluid
                    />
                  </div>
                  <p :id="`mg-tolerancia-dica-${passo.chave}`" class="eg__dica mg__inteira">
                    {{ t('planoCronico.modelo.toleranciaDica') }}
                  </p>

                  <!-- Na largura das duas opções, não esticado: em sérvio elas não cabem em meia linha. -->
                  <div class="eg__secao mg__inteira mg__ancora">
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
                    <small v-if="passo.ancora === 'PASSO_ANTERIOR'" class="eg__dica">
                      {{ t('planoCronico.modelo.ancoraDica.PASSO_ANTERIOR') }}
                    </small>
                  </div>

                  <label class="mg__chave mg__meia mg__base">
                    <ToggleSwitch
                      :model-value="passo.repete"
                      :disabled="salvando"
                      @update:model-value="alternarRepeticao(passo, $event)"
                    />
                    <span>{{ t('planoCronico.modelo.repetir') }}</span>
                  </label>

                  <template v-if="passo.repete">
                    <div class="eg__secao mg__base">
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
                    <div class="eg__secao mg__base">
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
                  </template>

                  <div v-if="passo.kind === 'EXAME_DE_CONTROLE'" class="eg__secao mg__inteira">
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

                  <div class="eg__secao mg__inteira">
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
                </div>
              </div>
            </Transition>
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
.mg {
  gap: 0;
}

.mg__erro {
  margin-bottom: 18px;
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--risco-fundo);
}

.mg__largo {
  width: 100%;
}

/*
 * Dois assuntos, um fio entre eles: o modelo (como ele se chama e quando aparece) e os passos (o
 * que acontece com o paciente). O título é o do assunto, não um rótulo de campo em caixa alta.
 */
.mg__assunto {
  display: grid;
  gap: 16px;
}

.mg__assunto--passos {
  margin-top: 22px;
  padding-top: 22px;
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.mg__assunto-cabeca {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
}

.mg__assunto-titulo {
  margin: 0;
  color: var(--tinta);
  font-size: 15px;
  font-weight: 650;
}

.mg__total {
  gap: 6px;
}

/*
 * Uma grade de quatro colunas para o formulário todo: os campos de texto ocupam a linha ou meia,
 * os números um quarto. As bordas dos campos caem nas mesmas linhas de cima a baixo.
 */
.mg__grade {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px 12px;
  align-items: start;
}

.mg__meia {
  grid-column: span 2;
}

.mg__inteira {
  grid-column: 1 / -1;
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
  gap: 8px;
  padding: 12px 0;
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.mg__passo:first-child {
  padding-top: 0;
  border-top: 0;
}

.mg__passo-cabeca {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 44px;
  cursor: pointer;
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

.mg__passo--aberto .mg__numero {
  background: var(--pj-lugar-fundo);
  color: var(--pj-lugar-tinta);
}

.mg__passo--problema .mg__numero {
  background: var(--risco-fundo);
  color: var(--risco-tinta);
}

.mg__passo-texto {
  display: grid;
  flex: 1 1 auto;
  gap: 2px;
  min-width: 0;
}

.mg__passo-titulo {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--tinta);
  font-size: 14.5px;
  font-weight: 650;
}

.mg__passo-titulo i {
  color: var(--tinta-2);
  font-size: 16px;
}

.mg__passo-resumo {
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.4;
}

.mg__passo-acoes {
  display: inline-flex;
  flex: 0 0 auto;
  gap: 6px;
  cursor: default;
}

/* O problema e os campos começam na linha do texto, depois do número: o passo se lê como um bloco. */
.mg__problema,
.mg__corpo {
  margin-inline-start: 40px;
}

.mg__corpo {
  padding: 6px 0 6px;
}

.mg__kind-valor {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.mg__ancora :deep(.p-selectbutton) {
  justify-self: start;
}

.mg__ancora :deep(.p-togglebutton) {
  white-space: nowrap;
}

/*
 * Os campos de número ficam numa coluna só, de cima a baixo (dias e tolerância; a cada quantos
 * dias e quantas vezes), alinhados pela caixa e não pelo rótulo: em outro idioma o rótulo quebra
 * em duas linhas e o campo não desce.
 */
.mg__base {
  align-self: end;
}

/* A chave de repetir na altura dos campos de número ao lado dela. */
.mg__chave {
  display: inline-flex;
  align-items: center;
  justify-self: start;
  gap: 10px;
  min-height: 42px;
  color: var(--tinta);
  font-size: 14px;
  cursor: pointer;
}

.mg__grade > .eg__dica {
  margin-top: -4px;
}

.mg__vai-ao-app {
  display: flex;
  align-items: center;
  gap: 6px;
}

.mg__adicionar {
  justify-self: start;
}

/* O passo que abre aparece sem empurrar a gaveta de uma vez; quem pede menos movimento, não vê. */
.mg-abre-enter-active {
  transition:
    opacity 160ms ease-out,
    transform 160ms ease-out;
}

.mg-abre-enter-from {
  opacity: 0;
  transform: translateY(-4px);
}

@media (prefers-reduced-motion: reduce) {
  .mg-abre-enter-active {
    transition: none;
  }
}
</style>
