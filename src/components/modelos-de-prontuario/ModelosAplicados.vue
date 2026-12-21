<script setup lang="ts">
/**
 * Os blocos dos modelos aplicados numa parte do atendimento (PJ-IK2J56 e PJ-22G29Q; guia 3.5, 3.6
 * e 3.8). Cada bloco é uma faixa dentro da caixa da parte, como os outros assuntos dela: à esquerda
 * o nome do modelo (o retrato de quando foi aplicado, nunca o modelo de agora), de onde veio e quem
 * aplicou; à direita as perguntas, cada uma com o campo do tipo dela.
 *
 * - A resposta vai no autosave da parte (o pai grava); a tela mostra o valor digitado na hora.
 * - Número fora da faixa de referência ganha o selo "Acima" ou "Abaixo" (só marca; os limites
 *   recusam, e a recusa fica embaixo do campo, que não foi salvo).
 * - Obrigatória vazia não atrapalha o rascunho: o bloco conta quantas faltam, e depois que o
 *   finalizar recusou (`destacarFaltas`) o campo fica marcado.
 * - Remover tira o bloco e as respostas; o texto que o modelo pôs no campo livre fica. Com
 *   resposta, pede confirmação. Finalizado, anulado ou em leitura (a enfermagem): só se lê.
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import MultiSelect from 'primevue/multiselect'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import Textarea from 'primevue/textarea'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import ConfirmActionDialog from '@/components/common/ConfirmActionDialog.vue'
import { INTL_LOCALE, type Locale } from '@/i18n/locales'
import type {
  CampoAplicado,
  ModeloAplicado,
  SecaoComModelo,
  ValorDoCampo,
} from '@/service/parceiro/modelos-no-atendimento-service'

import { referenciaDe, temResposta, type Recusa } from './useModelosNoAtendimento'
import { useRotulosDoModelo } from './useRotulosDoModelo'

const props = defineProps<{
  secao: SecaoComModelo
  aplicacoes: ModeloAplicado[]
  somenteLeitura: boolean
  /** O bloco que está saindo (o botão gira). */
  removendo: string | null
  /** O valor de cada campo na tela (o digitado, antes de o servidor aceitar). */
  valorDe: (campo: CampoAplicado) => ValorDoCampo
  /** As respostas que o servidor recusou, por campo. */
  recusas: Readonly<Record<string, Recusa>>
  /** Os obrigatórios vazios. */
  faltando: ReadonlySet<string>
  /** O finalizar recusou pelos obrigatórios: os campos vazios ficam marcados. */
  destacarFaltas: boolean
}>()
const emit = defineEmits<{
  remover: [aplicacao: ModeloAplicado]
  responder: [campoId: string, valor: ValorDoCampo]
}>()

const { t, locale } = useI18n()
const rotulos = useRotulosDoModelo()
const intl = computed(() => INTL_LOCALE[locale.value as Locale])

function meta(aplicacao: ModeloAplicado) {
  return [
    t(`modelosNoAtendimento.bloco.escopo.${aplicacao.modeloEscopo}`),
    t('modelosNoAtendimento.bloco.aplicadoPor', {
      nome: aplicacao.aplicadoPor.nome,
      hora: aplicacao.aplicadoEm.slice(11, 16),
    }),
  ].join(' · ')
}

const idDo = (campo: CampoAplicado) => `mb-${campo.id}`

function faltamNo(aplicacao: ModeloAplicado) {
  return aplicacao.campos.filter((campo) => props.faltando.has(campo.id)).length
}

/* ------------------------------------------------------------------------ os campos */

/** Escolha curta vira botões lado a lado; a longa, lista. */
const POUCAS_OPCOES = 4

/** Sim ou não e escolha curta são botões: o rótulo nomeia o grupo, não um campo. */
function emBotoes(campo: CampoAplicado) {
  return (
    campo.tipo === 'SIM_NAO' ||
    ((campo.tipo === 'ESCOLHA_UNICA' || campo.tipo === 'ESCOLHA_MULTIPLA') &&
      campo.opcoes.length <= POUCAS_OPCOES)
  )
}

const opcoesDe = (campo: CampoAplicado) =>
  campo.opcoes.map((opcao) => ({ valor: opcao, rotulo: opcao }))

const SIM_NAO = computed(() => [
  { valor: true, rotulo: t('modelosNoAtendimento.resposta.sim') },
  { valor: false, rotulo: t('modelosNoAtendimento.resposta.nao') },
])

function texto(campo: CampoAplicado) {
  const valor = props.valorDe(campo)
  return typeof valor === 'string' ? valor : ''
}

function numero(campo: CampoAplicado) {
  const valor = props.valorDe(campo)
  return typeof valor === 'number' ? valor : null
}

function simNao(campo: CampoAplicado) {
  const valor = props.valorDe(campo)
  return typeof valor === 'boolean' ? valor : null
}

function escolhida(campo: CampoAplicado) {
  const valor = props.valorDe(campo)
  return Array.isArray(valor) ? (valor[0] ?? null) : typeof valor === 'string' ? valor : null
}

function escolhidas(campo: CampoAplicado) {
  const valor = props.valorDe(campo)
  return Array.isArray(valor) ? valor : []
}

/** A data civil do campo para o calendário (meia-noite local, sem fuso). */
function dataDo(campo: CampoAplicado) {
  const valor = props.valorDe(campo)
  if (typeof valor !== 'string') return null
  const [ano, mes, dia] = valor.split('-').map(Number)
  return ano && mes && dia ? new Date(ano, mes - 1, dia) : null
}

function responderData(campo: CampoAplicado, data: unknown) {
  if (!(data instanceof Date) || Number.isNaN(data.getTime())) {
    emit('responder', campo.id, null)
    return
  }
  const dois = (n: number) => String(n).padStart(2, '0')
  emit(
    'responder',
    campo.id,
    `${data.getFullYear()}-${dois(data.getMonth() + 1)}-${dois(data.getDate())}`,
  )
}

/** As opções marcadas na ordem do modelo (o servidor guarda assim). */
function responderVarias(campo: CampoAplicado, marcadas: unknown) {
  const lista = Array.isArray(marcadas) ? (marcadas as string[]) : []
  emit(
    'responder',
    campo.id,
    campo.opcoes.filter((opcao) => lista.includes(opcao)),
  )
}

/**
 * "Acima" ou "Abaixo" da referência; dentro dela, nada. O valor recusado não ganha selo: ele não
 * foi salvo, e o selo ao lado da recusa parecia dizer que valia (PJ-22G29Q, 21/12/2026).
 */
function foraDaReferencia(campo: CampoAplicado) {
  if (props.recusas[campo.id]) return null
  const referencia = referenciaDe(campo, props.valorDe(campo))
  return referencia === 'ACIMA' || referencia === 'ABAIXO' ? referencia : null
}

/** A recusa do servidor, numa frase que diz o que fazer; a resposta recusada não foi salva. */
function fraseDaRecusa(campo: CampoAplicado) {
  const recusa = props.recusas[campo.id]
  if (!recusa) return ''
  const motivo = recusa.motivo
  const aceita = rotulos.faixas({ ...campo, referenciaMinima: null, referenciaMaxima: null })
  const frase =
    motivo === 'FORA_DOS_LIMITES' && aceita
      ? t('modelosNoAtendimento.resposta.recusa.FORA_DOS_LIMITES', { faixa: aceita })
      : motivo === 'CASAS_DEMAIS'
        ? t(
            'modelosNoAtendimento.resposta.recusa.CASAS_DEMAIS',
            { n: campo.casasDecimais ?? 0 },
            campo.casasDecimais ?? 0,
          )
        : motivo === 'TEXTO_LONGO_DEMAIS' ||
            motivo === 'DATA_INVALIDA' ||
            motivo === 'OPCAO_INEXISTENTE'
          ? t(`modelosNoAtendimento.resposta.recusa.${motivo}`)
          : recusa.mensagem
  return t('modelosNoAtendimento.resposta.naoSalva', { motivo: frase })
}

const marcarFalta = (campo: CampoAplicado) =>
  props.destacarFaltas && !props.somenteLeitura && props.faltando.has(campo.id)

/** Número, sim ou não e data são curtos: dividem a linha. Texto e escolha longa vão inteiros. */
function curto(campo: CampoAplicado) {
  return (
    campo.tipo === 'NUMERO' ||
    campo.tipo === 'SIM_NAO' ||
    campo.tipo === 'DATA' ||
    (campo.tipo === 'ESCOLHA_UNICA' && campo.opcoes.length > POUCAS_OPCOES)
  )
}

/* ------------------------------------------------------------------------------ remover */

const confirmando = ref<ModeloAplicado | null>(null)

function pedirRemover(aplicacao: ModeloAplicado) {
  if (temResposta(aplicacao, props.valorDe)) confirmando.value = aplicacao
  else emit('remover', aplicacao)
}

function confirmar() {
  const aplicacao = confirmando.value
  confirmando.value = null
  if (aplicacao) emit('remover', aplicacao)
}

const textoDaConfirmacao = computed(() =>
  confirmando.value?.textoAnexado
    ? t(`modelosNoAtendimento.bloco.confirmarTexto.${props.secao}`)
    : t('modelosNoAtendimento.bloco.confirmarSemTexto'),
)
</script>

<template>
  <section
    v-for="aplicacao in aplicacoes"
    :key="aplicacao.id"
    class="sa__grupo mb"
    :aria-labelledby="`mb-${aplicacao.id}`"
    :data-bloco="aplicacao.id"
  >
    <div class="sa__sobre">
      <h3 :id="`mb-${aplicacao.id}`" class="sa__titulo mb__titulo">
        <!-- O ícone do "Inserir modelo pronto" que trouxe o bloco (21/12/2026). -->
        <i class="ph ph-stack-plus" aria-hidden="true" />
        {{ aplicacao.modeloNome }}
      </h3>
      <p class="sa__descricao">{{ meta(aplicacao) }}</p>
      <p v-if="!somenteLeitura && faltamNo(aplicacao)" class="mb__faltam" data-faltam-no-bloco>
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{
          t('modelosNoAtendimento.bloco.faltam', { n: faltamNo(aplicacao) }, faltamNo(aplicacao))
        }}</span>
      </p>
      <div v-if="!somenteLeitura" class="mb__acoes">
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-x"
          :label="t('modelosNoAtendimento.bloco.remover')"
          :aria-label="t('modelosNoAtendimento.bloco.removerDe', { nome: aplicacao.modeloNome })"
          :loading="removendo === aplicacao.id"
          :disabled="removendo !== null && removendo !== aplicacao.id"
          data-remover-bloco
          @click="pedirRemover(aplicacao)"
        />
      </div>
    </div>

    <div class="sa__campos">
      <p v-if="!aplicacao.campos.length" class="sa__vazio">
        {{ t('modelosNoAtendimento.bloco.soTexto') }}
      </p>

      <!-- Em leitura: a pergunta e a resposta, sem campo. -->
      <dl v-else-if="somenteLeitura" class="mb__leitura">
        <div v-for="campo in aplicacao.campos" :key="campo.id" :data-campo="campo.id">
          <dt>{{ campo.rotulo }}</dt>
          <dd v-if="rotulos.resposta(campo, valorDe(campo))">
            {{ rotulos.resposta(campo, valorDe(campo)) }}
            <span
              v-if="foraDaReferencia(campo)"
              class="ui-selo ui-selo--atencao"
              :data-referencia="foraDaReferencia(campo)"
              >{{ t(`modelosNoAtendimento.resposta.referencia.${foraDaReferencia(campo)}`) }}</span
            >
          </dd>
          <dd v-else class="mb__sem">{{ t('modelosNoAtendimento.resposta.semResposta') }}</dd>
        </div>
      </dl>

      <div v-else class="mb__respostas">
        <div
          v-for="campo in aplicacao.campos"
          :key="campo.id"
          class="eg__secao mb__campo"
          :class="{ 'mb__campo--inteiro': !curto(campo) }"
          :data-campo="campo.id"
          :data-falta="marcarFalta(campo) || undefined"
        >
          <component
            :is="emBotoes(campo) ? 'span' : 'label'"
            :id="`${idDo(campo)}-rotulo`"
            class="eg__rotulo"
            :for="emBotoes(campo) ? undefined : idDo(campo)"
          >
            {{ campo.rotulo }}
            <span v-if="!campo.obrigatorio" class="eg__opcional">{{ t('cadastro.opcional') }}</span>
          </component>

          <InputText
            v-if="campo.tipo === 'TEXTO_CURTO'"
            :id="idDo(campo)"
            :model-value="texto(campo)"
            maxlength="120"
            :invalid="marcarFalta(campo) || Boolean(recusas[campo.id])"
            @update:model-value="emit('responder', campo.id, $event ?? null)"
          />
          <Textarea
            v-else-if="campo.tipo === 'TEXTO_LONGO'"
            :id="idDo(campo)"
            :model-value="texto(campo)"
            rows="2"
            auto-resize
            maxlength="1000"
            :invalid="marcarFalta(campo) || Boolean(recusas[campo.id])"
            @update:model-value="emit('responder', campo.id, $event ?? null)"
          />
          <div v-else-if="campo.tipo === 'NUMERO'" class="mb__numero">
            <InputNumber
              :input-id="idDo(campo)"
              :model-value="numero(campo)"
              :min-fraction-digits="0"
              :max-fraction-digits="campo.casasDecimais ?? 0"
              :suffix="campo.unidade ? ` ${campo.unidade}` : undefined"
              :locale="intl"
              :use-grouping="false"
              :invalid="marcarFalta(campo) || Boolean(recusas[campo.id])"
              @update:model-value="emit('responder', campo.id, $event ?? null)"
            />
            <span
              v-if="foraDaReferencia(campo)"
              class="ui-selo ui-selo--atencao"
              :data-referencia="foraDaReferencia(campo)"
              >{{ t(`modelosNoAtendimento.resposta.referencia.${foraDaReferencia(campo)}`) }}</span
            >
          </div>
          <SelectButton
            v-else-if="campo.tipo === 'SIM_NAO'"
            :model-value="simNao(campo)"
            :options="SIM_NAO"
            option-label="rotulo"
            option-value="valor"
            :aria-labelledby="`${idDo(campo)}-rotulo`"
            :invalid="marcarFalta(campo)"
            @update:model-value="emit('responder', campo.id, $event ?? null)"
          />
          <SelectButton
            v-else-if="campo.tipo === 'ESCOLHA_UNICA' && emBotoes(campo)"
            :model-value="escolhida(campo)"
            :options="opcoesDe(campo)"
            option-label="rotulo"
            option-value="valor"
            :aria-labelledby="`${idDo(campo)}-rotulo`"
            :invalid="marcarFalta(campo) || Boolean(recusas[campo.id])"
            @update:model-value="emit('responder', campo.id, $event ? [$event] : null)"
          />
          <Select
            v-else-if="campo.tipo === 'ESCOLHA_UNICA'"
            :input-id="idDo(campo)"
            :model-value="escolhida(campo)"
            :options="opcoesDe(campo)"
            option-label="rotulo"
            option-value="valor"
            show-clear
            :placeholder="t('modelosNoAtendimento.resposta.escolha')"
            :invalid="marcarFalta(campo) || Boolean(recusas[campo.id])"
            @update:model-value="emit('responder', campo.id, $event ? [$event] : null)"
          />
          <SelectButton
            v-else-if="campo.tipo === 'ESCOLHA_MULTIPLA' && emBotoes(campo)"
            :model-value="escolhidas(campo)"
            :options="opcoesDe(campo)"
            option-label="rotulo"
            option-value="valor"
            multiple
            :aria-labelledby="`${idDo(campo)}-rotulo`"
            :invalid="marcarFalta(campo) || Boolean(recusas[campo.id])"
            @update:model-value="responderVarias(campo, $event)"
          />
          <MultiSelect
            v-else-if="campo.tipo === 'ESCOLHA_MULTIPLA'"
            :input-id="idDo(campo)"
            :model-value="escolhidas(campo)"
            :options="opcoesDe(campo)"
            option-label="rotulo"
            option-value="valor"
            display="chip"
            :placeholder="t('modelosNoAtendimento.resposta.escolhaVarias')"
            :invalid="marcarFalta(campo) || Boolean(recusas[campo.id])"
            @update:model-value="responderVarias(campo, $event)"
          />
          <DatePicker
            v-else-if="campo.tipo === 'DATA'"
            :input-id="idDo(campo)"
            :model-value="dataDo(campo)"
            date-format="dd/mm/yy"
            show-icon
            icon-display="input"
            :invalid="marcarFalta(campo) || Boolean(recusas[campo.id])"
            @update:model-value="responderData(campo, $event)"
          />

          <small v-if="campo.ajuda" class="eg__dica">{{ campo.ajuda }}</small>
          <small v-if="campo.tipo === 'NUMERO' && rotulos.faixas(campo)" class="eg__dica">{{
            rotulos.faixas(campo)
          }}</small>
          <small v-if="recusas[campo.id]" class="eg__invalido" role="alert" data-recusa>{{
            fraseDaRecusa(campo)
          }}</small>
          <small v-else-if="marcarFalta(campo)" class="eg__invalido">{{
            t('modelosNoAtendimento.resposta.falta')
          }}</small>
        </div>
      </div>
    </div>
  </section>

  <ConfirmActionDialog
    :visible="confirmando !== null"
    :title="
      confirmando
        ? t('modelosNoAtendimento.bloco.confirmarTitulo', { nome: confirmando.modeloNome })
        : ''
    "
    :message="textoDaConfirmacao"
    :confirm-label="t('modelosNoAtendimento.bloco.remover')"
    :cancel-label="t('modelosNoAtendimento.bloco.manter')"
    severity="danger"
    @update:visible="(aberto: boolean) => !aberto && (confirmando = null)"
    @confirm="confirmar"
  />
</template>

<style scoped>
.mb__titulo {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.mb__titulo > i {
  flex: none;
  color: var(--tinta-2);
  font-size: 16px;
  transform: translateY(2px);
}

.mb__faltam {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 2px 0 0;
  color: var(--atencao-tinta);
  font-size: 13px;
  line-height: 1.4;
}

.mb__faltam i {
  flex: none;
  margin-top: 1px;
  font-size: 15px;
}

.mb__acoes {
  display: flex;
  margin-top: 6px;
}

/* Os curtos dividem a linha; texto e escolha longa vão inteiros. */
.mb__respostas {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 13rem), 1fr));
  align-items: start;
  gap: 18px 16px;
}

.mb__campo--inteiro {
  grid-column: 1 / -1;
}

.mb__numero {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
}

.mb__numero .p-inputnumber {
  flex: 1 1 8rem;
  width: auto;
}

.mb__leitura {
  display: grid;
  gap: 10px;
  margin: 0;
}

.mb__leitura dt {
  color: var(--tinta-2);
  font-size: 12.5px;
}

.mb__leitura dd {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin: 2px 0 0;
  color: var(--tinta);
  font-size: 14px;
  white-space: pre-line;
}

.mb__sem {
  color: var(--tinta-3) !important;
}
</style>
