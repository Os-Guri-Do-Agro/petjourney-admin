<script setup lang="ts">
/**
 * A alta da cirurgia (guia "Alta, liberação e histórico"; PJ-8CW620): da recuperação para a alta,
 * com as instruções que vão ao responsável, os cuidados, os dias até tirar os pontos (que viram o
 * retorno sugerido) e o destino: casa ou uma internação aberta do mesmo paciente.
 *
 * - **O que a API confere:** o checklist de depois completo e o fim da anestesia (409
 *   `CIRURGIA_CHECKLIST_INCOMPLETO` com `faltam`) e, com intercorrência grave, o contato com o
 *   responsável registrado depois dela (409 `CIRURGIA_GRAVE_SEM_CONTATO`). A gaveta lista o que
 *   falta, com o atalho para a seção.
 * - **A versão que a tela leu:** a ficha mudada em outro aparelho volta relida (409
 *   `CIRURGIA_ALTERADA`) e a pessoa dá a alta de novo.
 */
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import InputNumber from 'primevue/inputnumber'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import Textarea from 'primevue/textarea'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import {
  CUIDADOS,
  DESTINOS_DA_ALTA,
  darAlta,
  FALTA_DA_ANESTESIA,
  INSTRUCOES_DE_ALTA_MAX,
  INSTRUCOES_DE_ALTA_MIN,
  RETIRADA_DE_PONTOS_MAX,
  RETIRADA_DE_PONTOS_MIN,
  type Alta,
  type Cirurgia,
  type Cuidado,
} from '@/service/parceiro/cirurgia-service'
import { lerMapa } from '@/service/parceiro/internacao-service'

import { tamanho, type Secao } from './ficha-cirurgica'

const props = defineProps<{
  atendimentoId: string
  ficha: Cirurgia
  pacienteNome: string
  tratarAlterada: (err: unknown) => Promise<boolean>
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ gravou: [ficha: Cirurgia]; irPara: [secao: Secao] }>()

const { t } = useI18n()
const rotulos = useRotulosDoCadastro()
const { parceiroQuery } = useParceiroPortal()
const chaveador = criarChaveadorDeIdempotencia()

const destino = ref<Alta['destinoDaAlta']>('CASA')
const internacaoId = ref<string | null>(null)
const instrucoes = ref('')
const cuidados = ref<Cuidado[]>([])
const pontosEmDias = ref<number | null>(null)
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const erroDoDestino = ref('')
const faltam = ref<string[]>([])
const alterada = ref(false)

watch(aberta, (agora) => {
  if (!agora) return
  destino.value = 'CASA'
  internacaoId.value = null
  instrucoes.value = ''
  cuidados.value = []
  pontosEmDias.value = null
  tentou.value = false
  erro.value = ''
  erroDoDestino.value = ''
  faltam.value = []
  alterada.value = false
  internacoes.value = null
  chaveador.concluir()
})

const opcoesDeDestino = computed(() =>
  DESTINOS_DA_ALTA.map((valor) => ({ valor, rotulo: t(`cirurgia.alta.destino.${valor}`) })),
)

/* ------------------------------------------------- a internação aberta do mesmo paciente */

type Internacao = { id: string; rotulo: string }
const internacoes = ref<Internacao[] | null>(null)
const lendoInternacoes = ref(false)
const erroDasInternacoes = ref('')

async function lerInternacoes() {
  lendoInternacoes.value = true
  erroDasInternacoes.value = ''
  try {
    const mapa = await lerMapa(parceiroQuery())
    internacoes.value = mapa.leitos
      .filter((c) => c.internacao?.paciente.id === props.ficha.pacienteId)
      .map((c) => ({
        id: c.internacao!.id,
        rotulo: t('cirurgia.alta.gaveta.leito', {
          leito: c.leito.nome,
          dia: rotulos.dia(c.internacao!.entradaEm.slice(0, 10)),
        }),
      }))
    if (internacoes.value.length === 1) internacaoId.value = internacoes.value[0]!.id
  } catch (err) {
    internacoes.value = []
    erroDasInternacoes.value = lerErroDoCadastro(
      err,
      t('cirurgia.alta.gaveta.erroInternacoes'),
    ).mensagem
  } finally {
    lendoInternacoes.value = false
  }
}

watch(destino, (agora) => {
  erroDoDestino.value = ''
  if (agora === 'INTERNACAO' && internacoes.value === null) void lerInternacoes()
})

/* ---------------------------------------------------------------------------- validar */

const nInstrucoes = computed(() => tamanho(instrucoes.value))
const instrucoesInvalidas = computed(
  () => nInstrucoes.value < INSTRUCOES_DE_ALTA_MIN || nInstrucoes.value > INSTRUCOES_DE_ALTA_MAX,
)
const semInternacao = computed(() => destino.value === 'INTERNACAO' && !internacaoId.value)
const pontosInvalidos = computed(
  () =>
    pontosEmDias.value != null &&
    (pontosEmDias.value < RETIRADA_DE_PONTOS_MIN || pontosEmDias.value > RETIRADA_DE_PONTOS_MAX),
)

function alternar(cuidado: Cuidado, marcado: boolean) {
  cuidados.value = marcado
    ? CUIDADOS.filter((c) => c === cuidado || cuidados.value.includes(c))
    : cuidados.value.filter((c) => c !== cuidado)
}

/* -------------------------------------------------------------------------- o que falta */

function fraseDaFalta(codigo: string) {
  return codigo === FALTA_DA_ANESTESIA
    ? t('cirurgia.alta.gaveta.anestesiaSemFim')
    : t(`cirurgia.checklist.item.${codigo}`)
}

const faltaAnestesia = computed(() => faltam.value.includes(FALTA_DA_ANESTESIA))
const faltaChecklist = computed(() => faltam.value.some((c) => c !== FALTA_DA_ANESTESIA))

function irPara(secao: Secao) {
  aberta.value = false
  emit('irPara', secao)
}

/* ---------------------------------------------------------------------------- gravar */

async function confirmar() {
  tentou.value = true
  erro.value = ''
  erroDoDestino.value = ''
  faltam.value = []
  if (instrucoesInvalidas.value || semInternacao.value || pontosInvalidos.value) return
  salvando.value = true
  const corpo: Alta = {
    versao: props.ficha.versao,
    destinoDaAlta: destino.value,
    ...(destino.value === 'INTERNACAO' && internacaoId.value
      ? { internacaoId: internacaoId.value }
      : {}),
    instrucoesDeAlta: instrucoes.value.trim(),
    ...(cuidados.value.length ? { cuidados: [...cuidados.value] } : {}),
    ...(pontosEmDias.value != null ? { retiradaDePontosEmDias: pontosEmDias.value } : {}),
  }
  try {
    const nova = await darAlta(props.atendimentoId, corpo, chaveador.para(corpo), parceiroQuery())
    chaveador.concluir()
    aberta.value = false
    emit('gravou', nova)
  } catch (err) {
    if (await props.tratarAlterada(err)) {
      alterada.value = true
      return
    }
    const lido = lerErroDoCadastro(err, t('cirurgia.alta.gaveta.erro'))
    const detalhes = err instanceof ApiError ? (err.detalhes ?? {}) : {}
    if (lido.codigo === 'CIRURGIA_CHECKLIST_INCOMPLETO' && Array.isArray(detalhes.faltam)) {
      faltam.value = detalhes.faltam as string[]
    }
    if (lido.codigo === 'CIRURGIA_ALTA_INVALIDA') erroDoDestino.value = lido.mensagem
    else erro.value = lido.mensagem
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('cirurgia.alta.gaveta.titulo', { pet: pacienteNome })"
    icone="ph ph-house-line"
    largura="36rem"
  >
    <form id="cirurgia-alta" class="eg" novalidate @submit.prevent="confirmar">
      <p class="eg__dica">{{ t('cirurgia.alta.gaveta.dica') }}</p>

      <p v-if="alterada" class="eg__aviso" role="alert">
        <i class="ph ph-arrows-clockwise" aria-hidden="true" />
        <span>{{ t('cirurgia.alta.gaveta.alterada') }}</span>
      </p>

      <section class="eg__secao">
        <span id="al-destino-rotulo" class="eg__rotulo">{{
          t('cirurgia.alta.gaveta.destino')
        }}</span>
        <SelectButton
          v-model="destino"
          :options="opcoesDeDestino"
          option-label="rotulo"
          option-value="valor"
          :allow-empty="false"
          aria-labelledby="al-destino-rotulo"
          :disabled="salvando"
        />
        <template v-if="destino === 'INTERNACAO'">
          <p v-if="lendoInternacoes" class="eg__dica">
            {{ t('cirurgia.alta.gaveta.lendoInternacoes') }}
          </p>
          <template v-else-if="internacoes?.length">
            <label class="eg__rotulo" for="al-internacao">{{
              t('cirurgia.alta.gaveta.internacao')
            }}</label>
            <Select
              v-model="internacaoId"
              input-id="al-internacao"
              :options="internacoes"
              option-label="rotulo"
              option-value="id"
              :placeholder="t('cirurgia.anestesia.gaveta.escolher')"
              :invalid="tentou && semInternacao"
              :disabled="salvando"
            />
          </template>
          <p v-else-if="erroDasInternacoes" class="eg__erro" role="alert">
            <i class="ph ph-warning-circle" aria-hidden="true" />
            <span>{{ erroDasInternacoes }}</span>
          </p>
          <p v-else-if="internacoes" class="eg__aviso">
            <i class="ph ph-bed" aria-hidden="true" />
            <span>
              {{ t('cirurgia.alta.gaveta.semInternacao', { pet: pacienteNome }) }}
              <RouterLink to="/clinica/internacao">{{
                t('cirurgia.alta.gaveta.abrirInternacao')
              }}</RouterLink>
            </span>
          </p>
        </template>
        <small v-if="erroDoDestino" class="eg__invalido" role="alert">{{ erroDoDestino }}</small>
        <small v-else-if="tentou && semInternacao && internacoes?.length" class="eg__invalido">
          {{ t('cirurgia.alta.gaveta.escolherInternacao') }}
        </small>
      </section>

      <section class="eg__secao">
        <label class="eg__rotulo" for="al-instrucoes">{{
          t('cirurgia.alta.gaveta.instrucoes')
        }}</label>
        <Textarea
          id="al-instrucoes"
          v-model="instrucoes"
          rows="5"
          auto-resize
          :maxlength="INSTRUCOES_DE_ALTA_MAX"
          :invalid="tentou && instrucoesInvalidas"
          :disabled="salvando"
        />
        <small class="eg__dica" :class="{ eg__invalido: tentou && instrucoesInvalidas }">
          {{
            t('cirurgia.alta.gaveta.instrucoesDica', {
              min: INSTRUCOES_DE_ALTA_MIN,
              max: INSTRUCOES_DE_ALTA_MAX.toLocaleString(rotulos.intl()),
              n: nInstrucoes,
            })
          }}
        </small>
      </section>

      <section class="eg__secao">
        <span class="eg__rotulo">
          {{ t('cirurgia.alta.gaveta.cuidados') }}
          <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
        </span>
        <div class="al__cuidados">
          <label v-for="c in CUIDADOS" :key="c" class="al__cuidado" :for="`al-cuidado-${c}`">
            <Checkbox
              :model-value="cuidados.includes(c)"
              :input-id="`al-cuidado-${c}`"
              binary
              :disabled="salvando"
              @update:model-value="(v: boolean) => alternar(c, v)"
            />
            <span>{{ t(`cirurgia.alta.cuidado.${c}`) }}</span>
          </label>
        </div>
      </section>

      <section class="eg__secao">
        <label class="eg__rotulo" for="al-pontos">
          {{ t('cirurgia.alta.gaveta.pontos') }}
          <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
        </label>
        <InputNumber
          v-model="pontosEmDias"
          input-id="al-pontos"
          class="al__pontos"
          :min="RETIRADA_DE_PONTOS_MIN"
          :max="RETIRADA_DE_PONTOS_MAX"
          :use-grouping="false"
          :invalid="tentou && pontosInvalidos"
          :disabled="salvando"
        />
        <small class="eg__dica">
          {{
            t('cirurgia.alta.gaveta.pontosDica', {
              min: RETIRADA_DE_PONTOS_MIN,
              max: RETIRADA_DE_PONTOS_MAX,
            })
          }}
        </small>
      </section>

      <!-- O que a API disse que falta: o checklist de depois e o fim da anestesia. -->
      <section v-if="faltam.length" class="eg__secao al__faltam" role="alert">
        <span class="eg__rotulo">{{ t('cirurgia.alta.gaveta.faltam') }}</span>
        <ul>
          <li v-for="codigo in faltam" :key="codigo">
            <i class="ph ph-warning-circle" aria-hidden="true" />
            <span>{{ fraseDaFalta(codigo) }}</span>
          </li>
        </ul>
        <span class="al__atalhos">
          <Button
            v-if="faltaChecklist"
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-clipboard-text"
            :label="t('cirurgia.alta.gaveta.abrirChecklist')"
            @click="irPara('CHECKLIST')"
          />
          <Button
            v-if="faltaAnestesia"
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-syringe"
            :label="t('cirurgia.alta.gaveta.abrirAnestesia')"
            @click="irPara('ANESTESIA')"
          />
        </span>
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
        :label="t('cirurgia.cancelar')"
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="cirurgia-alta"
        icon="ph ph-house-line"
        :label="t('cirurgia.alta.gaveta.confirmar')"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.al__cuidados {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 16px;
}

.al__cuidado {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--tinta);
  font-size: 14px;
  cursor: pointer;
}

.al__pontos {
  max-width: 9rem;
}

.al__faltam ul {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.al__faltam li {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--atencao-tinta);
  font-size: 14px;
}

.al__atalhos {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
</style>
