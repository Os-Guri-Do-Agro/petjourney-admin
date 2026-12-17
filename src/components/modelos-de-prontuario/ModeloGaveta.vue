<script setup lang="ts">
/**
 * Criar e editar um modelo de prontuário (PJ-3W5DE8; guia `modelos-de-prontuario.md`, 3.3): a parte
 * do atendimento (só ao criar: para outra parte, duplique e crie de novo), o nome, as espécies, o
 * texto que entra no campo livre da parte e as perguntas (campos), até 25.
 *
 * Cada pergunta tem rótulo, tipo, obrigatório (só pesa no finalizar) e uma dica opcional. O número
 * tem unidade, casas decimais, mínimo e máximo (o valor fora é recusado) e a faixa de referência (só
 * marca abaixo, dentro ou acima); a escolha tem de 2 a 15 opções. A tela só mostra e só manda o que
 * vale para o tipo; se a API ainda recusar (400 `MODELO_INVALIDO` com `campo` `campos.2.unidade`), a
 * frase aparece na pergunta apontada.
 *
 * Editar lê o modelo inteiro e manda a `versao`: se outra pessoa salvou antes, 409 `MODELO_ALTERADO`
 * e a gaveta relê o modelo com a frase da API em cima. O aviso perto das perguntas diz o que pode ir
 * na cópia do prontuário que o responsável pede (guia 3.3).
 */
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import MultiSelect from 'primevue/multiselect'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import Textarea from 'primevue/textarea'
import ToggleSwitch from 'primevue/toggleswitch'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import { ESPECIES_DO_CATALOGO } from '@/service/parceiro/catalogos-service'
import {
  criarModelo,
  editarModelo,
  LIMITES_DO_MODELO,
  obterModelo,
  SECOES_DO_MODELO,
  TIPOS_DE_CAMPO,
  type CampoDoModeloEntrada,
  type EscopoDoModelo,
  type EspecieDoModelo,
  type ModeloDeProntuario,
  type ResumoDoModelo,
  type SecaoDoModelo,
  type TipoDoCampo,
} from '@/service/parceiro/modelos-de-prontuario-service'

import { ICONE_DA_SECAO, ICONE_DO_TIPO, useRotulosDoModelo } from './useRotulosDoModelo'

const props = defineProps<{
  escopo: EscopoDoModelo
  modelo: ResumoDoModelo | null
  /** A parte que a lista mostra: o modelo novo nasce nela. */
  secaoInicial: SecaoDoModelo
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ salvou: [modelo: ModeloDeProntuario]; mudou: [] }>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoModelo()
const chaveador = criarChaveadorDeIdempotencia()
const L = LIMITES_DO_MODELO

/* --------------------------------------------------------------------------- o formulário */

type OpcaoNaTela = { chave: number; texto: string }

type CampoNaTela = {
  /** Só para o `v-for`: o id do campo muda a cada edição do modelo. */
  chave: number
  rotulo: string
  tipo: TipoDoCampo
  obrigatorio: boolean
  ajuda: string
  unidade: string
  minimo: number | null
  maximo: number | null
  referenciaMinima: number | null
  referenciaMaxima: number | null
  casasDecimais: number
  opcoes: OpcaoNaTela[]
}

let proximaChave = 1

function opcao(texto = ''): OpcaoNaTela {
  return { chave: proximaChave++, texto }
}

function campoVazio(): CampoNaTela {
  return {
    chave: proximaChave++,
    rotulo: '',
    tipo: 'TEXTO_CURTO',
    obrigatorio: false,
    ajuda: '',
    unidade: '',
    minimo: null,
    maximo: null,
    referenciaMinima: null,
    referenciaMaxima: null,
    casasDecimais: 0,
    opcoes: [opcao(), opcao()],
  }
}

function campoDoModelo(campo: ModeloDeProntuario['campos'][number]): CampoNaTela {
  return {
    ...campoVazio(),
    rotulo: campo.rotulo,
    tipo: campo.tipo,
    obrigatorio: campo.obrigatorio,
    ajuda: campo.ajuda ?? '',
    unidade: campo.unidade ?? '',
    minimo: campo.minimo,
    maximo: campo.maximo,
    referenciaMinima: campo.referenciaMinima,
    referenciaMaxima: campo.referenciaMaxima,
    casasDecimais: campo.casasDecimais ?? 0,
    opcoes: campo.opcoes.length ? campo.opcoes.map((texto) => opcao(texto)) : [opcao(), opcao()],
  }
}

const secao = ref<SecaoDoModelo>('ANAMNESE')
const nome = ref('')
const especies = ref<EspecieDoModelo[]>([])
const texto = ref('')
const campos = ref<CampoNaTela[]>([])
const versao = ref<number | null>(null)
const inicial = ref(false)

const lendo = ref(false)
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const erroNoNome = ref('')
const erroNoTexto = ref('')
/** A pergunta que a API apontou (`MODELO_INVALIDO` com `campo` `campos.<i>.<prop>`). */
const apontado = ref<{ indice: number; prop: string; frase: string } | null>(null)
/** Depois do 409 `MODELO_ALTERADO`, a gaveta já mostra a versão relida. */
const relido = ref(false)

const emEdicao = computed(() => Boolean(props.modelo))

function preencher(modelo: ModeloDeProntuario | null) {
  secao.value = modelo?.secao ?? props.secaoInicial
  nome.value = modelo?.nome ?? ''
  especies.value = [...(modelo?.especies ?? [])]
  texto.value = modelo?.texto ?? ''
  versao.value = modelo?.versao ?? null
  inicial.value = modelo?.inicial ?? false
  campos.value = modelo ? modelo.campos.map(campoDoModelo) : []
}

/** O modelo inteiro: a lista traz só o resumo. */
async function lerModelo(id: string) {
  lendo.value = true
  try {
    preencher(await obterModelo(props.escopo, id, parceiroQuery()))
    return true
  } catch (err) {
    erro.value = lerErroDoCadastro(err, t('modelosProntuario.gaveta.erroAoLer')).mensagem
    return false
  } finally {
    lendo.value = false
  }
}

watch(aberta, (agora) => {
  if (!agora) return
  tentou.value = false
  erro.value = ''
  erroNoNome.value = ''
  erroNoTexto.value = ''
  apontado.value = null
  relido.value = false
  chaveador.concluir()
  preencher(null)
  if (props.modelo) {
    secao.value = props.modelo.secao
    void lerModelo(props.modelo.id)
  }
})

/* ------------------------------------------------------------------------------ as opções */

const opcoesDaSecao = computed(() =>
  SECOES_DO_MODELO.map((valor) => ({
    valor,
    rotulo: rotulos.secao(valor),
    icone: ICONE_DA_SECAO[valor],
  })),
)

const opcoesDeEspecie = computed(() =>
  ESPECIES_DO_CATALOGO.map((valor) => ({ valor, rotulo: rotulos.especie(valor) })),
)

const opcoesDeTipo = computed(() =>
  TIPOS_DE_CAMPO.map((valor) => ({
    valor,
    rotulo: rotulos.tipo(valor),
    icone: ICONE_DO_TIPO[valor],
  })),
)

const opcoesDeCasas = computed(() =>
  [0, 1, 2, 3].map((valor) => ({
    valor,
    rotulo: t('modelosProntuario.campo.casasValor', { n: valor }, valor),
  })),
)

const ehEscolha = (tipo: TipoDoCampo) => tipo === 'ESCOLHA_UNICA' || tipo === 'ESCOLHA_MULTIPLA'

/* --------------------------------------------------------------------------------- campos */

const cheio = computed(() => campos.value.length >= L.campos)

function adicionar() {
  if (cheio.value || ocupado.value) return
  campos.value = [...campos.value, campoVazio()]
}

function remover(indice: number) {
  campos.value = campos.value.filter((_, i) => i !== indice)
  if (apontado.value?.indice === indice) apontado.value = null
}

function moverCampo(indice: number, passo: -1 | 1) {
  const lista = [...campos.value]
  const alvo = indice + passo
  if (alvo < 0 || alvo >= lista.length) return
  ;[lista[indice], lista[alvo]] = [lista[alvo]!, lista[indice]!]
  campos.value = lista
}

function adicionarOpcao(campo: CampoNaTela) {
  if (campo.opcoes.length >= L.opcoesMax) return
  campo.opcoes = [...campo.opcoes, opcao()]
}

function removerOpcao(campo: CampoNaTela, chave: number) {
  campo.opcoes = campo.opcoes.filter((item) => item.chave !== chave)
}

/* ----------------------------------------------------------------------------- validação */

const letras = (valor: string) => [...valor.trim()].length

/** Sem diferenciar acento e maiúscula, como a API compara (guia 3.3). */
const comparavel = (valor: string) =>
  valor.normalize('NFD').replace(/\p{M}/gu, '').trim().toLocaleLowerCase()

const nomeValido = computed(() => letras(nome.value) >= 1 && letras(nome.value) <= L.nome)
const textoValido = computed(() => [...texto.value].length <= L.texto)

/** O que falta em cada pergunta, na ordem: a frase do primeiro problema, ou vazio. */
function problemaDoCampo(campo: CampoNaTela): string {
  if (letras(campo.rotulo) < 1) return t('modelosProntuario.campo.falta.rotulo')
  if (campo.tipo === 'NUMERO') {
    const { minimo, maximo, referenciaMinima: refMin, referenciaMaxima: refMax } = campo
    if (minimo !== null && maximo !== null && minimo > maximo) {
      return t('modelosProntuario.campo.falta.limitesInvertidos')
    }
    if (refMin !== null && refMax !== null && refMin > refMax) {
      return t('modelosProntuario.campo.falta.referenciaInvertida')
    }
    const foraDosLimites = (valor: number | null) =>
      valor !== null && ((minimo !== null && valor < minimo) || (maximo !== null && valor > maximo))
    if (foraDosLimites(refMin) || foraDosLimites(refMax)) {
      return t('modelosProntuario.campo.falta.referenciaFora')
    }
  }
  if (ehEscolha(campo.tipo)) {
    const preenchidas = campo.opcoes.map((item) => item.texto.trim())
    if (preenchidas.some((item) => !item)) return t('modelosProntuario.campo.falta.opcaoVazia')
    if (preenchidas.length < L.opcoesMin) {
      return t('modelosProntuario.campo.falta.opcoes', { min: L.opcoesMin })
    }
    const vistas = new Set(preenchidas.map(comparavel))
    if (vistas.size !== preenchidas.length) return t('modelosProntuario.campo.falta.opcaoRepetida')
  }

  return ''
}

const problemas = computed(() => campos.value.map(problemaDoCampo))
const formularioValido = computed(
  () =>
    nomeValido.value &&
    textoValido.value &&
    campos.value.length <= L.campos &&
    problemas.value.every((problema) => !problema),
)

/* ---------------------------------------------------------------------------------- salvar */

/** A pergunta do corpo: só o que vale para o tipo (número com unidade e faixas; escolha com opções). */
function campoDoCorpo(campo: CampoNaTela): CampoDoModeloEntrada {
  const base: CampoDoModeloEntrada = {
    rotulo: campo.rotulo.trim(),
    tipo: campo.tipo,
    obrigatorio: campo.obrigatorio,
    ajuda: campo.ajuda.trim() || null,
  }
  if (campo.tipo === 'NUMERO') {
    return {
      ...base,
      unidade: campo.unidade.trim() || null,
      minimo: campo.minimo,
      maximo: campo.maximo,
      referenciaMinima: campo.referenciaMinima,
      referenciaMaxima: campo.referenciaMaxima,
      casasDecimais: campo.casasDecimais,
    }
  }
  if (ehEscolha(campo.tipo)) {
    return { ...base, opcoes: campo.opcoes.map((item) => item.texto.trim()) }
  }

  return base
}

function corpo() {
  return {
    nome: nome.value.trim(),
    texto: texto.value.trim() || null,
    especies: [...especies.value],
    campos: campos.value.map(campoDoCorpo),
  }
}

/** `campos.3.unidade` aponta a quarta pergunta, no campo da unidade. */
function lerApontado(campo: string | undefined, frase: string) {
  const achado = campo ? /^campos\.(\d+)(?:\.(\w+))?/.exec(campo) : null
  return achado ? { indice: Number(achado[1]), prop: achado[2] ?? '', frase } : null
}

const CODIGOS_DO_NOME = new Set(['MODELO_NOME_EM_USO', 'NOME_SEM_LETRA', 'NOME_LONGO_DEMAIS'])

async function salvar() {
  tentou.value = true
  erro.value = ''
  erroNoNome.value = ''
  erroNoTexto.value = ''
  apontado.value = null
  relido.value = false
  if (!formularioValido.value || lendo.value) return

  salvando.value = true
  const pedido = corpo()

  try {
    const salvo = props.modelo
      ? await editarModelo(
          props.escopo,
          props.modelo.id,
          { versao: versao.value ?? props.modelo.versao, ...pedido },
          parceiroQuery(),
        )
      : await criarModelo(
          props.escopo,
          { secao: secao.value, ...pedido },
          chaveador.para({ secao: secao.value, ...pedido }),
          parceiroQuery(),
        )
    chaveador.concluir()
    aberta.value = false
    emit('salvou', salvo)
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cadastro.erros.salvar'))
    if (CODIGOS_DO_NOME.has(lido.codigo) || lido.campo === 'nome') {
      erroNoNome.value = lido.mensagem
      return
    }
    if (lido.campo === 'texto') {
      erroNoTexto.value = lido.mensagem
      return
    }
    apontado.value = lerApontado(lido.campo, lido.mensagem)
    if (apontado.value) return
    erro.value = lido.mensagem
    if (lido.codigo === 'MODELO_ALTERADO' && props.modelo) {
      emit('mudou')
      relido.value = await lerModelo(props.modelo.id)
    }
  } finally {
    salvando.value = false
  }
}

const titulo = computed(() =>
  emEdicao.value ? t('modelosProntuario.gaveta.editar') : t('modelosProntuario.gaveta.novo'),
)
const ocupado = computed(() => salvando.value || lendo.value)

/** O aviso da cópia do responsável: a anamnese leva só número, sim/não, escolha e data. */
const avisoDaCopia = computed(() =>
  secao.value === 'ANAMNESE'
    ? t('modelosProntuario.gaveta.copiaAnamnese')
    : t('modelosProntuario.gaveta.copiaOutras'),
)

function apontadoEm(indice: number, prop: string) {
  return apontado.value?.indice === indice && apontado.value.prop === prop
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="titulo"
    icone="ph ph-note-pencil"
    largura="42rem"
  >
    <form id="modelo-de-prontuario" class="eg mg" novalidate @submit.prevent="salvar">
      <p v-if="erro" class="eg__erro mg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>
          {{ erro }}
          <small v-if="relido" class="mg__relido">{{ t('modelosProntuario.gaveta.relido') }}</small>
        </span>
      </p>

      <!-- O modelo: a parte, o nome, as espécies e o texto pronto. -->
      <section class="eg__grupo" aria-labelledby="mg-modelo">
        <h3 id="mg-modelo" class="eg__grupo-titulo">{{ t('modelosProntuario.gaveta.oModelo') }}</h3>

        <div class="eg__secao">
          <span id="mg-parte" class="eg__rotulo">{{ t('modelosProntuario.gaveta.parte') }}</span>
          <SelectButton
            v-if="!emEdicao"
            v-model="secao"
            :options="opcoesDaSecao"
            option-label="rotulo"
            option-value="valor"
            :allow-empty="false"
            aria-labelledby="mg-parte"
            :disabled="ocupado"
            class="mg__partes"
          >
            <template #option="{ option }">
              <i :class="option.icone" aria-hidden="true" />
              <span>{{ option.rotulo }}</span>
            </template>
          </SelectButton>
          <span v-else class="mg__parte-fixa" data-parte-fixa>
            <i :class="ICONE_DA_SECAO[secao]" aria-hidden="true" />
            {{ rotulos.secao(secao) }}
          </span>
          <small class="eg__dica">{{ t('modelosProntuario.gaveta.parteDica') }}</small>
        </div>

        <div class="eg__secao">
          <label class="eg__rotulo" for="mg-nome">{{ t('modelosProntuario.gaveta.nome') }}</label>
          <InputText
            id="mg-nome"
            v-model="nome"
            :maxlength="L.nome"
            :placeholder="t('modelosProntuario.gaveta.nomeExemplo')"
            :invalid="(tentou && !nomeValido) || Boolean(erroNoNome)"
            :disabled="ocupado"
          />
          <small v-if="erroNoNome" class="eg__invalido" role="alert">{{ erroNoNome }}</small>
          <small v-else-if="tentou && !nomeValido" class="eg__invalido">
            {{ t('modelosProntuario.gaveta.nomeObrigatorio', { max: L.nome }) }}
          </small>
          <small v-else-if="inicial" class="eg__dica">
            {{ t('modelosProntuario.gaveta.inicialDica') }}
          </small>
        </div>

        <div class="eg__secao">
          <label class="eg__rotulo" for="mg-especies">
            {{ t('modelosProntuario.gaveta.especies') }}
          </label>
          <MultiSelect
            v-model="especies"
            input-id="mg-especies"
            :options="opcoesDeEspecie"
            option-label="rotulo"
            option-value="valor"
            display="chip"
            :placeholder="t('kits.todasAsEspecies')"
            :show-toggle-all="false"
            :disabled="ocupado"
            class="mg__largo"
          />
          <small class="eg__dica">{{ t('modelosProntuario.gaveta.especiesDica') }}</small>
        </div>

        <div class="eg__secao">
          <label class="eg__rotulo" for="mg-texto">
            {{ t('modelosProntuario.gaveta.texto') }}
            <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
          </label>
          <Textarea
            id="mg-texto"
            v-model="texto"
            rows="4"
            auto-resize
            :maxlength="L.texto"
            :placeholder="t(`modelosProntuario.gaveta.textoExemplo.${secao}`)"
            :invalid="Boolean(erroNoTexto)"
            :disabled="ocupado"
          />
          <small v-if="erroNoTexto" class="eg__invalido" role="alert">{{ erroNoTexto }}</small>
          <small v-else class="eg__dica mg__conta">
            <span>{{ t(`modelosProntuario.gaveta.textoDica.${secao}`) }}</span>
            <span class="ui-num">{{ [...texto].length }}/{{ L.texto }}</span>
          </small>
        </div>
      </section>

      <!-- As perguntas: o bloco que aparece no atendimento, na ordem daqui. -->
      <section class="eg__grupo" aria-labelledby="mg-campos">
        <div class="mg__campos-cabeca">
          <h3 id="mg-campos" class="eg__grupo-titulo">
            {{ t('modelosProntuario.gaveta.perguntas') }}
          </h3>
          <span class="ui-selo mg__total" aria-live="polite">
            <i class="ph ph-list-numbers" aria-hidden="true" />
            {{ t('modelosProntuario.gaveta.contagem', { n: campos.length, max: L.campos }) }}
          </span>
        </div>
        <p class="mg__copia" data-aviso-copia>
          <i class="ph ph-file-text" aria-hidden="true" />
          <span>{{ avisoDaCopia }}</span>
        </p>

        <div v-if="lendo" class="mg__lendo" aria-busy="true">
          <Skeleton v-for="n in 3" :key="n" height="2.5rem" />
        </div>

        <p v-else-if="!campos.length" class="mg__sem-campos">
          {{ t('modelosProntuario.gaveta.semPerguntas') }}
        </p>

        <ol v-else class="mg__lista">
          <li
            v-for="(campo, indice) in campos"
            :key="campo.chave"
            class="mg__campo"
            :class="{ 'mg__campo--apontado': apontado?.indice === indice }"
            :data-campo="campo.tipo"
          >
            <div class="mg__campo-cabeca">
              <span class="mg__numero ui-num" aria-hidden="true">{{ indice + 1 }}</span>
              <span class="mg__tipo">
                <i :class="ICONE_DO_TIPO[campo.tipo]" aria-hidden="true" />
                {{ campo.rotulo.trim() || rotulos.tipo(campo.tipo) }}
              </span>
              <span class="mg__campo-acoes">
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-arrow-up"
                  :aria-label="t('modelosProntuario.campo.subir', { numero: indice + 1 })"
                  :disabled="indice === 0 || ocupado"
                  @click="moverCampo(indice, -1)"
                />
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-arrow-down"
                  :aria-label="t('modelosProntuario.campo.descer', { numero: indice + 1 })"
                  :disabled="indice === campos.length - 1 || ocupado"
                  @click="moverCampo(indice, 1)"
                />
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-trash"
                  :aria-label="t('modelosProntuario.campo.tirar', { numero: indice + 1 })"
                  :disabled="ocupado"
                  @click="remover(indice)"
                />
              </span>
            </div>

            <div class="mg__duas">
              <div class="eg__secao">
                <label class="eg__rotulo" :for="`mg-rotulo-${campo.chave}`">
                  {{ t('modelosProntuario.campo.rotulo') }}
                </label>
                <InputText
                  :id="`mg-rotulo-${campo.chave}`"
                  v-model="campo.rotulo"
                  :maxlength="L.rotulo"
                  :placeholder="t('modelosProntuario.campo.rotuloExemplo')"
                  :invalid="(tentou && letras(campo.rotulo) < 1) || apontadoEm(indice, 'rotulo')"
                  :disabled="ocupado"
                />
              </div>
              <div class="eg__secao">
                <label class="eg__rotulo" :for="`mg-tipo-${campo.chave}`">
                  {{ t('modelosProntuario.campo.tipo') }}
                </label>
                <Select
                  v-model="campo.tipo"
                  :input-id="`mg-tipo-${campo.chave}`"
                  :options="opcoesDeTipo"
                  option-label="rotulo"
                  option-value="valor"
                  :invalid="apontadoEm(indice, 'tipo')"
                  :disabled="ocupado"
                  fluid
                >
                  <template #option="{ option }">
                    <span class="mg__opcao-tipo">
                      <i :class="option.icone" aria-hidden="true" />
                      {{ option.rotulo }}
                    </span>
                  </template>
                </Select>
              </div>
            </div>

            <!-- O número: unidade, casas, os limites que recusam e a faixa que só marca. -->
            <template v-if="campo.tipo === 'NUMERO'">
              <div class="mg__duas">
                <div class="eg__secao">
                  <label class="eg__rotulo" :for="`mg-unidade-${campo.chave}`">
                    {{ t('modelosProntuario.campo.unidade') }}
                    <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
                  </label>
                  <InputText
                    :id="`mg-unidade-${campo.chave}`"
                    v-model="campo.unidade"
                    :maxlength="L.unidade"
                    :placeholder="t('modelosProntuario.campo.unidadeExemplo')"
                    :invalid="apontadoEm(indice, 'unidade')"
                    :disabled="ocupado"
                  />
                </div>
                <div class="eg__secao">
                  <label class="eg__rotulo" :for="`mg-casas-${campo.chave}`">
                    {{ t('modelosProntuario.campo.casas') }}
                  </label>
                  <Select
                    v-model="campo.casasDecimais"
                    :input-id="`mg-casas-${campo.chave}`"
                    :options="opcoesDeCasas"
                    option-label="rotulo"
                    option-value="valor"
                    :invalid="apontadoEm(indice, 'casasDecimais')"
                    :disabled="ocupado"
                    fluid
                  />
                </div>
              </div>
              <div class="mg__duas">
                <div class="eg__secao">
                  <span class="eg__rotulo">
                    {{ t('modelosProntuario.campo.limites') }}
                    <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
                  </span>
                  <div class="mg__faixa">
                    <InputNumber
                      v-model="campo.minimo"
                      :input-id="`mg-minimo-${campo.chave}`"
                      :aria-label="t('modelosProntuario.campo.minimo')"
                      :placeholder="t('modelosProntuario.campo.minimo')"
                      :max-fraction-digits="campo.casasDecimais"
                      :invalid="apontadoEm(indice, 'minimo') || apontadoEm(indice, 'maximo')"
                      :disabled="ocupado"
                      fluid
                    />
                    <span class="mg__ate" aria-hidden="true">{{
                      t('modelosProntuario.campo.a')
                    }}</span>
                    <InputNumber
                      v-model="campo.maximo"
                      :input-id="`mg-maximo-${campo.chave}`"
                      :aria-label="t('modelosProntuario.campo.maximo')"
                      :placeholder="t('modelosProntuario.campo.maximo')"
                      :max-fraction-digits="campo.casasDecimais"
                      :invalid="apontadoEm(indice, 'maximo')"
                      :disabled="ocupado"
                      fluid
                    />
                  </div>
                  <small class="eg__dica">{{ t('modelosProntuario.campo.limitesDica') }}</small>
                </div>
                <div class="eg__secao">
                  <span class="eg__rotulo">
                    {{ t('modelosProntuario.campo.referencia') }}
                    <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
                  </span>
                  <div class="mg__faixa">
                    <InputNumber
                      v-model="campo.referenciaMinima"
                      :input-id="`mg-ref-min-${campo.chave}`"
                      :aria-label="t('modelosProntuario.campo.referenciaMinima')"
                      :placeholder="t('modelosProntuario.campo.de')"
                      :max-fraction-digits="campo.casasDecimais"
                      :invalid="apontadoEm(indice, 'referenciaMinima')"
                      :disabled="ocupado"
                      fluid
                    />
                    <span class="mg__ate" aria-hidden="true">{{
                      t('modelosProntuario.campo.a')
                    }}</span>
                    <InputNumber
                      v-model="campo.referenciaMaxima"
                      :input-id="`mg-ref-max-${campo.chave}`"
                      :aria-label="t('modelosProntuario.campo.referenciaMaxima')"
                      :placeholder="t('modelosProntuario.campo.ate')"
                      :max-fraction-digits="campo.casasDecimais"
                      :invalid="apontadoEm(indice, 'referenciaMaxima')"
                      :disabled="ocupado"
                      fluid
                    />
                  </div>
                  <small class="eg__dica">{{ t('modelosProntuario.campo.referenciaDica') }}</small>
                </div>
              </div>
            </template>

            <!-- A escolha: de 2 a 15 opções, sem repetir. -->
            <div v-else-if="ehEscolha(campo.tipo)" class="eg__secao">
              <span class="eg__rotulo">{{ t('modelosProntuario.campo.opcoes') }}</span>
              <ul class="mg__opcoes">
                <li v-for="(item, n) in campo.opcoes" :key="item.chave" class="mg__opcao">
                  <InputText
                    v-model="item.texto"
                    :maxlength="L.opcao"
                    :aria-label="t('modelosProntuario.campo.opcaoN', { n: n + 1 })"
                    :placeholder="t('modelosProntuario.campo.opcaoN', { n: n + 1 })"
                    :invalid="(tentou && !item.texto.trim()) || apontadoEm(indice, 'opcoes')"
                    :disabled="ocupado"
                    fluid
                  />
                  <Button
                    type="button"
                    size="small"
                    severity="secondary"
                    text
                    icon="ph ph-x"
                    :aria-label="t('modelosProntuario.campo.tirarOpcao', { n: n + 1 })"
                    :disabled="campo.opcoes.length <= L.opcoesMin || ocupado"
                    @click="removerOpcao(campo, item.chave)"
                  />
                </li>
              </ul>
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-plus"
                class="mg__mais-opcao"
                :label="t('modelosProntuario.campo.adicionarOpcao')"
                :disabled="campo.opcoes.length >= L.opcoesMax || ocupado"
                @click="adicionarOpcao(campo)"
              />
            </div>

            <div class="eg__secao">
              <label class="eg__rotulo" :for="`mg-ajuda-${campo.chave}`">
                {{ t('modelosProntuario.campo.ajuda') }}
                <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
              </label>
              <InputText
                :id="`mg-ajuda-${campo.chave}`"
                v-model="campo.ajuda"
                :maxlength="L.ajuda"
                :placeholder="t('modelosProntuario.campo.ajudaExemplo')"
                :invalid="apontadoEm(indice, 'ajuda')"
                :disabled="ocupado"
              />
            </div>

            <label class="mg__obrigatorio" :for="`mg-obrigatorio-${campo.chave}`">
              <ToggleSwitch
                v-model="campo.obrigatorio"
                :input-id="`mg-obrigatorio-${campo.chave}`"
                :disabled="ocupado"
              />
              <span>
                <strong>{{ t('modelosProntuario.campo.obrigatorio') }}</strong>
                <small>{{ t('modelosProntuario.campo.obrigatorioDica') }}</small>
              </span>
            </label>

            <small
              v-if="apontado?.indice === indice"
              class="eg__invalido"
              role="alert"
              data-apontado
            >
              {{ apontado.frase }}
            </small>
            <small v-else-if="tentou && problemas[indice]" class="eg__invalido" role="alert">
              {{ problemas[indice] }}
            </small>
          </li>
        </ol>

        <div class="mg__adicionar">
          <Button
            type="button"
            severity="secondary"
            outlined
            size="small"
            icon="ph ph-plus"
            :label="t('modelosProntuario.gaveta.adicionarPergunta')"
            :disabled="cheio || ocupado"
            @click="adicionar"
          />
          <small v-if="cheio" class="eg__dica">
            {{ t('modelosProntuario.gaveta.perguntasNoMaximo', { max: L.campos }) }}
          </small>
        </div>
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
        form="modelo-de-prontuario"
        icon="ph ph-check"
        :label="emEdicao ? t('cadastro.salvar') : t('modelosProntuario.gaveta.criar')"
        :loading="salvando"
        :disabled="lendo"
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

.mg__relido {
  display: block;
  margin-top: 2px;
  font-size: 13px;
}

.mg__largo {
  width: 100%;
}

.mg__partes :deep(.p-togglebutton-content) {
  gap: 8px;
}

.mg__parte-fixa {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--tinta);
  font-size: 14.5px;
  font-weight: 600;
}

.mg__conta {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}

.mg__campos-cabeca {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
}

.mg__total {
  gap: 6px;
}

/* O aviso da cópia: informação, não alerta; o ícone diz que é sobre o documento. */
.mg__copia {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.5;
}

.mg__copia > i {
  flex: 0 0 auto;
  margin-top: 2px;
  font-size: 15px;
}

.mg__lendo {
  display: grid;
  gap: 10px;
}

.mg__sem-campos {
  margin: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.mg__lista {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Uma pergunta por vez, separada da vizinha por um fio: a caixa é da gaveta, não da pergunta. */
.mg__campo {
  display: grid;
  gap: 12px;
  padding: 16px 0;
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.mg__campo:first-child {
  padding-top: 4px;
  border-top: 0;
}

.mg__campo--apontado .mg__numero {
  background: var(--risco-fundo);
  color: var(--risco-tinta);
}

.mg__campo-cabeca {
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

.mg__tipo {
  display: inline-flex;
  flex: 1 1 auto;
  align-items: center;
  gap: 8px;
  min-width: 0;
  overflow: hidden;
  color: var(--tinta);
  font-size: 14.5px;
  font-weight: 650;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mg__campo-acoes {
  display: inline-flex;
  flex: 0 0 auto;
  gap: 6px;
}

.mg__duas {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  align-items: start;
  gap: 10px;
}

.mg__opcao-tipo {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.mg__faixa {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 6px;
}

.mg__ate {
  color: var(--tinta-2);
  font-size: 13px;
}

.mg__opcoes {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.mg__opcao {
  display: flex;
  align-items: center;
  gap: 4px;
}

.mg__mais-opcao {
  justify-self: start;
}

.mg__obrigatorio {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  cursor: pointer;
}

.mg__obrigatorio span {
  display: grid;
  gap: 2px;
  color: var(--tinta);
  font-size: 14px;
}

.mg__obrigatorio small {
  color: var(--tinta-2);
  font-size: 12.5px;
}

.mg__adicionar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}
</style>
