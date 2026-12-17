<script setup lang="ts">
/**
 * Criar e editar um kit de prescrição (PJ-4F5HPF; guia `protocolos-terapeuticos.md`, 3.3): o nome, as
 * espécies, a indicação (só para a equipe) e os itens, de 1 a 15 (até 10 remédios).
 *
 * O remédio **não tem campo de dose**: o kit guarda a via, de quantas em quantas horas, por quantos
 * dias (ou uso contínuo, com a reavaliação) e o ponto da faixa do bulário (início, meio ou fim). A
 * dose sai no atendimento, da faixa da espécie do paciente e do peso dele. As instruções do remédio
 * vão ao responsável na receita; a orientação, nas orientações do atendimento.
 *
 * Editar lê o kit inteiro (a lista traz só o resumo) e manda a `versao`: se outra pessoa (ou outra
 * aba) salvou antes, 409 `PROTOCOLO_ALTERADO`, e a gaveta relê o kit com a frase da API em cima. O
 * item que saiu do catálogo (`disponivel: false`) aparece marcado: no atendimento, ele sai como
 * indisponível.
 */
import AutoComplete from 'primevue/autocomplete'
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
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
import {
  buscarMedicamentos,
  ESPECIES_DO_CATALOGO,
  lerPacote,
  type Exame,
  type Medicamento,
} from '@/service/parceiro/catalogos-service'
import {
  criarKit,
  editarKit,
  LIMITES_DO_KIT,
  obterKit,
  PONTOS_DA_FAIXA,
  type EscopoDoKit,
  type EspecieDoKit,
  type ItemDoKitEntrada,
  type Kit,
  type PontoDaFaixa,
  type ResumoDoKit,
  type TipoDoItemDoKit,
  type ViaDoKit,
} from '@/service/parceiro/protocolos-service'

import { FREQUENCIAS_DO_KIT, ICONE_DO_TIPO, useRotulosDoKit } from './useRotulosDoKit'

const props = defineProps<{ escopo: EscopoDoKit; kit: ResumoDoKit | null }>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ salvou: [kit: Kit]; mudou: [] }>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoKit()
const chaveador = criarChaveadorDeIdempotencia()
const L = LIMITES_DO_KIT

const VIAS: readonly ViaDoKit[] = [
  'ORAL',
  'SUBCUTANEA',
  'INTRAMUSCULAR',
  'INTRAVENOSA',
  'TOPICA',
  'OTOLOGICA',
  'OFTALMICA',
  'INTRANASAL',
]

/* --------------------------------------------------------------------------- o formulário */

/** O remédio escolhido: do catálogo (com as vias dele) ou o que o kit já tinha. */
type RemedioDoItem = {
  id: string
  nome: string
  detalhe: string | null
  /** As vias do catálogo; `null` no remédio que veio do kit (a API confere a via). */
  vias: readonly ViaDoKit[] | null
  disponivel: boolean
}

type ItemNaTela = {
  /** Só para o `v-for`: o id do item muda a cada edição do kit. */
  chave: number
  tipo: TipoDoItemDoKit
  remedio: RemedioDoItem | null
  /** O que o `AutoComplete` tem: o texto digitado ou o remédio da lista. */
  busca: Medicamento | string | null
  via: ViaDoKit | null
  frequenciaHoras: number | null
  duracaoDias: number | null
  continuo: boolean
  reavaliarEmDias: number | null
  pontoDaFaixa: PontoDaFaixa
  instrucoes: string
  critico: boolean
  exameId: string | null
  /** O exame do kit que o catálogo não lista mais: fica na escolha, marcado. */
  exameDoKit: { id: string; nome: string; disponivel: boolean } | null
  orientacao: string
}

let proximaChave = 1

function itemVazio(tipo: TipoDoItemDoKit): ItemNaTela {
  return {
    chave: proximaChave++,
    tipo,
    remedio: null,
    busca: null,
    via: null,
    frequenciaHoras: 12,
    duracaoDias: 7,
    continuo: false,
    reavaliarEmDias: null,
    pontoDaFaixa: 'INICIO',
    instrucoes: '',
    critico: false,
    exameId: null,
    exameDoKit: null,
    orientacao: '',
  }
}

function itemDoKit(item: Kit['itens'][number]): ItemNaTela {
  const base = itemVazio(item.tipo)
  if (item.tipo === 'MEDICAMENTO' && item.medicamento) {
    base.remedio = {
      id: item.medicamento.id,
      nome: item.medicamento.nome ?? t('kits.item.semNome'),
      detalhe: item.medicamento.apresentacao,
      vias: null,
      disponivel: item.medicamento.disponivel,
    }
  }
  base.via = item.via
  base.frequenciaHoras = item.frequenciaHoras ?? 12
  base.continuo = item.tipo === 'MEDICAMENTO' && item.duracaoDias === null
  base.duracaoDias = item.duracaoDias ?? (base.continuo ? null : 7)
  base.reavaliarEmDias = item.reavaliarEmDias
  base.pontoDaFaixa = item.pontoDaFaixa ?? 'INICIO'
  base.instrucoes = item.instrucoes ?? ''
  base.critico = item.critico
  if (item.exame) {
    base.exameId = item.exame.id
    base.exameDoKit = {
      id: item.exame.id,
      nome: item.exame.nome ?? t('kits.item.semNome'),
      disponivel: item.exame.disponivel,
    }
  }
  base.orientacao = item.orientacao ?? ''

  return base
}

const nome = ref('')
const especies = ref<EspecieDoKit[]>([])
const indicacao = ref('')
const itens = ref<ItemNaTela[]>([])
const versao = ref<number | null>(null)

const lendo = ref(false)
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const erroNoNome = ref('')
/** O item que a API apontou (`PROTOCOLO_INVALIDO` com `campo` `itens.<i>.<campo>`). */
const itemApontado = ref<number | null>(null)
/** Depois do 409 `PROTOCOLO_ALTERADO`, a gaveta já mostra a versão relida. */
const relido = ref(false)

const emEdicao = computed(() => Boolean(props.kit))

function preencher(kit: Kit | null) {
  nome.value = kit?.nome ?? ''
  especies.value = [...(kit?.especies ?? [])]
  indicacao.value = kit?.indicacao ?? ''
  versao.value = kit?.versao ?? null
  itens.value = kit ? kit.itens.map(itemDoKit) : [itemVazio('MEDICAMENTO')]
}

/** O kit inteiro: a lista traz só o resumo. */
async function lerKit(id: string) {
  lendo.value = true
  try {
    preencher(await obterKit(props.escopo, id, parceiroQuery()))
    return true
  } catch (err) {
    erro.value = lerErroDoCadastro(err, t('kits.gaveta.erroAoLer')).mensagem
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
  itemApontado.value = null
  relido.value = false
  chaveador.concluir()
  if (props.kit) {
    preencher(null)
    itens.value = []
    void lerKit(props.kit.id)
  } else {
    preencher(null)
  }
  void carregarExames()
})

/* ------------------------------------------------------------------------------ as opções */

const opcoesDeEspecie = computed(() =>
  ESPECIES_DO_CATALOGO.map((valor) => ({ valor, rotulo: rotulos.especie(valor) })),
)

const opcoesDoPonto = computed(() =>
  PONTOS_DA_FAIXA.map((valor) => ({ valor, rotulo: rotulos.ponto(valor) })),
)

function opcoesDeVia(item: ItemNaTela) {
  const vias = item.remedio?.vias?.length ? item.remedio.vias : VIAS
  return vias.map((valor) => ({ valor, rotulo: rotulos.via(valor) }))
}

/** As da receita; a que o kit já tinha (de 1 a 720 horas) entra na lista. */
function opcoesDeFrequencia(item: ItemNaTela) {
  const horas = new Set<number>(FREQUENCIAS_DO_KIT)
  if (item.frequenciaHoras) horas.add(item.frequenciaHoras)

  return [...horas]
    .sort((a, b) => a - b)
    .map((valor) => ({ valor, rotulo: rotulos.frequencia(valor) }))
}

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
    erroDosExames.value = lerErroDoCadastro(err, t('kits.item.examesErro')).mensagem
  }
}

/** O exame que o kit tem e o catálogo não lista mais continua na escolha, marcado. */
function opcoesDeExame(item: ItemNaTela) {
  const ativos = exames.value.map((exame) => ({
    valor: exame.id,
    rotulo: exame.nome,
    saiu: false,
  }))
  const doKit = item.exameDoKit
  if (doKit && !exames.value.some((exame) => exame.id === doKit.id)) {
    ativos.push({ valor: doKit.id, rotulo: doKit.nome, saiu: true })
  }

  return ativos
}

function exameSaiu(item: ItemNaTela) {
  if (!item.exameId || item.exameDoKit?.id !== item.exameId) return false
  return (
    !item.exameDoKit.disponivel || (examesLidos && !exames.value.some((e) => e.id === item.exameId))
  )
}

/* ------------------------------------------------------------------------------ o remédio */

const sugestoes = ref<Medicamento[]>([])

async function buscar(evento: { query: string }) {
  if (evento.query.trim().length < 2) {
    sugestoes.value = []
    return
  }
  try {
    sugestoes.value = await buscarMedicamentos({ q: evento.query, limite: 8 }, parceiroQuery())
  } catch {
    sugestoes.value = []
  }
}

function escolherRemedio(item: ItemNaTela, medicamento: Medicamento) {
  item.remedio = {
    id: medicamento.id,
    nome: medicamento.nome,
    detalhe: [medicamento.principioAtivo, medicamento.apresentacao].filter(Boolean).join(' · '),
    vias: medicamento.viasPermitidas,
    disponivel: true,
  }
  item.busca = null
  if (medicamento.viasPermitidas.length === 1) item.via = medicamento.viasPermitidas[0]!
  else if (item.via && !medicamento.viasPermitidas.includes(item.via)) item.via = null
}

function trocarRemedio(item: ItemNaTela) {
  item.remedio = null
  item.busca = null
}

function alternarContinuo(item: ItemNaTela, liga: boolean) {
  item.continuo = liga
  if (liga) item.duracaoDias = null
  else {
    item.duracaoDias ??= 7
    item.reavaliarEmDias = null
  }
}

/* ---------------------------------------------------------------------------------- itens */

const totalDeRemedios = computed(
  () => itens.value.filter((item) => item.tipo === 'MEDICAMENTO').length,
)
const cheio = computed(() => itens.value.length >= L.itens)

function podeAdicionar(tipo: TipoDoItemDoKit) {
  if (cheio.value || salvando.value || lendo.value) return false
  return tipo !== 'MEDICAMENTO' || totalDeRemedios.value < L.medicamentos
}

function adicionar(tipo: TipoDoItemDoKit) {
  if (!podeAdicionar(tipo)) return
  itens.value = [...itens.value, itemVazio(tipo)]
}

function remover(indice: number) {
  itens.value = itens.value.filter((_, i) => i !== indice)
  if (itemApontado.value === indice) itemApontado.value = null
}

function moverItem(indice: number, passo: -1 | 1) {
  const lista = [...itens.value]
  const alvo = indice + passo
  if (alvo < 0 || alvo >= lista.length) return
  ;[lista[indice], lista[alvo]] = [lista[alvo]!, lista[indice]!]
  itens.value = lista
}

/* ----------------------------------------------------------------------------- validação */

const nomeValido = computed(() => {
  const tamanho = [...nome.value.trim()].length
  return tamanho >= 1 && tamanho <= L.nome
})

function inteiroEntre(valor: number | null, min: number, max: number) {
  return valor !== null && Number.isInteger(valor) && valor >= min && valor <= max
}

/** O que falta em cada item, na ordem: a frase do primeiro problema, ou vazio. */
function problemaDoItem(item: ItemNaTela, indice: number): string {
  if (item.tipo === 'MEDICAMENTO') {
    if (!item.remedio) return t('kits.item.falta.remedio')
    const repetido = itens.value.findIndex(
      (outro) => outro.tipo === 'MEDICAMENTO' && outro.remedio?.id === item.remedio?.id,
    )
    if (repetido !== indice) return t('kits.item.falta.remedioRepetido')
    if (!item.via) return t('kits.item.falta.via')
    if (!inteiroEntre(item.frequenciaHoras, L.frequenciaMin, L.frequenciaMax)) {
      return t('kits.item.falta.frequencia')
    }
    if (!item.continuo && !inteiroEntre(item.duracaoDias, L.duracaoMin, L.duracaoMax)) {
      return t('kits.item.falta.duracao', { max: L.duracaoMax })
    }
    if (
      item.continuo &&
      item.reavaliarEmDias !== null &&
      !inteiroEntre(item.reavaliarEmDias, L.reavaliarMin, L.reavaliarMax)
    ) {
      return t('kits.item.falta.reavaliar', { min: L.reavaliarMin, max: L.reavaliarMax })
    }
    return ''
  }
  if (item.tipo === 'EXAME') {
    if (!item.exameId) return t('kits.item.falta.exame')
    const repetido = itens.value.findIndex(
      (outro) => outro.tipo === 'EXAME' && outro.exameId === item.exameId,
    )
    return repetido !== indice ? t('kits.item.falta.exameRepetido') : ''
  }

  return item.orientacao.trim() ? '' : t('kits.item.falta.orientacao')
}

const problemas = computed(() => itens.value.map(problemaDoItem))
const formularioValido = computed(
  () =>
    nomeValido.value &&
    itens.value.length >= 1 &&
    itens.value.length <= L.itens &&
    totalDeRemedios.value <= L.medicamentos &&
    problemas.value.every((problema) => !problema) &&
    [...indicacao.value].length <= L.indicacao,
)

/* ---------------------------------------------------------------------------------- salvar */

/** O item do corpo: nunca dose (o campo nem existe no kit). */
function itemDoCorpo(item: ItemNaTela): ItemDoKitEntrada {
  if (item.tipo === 'EXAME') return { tipo: 'EXAME', exameId: item.exameId! }
  if (item.tipo === 'ORIENTACAO') return { tipo: 'ORIENTACAO', orientacao: item.orientacao.trim() }

  return {
    tipo: 'MEDICAMENTO',
    medicamentoId: item.remedio!.id,
    via: item.via!,
    frequenciaHoras: item.frequenciaHoras!,
    duracaoDias: item.continuo ? null : item.duracaoDias,
    ...(item.continuo && item.reavaliarEmDias !== null
      ? { reavaliarEmDias: item.reavaliarEmDias }
      : {}),
    pontoDaFaixa: item.pontoDaFaixa,
    instrucoes: item.instrucoes.trim() || null,
    critico: item.critico,
  }
}

function corpo() {
  return {
    nome: nome.value.trim(),
    indicacao: indicacao.value.trim() || null,
    especies: [...especies.value],
    itens: itens.value.map(itemDoCorpo),
  }
}

/** `itens.3.via` aponta o quarto item. */
function indiceDoCampo(campo: unknown) {
  if (typeof campo !== 'string') return null
  const achado = /^itens\.(\d+)/.exec(campo)
  return achado ? Number(achado[1]) : null
}

async function salvar() {
  tentou.value = true
  erro.value = ''
  erroNoNome.value = ''
  itemApontado.value = null
  relido.value = false
  if (!formularioValido.value || lendo.value) return

  salvando.value = true
  const pedido = corpo()

  try {
    const salvo = props.kit
      ? await editarKit(
          props.escopo,
          props.kit.id,
          { versao: versao.value ?? props.kit.versao, ...pedido },
          parceiroQuery(),
        )
      : await criarKit(props.escopo, pedido, chaveador.para(pedido), parceiroQuery())
    chaveador.concluir()
    aberta.value = false
    emit('salvou', salvo)
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cadastro.erros.salvar'))
    if (lido.codigo === 'PROTOCOLO_NOME_EM_USO') {
      erroNoNome.value = lido.mensagem
      return
    }
    erro.value = lido.mensagem
    const detalhes = (err as { detalhes?: Record<string, unknown> }).detalhes
    itemApontado.value = indiceDoCampo(detalhes?.campo)
    if (lido.codigo === 'PROTOCOLO_ALTERADO' && props.kit) {
      emit('mudou')
      relido.value = await lerKit(props.kit.id)
    }
  } finally {
    salvando.value = false
  }
}

const titulo = computed(() => (emEdicao.value ? t('kits.gaveta.editar') : t('kits.gaveta.novo')))
const ocupado = computed(() => salvando.value || lendo.value)
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="titulo"
    icone="ph ph-first-aid-kit"
    largura="42rem"
  >
    <form id="kit-de-prescricao" class="eg kg" novalidate @submit.prevent="salvar">
      <p v-if="erro" class="eg__erro kg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>
          {{ erro }}
          <small v-if="relido" class="kg__relido">{{ t('kits.gaveta.relido') }}</small>
        </span>
      </p>

      <!-- O kit: o que o veterinário procura na hora de aplicar. -->
      <section class="eg__grupo" aria-labelledby="kg-kit">
        <h3 id="kg-kit" class="eg__grupo-titulo">{{ t('kits.gaveta.oKit') }}</h3>

        <div class="eg__secao">
          <label class="eg__rotulo" for="kg-nome">{{ t('kits.gaveta.nome') }}</label>
          <InputText
            id="kg-nome"
            v-model="nome"
            :maxlength="L.nome"
            :placeholder="t('kits.gaveta.nomeExemplo')"
            :invalid="(tentou && !nomeValido) || Boolean(erroNoNome)"
            :disabled="ocupado"
          />
          <small v-if="erroNoNome" class="eg__invalido">{{ erroNoNome }}</small>
          <small v-else-if="tentou && !nomeValido" class="eg__invalido">
            {{ t('kits.gaveta.nomeObrigatorio', { max: L.nome }) }}
          </small>
        </div>

        <div class="eg__secao">
          <label class="eg__rotulo" for="kg-especies">{{ t('kits.gaveta.especies') }}</label>
          <MultiSelect
            v-model="especies"
            input-id="kg-especies"
            :options="opcoesDeEspecie"
            option-label="rotulo"
            option-value="valor"
            display="chip"
            :placeholder="t('kits.todasAsEspecies')"
            :show-toggle-all="false"
            :disabled="ocupado"
            class="kg__largo"
          />
          <small class="eg__dica">{{ t('kits.gaveta.especiesDica') }}</small>
        </div>

        <div class="eg__secao">
          <label class="eg__rotulo" for="kg-indicacao">
            {{ t('kits.gaveta.indicacao') }}
            <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
          </label>
          <Textarea
            id="kg-indicacao"
            v-model="indicacao"
            rows="2"
            auto-resize
            :maxlength="L.indicacao"
            :placeholder="t('kits.gaveta.indicacaoExemplo')"
            :disabled="ocupado"
          />
          <small class="eg__dica kg__so-equipe">
            <i class="ph ph-lock-simple" aria-hidden="true" />
            {{ t('kits.gaveta.indicacaoDica') }}
          </small>
        </div>
      </section>

      <!-- Os itens: remédios, exames e orientações, na ordem em que vão à receita. -->
      <section class="eg__grupo kg__itens" aria-labelledby="kg-itens">
        <div class="kg__itens-cabeca">
          <h3 id="kg-itens" class="eg__grupo-titulo">{{ t('kits.gaveta.osItens') }}</h3>
          <span class="ui-selo kg__total" aria-live="polite">
            <i class="ph ph-list-numbers" aria-hidden="true" />
            {{
              t('kits.gaveta.contagem', {
                itens: itens.length,
                maxItens: L.itens,
                remedios: totalDeRemedios,
                maxRemedios: L.medicamentos,
              })
            }}
          </span>
        </div>
        <small class="eg__dica">{{ t('kits.gaveta.itensDica') }}</small>

        <div v-if="lendo" class="kg__lendo" aria-busy="true">
          <Skeleton v-for="n in 3" :key="n" height="2.5rem" />
        </div>

        <ol v-else class="kg__lista">
          <li
            v-for="(item, indice) in itens"
            :key="item.chave"
            class="kg__item"
            :class="{ 'kg__item--apontado': itemApontado === indice }"
            :data-item="item.tipo"
          >
            <div class="kg__item-cabeca">
              <span class="kg__numero ui-num" aria-hidden="true">{{ indice + 1 }}</span>
              <span class="kg__tipo">
                <i :class="ICONE_DO_TIPO[item.tipo]" aria-hidden="true" />
                {{ rotulos.tipo(item.tipo) }}
              </span>
              <span class="kg__item-acoes">
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-arrow-up"
                  :aria-label="t('kits.item.subir', { numero: indice + 1 })"
                  :disabled="indice === 0 || ocupado"
                  @click="moverItem(indice, -1)"
                />
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-arrow-down"
                  :aria-label="t('kits.item.descer', { numero: indice + 1 })"
                  :disabled="indice === itens.length - 1 || ocupado"
                  @click="moverItem(indice, 1)"
                />
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-trash"
                  :aria-label="t('kits.item.tirar', { numero: indice + 1 })"
                  :disabled="itens.length === 1 || ocupado"
                  @click="remover(indice)"
                />
              </span>
            </div>

            <!-- O remédio: sem dose; o ponto da faixa diz onde ela fica no atendimento. -->
            <template v-if="item.tipo === 'MEDICAMENTO'">
              <div class="eg__secao">
                <label class="eg__rotulo" :for="`kg-remedio-${item.chave}`">
                  {{ t('kits.item.remedio') }}
                </label>
                <div v-if="item.remedio" class="kg__escolhido">
                  <span class="kg__escolhido-texto">
                    <strong>{{ item.remedio.nome }}</strong>
                    <small v-if="item.remedio.detalhe">{{ item.remedio.detalhe }}</small>
                  </span>
                  <span v-if="!item.remedio.disponivel" class="ui-selo ui-selo--atencao" data-saiu>
                    <i class="ph ph-warning-circle" aria-hidden="true" />
                    {{ t('kits.item.saiuDoCatalogo') }}
                  </span>
                  <Button
                    :id="`kg-remedio-${item.chave}`"
                    type="button"
                    size="small"
                    severity="secondary"
                    text
                    icon="ph ph-arrows-left-right"
                    :label="t('kits.item.trocar')"
                    :disabled="ocupado"
                    @click="trocarRemedio(item)"
                  />
                </div>
                <AutoComplete
                  v-else
                  v-model="item.busca"
                  :input-id="`kg-remedio-${item.chave}`"
                  :suggestions="sugestoes"
                  option-label="nome"
                  force-selection
                  fluid
                  :placeholder="t('kits.item.buscarRemedio')"
                  :invalid="tentou && !item.remedio"
                  :disabled="ocupado"
                  @complete="buscar"
                  @option-select="escolherRemedio(item, $event.value)"
                >
                  <template #option="{ option }">
                    <span class="kg__opcao">
                      <span>{{ option.nome }}</span>
                      <small>{{ option.principioAtivo }} · {{ option.apresentacao }}</small>
                    </span>
                  </template>
                </AutoComplete>
                <small v-if="item.remedio && !item.remedio.disponivel" class="eg__dica">
                  {{ t('kits.item.saiuDica') }}
                </small>
              </div>

              <div class="kg__campos">
                <div class="eg__secao">
                  <label class="eg__rotulo" :for="`kg-via-${item.chave}`">
                    {{ t('kits.item.via') }}
                  </label>
                  <Select
                    v-model="item.via"
                    :input-id="`kg-via-${item.chave}`"
                    :options="opcoesDeVia(item)"
                    option-label="rotulo"
                    option-value="valor"
                    :placeholder="t('kits.item.escolherVia')"
                    :invalid="tentou && !item.via"
                    :disabled="ocupado"
                    fluid
                  />
                </div>
                <div class="eg__secao">
                  <label class="eg__rotulo" :for="`kg-frequencia-${item.chave}`">
                    {{ t('kits.item.frequencia') }}
                  </label>
                  <Select
                    v-model="item.frequenciaHoras"
                    :input-id="`kg-frequencia-${item.chave}`"
                    :options="opcoesDeFrequencia(item)"
                    option-label="rotulo"
                    option-value="valor"
                    :disabled="ocupado"
                    fluid
                  />
                </div>
              </div>

              <div class="kg__campos">
                <div class="eg__secao">
                  <label class="eg__rotulo" :for="`kg-dias-${item.chave}`">
                    {{ t('kits.item.duracao') }}
                  </label>
                  <InputNumber
                    v-model="item.duracaoDias"
                    :input-id="`kg-dias-${item.chave}`"
                    :min="L.duracaoMin"
                    :max="L.duracaoMax"
                    :use-grouping="false"
                    :suffix="` ${t('atendimento.conduta.diasNoCampo', item.duracaoDias ?? 2)}`"
                    :invalid="
                      tentou &&
                      !item.continuo &&
                      !inteiroEntre(item.duracaoDias, L.duracaoMin, L.duracaoMax)
                    "
                    :disabled="ocupado || item.continuo"
                    fluid
                  />
                  <label class="kg__check" :for="`kg-continuo-${item.chave}`">
                    <Checkbox
                      :model-value="item.continuo"
                      :input-id="`kg-continuo-${item.chave}`"
                      binary
                      :disabled="ocupado"
                      @update:model-value="alternarContinuo(item, $event)"
                    />
                    <span>{{ t('kits.item.continuo') }}</span>
                  </label>
                </div>
                <div v-if="item.continuo" class="eg__secao">
                  <label class="eg__rotulo" :for="`kg-reavaliar-${item.chave}`">
                    {{ t('kits.item.reavaliar') }}
                    <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
                  </label>
                  <InputNumber
                    v-model="item.reavaliarEmDias"
                    :input-id="`kg-reavaliar-${item.chave}`"
                    :min="L.reavaliarMin"
                    :max="L.reavaliarMax"
                    :use-grouping="false"
                    :suffix="` ${t('atendimento.conduta.diasNoCampo', item.reavaliarEmDias ?? 2)}`"
                    :disabled="ocupado"
                    fluid
                  />
                </div>
              </div>

              <div class="eg__secao">
                <span :id="`kg-ponto-${item.chave}`" class="eg__rotulo">
                  {{ t('kits.item.ponto') }}
                </span>
                <SelectButton
                  v-model="item.pontoDaFaixa"
                  :options="opcoesDoPonto"
                  option-label="rotulo"
                  option-value="valor"
                  :allow-empty="false"
                  :aria-labelledby="`kg-ponto-${item.chave}`"
                  :disabled="ocupado"
                  class="kg__ponto"
                />
                <small class="eg__dica">{{ t('kits.item.pontoDica') }}</small>
              </div>

              <div class="eg__secao">
                <label class="eg__rotulo" :for="`kg-instrucoes-${item.chave}`">
                  {{ t('kits.item.instrucoes') }}
                  <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
                </label>
                <Textarea
                  :id="`kg-instrucoes-${item.chave}`"
                  v-model="item.instrucoes"
                  rows="1"
                  auto-resize
                  :maxlength="L.instrucoes"
                  :placeholder="t('kits.item.instrucoesExemplo')"
                  :disabled="ocupado"
                />
                <small class="eg__dica kg__vai">
                  <i class="ph ph-device-mobile" aria-hidden="true" />
                  {{ t('kits.item.instrucoesVao') }}
                </small>
              </div>

              <label class="kg__critico" :for="`kg-critico-${item.chave}`">
                <ToggleSwitch
                  v-model="item.critico"
                  :input-id="`kg-critico-${item.chave}`"
                  :disabled="ocupado"
                />
                <span>
                  <strong>{{ t('atendimento.receita.prescrever.critico') }}</strong>
                  <small>{{ t('atendimento.receita.prescrever.criticoDica') }}</small>
                </span>
              </label>
            </template>

            <!-- O exame: entra no pedido de exame que o kit cria no atendimento. -->
            <div v-else-if="item.tipo === 'EXAME'" class="eg__secao">
              <label class="eg__rotulo" :for="`kg-exame-${item.chave}`">
                {{ t('kits.item.exame') }}
              </label>
              <Select
                v-model="item.exameId"
                :input-id="`kg-exame-${item.chave}`"
                :options="opcoesDeExame(item)"
                option-label="rotulo"
                option-value="valor"
                filter
                :placeholder="t('kits.item.escolherExame')"
                :invalid="tentou && !item.exameId"
                :disabled="ocupado"
                fluid
              >
                <template #option="{ option }">
                  <span class="kg__opcao-exame">
                    {{ option.rotulo }}
                    <small v-if="option.saiu">{{ t('kits.item.saiuDoCatalogo') }}</small>
                  </span>
                </template>
              </Select>
              <span v-if="exameSaiu(item)" class="ui-selo ui-selo--atencao kg__saiu" data-saiu>
                <i class="ph ph-warning-circle" aria-hidden="true" />
                {{ t('kits.item.saiuDoCatalogo') }}
              </span>
              <small v-if="erroDosExames" class="eg__invalido">{{ erroDosExames }}</small>
              <small v-else class="eg__dica">{{ t('kits.item.exameDica') }}</small>
            </div>

            <!-- A orientação: vai ao responsável nas orientações do atendimento. -->
            <div v-else class="eg__secao">
              <label class="eg__rotulo" :for="`kg-orientacao-${item.chave}`">
                {{ t('kits.item.orientacao') }}
              </label>
              <Textarea
                :id="`kg-orientacao-${item.chave}`"
                v-model="item.orientacao"
                rows="2"
                auto-resize
                :maxlength="L.orientacao"
                :placeholder="t('kits.item.orientacaoExemplo')"
                :invalid="tentou && !item.orientacao.trim()"
                :disabled="ocupado"
              />
              <small class="eg__dica kg__vai">
                <i class="ph ph-device-mobile" aria-hidden="true" />
                {{ t('kits.item.orientacaoVai') }}
              </small>
            </div>

            <small v-if="tentou && problemas[indice]" class="eg__invalido" role="alert">
              {{ problemas[indice] }}
            </small>
          </li>
        </ol>

        <div class="kg__adicionar">
          <Button
            type="button"
            severity="secondary"
            outlined
            size="small"
            icon="ph ph-pill"
            :label="t('kits.item.adicionar.MEDICAMENTO')"
            :disabled="!podeAdicionar('MEDICAMENTO')"
            @click="adicionar('MEDICAMENTO')"
          />
          <Button
            type="button"
            severity="secondary"
            outlined
            size="small"
            icon="ph ph-flask"
            :label="t('kits.item.adicionar.EXAME')"
            :disabled="!podeAdicionar('EXAME')"
            @click="adicionar('EXAME')"
          />
          <Button
            type="button"
            severity="secondary"
            outlined
            size="small"
            icon="ph ph-chat-text"
            :label="t('kits.item.adicionar.ORIENTACAO')"
            :disabled="!podeAdicionar('ORIENTACAO')"
            @click="adicionar('ORIENTACAO')"
          />
        </div>
        <small v-if="cheio" class="eg__dica">
          {{ t('kits.gaveta.itensNoMaximo', { max: L.itens }) }}
        </small>
        <small v-else-if="totalDeRemedios >= L.medicamentos" class="eg__dica">
          {{ t('kits.gaveta.remediosNoMaximo', { max: L.medicamentos }) }}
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
        form="kit-de-prescricao"
        icon="ph ph-check"
        :label="emEdicao ? t('cadastro.salvar') : t('kits.gaveta.criar')"
        :loading="salvando"
        :disabled="lendo"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.kg__erro {
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--risco-fundo);
}

.kg__relido {
  display: block;
  margin-top: 2px;
  font-size: 13px;
}

.kg__largo {
  width: 100%;
}

.kg__so-equipe,
.kg__vai {
  display: flex;
  align-items: center;
  gap: 6px;
}

.kg__itens-cabeca {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
}

.kg__total {
  gap: 6px;
}

.kg__lendo {
  display: grid;
  gap: 10px;
}

.kg__lista {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Um item por vez, separado do vizinho por um fio: a caixa é da gaveta, não do item. */
.kg__item {
  display: grid;
  gap: 12px;
  padding: 16px 0;
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.kg__item:first-child {
  padding-top: 4px;
  border-top: 0;
}

.kg__item--apontado .kg__numero {
  background: var(--risco-fundo);
  color: var(--risco-tinta);
}

.kg__item-cabeca {
  display: flex;
  align-items: center;
  gap: 10px;
}

.kg__numero {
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

.kg__tipo {
  display: inline-flex;
  flex: 1 1 auto;
  align-items: center;
  gap: 8px;
  color: var(--tinta);
  font-size: 14.5px;
  font-weight: 650;
}

.kg__item-acoes {
  display: inline-flex;
  flex: 0 0 auto;
  gap: 6px;
}

.kg__escolhido {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}

.kg__escolhido-texto {
  display: grid;
  flex: 1 1 14rem;
  gap: 2px;
  min-width: 0;
  color: var(--tinta);
}

.kg__escolhido-texto small,
.kg__opcao small,
.kg__opcao-exame small {
  color: var(--tinta-2);
  font-size: 12.5px;
}

.kg__opcao {
  display: grid;
  gap: 2px;
}

.kg__opcao-exame {
  display: inline-flex;
  align-items: baseline;
  gap: 8px;
}

.kg__saiu {
  justify-self: start;
}

.kg__campos {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  align-items: start;
  gap: 10px;
}

.kg__check {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
  color: var(--tinta);
  font-size: 14px;
  cursor: pointer;
}

.kg__ponto :deep(.p-selectbutton) {
  display: flex;
}

.kg__critico {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  cursor: pointer;
}

.kg__critico span {
  display: grid;
  gap: 2px;
  color: var(--tinta);
  font-size: 14px;
}

.kg__critico small {
  color: var(--tinta-2);
  font-size: 12.5px;
}

.kg__adicionar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
</style>
