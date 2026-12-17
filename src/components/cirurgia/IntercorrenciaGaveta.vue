<script setup lang="ts">
/**
 * Registrar uma intercorrência (guia "Anestesia, fármacos e monitoração"; PJ-T5R6YP): quando, o tipo,
 * a gravidade, a conduta e o desfecho. Não se edita depois.
 *
 * - A **grave** trava a alta e a liberação ao app até alguém registrar o contato com o responsável:
 *   a gaveta avisa antes de gravar.
 * - A **conduta** que cita um fármaco do catálogo passa pela alergia e pela espécie (422
 *   `CONFIRMACAO_PENDENTE`, com o "estou ciente" só neste salvamento); o controlado citado sem
 *   registro dá 409 `CIRURGIA_CONTROLADO_SEM_REGISTRO`, com a mensagem da API no campo.
 */
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import Textarea from 'primevue/textarea'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { ApiError } from '@/service/api'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  CONDUTA_MAX,
  CONDUTA_MIN,
  DESFECHO_MAX,
  GRAVIDADES,
  registrarIntercorrencia,
  TIPOS_DE_INTERCORRENCIA,
  type Cirurgia,
  type Gravidade,
  type NovaIntercorrencia,
  type TipoDaIntercorrencia,
} from '@/service/parceiro/cirurgia-service'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'

import {
  CONFIRMACAO_DO_TEXTO,
  confirmacoesMarcadas,
  isoDoQuando,
  quandoInvalido,
  tamanho,
  type ModoDoQuando,
} from './ficha-cirurgica'
import QuandoFoi from './QuandoFoi.vue'

const props = defineProps<{ atendimentoId: string }>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ gravou: [ficha: Cirurgia] }>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const chaveador = criarChaveadorDeIdempotencia()

const modoQuando = ref<ModoDoQuando>('AGORA')
const hora = ref<Date | null>(null)
const tipo = ref<TipoDaIntercorrencia | null>(null)
const gravidade = ref<Gravidade | null>(null)
const conduta = ref('')
const desfecho = ref('')

type Pendencia = { aviso: string; texto: string }
const pendencias = ref<Pendencia[]>([])
const ciente = ref<Record<string, boolean>>({})
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const erroDaConduta = ref('')
const erroDoHorario = ref('')

watch(aberta, (agora) => {
  if (!agora) return
  modoQuando.value = 'AGORA'
  hora.value = null
  tipo.value = null
  gravidade.value = null
  conduta.value = ''
  desfecho.value = ''
  pendencias.value = []
  ciente.value = {}
  tentou.value = false
  erro.value = ''
  erroDaConduta.value = ''
  erroDoHorario.value = ''
  chaveador.concluir()
})

/* A conferência é do texto: mudar a conduta pede confirmar de novo. */
watch(conduta, () => {
  pendencias.value = []
  ciente.value = {}
  erroDaConduta.value = ''
})

const opcoesDeTipo = computed(() =>
  TIPOS_DE_INTERCORRENCIA.map((valor) => ({
    valor,
    rotulo: t(`cirurgia.intercorrencia.tipo.${valor}`),
  })),
)
const opcoesDeGravidade = computed(() =>
  GRAVIDADES.map((valor) => ({ valor, rotulo: t(`cirurgia.intercorrencia.gravidade.${valor}`) })),
)

const condutaCurta = computed(() => tamanho(conduta.value) < CONDUTA_MIN)
const valido = computed(
  () =>
    Boolean(tipo.value && gravidade.value) &&
    !condutaCurta.value &&
    !quandoInvalido(modoQuando.value, hora.value),
)
const faltaCiente = computed(() => pendencias.value.some((p) => !ciente.value[p.aviso]))

function lista(valor: unknown) {
  return Array.isArray(valor) ? valor.filter((x) => typeof x === 'string').join(', ') : ''
}

function textoDoAviso(aviso: string, detalhes: Readonly<Record<string, unknown>>) {
  if (aviso === 'ALERGIA') {
    return t('cirurgia.aviso.alergiaNoTexto', { farmacos: lista(detalhes.farmacos) })
  }
  if (aviso === 'ESPECIE_PROIBIDA') {
    return t('cirurgia.aviso.especieNoTexto', { farmacos: lista(detalhes.farmacos) })
  }
  return t('atendimento.receita.aviso.outro')
}

async function registrar() {
  tentou.value = true
  erro.value = ''
  erroDaConduta.value = ''
  erroDoHorario.value = ''
  if (!valido.value || faltaCiente.value) return
  salvando.value = true
  const texto = desfecho.value.trim()
  const corpo: NovaIntercorrencia = {
    em: isoDoQuando(modoQuando.value, hora.value)!,
    tipo: tipo.value!,
    gravidade: gravidade.value!,
    conduta: conduta.value.trim(),
    ...(texto ? { desfecho: texto } : {}),
    ...confirmacoesMarcadas(
      pendencias.value.map((p) => p.aviso),
      ciente.value,
      CONFIRMACAO_DO_TEXTO,
    ),
  }
  try {
    const nova = await registrarIntercorrencia(
      props.atendimentoId,
      corpo,
      chaveador.para({ ...corpo, em: undefined }),
      parceiroQuery(),
    )
    chaveador.concluir()
    aberta.value = false
    emit('gravou', nova)
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cirurgia.intercorrencia.gaveta.erro'))
    const detalhes = err instanceof ApiError ? err.detalhes : {}
    switch (lido.codigo) {
      case 'CONFIRMACAO_PENDENTE': {
        const avisos = Array.isArray(detalhes.avisos) ? (detalhes.avisos as string[]) : []
        pendencias.value = avisos.map((aviso) => ({ aviso, texto: textoDoAviso(aviso, detalhes) }))
        ciente.value = {}
        await nextTick()
        document.querySelector('.ig__pendencias')?.scrollIntoView({ block: 'nearest' })
        return
      }
      case 'CIRURGIA_CONTROLADO_SEM_REGISTRO':
      case 'CIRURGIA_TEXTO_LONGO_DEMAIS':
      case 'CIRURGIA_FARMACOS_CITADOS_DEMAIS':
        erroDaConduta.value = lido.mensagem
        return
      case 'CIRURGIA_HORARIO_INVALIDO':
        erroDoHorario.value = lido.mensagem
        return
      default:
        erro.value = lido.mensagem
    }
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('cirurgia.intercorrencia.gaveta.titulo')"
    icone="ph ph-warning-diamond"
    largura="34rem"
  >
    <form id="cirurgia-intercorrencia" class="eg" novalidate @submit.prevent="registrar">
      <QuandoFoi
        id="ig-quando"
        v-model:modo="modoQuando"
        v-model:hora="hora"
        :rotulo="t('cirurgia.intercorrencia.gaveta.quando')"
        :tentou="tentou"
        :erro="erroDoHorario"
        :disabled="salvando"
      />

      <section class="eg__secao">
        <label class="eg__rotulo" for="ig-tipo">{{
          t('cirurgia.intercorrencia.gaveta.tipo')
        }}</label>
        <Select
          v-model="tipo"
          input-id="ig-tipo"
          :options="opcoesDeTipo"
          option-label="rotulo"
          option-value="valor"
          :placeholder="t('cirurgia.anestesia.gaveta.escolher')"
          :invalid="tentou && !tipo"
          :disabled="salvando"
        />
        <small v-if="tentou && !tipo" class="eg__invalido">
          {{ t('cirurgia.intercorrencia.gaveta.semTipo') }}
        </small>
      </section>

      <section class="eg__secao">
        <span id="ig-gravidade-rotulo" class="eg__rotulo">
          {{ t('cirurgia.intercorrencia.gaveta.gravidade') }}
        </span>
        <SelectButton
          v-model="gravidade"
          :class="gravidade ? `ig__gravidade--${gravidade.toLowerCase()}` : ''"
          :options="opcoesDeGravidade"
          option-label="rotulo"
          option-value="valor"
          aria-labelledby="ig-gravidade-rotulo"
          :invalid="tentou && !gravidade"
          :disabled="salvando"
        />
        <small v-if="tentou && !gravidade" class="eg__invalido">
          {{ t('cirurgia.intercorrencia.gaveta.semGravidade') }}
        </small>
        <p v-if="gravidade === 'GRAVE'" class="eg__aviso">
          <i class="ph ph-phone" aria-hidden="true" />
          <span>{{ t('cirurgia.intercorrencia.gaveta.graveAviso') }}</span>
        </p>
      </section>

      <section class="eg__secao">
        <label class="eg__rotulo" for="ig-conduta">
          {{ t('cirurgia.intercorrencia.gaveta.conduta') }}
        </label>
        <Textarea
          id="ig-conduta"
          v-model="conduta"
          rows="3"
          auto-resize
          :maxlength="CONDUTA_MAX"
          :invalid="(tentou && condutaCurta) || Boolean(erroDaConduta)"
          :disabled="salvando"
        />
        <small v-if="erroDaConduta" class="eg__invalido" role="alert">{{ erroDaConduta }}</small>
        <small v-else :class="tentou && condutaCurta ? 'eg__invalido' : 'eg__dica'">
          {{
            t('cirurgia.intercorrencia.gaveta.condutaDica', {
              min: CONDUTA_MIN,
              max: CONDUTA_MAX,
              n: tamanho(conduta),
            })
          }}
        </small>
      </section>

      <section class="eg__secao">
        <label class="eg__rotulo" for="ig-desfecho">
          {{ t('cirurgia.intercorrencia.gaveta.desfecho') }}
          <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
        </label>
        <Textarea
          id="ig-desfecho"
          v-model="desfecho"
          rows="2"
          auto-resize
          :maxlength="DESFECHO_MAX"
          :disabled="salvando"
        />
      </section>

      <section v-if="pendencias.length" class="eg__secao ig__pendencias">
        <span class="eg__rotulo">{{ t('cirurgia.confirme') }}</span>
        <label
          v-for="item in pendencias"
          :key="item.aviso"
          class="ig__marcar"
          :for="`ig-ciente-${item.aviso}`"
        >
          <Checkbox
            v-model="ciente[item.aviso]"
            :input-id="`ig-ciente-${item.aviso}`"
            binary
            :disabled="salvando"
          />
          <span>{{ item.texto }}</span>
        </label>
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
        form="cirurgia-intercorrencia"
        icon="ph ph-check"
        :label="t('cirurgia.intercorrencia.gaveta.registrar')"
        :loading="salvando"
        :disabled="faltaCiente"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
/*
 * A gravidade escolhida leva o pastel e a tinta do estado (como a ocorrência do hotel): âmbar a
 * moderada, vermelho a grave; a leve fica na cor da ação.
 */
.ig__gravidade--moderada {
  --segmento-escolhido-fundo: var(--atencao-fundo);
  --segmento-escolhido-tinta: var(--atencao-tinta);
  --segmento-escolhido-contorno: inset 0 0 0 1px var(--atencao-tinta);
}

.ig__gravidade--grave {
  --segmento-escolhido-fundo: var(--risco-fundo);
  --segmento-escolhido-tinta: var(--risco-tinta);
  --segmento-escolhido-contorno: inset 0 0 0 1px var(--risco-tinta);
}

.ig__pendencias {
  padding: 12px 14px;
  border: 1px solid var(--linha);
  border-radius: var(--raio-controle);
  background: color-mix(in oklab, var(--atencao-fundo) 45%, transparent);
}

.ig__marcar {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.45;
  cursor: pointer;
}
</style>
