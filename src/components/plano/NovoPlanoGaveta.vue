<script setup lang="ts">
/**
 * Criar o plano de acompanhamento do paciente (PJ-7I6JYD; guia `plano-cronico.md`, "Plano"), no
 * atendimento ou na ficha.
 *
 * A pessoa escolhe o modelo entre os usáveis para a espécie (`pacientes/:id/planos-modelo`, os da
 * clínica e os seus). No atendimento, o modelo ligado a um diagnóstico dele vem `sugerido`: só
 * destaque, nada vem escolhido, quem decide é o veterinário. O plano nasce em rascunho com o nome
 * que o responsável lê no app (sem nome, o padrão "Plano de acompanhamento"; nunca o nome do modelo
 * nem o diagnóstico), o início (padrão: hoje na clínica) e o diagnóstico, que fica só para a equipe.
 *
 * Erros pela `codigo`: o modelo mudou (`PLANO_MODELO_ALTERADO`, relê a lista), o paciente já tem um
 * plano vivo deste modelo (`PLANO_JA_VIVO_DO_MODELO`, oferece abrir), 5 planos vivos, espécie.
 */
import AutoComplete from 'primevue/autocomplete'
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import InputText from 'primevue/inputtext'
import RadioButton from 'primevue/radiobutton'
import Select from 'primevue/select'
import Skeleton from 'primevue/skeleton'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useListaAoClicar } from '@/components/cadastro/useListaAoClicar'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import { buscarDiagnosticos, type Diagnostico } from '@/service/parceiro/catalogos-service'
import {
  criarPlanoDoAtendimento,
  criarPlanoDoPaciente,
  LIMITES_DO_PLANO,
  modelosUsaveisDoPaciente,
  type ModeloDePlanoUsavel,
  type PlanoDeAcompanhamento,
} from '@/service/parceiro/planos-service'

import { useRotulosDoPlano } from './useRotulosDoPlano'

export type DiagnosticoDoAtendimento = {
  id: string
  codigo: string | null
  descricao: string
}

const props = defineProps<{
  pacienteId: string
  /** No atendimento: o plano nasce dele e o diagnóstico é um dos dele. */
  atendimentoId?: string | null
  diagnosticos?: readonly DiagnosticoDoAtendimento[]
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ criado: [plano: PlanoDeAcompanhamento] }>()

const { t } = useI18n()
const { store, parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoPlano()
const chaveador = criarChaveadorDeIdempotencia()
const L = LIMITES_DO_PLANO

const doAtendimento = computed(() => Boolean(props.atendimentoId))

/* ------------------------------------------------------------------------------ os modelos */

const modelos = ref<ModeloDePlanoUsavel[]>([])
const carregando = ref(false)
const erroDosModelos = ref('')

async function carregarModelos() {
  carregando.value = true
  erroDosModelos.value = ''
  try {
    const lista = await modelosUsaveisDoPaciente(
      props.pacienteId,
      { atendimentoId: props.atendimentoId },
      parceiroQuery(),
    )
    /* O sugerido sobe para o topo; a ordem da clínica segue no resto. Nada vem escolhido. */
    modelos.value = [
      ...lista.itens.filter((modelo) => modelo.sugerido),
      ...lista.itens.filter((modelo) => !modelo.sugerido),
    ]
    if (modeloId.value && !modelos.value.some((modelo) => modelo.id === modeloId.value)) {
      modeloId.value = null
    }
  } catch (err) {
    erroDosModelos.value = lerErroDoCadastro(err, t('planoCronico.novo.modelosErro')).mensagem
  } finally {
    carregando.value = false
  }
}

/** Sem modelo: o atalho para criar um, nos da clínica (quem gere o catálogo) ou nos seus. */
const atalhoDosModelos = computed(() =>
  store.temPermissao('catalogo.gerir')
    ? '/clinica/planos-modelo?novo=1'
    : '/clinica/meus-planos-modelo?novo=1',
)

/* --------------------------------------------------------------------------- o formulário */

const modeloId = ref<string | null>(null)
const rotulo = ref('')
const inicio = ref<Date | null>(null)
const inicioMexido = ref(false)
const diagnosticoId = ref<string | null>(null)
const diagnosticoDoPaciente = ref<Diagnostico | string | null>(null)
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const outroPlanoId = ref<string | null>(null)

watch(aberta, (agora) => {
  if (!agora) return
  modeloId.value = null
  rotulo.value = ''
  inicio.value = new Date()
  inicioMexido.value = false
  diagnosticoId.value = props.diagnosticos?.[0]?.id ?? null
  diagnosticoDoPaciente.value = null
  tentou.value = false
  erro.value = ''
  outroPlanoId.value = null
  chaveador.concluir()
  void carregarModelos()
})

const modelo = computed(() => modelos.value.find((item) => item.id === modeloId.value) ?? null)

/* O modelo ligado a um diagnóstico do atendimento puxa esse diagnóstico (a pessoa pode trocar). */
watch(modelo, (escolhido) => {
  const codigo = escolhido?.diagnosticoCodigo
  const doModelo = codigo ? props.diagnosticos?.find((item) => item.codigo === codigo) : undefined
  if (doModelo) diagnosticoId.value = doModelo.id
})

const opcoesDeDiagnostico = computed(() => [
  ...(props.diagnosticos ?? []).map((item) => ({
    valor: item.id as string | null,
    rotulo: [item.codigo, item.descricao].filter(Boolean).join(' · '),
  })),
  { valor: null, rotulo: t('planoCronico.novo.semDiagnostico') },
])

/* Sem atendimento: o diagnóstico do catálogo ou o texto livre (o crônico que veio de fora). */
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

function rotuloDoDiagnostico(item: Diagnostico | string) {
  return typeof item === 'string' ? item : `${item.codigo} · ${item.descricao}`
}

function aoMexerNoInicio(valor: Date | Date[] | (Date | null)[] | null | undefined) {
  inicio.value = valor instanceof Date ? valor : null
  inicioMexido.value = true
}

function paraCivil(data: Date) {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(
    data.getDate(),
  ).padStart(2, '0')}`
}

const rotuloValido = computed(() => [...rotulo.value.trim()].length <= L.rotulo)

/* ---------------------------------------------------------------------------------- salvar */

function corpoComum() {
  const escolhido = modelo.value!
  return {
    modeloId: escolhido.id,
    versaoDoModelo: escolhido.versao,
    ...(rotulo.value.trim() ? { rotulo: rotulo.value.trim() } : {}),
    /* Sem mexer no início, a API usa hoje na clínica (o computador pode estar em outro fuso). */
    ...(inicioMexido.value && inicio.value ? { iniciadoEm: paraCivil(inicio.value) } : {}),
  }
}

function corpoDoPaciente() {
  const valor = diagnosticoDoPaciente.value
  if (!valor) return corpoComum()
  if (typeof valor === 'string') {
    return valor.trim()
      ? { ...corpoComum(), diagnosticoTexto: valor.trim().slice(0, 200) }
      : corpoComum()
  }
  return { ...corpoComum(), diagnosticoTexto: valor.descricao, diagnosticoCodigo: valor.codigo }
}

async function salvar() {
  tentou.value = true
  erro.value = ''
  outroPlanoId.value = null
  if (!modelo.value || !rotuloValido.value) return

  salvando.value = true
  try {
    let plano: PlanoDeAcompanhamento
    if (props.atendimentoId) {
      const corpo = {
        ...corpoComum(),
        ...(diagnosticoId.value ? { diagnosticoId: diagnosticoId.value } : {}),
      }
      plano = await criarPlanoDoAtendimento(
        props.atendimentoId,
        corpo,
        chaveador.para(corpo),
        parceiroQuery(),
      )
    } else {
      const corpo = corpoDoPaciente()
      plano = await criarPlanoDoPaciente(
        props.pacienteId,
        corpo,
        chaveador.para(corpo),
        parceiroQuery(),
      )
    }
    chaveador.concluir()
    aberta.value = false
    emit('criado', plano)
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cadastro.erros.salvar'))
    erro.value = lido.mensagem
    if (lido.codigo === 'PLANO_MODELO_ALTERADO') void carregarModelos()
    if (lido.codigo === 'PLANO_JA_VIVO_DO_MODELO' && err instanceof ApiError) {
      const id = err.detalhes.planoId
      outroPlanoId.value = typeof id === 'string' ? id : null
    }
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('planoCronico.novo.titulo')"
    icone="ph ph-path"
    largura="36rem"
  >
    <form id="novo-plano" class="eg np" novalidate @submit.prevent="salvar">
      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
        <RouterLink v-if="outroPlanoId" :to="`/clinica/planos/${outroPlanoId}`" class="np__link">
          {{ t('planoCronico.plano.abrirOutro') }}
        </RouterLink>
      </p>

      <!-- O modelo: o sugerido em destaque, nada escolhido. -->
      <section class="eg__grupo" aria-labelledby="np-modelo">
        <h3 id="np-modelo" class="eg__grupo-titulo">{{ t('planoCronico.novo.modelo') }}</h3>

        <div v-if="carregando && !modelos.length" class="np__esqueleto" aria-busy="true">
          <Skeleton v-for="n in 3" :key="n" height="3.2rem" />
        </div>
        <p v-else-if="erroDosModelos" class="eg__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erroDosModelos }}</span>
        </p>
        <div v-else-if="!modelos.length" class="np__sem-modelos">
          <p class="eg__dica">{{ t('planoCronico.novo.semModelos') }}</p>
          <RouterLink :to="atalhoDosModelos" class="np__link">
            <i class="ph ph-plus" aria-hidden="true" />
            {{ t('planoCronico.novo.criarModelo') }}
          </RouterLink>
        </div>
        <div v-else class="np__modelos" role="radiogroup" aria-labelledby="np-modelo">
          <label
            v-for="item in modelos"
            :key="item.id"
            class="np__modelo"
            :class="{ 'np__modelo--escolhido': modeloId === item.id }"
          >
            <RadioButton
              v-model="modeloId"
              :input-id="`np-modelo-${item.id}`"
              :value="item.id"
              name="np-modelo"
              :disabled="salvando"
            />
            <span class="np__modelo-texto">
              <span class="np__modelo-nome">
                {{ item.nome }}
                <span v-if="item.sugerido" class="ui-selo ui-selo--clinica">
                  <i class="ph ph-sparkle" aria-hidden="true" />
                  {{ t('planoCronico.novo.sugerido') }}
                </span>
              </span>
              <span class="np__modelo-meta">
                {{
                  [
                    rotulos.passosNoPlano(item.passosNoPlano),
                    item.escopo === 'PESSOAL' ? t('planoCronico.novo.seu') : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')
                }}
              </span>
              <span class="np__modelo-passos">{{ rotulos.resumoDosPassos(item) }}</span>
            </span>
          </label>
        </div>
        <small v-if="tentou && !modelo && modelos.length" class="eg__invalido">
          {{ t('planoCronico.novo.escolhaUmModelo') }}
        </small>
      </section>

      <!-- O plano: o nome no app, o início e o diagnóstico (só da equipe). -->
      <section class="eg__grupo" aria-labelledby="np-plano">
        <h3 id="np-plano" class="eg__grupo-titulo">{{ t('planoCronico.novo.oPlano') }}</h3>

        <div class="eg__secao">
          <label class="eg__rotulo" for="np-rotulo">
            {{ t('planoCronico.novo.rotulo') }}
            <span class="eg__opcional">{{ t('planoCronico.modelo.opcional') }}</span>
          </label>
          <InputText
            id="np-rotulo"
            v-model="rotulo"
            :maxlength="L.rotulo"
            :placeholder="t('planoCronico.novo.rotuloExemplo')"
            :disabled="salvando"
          />
          <small class="eg__dica np__app">
            <i class="ph ph-device-mobile" aria-hidden="true" />
            {{ t('planoCronico.novo.rotuloDica', { padrao: t('planoCronico.plano.titulo') }) }}
          </small>
        </div>

        <div class="eg__secao">
          <label class="eg__rotulo" for="np-inicio">{{ t('planoCronico.novo.inicio') }}</label>
          <DatePicker
            :model-value="inicio"
            input-id="np-inicio"
            show-icon
            icon-display="input"
            :disabled="salvando"
            class="np__data"
            @update:model-value="aoMexerNoInicio"
          />
          <small class="eg__dica">{{ t('planoCronico.novo.inicioDica') }}</small>
        </div>

        <div v-if="doAtendimento" class="eg__secao">
          <label class="eg__rotulo" for="np-diagnostico">
            {{ t('planoCronico.novo.diagnostico') }}
          </label>
          <Select
            v-model="diagnosticoId"
            input-id="np-diagnostico"
            :options="opcoesDeDiagnostico"
            option-label="rotulo"
            option-value="valor"
            :disabled="salvando"
            fluid
          />
          <small class="eg__dica np__app">
            <i class="ph ph-lock-simple" aria-hidden="true" />
            {{ t('planoCronico.novo.diagnosticoDica') }}
          </small>
        </div>
        <div v-else class="eg__secao">
          <label class="eg__rotulo" for="np-diagnostico">
            {{ t('planoCronico.novo.diagnostico') }}
            <span class="eg__opcional">{{ t('planoCronico.modelo.opcional') }}</span>
          </label>
          <AutoComplete
            ref="campoDoDiagnostico"
            v-model="diagnosticoDoPaciente"
            input-id="np-diagnostico"
            :suggestions="sugestoes"
            :option-label="rotuloDoDiagnostico"
            :placeholder="t('planoCronico.modelo.diagnosticoExemplo')"
            :disabled="salvando"
            fluid
            @complete="buscar"
            @focus="abrirLista"
          />
          <small class="eg__dica np__app">
            <i class="ph ph-lock-simple" aria-hidden="true" />
            {{ t('planoCronico.novo.diagnosticoDica') }}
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
        form="novo-plano"
        icon="ph ph-check"
        :label="t('planoCronico.novo.criar')"
        :loading="salvando"
        :disabled="!modelos.length"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.np__esqueleto {
  display: grid;
  gap: 8px;
}

.np__sem-modelos {
  display: grid;
  gap: 8px;
  justify-items: start;
}

.np__link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
}

.np__modelos {
  display: grid;
}

/* Um modelo por linha, separados por um fio reto; o escolhido ganha o véu. */
.np__modelo {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 10px;
  border-top: 1px solid var(--app-regua, var(--linha-suave));
  cursor: pointer;
  transition: background-color 150ms ease-out;
}

@media (prefers-reduced-motion: reduce) {
  .np__modelo {
    transition: none;
  }
}

.np__modelo:first-child {
  border-top: 0;
}

.np__modelo--escolhido {
  background: var(--superficie-2, var(--app-veu));
}

.np__modelo :deep(.p-radiobutton) {
  margin-top: 2px;
}

.np__modelo-texto {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.np__modelo-nome {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  color: var(--tinta);
  font-size: 14.5px;
  font-weight: 650;
}

.np__modelo-meta,
.np__modelo-passos {
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
}

.np__app {
  display: flex;
  align-items: flex-start;
  gap: 6px;
}

.np__app i {
  margin-top: 2px;
}

.np__data {
  width: 12rem;
}
</style>
