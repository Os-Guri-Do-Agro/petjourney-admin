<script setup lang="ts">
/**
 * Os planos de acompanhamento do paciente (PJ-7I6JYD; guia `plano-cronico.md`, "Plano"), na ficha
 * e no atendimento: os vivos primeiro, cada um com o próximo passo e quantos seguem abertos, e o
 * plano inteiro a um clique (`/clinica/planos/:id`).
 *
 * "Novo plano" abre a gaveta do modelo; no atendimento o plano nasce dele, com o diagnóstico dele.
 * O plano criado nasce em rascunho e a linha já oferece "Ativar", para quem está no atendimento
 * não precisar sair dele.
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  ativarPlano,
  listarPlanosDoPaciente,
  type PlanoResumo,
} from '@/service/parceiro/planos-service'

import NovoPlanoGaveta, { type DiagnosticoDoAtendimento } from './NovoPlanoGaveta.vue'
import { TOM_DA_SITUACAO, TOM_DO_STATUS, useRotulosDoPlano } from './useRotulosDoPlano'

const props = withDefaults(
  defineProps<{
    pacienteId: string
    /** O paciente inativo (ou com óbito) não ganha plano novo. */
    ativo?: boolean
    atendimentoId?: string | null
    diagnosticos?: readonly DiagnosticoDoAtendimento[]
  }>(),
  { ativo: true, atendimentoId: null, diagnosticos: () => [] },
)

const { t } = useI18n()
const toast = useToast()
const { store, parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoPlano()

const podeEscrever = computed(
  () =>
    Boolean(store.modulo('CLINICA')?.podeEscrever) &&
    store.temPermissao('prontuario.escrever') &&
    !store.aguardaCrmv('prontuario.escrever'),
)
const podeCriar = computed(() => podeEscrever.value && props.ativo)

const planos = ref<PlanoResumo[]>([])
const cursor = ref<string | null>(null)
const carregando = ref(false)
const lido = ref(false)
const erro = ref('')
let pedido = 0

async function carregar(mais = false) {
  const meu = ++pedido
  carregando.value = true
  erro.value = ''
  try {
    const pagina = await listarPlanosDoPaciente(
      props.pacienteId,
      mais ? cursor.value : null,
      parceiroQuery(),
    )
    if (meu !== pedido) return
    planos.value = mais ? [...planos.value, ...pagina.itens] : pagina.itens
    cursor.value = pagina.proximoCursor
    lido.value = true
  } catch (err) {
    if (meu !== pedido) return
    erro.value = lerErroDoCadastro(err, t('planoCronico.doPaciente.erro')).mensagem
  } finally {
    if (meu === pedido) carregando.value = false
  }
}

watch(
  () => props.pacienteId,
  () => {
    planos.value = []
    lido.value = false
    void carregar()
  },
  { immediate: true },
)

/* ------------------------------------------------------------------------------- as ações */

const criando = ref(false)
const ativando = ref<string | null>(null)

function aoCriar() {
  toast.add({ severity: 'success', summary: t('planoCronico.novo.criado'), life: 5000 })
  void carregar()
}

async function ativar(plano: PlanoResumo) {
  ativando.value = plano.id
  try {
    await ativarPlano(plano.id, plano.versao, parceiroQuery())
    toast.add({ severity: 'success', summary: t('planoCronico.plano.ativado'), life: 4000 })
    await carregar()
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: lerErroDoCadastro(err, t('cadastro.erros.salvar')).mensagem,
      life: 7000,
    })
    await carregar()
  } finally {
    ativando.value = null
  }
}

/* ------------------------------------------------------------------------------- as linhas */

function meta(plano: PlanoResumo) {
  const proximo = plano.proximoPasso
  const passo = !proximo
    ? ''
    : proximo.dataAlvo
      ? t('planoCronico.doPaciente.proximo', {
          passo: rotulos.kind(proximo.kind),
          data: rotulos.dia(proximo.dataAlvo),
        })
      : t('planoCronico.doPaciente.proximoSemData', { passo: rotulos.kind(proximo.kind) })
  const abertos = t('planoCronico.doPaciente.abertos', {
    abertos: plano.passosAbertos,
    total: plano.passosTotal,
  })

  return [passo, abertos].filter(Boolean).join(' · ')
}

/** A urgência no selo do próximo passo, só quando atrasado ou correndo o prazo. */
function situacaoDoProximo(plano: PlanoResumo) {
  const situacao = plano.proximoPasso?.situacao
  return situacao === 'ATRASADO' || situacao === 'NO_PRAZO' ? situacao : null
}
</script>

<template>
  <section class="ui-folha ui-cartao" aria-labelledby="pp-titulo">
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-path" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="pp-titulo" class="ui-cartao__titulo">{{ t('planoCronico.doPaciente.titulo') }}</h2>
        <p class="ui-cartao__descricao">{{ t('planoCronico.doPaciente.descricao') }}</p>
      </span>
      <span v-if="podeCriar && planos.length" class="ui-cartao__acoes">
        <Button
          type="button"
          size="small"
          icon="ph ph-plus"
          :label="t('planoCronico.doPaciente.novo')"
          @click="criando = true"
        />
      </span>
    </header>

    <p v-if="erro" class="eg__erro" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erro }}</span>
      <Button
        type="button"
        size="small"
        severity="secondary"
        outlined
        :label="t('cadastro.tentarDeNovo')"
        @click="carregar()"
      />
    </p>

    <div v-else-if="carregando && !lido" class="pp__esqueleto" aria-busy="true">
      <Skeleton v-for="n in 2" :key="n" height="2.6rem" />
    </div>

    <UiVazioIlustrado
      v-else-if="lido && !planos.length"
      aninhado
      icone="ph ph-path"
      :titulo="t('planoCronico.doPaciente.vazioTitulo')"
      :texto="t('planoCronico.doPaciente.vazio')"
    >
      <template v-if="podeCriar" #acao>
        <Button
          type="button"
          icon="ph ph-plus"
          :label="t('planoCronico.doPaciente.novo')"
          @click="criando = true"
        />
      </template>
    </UiVazioIlustrado>

    <ul v-else class="ui-lista">
      <li v-for="plano in planos" :key="plano.id" class="ui-linha pp__linha">
        <RouterLink
          :to="`/clinica/planos/${plano.id}`"
          class="pp__link"
          :aria-label="t('planoCronico.doPaciente.abrir', { nome: plano.rotuloNoApp })"
        >
          <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true"
            ><i class="ph ph-path"
          /></span>
          <span class="ui-linha__texto">
            <strong class="ui-linha__titulo pp__titulo">{{ plano.rotuloNoApp }}</strong>
            <span class="ui-linha__meta">{{ meta(plano) }}</span>
          </span>
        </RouterLink>
        <span class="ui-linha__fim pp__fim">
          <span
            v-if="situacaoDoProximo(plano)"
            class="ui-selo"
            :class="TOM_DA_SITUACAO[situacaoDoProximo(plano)!]"
          >
            {{ rotulos.situacao(situacaoDoProximo(plano)!) }}
          </span>
          <span class="ui-selo" :class="TOM_DO_STATUS[plano.status]">
            {{ rotulos.status(plano.status) }}
          </span>
          <Button
            v-if="podeEscrever && plano.status === 'RASCUNHO'"
            type="button"
            size="small"
            icon="ph ph-play"
            :label="t('planoCronico.plano.ativar')"
            :loading="ativando === plano.id"
            :disabled="ativando !== null"
            @click="ativar(plano)"
          />
        </span>
      </li>
    </ul>

    <footer v-if="cursor" class="ui-cartao__pe">
      <Button
        type="button"
        size="small"
        severity="secondary"
        outlined
        :label="t('planoCronico.doPaciente.mais')"
        :loading="carregando"
        @click="carregar(true)"
      />
    </footer>

    <NovoPlanoGaveta
      v-if="podeCriar"
      v-model:visible="criando"
      :paciente-id="pacienteId"
      :atendimento-id="atendimentoId"
      :diagnosticos="diagnosticos"
      @criado="aoCriar"
    />
  </section>
</template>

<style scoped>
.pp__esqueleto {
  display: grid;
  gap: 8px;
}

/* O plano inteiro a um clique: o nome e a linha de baixo levam ao plano; os selos e o "Ativar", não. */
.pp__link {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  gap: 14px;
  min-width: 0;
  color: inherit;
  text-decoration: none;
}

.pp__link:hover .pp__titulo {
  text-decoration: underline;
}

.pp__link:focus-visible {
  border-radius: 10px;
  outline: 2px solid var(--pj-lugar, var(--musgo));
  outline-offset: 2px;
}

.pp__fim {
  flex-wrap: wrap;
  justify-content: flex-end;
}
</style>
