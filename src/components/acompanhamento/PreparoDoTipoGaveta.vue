<script setup lang="ts">
/**
 * O preparo de um tipo de atendimento (guia `preparo-e-acompanhamento.md`, PJ-4ROLYN): o que o
 * responsável faz antes (jejum de alimento e de água com as horas, levar os exames ou a amostra, a
 * caixa de transporte, suspender um remédio, uma orientação livre), até 8 itens, na ordem da
 * clínica. Aparece no app, no agendamento online e no lembrete da véspera.
 *
 * Abre pela linha do tipo, só para quem edita a configuração (`estabelecimento.editar`: o dono e o
 * gestor); a recepção nem vê o botão. Salvar manda a lista inteira na ordem da tela (o `PUT`
 * substitui); sem nenhum item, apaga o preparo. As horas só existem nos dois jejuns; cada item
 * aparece uma vez, menos a orientação livre.
 */
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Skeleton from 'primevue/skeleton'
import { useToast } from 'primevue/usetoast'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import type { KindDePreparo } from '@/service/contrato/openapi'
import {
  KIND_LIVRE,
  KINDS_DE_PREPARO,
  obterPreparo,
  pedeHoras,
  salvarPreparo,
  type ItemDePreparo,
  type PreparoDoTipo,
} from '@/service/parceiro/acompanhamento-service'

import { ICONE_DO_PREPARO, useResumoDoPreparo } from './resumo-do-preparo'

const props = defineProps<{ tipo: { id: string; nome: string } | null }>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ salvou: [preparo: PreparoDoTipo] }>()

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const { rotuloDoItem, resumoDoPreparo } = useResumoDoPreparo()

/** Um item na tela: a chave só para o `v-for` (o mesmo `kind` pode vir mais de uma vez em OUTRO). */
type ItemNaTela = { chave: number; kind: KindDePreparo; horas: number | null; texto: string }

const LIMITES_PADRAO = { maxItens: 8, horasMin: 1, horasMax: 48, textoMax: 300 }

const preparo = ref<PreparoDoTipo | null>(null)
const itens = ref<ItemNaTela[]>([])
const carregando = ref(false)
const erroAoCarregar = ref('')
const salvando = ref(false)
const tentou = ref(false)
const erroGeral = ref('')
const erroDoItem = ref<{ indice: number; texto: string } | null>(null)
let proximaChave = 0

const limites = computed(() => preparo.value?.limites ?? LIMITES_PADRAO)
const cheio = computed(() => itens.value.length >= limites.value.maxItens)

function paraTela(item: { kind: KindDePreparo; horas?: number | null; texto?: string | null }) {
  return {
    chave: ++proximaChave,
    kind: item.kind,
    horas: item.horas ?? null,
    texto: item.texto ?? '',
  }
}

async function carregar() {
  if (!props.tipo) return
  carregando.value = true
  erroAoCarregar.value = ''

  try {
    const lido = await obterPreparo(props.tipo.id, parceiroQuery())
    preparo.value = lido
    itens.value = lido.itens.map(paraTela)
  } catch (err) {
    erroAoCarregar.value = lerErroDoCadastro(err, t('agenda.config.erroAoCarregar')).mensagem
  } finally {
    carregando.value = false
  }
}

/* Cada abertura lê de novo: o que vale é o que a API guardou, na ordem dela. */
watch(
  () => (aberta.value && props.tipo ? props.tipo.id : null),
  (id) => {
    if (!id) return
    preparo.value = null
    itens.value = []
    tentou.value = false
    erroGeral.value = ''
    erroDoItem.value = null
    void carregar()
  },
  { immediate: true },
)

/* ------------------------------------------------------------------------------ os itens */

const usados = computed(() => new Set(itens.value.map((item) => item.kind)))

/** O que ainda dá para pôr: cada item uma vez, a orientação livre quantas couberem. */
const disponiveis = computed(() =>
  KINDS_DE_PREPARO.filter((kind) => kind === KIND_LIVRE || !usados.value.has(kind)),
)

async function adicionar(kind: KindDePreparo) {
  if (cheio.value) return
  const item = paraTela({ kind })
  itens.value = [...itens.value, item]
  erroGeral.value = ''

  /* O campo que o item pede primeiro: as horas no jejum, o texto no resto. */
  await nextTick()
  const alvo = document.getElementById(
    pedeHoras(kind) ? `pp-horas-${item.chave}` : `pp-texto-${item.chave}`,
  )
  alvo?.focus()
}

function mover(indice: number, passo: -1 | 1) {
  const lista = [...itens.value]
  const destino = indice + passo
  if (destino < 0 || destino >= lista.length) return
  const [item] = lista.splice(indice, 1)
  lista.splice(destino, 0, item!)
  itens.value = lista
  erroDoItem.value = null
}

function tirar(indice: number) {
  itens.value = itens.value.filter((_, i) => i !== indice)
  erroDoItem.value = null
  erroGeral.value = ''
}

function horasInvalidas(item: ItemNaTela) {
  if (!pedeHoras(item.kind)) return false
  const { horasMin, horasMax } = limites.value
  return item.horas === null || item.horas < horasMin || item.horas > horasMax
}

function semTexto(item: ItemNaTela) {
  return item.kind === KIND_LIVRE && !item.texto.trim()
}

const incompleto = computed(() =>
  itens.value.some((item) => horasInvalidas(item) || semTexto(item)),
)

/** Havia preparo e a lista ficou vazia: salvar apaga. */
const vaiApagar = computed(() => !itens.value.length && Boolean(preparo.value?.itens.length))

/* -------------------------------------------------------------------------------- salvar */

function paraApi(item: ItemNaTela): ItemDePreparo {
  const texto = item.texto.trim()
  return {
    kind: item.kind,
    ...(pedeHoras(item.kind) ? { horas: item.horas } : {}),
    ...(texto ? { texto } : {}),
  }
}

async function salvar() {
  if (!props.tipo) return
  tentou.value = true
  erroGeral.value = ''
  erroDoItem.value = null
  if (incompleto.value || itens.value.length > limites.value.maxItens) return

  salvando.value = true
  const apagou = vaiApagar.value

  try {
    const salvo = await salvarPreparo(
      props.tipo.id,
      { itens: itens.value.map(paraApi) },
      parceiroQuery(),
    )
    preparo.value = salvo
    itens.value = salvo.itens.map(paraTela)
    emit('salvou', salvo)
    toast.add({
      severity: 'success',
      summary: apagou
        ? t('acompanhamento.preparo.apagado', { nome: props.tipo.nome })
        : t('acompanhamento.preparo.salvo', { nome: props.tipo.nome }),
      detail: salvo.itens.length ? resumoDoPreparo(salvo.itens) : undefined,
      life: 5000,
    })
    aberta.value = false
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cadastro.erros.salvar'))
    const indice = err instanceof ApiError ? err.detalhes.indice : undefined

    if (lido.codigo === 'PREPARO_ITEM_INVALIDO' && typeof indice === 'number') {
      erroDoItem.value = { indice, texto: lido.mensagem }
    } else {
      erroGeral.value = lido.mensagem
    }
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('acompanhamento.preparo.titulo', { nome: props.tipo?.nome ?? '' })"
    icone="ph ph-list-checks"
    largura="34rem"
  >
    <p class="pp__intro">{{ t('acompanhamento.preparo.intro') }}</p>

    <p v-if="erroAoCarregar" class="eg__erro" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erroAoCarregar }}</span>
      <Button
        type="button"
        size="small"
        severity="secondary"
        outlined
        :label="t('cadastro.tentarDeNovo')"
        @click="carregar"
      />
    </p>

    <div v-if="carregando && !preparo" class="pp__esqueleto" aria-busy="true">
      <Skeleton v-for="n in 3" :key="n" height="3.25rem" />
    </div>

    <form v-else-if="preparo" id="preparo-form" class="pp" novalidate @submit.prevent="salvar">
      <ol v-if="itens.length" class="pp__lista" :aria-label="t('acompanhamento.preparo.lista')">
        <li
          v-for="(item, indice) in itens"
          :key="item.chave"
          class="pp__item"
          :class="{ 'pp__item--erro': erroDoItem?.indice === indice }"
        >
          <div class="pp__cabeca">
            <span class="pp__icone" aria-hidden="true"
              ><i :class="ICONE_DO_PREPARO[item.kind]"
            /></span>
            <strong class="pp__nome">{{ t(`acompanhamento.preparo.kind.${item.kind}`) }}</strong>
            <span class="pp__acoes">
              <Button
                type="button"
                size="small"
                severity="secondary"
                text
                rounded
                icon="ph ph-arrow-up"
                :aria-label="t('agenda.config.subir', { nome: rotuloDoItem(item) })"
                :disabled="indice === 0 || salvando"
                @click="mover(indice, -1)"
              />
              <Button
                type="button"
                size="small"
                severity="secondary"
                text
                rounded
                icon="ph ph-arrow-down"
                :aria-label="t('agenda.config.descer', { nome: rotuloDoItem(item) })"
                :disabled="indice === itens.length - 1 || salvando"
                @click="mover(indice, 1)"
              />
              <Button
                type="button"
                size="small"
                severity="secondary"
                text
                rounded
                icon="ph ph-trash"
                :aria-label="t('acompanhamento.preparo.tirar', { nome: rotuloDoItem(item) })"
                :disabled="salvando"
                @click="tirar(indice)"
              />
            </span>
          </div>

          <div class="pp__campos">
            <div v-if="pedeHoras(item.kind)" class="eg__secao pp__horas">
              <label class="eg__rotulo" :for="`pp-horas-${item.chave}`">{{
                t('acompanhamento.preparo.horas')
              }}</label>
              <InputNumber
                v-model="item.horas"
                :input-id="`pp-horas-${item.chave}`"
                :min="limites.horasMin"
                :max="limites.horasMax"
                show-buttons
                suffix=" h"
                :invalid="tentou && horasInvalidas(item)"
                :disabled="salvando"
              />
            </div>
            <div class="eg__secao pp__texto">
              <label class="eg__rotulo" :for="`pp-texto-${item.chave}`">
                {{
                  item.kind === KIND_LIVRE
                    ? t('acompanhamento.preparo.orientacao')
                    : t('acompanhamento.preparo.complemento')
                }}
                <span v-if="item.kind !== KIND_LIVRE" class="eg__opcional">{{
                  t('acompanhamento.preparo.opcional')
                }}</span>
              </label>
              <InputText
                :id="`pp-texto-${item.chave}`"
                v-model="item.texto"
                :maxlength="limites.textoMax"
                :placeholder="
                  item.kind === KIND_LIVRE ? t('acompanhamento.preparo.orientacaoExemplo') : ''
                "
                :invalid="tentou && semTexto(item)"
                :disabled="salvando"
              />
            </div>
          </div>

          <small v-if="erroDoItem?.indice === indice" class="eg__invalido" role="alert">{{
            erroDoItem.texto
          }}</small>
          <small v-else-if="tentou && horasInvalidas(item)" class="eg__invalido">{{
            t('acompanhamento.preparo.horasInvalidas', {
              min: limites.horasMin,
              max: limites.horasMax,
            })
          }}</small>
          <small v-else-if="tentou && semTexto(item)" class="eg__invalido">{{
            t('acompanhamento.preparo.faltaOrientacao')
          }}</small>
        </li>
      </ol>

      <p v-else class="pp__vazio">
        <i class="ph ph-list-checks" aria-hidden="true" />
        <span>{{
          vaiApagar ? t('acompanhamento.preparo.vaiApagar') : t('acompanhamento.preparo.vazio')
        }}</span>
      </p>

      <section class="pp__adicionar" aria-labelledby="pp-adicionar">
        <span id="pp-adicionar" class="eg__rotulo">{{
          t('acompanhamento.preparo.adicionar')
        }}</span>
        <div class="pp__opcoes">
          <Button
            v-for="kind in disponiveis"
            :key="kind"
            type="button"
            size="small"
            severity="secondary"
            outlined
            :icon="ICONE_DO_PREPARO[kind]"
            :label="t(`acompanhamento.preparo.kind.${kind}`)"
            :disabled="cheio || salvando"
            @click="adicionar(kind)"
          />
        </div>
        <small :class="cheio ? 'pp__cheio' : 'eg__dica'">
          {{
            cheio
              ? t('acompanhamento.preparo.cheio', { max: limites.maxItens })
              : t('acompanhamento.preparo.contagem', {
                  n: itens.length,
                  max: limites.maxItens,
                })
          }}
        </small>
      </section>

      <p v-if="erroGeral" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erroGeral }}</span>
      </p>
    </form>

    <template #pe>
      <Button
        type="button"
        :label="t('cadastro.cancelar')"
        severity="secondary"
        outlined
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        v-if="preparo"
        type="submit"
        form="preparo-form"
        icon="ph ph-check"
        :label="t('cadastro.salvar')"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.pp {
  display: grid;
  gap: 18px;
}

.pp__intro {
  margin: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
  line-height: 1.5;
}

.pp__esqueleto {
  display: grid;
  gap: 10px;
}

.pp__lista {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Um fio entre os itens, nunca uma caixa por item: a caixa é a gaveta. */
.pp__item {
  display: grid;
  gap: 10px;
  padding: 14px 0;
}

.pp__item + .pp__item {
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.pp__item:first-child {
  padding-top: 0;
}

.pp__cabeca {
  display: flex;
  align-items: center;
  gap: 10px;
}

.pp__icone {
  display: inline-grid;
  flex: 0 0 auto;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: var(--app-veu, var(--superficie-2));
  color: var(--tinta);
  font-size: 16px;
}

.pp__nome {
  flex: 1 1 auto;
  min-width: 0;
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
}

.pp__acoes {
  display: inline-flex;
  flex: 0 0 auto;
  gap: 2px;
}

.pp__campos {
  display: grid;
  gap: 12px;
  grid-template-columns: minmax(0, 1fr);
  padding-inline-start: 38px;
}

.pp__campos:has(.pp__horas) {
  grid-template-columns: 8.5rem minmax(0, 1fr);
}

.pp__horas :deep(.p-inputnumber) {
  width: 100%;
}

.pp__item > small {
  padding-inline-start: 38px;
}

.pp__vazio {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.pp__vazio i {
  font-size: 18px;
}

.pp__adicionar {
  display: grid;
  gap: 8px;
  padding-top: 16px;
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.pp__opcoes {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.pp__cheio {
  color: var(--tinta);
  font-size: 12.5px;
  font-weight: 600;
}
</style>
