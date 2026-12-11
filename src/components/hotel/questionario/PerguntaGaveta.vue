<script setup lang="ts">
/**
 * Acrescentar ou editar uma pergunta do questionário da casa (spec B2): o texto (3 a 200), o tipo
 * de resposta (sim ou não, número, texto livre), se é obrigatória, a ajuda embaixo da pergunta e,
 * no número, a unidade, o mínimo e o máximo.
 *
 * A API grava a lista inteira (`PUT`, como a política): a gaveta recebe as perguntas da casa, põe
 * esta no lugar dela (ou no fim, quando é nova) e manda tudo. Salvo, fecha e devolve o questionário
 * que a API respondeu (`salvo`). Campo fora da regra fica vermelho, com o texto embaixo, e o cursor
 * vai até ele; o `QUESTIONARIO_INVALIDO` da API aponta o campo do mesmo jeito. O erro fica escrito
 * aqui dentro (o aviso do portal taparia o X da gaveta).
 */
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import SelectButton from 'primevue/selectbutton'
import Textarea from 'primevue/textarea'
import ToggleSwitch from 'primevue/toggleswitch'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  PERGUNTA_AJUDA_MAX,
  PERGUNTA_TEXTO_MAX,
  PERGUNTA_TEXTO_MIN,
  PERGUNTA_UNIDADE_MAX,
  salvarQuestionario,
  TIPOS_DE_PERGUNTA,
  type PerguntaDaCasa,
  type QuestionarioDaCasa,
} from '@/service/parceiro/hotel-questionario-service'

import {
  camposApontados,
  ICONE_DO_TIPO,
  perguntaDoRascunho,
  perguntaParaSalvar,
  problemasDaPergunta,
  rascunhoDe,
  rascunhoVazio,
  type CampoDaPergunta,
  type RascunhoDaPergunta,
} from './perguntas'
import { useRotulosDoQuestionario } from './useRotulosDoQuestionario'

const props = defineProps<{
  /** A pergunta em edição; `null` acrescenta uma nova no fim. */
  pergunta: PerguntaDaCasa | null
  /** Todas as perguntas da casa, na ordem: a API grava a lista inteira. */
  perguntas: PerguntaDaCasa[]
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ salvo: [questionario: QuestionarioDaCasa, criou: boolean] }>()

const { t } = useI18n()
const rotulos = useRotulosDoQuestionario()
const { parceiroQuery } = useParceiroPortal()

const rascunho = ref<RascunhoDaPergunta>(rascunhoVazio())
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
/** O que a API apontou (`QUESTIONARIO_INVALIDO`), campo a campo. */
const apontados = ref<Partial<Record<CampoDaPergunta, string>>>({})

watch(aberta, (agora) => {
  if (!agora) return
  rascunho.value = props.pergunta ? rascunhoDe(props.pergunta) : rascunhoVazio()
  tentou.value = false
  erro.value = ''
  apontados.value = {}
})

/* Mexeu no campo que a API apontou: o aviso dela sai. */
watch(
  rascunho,
  () => {
    if (Object.keys(apontados.value).length) apontados.value = {}
  },
  { deep: true },
)

const opcoesDeTipo = computed(() =>
  TIPOS_DE_PERGUNTA.map((valor) => ({
    valor,
    rotulo: rotulos.tipo(valor),
    icone: ICONE_DO_TIPO[valor],
  })),
)

const problemas = computed(() => problemasDaPergunta(rascunho.value))

function mensagem(campo: CampoDaPergunta) {
  if (apontados.value[campo]) return apontados.value[campo]
  if (!tentou.value) return ''
  switch (problemas.value[campo]) {
    case 'textoCurto':
      return t('questionarioDoHotel.gaveta.textoCurto', { min: PERGUNTA_TEXTO_MIN })
    case 'textoLongo':
      return t('questionarioDoHotel.gaveta.textoLongo', { max: PERGUNTA_TEXTO_MAX })
    case 'ajudaLonga':
      return t('questionarioDoHotel.gaveta.ajudaLonga', { max: PERGUNTA_AJUDA_MAX })
    case 'unidadeLonga':
      return t('questionarioDoHotel.gaveta.unidadeLonga', { max: PERGUNTA_UNIDADE_MAX })
    case 'maximoMenor':
      return t('questionarioDoHotel.gaveta.maximoMenor')
    default:
      return ''
  }
}

const ID_DO_CAMPO: Record<CampoDaPergunta, string> = {
  texto: 'pq-texto',
  tipo: 'pq-tipo',
  ajuda: 'pq-ajuda',
  unidade: 'pq-unidade',
  minimo: 'pq-minimo',
  maximo: 'pq-maximo',
}
const ORDEM: CampoDaPergunta[] = ['texto', 'tipo', 'unidade', 'minimo', 'maximo', 'ajuda']

/** Leva o cursor ao primeiro campo com problema (a gaveta rola até ele). */
async function irAoPrimeiroErro() {
  await nextTick()
  const campo = ORDEM.find((c) => mensagem(c))
  const elemento = campo ? document.getElementById(ID_DO_CAMPO[campo]) : null
  elemento?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  elemento?.focus()
}

async function salvar() {
  tentou.value = true
  erro.value = ''
  apontados.value = {}
  if (Object.keys(problemas.value).length) {
    void irAoPrimeiroErro()
    return
  }
  const editada = props.pergunta
  const nova = perguntaDoRascunho(rascunho.value, editada)
  const lista = props.perguntas.map(perguntaParaSalvar)
  const indice = editada ? props.perguntas.findIndex((p) => p.id === editada.id) : -1
  if (indice >= 0) lista[indice] = nova
  else lista.push(nova)
  const minha = indice >= 0 ? indice : lista.length - 1

  salvando.value = true
  try {
    const salvo = await salvarQuestionario(lista, parceiroQuery())
    aberta.value = false
    emit('salvo', salvo, !editada)
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cadastro.erros.salvar'))
    const daqui = camposApontados(err).filter((c) => c.indice === minha)
    if (lido.codigo === 'QUESTIONARIO_INVALIDO' && daqui.length) {
      apontados.value = Object.fromEntries(daqui.map((c) => [c.campo, lido.mensagem]))
      void irAoPrimeiroErro()
    } else {
      erro.value = lido.mensagem
    }
  } finally {
    salvando.value = false
  }
}

const numero = computed(() => rascunho.value.tipo === 'NUMERO')

const titulo = computed(() =>
  props.pergunta ? t('questionarioDoHotel.gaveta.editar') : t('questionarioDoHotel.gaveta.nova'),
)
</script>

<template>
  <CadastroGaveta v-model:visible="aberta" :titulo="titulo" icone="ph ph-clipboard-text">
    <form id="pergunta-da-casa" class="eg" novalidate @submit.prevent="salvar">
      <section class="eg__secao">
        <label class="eg__rotulo" for="pq-texto">{{ t('questionarioDoHotel.gaveta.texto') }}</label>
        <Textarea
          id="pq-texto"
          v-model="rascunho.texto"
          rows="2"
          auto-resize
          :maxlength="PERGUNTA_TEXTO_MAX"
          :placeholder="t('questionarioDoHotel.gaveta.textoExemplo')"
          :invalid="Boolean(mensagem('texto'))"
          :disabled="salvando"
          aria-describedby="pq-texto-ajuda"
          data-texto-da-pergunta
        />
        <small v-if="mensagem('texto')" id="pq-texto-ajuda" class="eg__invalido">{{
          mensagem('texto')
        }}</small>
        <small v-else id="pq-texto-ajuda" class="eg__dica">{{
          t('questionarioDoHotel.gaveta.textoDica')
        }}</small>
      </section>

      <section class="eg__secao">
        <span id="pq-tipo-rotulo" class="eg__rotulo">{{
          t('questionarioDoHotel.gaveta.tipo')
        }}</span>
        <SelectButton
          id="pq-tipo"
          v-model="rascunho.tipo"
          :options="opcoesDeTipo"
          option-label="rotulo"
          option-value="valor"
          :allow-empty="false"
          aria-labelledby="pq-tipo-rotulo"
          :disabled="salvando"
          class="pq__tipos"
          data-tipo-da-pergunta
        >
          <template #option="{ option }">
            <i :class="option.icone" aria-hidden="true" />
            <span>{{ option.rotulo }}</span>
          </template>
        </SelectButton>
        <small class="eg__dica">{{
          t(`questionarioDoHotel.gaveta.tipoDica.${rascunho.tipo}`)
        }}</small>
      </section>

      <template v-if="numero">
        <section class="eg__secao">
          <label class="eg__rotulo" for="pq-unidade">
            {{ t('questionarioDoHotel.gaveta.unidade') }}
            <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
          </label>
          <InputText
            id="pq-unidade"
            v-model="rascunho.unidade"
            :maxlength="PERGUNTA_UNIDADE_MAX"
            :placeholder="t('questionarioDoHotel.gaveta.unidadeExemplo')"
            :invalid="Boolean(mensagem('unidade'))"
            :disabled="salvando"
            aria-describedby="pq-unidade-ajuda"
          />
          <small v-if="mensagem('unidade')" id="pq-unidade-ajuda" class="eg__invalido">{{
            mensagem('unidade')
          }}</small>
        </section>
        <div class="eg__secao">
          <div class="eg__linha">
            <section class="eg__secao">
              <label class="eg__rotulo" for="pq-minimo">
                {{ t('questionarioDoHotel.gaveta.minimo') }}
                <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
              </label>
              <InputNumber
                v-model="rascunho.minimo"
                input-id="pq-minimo"
                :locale="rotulos.intl()"
                :max-fraction-digits="2"
                :invalid="Boolean(mensagem('minimo'))"
                :disabled="salvando"
              />
            </section>
            <section class="eg__secao">
              <label class="eg__rotulo" for="pq-maximo">
                {{ t('questionarioDoHotel.gaveta.maximo') }}
                <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
              </label>
              <InputNumber
                v-model="rascunho.maximo"
                input-id="pq-maximo"
                :locale="rotulos.intl()"
                :max-fraction-digits="2"
                :invalid="Boolean(mensagem('maximo'))"
                :disabled="salvando"
                aria-describedby="pq-faixa-ajuda"
              />
            </section>
          </div>
          <small
            v-if="mensagem('maximo') || mensagem('minimo')"
            id="pq-faixa-ajuda"
            class="eg__invalido"
            >{{ mensagem('maximo') || mensagem('minimo') }}</small
          >
          <small v-else id="pq-faixa-ajuda" class="eg__dica">{{
            t('questionarioDoHotel.gaveta.faixaDica')
          }}</small>
        </div>
      </template>

      <section class="eg__secao">
        <label class="pq__chave" for="pq-obrigatoria">
          <ToggleSwitch
            v-model="rascunho.obrigatoria"
            input-id="pq-obrigatoria"
            :disabled="salvando"
            data-obrigatoria
          />
          <span>
            <strong>{{ t('questionarioDoHotel.gaveta.obrigatoria') }}</strong>
            <small>{{
              rascunho.obrigatoria
                ? t('questionarioDoHotel.gaveta.obrigatoriaSim')
                : t('questionarioDoHotel.gaveta.obrigatoriaNao')
            }}</small>
          </span>
        </label>
      </section>

      <section class="eg__secao">
        <label class="eg__rotulo" for="pq-ajuda">
          {{ t('questionarioDoHotel.gaveta.ajuda') }}
          <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
        </label>
        <InputText
          id="pq-ajuda"
          v-model="rascunho.ajuda"
          :maxlength="PERGUNTA_AJUDA_MAX"
          :placeholder="t('questionarioDoHotel.gaveta.ajudaExemplo')"
          :invalid="Boolean(mensagem('ajuda'))"
          :disabled="salvando"
          aria-describedby="pq-ajuda-ajuda"
        />
        <small v-if="mensagem('ajuda')" id="pq-ajuda-ajuda" class="eg__invalido">{{
          mensagem('ajuda')
        }}</small>
        <small v-else id="pq-ajuda-ajuda" class="eg__dica">{{
          t('questionarioDoHotel.gaveta.ajudaDica')
        }}</small>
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
        form="pergunta-da-casa"
        icon="ph ph-check"
        :label="t('cadastro.salvar')"
        :loading="salvando"
        data-salvar-pergunta
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.pq__tipos {
  flex-wrap: wrap;
}

.pq__tipos :deep(.p-togglebutton-content) {
  gap: 8px;
}

.pq__chave {
  display: flex;
  align-items: center;
  gap: 12px;
  cursor: pointer;
}

.pq__chave :deep(.p-toggleswitch) {
  flex: 0 0 auto;
}

.pq__chave span {
  display: grid;
  gap: 2px;
}

.pq__chave strong {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
}

.pq__chave small {
  color: var(--tinta-2);
  font-size: 13px;
}
</style>
