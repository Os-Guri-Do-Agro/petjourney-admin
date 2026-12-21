<script setup lang="ts">
/**
 * Os modelos de plano de acompanhamento (PJ-VQD00P; guia `plano-cronico.md`, "Modelos"): da clínica
 * (`/clinica/planos-modelo`, `catalogo.gerir`: o dono e o gestor) ou os seus
 * (`/clinica/meus-planos-modelo`, `prontuario.escrever`: o veterinário com CRMV). As duas telas são
 * a aba "Modelos de plano" da Biblioteca clínica (desde 20/12/2026; antes, um destino próprio com
 * duas abas), com a pílula "Da clínica | Meus" para trocar, e usam este componente com o `escopo`
 * de cada uma.
 *
 * A lista mostra quantos passos cada modelo vira no plano (`passosNoPlano`) e o limite do escopo
 * (100 da clínica, 30 por profissional). A ordem é a da escolha no atendimento (as setas). Duplicar,
 * arquivar e desarquivar como nos outros modelos: arquivado sai da escolha e os planos criados com
 * ele seguem. "Copiar para os meus" (ou "para a clínica") copia para o outro escopo.
 */
import Button from 'primevue/button'
import Menu from 'primevue/menu'
import type { MenuItem } from 'primevue/menuitem'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import UiPagina from '@/components/ui/UiPagina.vue'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVariantesDaAba from '@/components/ui/UiVariantesDaAba.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { novaChaveDeIdempotencia } from '@/service/idempotencia'
import {
  arquivarModeloDePlano,
  desarquivarModeloDePlano,
  duplicarModeloDePlano,
  listarModelosDePlano,
  ordenarModelosDePlano,
  type EscopoDoModelo,
  type ListaDeModelosDePlano,
  type ModeloDePlano,
} from '@/service/parceiro/planos-service'

import ModeloDePlanoGaveta from './ModeloDePlanoGaveta.vue'
import { useRotulosDoPlano } from './useRotulosDoPlano'

const props = defineProps<{ escopo: EscopoDoModelo }>()

const { t } = useI18n()
const toast = useToast()
const route = useRoute()
const router = useRouter()
const { store, parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoPlano()

const daClinica = computed(() => props.escopo === 'CLINICA')

/* ------------------------------------------------------------------------------ quem pode */

/**
 * Quem abre a tela escreve nela (a API pede a mesma permissão para ler e para mexer), com a Clínica
 * para escrever. O pessoal pede o CRMV conferido: sem ele, a API recusa com `CRMV_OBRIGATORIO`.
 */
const podeMexer = computed(() => {
  if (!store.modulo('CLINICA')?.podeEscrever) return false
  return daClinica.value
    ? store.temPermissao('catalogo.gerir')
    : store.temPermissao('prontuario.escrever') && !store.aguardaCrmv('prontuario.escrever')
})

/** Copiar para o outro escopo: os seus pedem o CRMV; os da clínica, quem gere o catálogo. */
const podeCopiarParaOutro = computed(() =>
  daClinica.value
    ? store.temPermissao('prontuario.escrever') && !store.aguardaCrmv('prontuario.escrever')
    : store.temPermissao('catalogo.gerir'),
)

/* -------------------------------------------------------------------------------- o filtro */

const arquivados = computed(() => route.query.ver === 'arquivados')

const opcoesDoFiltro = computed(() => [
  { valor: false, rotulo: t('planoCronico.modelos.emUso') },
  { valor: true, rotulo: t('planoCronico.modelos.arquivados') },
])

function trocarFiltro(valor: boolean | null) {
  void router.replace({ query: valor ? { ver: 'arquivados' } : {} })
}

/* ------------------------------------------------------------------------------- a lista */

const lista = ref<ListaDeModelosDePlano | null>(null)
const carregando = ref(false)
const erro = ref('')
let pedido = 0

const modelos = computed(() => lista.value?.itens ?? [])
const limites = computed(() => lista.value?.limites ?? null)
const noLimite = computed(() =>
  limites.value ? limites.value.ativos >= limites.value.maximoDeAtivos : false,
)

async function carregar() {
  const meu = ++pedido
  carregando.value = true
  erro.value = ''

  try {
    const resposta = await listarModelosDePlano(
      props.escopo,
      { arquivados: arquivados.value },
      parceiroQuery(),
    )
    if (meu !== pedido) return
    lista.value = resposta
  } catch (err) {
    if (meu !== pedido) return
    erro.value = lerErroDoCadastro(err, t('planoCronico.modelos.erro')).mensagem
  } finally {
    if (meu === pedido) carregando.value = false
  }
}

watch(
  () => [props.escopo, arquivados.value] as const,
  () => {
    lista.value = null
    void carregar()
  },
  { immediate: true },
)

/* ------------------------------------------------------------------------------- a gaveta */

const gavetaAberta = ref(false)
const emEdicao = ref<ModeloDePlano | null>(null)

function abrir(modelo: ModeloDePlano | null) {
  emEdicao.value = modelo
  gavetaAberta.value = true
}

/* O atalho do vazio de outra tela abre o formulário pela URL (`?novo=1`) e tira o pedido dela. */
watch(
  () => route.query.novo,
  (novo) => {
    if (novo !== '1') return
    const resto = { ...route.query }
    delete resto.novo
    void router.replace({ query: resto })
    if (podeMexer.value) abrir(null)
  },
  { immediate: true },
)

function aoSalvar(salvo: ModeloDePlano) {
  toast.add({
    severity: 'success',
    summary: emEdicao.value
      ? t('planoCronico.modelos.salvo', { nome: salvo.nome })
      : t('planoCronico.modelos.criado', { nome: salvo.nome }),
    life: 4000,
  })
  if (arquivados.value) trocarFiltro(false)
  else void carregar()
}

/* --------------------------------------------------------------------------------- ações */

const mexendo = ref<string | null>(null)

function avisarErro(err: unknown) {
  toast.add({
    severity: 'error',
    summary: lerErroDoCadastro(err, t('cadastro.erros.salvar')).mensagem,
    life: 6000,
  })
}

async function mover(indice: number, passo: -1 | 1) {
  const ids = modelos.value.map((modelo) => modelo.id)
  const alvo = indice + passo
  if (alvo < 0 || alvo >= ids.length) return
  ;[ids[indice], ids[alvo]] = [ids[alvo]!, ids[indice]!]
  mexendo.value = ids[alvo]!

  try {
    lista.value = await ordenarModelosDePlano(props.escopo, ids, parceiroQuery())
  } catch (err) {
    avisarErro(err)
    await carregar()
  } finally {
    mexendo.value = null
  }
}

async function duplicar(modelo: ModeloDePlano, destino: EscopoDoModelo) {
  mexendo.value = modelo.id
  try {
    const copia = await duplicarModeloDePlano(
      destino,
      modelo.id,
      novaChaveDeIdempotencia(),
      parceiroQuery(),
    )
    toast.add({
      severity: 'success',
      summary:
        destino === props.escopo
          ? t('planoCronico.modelos.duplicado', { nome: copia.nome })
          : t(`planoCronico.modelos.copiadoPara.${destino}`, { nome: copia.nome }),
      life: 4000,
    })
    if (destino === props.escopo) {
      if (arquivados.value) trocarFiltro(false)
      else await carregar()
    }
  } catch (err) {
    avisarErro(err)
  } finally {
    mexendo.value = null
  }
}

async function arquivar(modelo: ModeloDePlano) {
  mexendo.value = modelo.id
  try {
    await arquivarModeloDePlano(props.escopo, modelo.id, parceiroQuery())
    toast.add({
      severity: 'success',
      summary: t('planoCronico.modelos.arquivado', { nome: modelo.nome }),
      life: 4000,
    })
    await carregar()
  } catch (err) {
    avisarErro(err)
  } finally {
    mexendo.value = null
  }
}

async function desarquivar(modelo: ModeloDePlano) {
  mexendo.value = modelo.id
  try {
    await desarquivarModeloDePlano(props.escopo, modelo.id, parceiroQuery())
    toast.add({
      severity: 'success',
      summary: t('planoCronico.modelos.desarquivado', { nome: modelo.nome }),
      life: 4000,
    })
    await carregar()
  } catch (err) {
    avisarErro(err)
  } finally {
    mexendo.value = null
  }
}

/* O menu "Mais ações" de uma linha: um só na tela, com os itens do modelo clicado. */
const menu = ref<InstanceType<typeof Menu> | null>(null)
const doMenu = ref<ModeloDePlano | null>(null)

const itensDoMenu = computed<MenuItem[]>(() => {
  const modelo = doMenu.value
  if (!modelo) return []
  const outro: EscopoDoModelo = daClinica.value ? 'PESSOAL' : 'CLINICA'
  const itens: MenuItem[] = [
    {
      label: t('planoCronico.modelos.duplicar'),
      icon: 'ph ph-copy',
      disabled: noLimite.value,
      command: () => void duplicar(modelo, props.escopo),
    },
  ]
  if (podeCopiarParaOutro.value) {
    itens.push({
      label: t(`planoCronico.modelos.copiarPara.${outro}`),
      icon: daClinica.value ? 'ph ph-user' : 'ph ph-buildings',
      command: () => void duplicar(modelo, outro),
    })
  }
  if (!modelo.arquivadoEm) {
    itens.push({
      label: t('planoCronico.modelos.arquivar'),
      icon: 'ph ph-archive',
      command: () => void arquivar(modelo),
    })
  }

  return itens
})

function abrirMenu(evento: Event, modelo: ModeloDePlano) {
  doMenu.value = modelo
  menu.value?.toggle(evento)
}

/* --------------------------------------------------------------------------------- textos */

const resumo = computed(() => t(`planoCronico.modelos.resumo.${props.escopo}`))

const fraseDoLimite = computed(() =>
  limites.value
    ? t('planoCronico.modelos.limite', {
        ativos: limites.value.ativos,
        maximo: limites.value.maximoDeAtivos,
      })
    : '',
)

function meta(modelo: ModeloDePlano) {
  return [
    rotulos.passosNoPlano(modelo.passosNoPlano),
    rotulos.especies(modelo.especies),
    modelo.diagnosticoCodigo
      ? t('planoCronico.modelos.sugeridoPor', { codigo: modelo.diagnosticoCodigo })
      : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

/* O vazio que ensina: montar, aplicar no paciente e acompanhar. */
const passosDoGuia = computed<PassoDoGuia[]>(() => {
  const passo = (id: string, icone: string, acao?: PassoDoGuia['acao']): PassoDoGuia => ({
    id,
    icone,
    titulo: t(`planoCronico.modelos.guia.${id}.titulo`),
    texto: t(`planoCronico.modelos.guia.${id}.texto`),
    acao,
  })

  return [
    passo(
      'monte',
      'ph ph-path',
      podeMexer.value
        ? {
            rotulo: t('planoCronico.modelos.novo'),
            icone: 'ph ph-plus',
            aoClicar: () => abrir(null),
          }
        : undefined,
    ),
    passo('aplique', 'ph ph-stethoscope'),
    passo('acompanhe', 'ph ph-calendar-check'),
  ]
})
</script>

<template>
  <UiPagina
    class="tela-modelos-de-plano"
    :titulo="t('planoCronico.menu.modelos')"
    :resumo="resumo"
    icone="ph ph-path"
  >
    <template v-if="podeMexer" #acoes>
      <Button
        type="button"
        icon="ph ph-plus"
        :label="t('planoCronico.modelos.novo')"
        :disabled="noLimite"
        :title="noLimite ? t('planoCronico.modelos.noLimite') : undefined"
        @click="abrir(null)"
      />
    </template>

    <div class="mp">
      <div class="mp__filtros">
        <!-- Da clínica ou os meus (a aba da Biblioteca clínica junta as duas listas). -->
        <div class="mp__pilulas">
          <UiVariantesDaAba />
          <SelectButton
            :model-value="arquivados"
            :options="opcoesDoFiltro"
            option-label="rotulo"
            option-value="valor"
            :allow-empty="false"
            :aria-label="t('planoCronico.modelos.filtro')"
            @update:model-value="trocarFiltro"
          />
        </div>
        <span
          v-if="fraseDoLimite && !arquivados"
          class="mp__limite"
          :class="{ 'mp__limite--cheio': noLimite }"
        >
          <i v-if="noLimite" class="ph ph-warning-circle" aria-hidden="true" />
          {{ fraseDoLimite }}
        </span>
      </div>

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

      <ul v-if="carregando && !lista" class="ui-lista ui-folha" aria-busy="true">
        <li v-for="n in 3" :key="n" class="ui-linha"><Skeleton width="18rem" height="1rem" /></li>
      </ul>

      <UiVazioIlustrado
        v-else-if="lista && !modelos.length && !arquivados"
        icone="ph ph-path"
        :titulo="t(`planoCronico.modelos.vazio.${escopo}`)"
        :texto="t('planoCronico.modelos.vazioTexto')"
        :guia-titulo="t('planoCronico.modelos.guia.titulo')"
        :passos="passosDoGuia"
      />

      <section v-else-if="lista && !modelos.length" class="ui-folha ui-vazio mp__vazio">
        <i class="ph ph-archive" aria-hidden="true" />
        <p>{{ t('planoCronico.modelos.semArquivados') }}</p>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          :label="t('planoCronico.modelos.verEmUso')"
          @click="trocarFiltro(false)"
        />
      </section>

      <ul v-else-if="modelos.length" class="ui-lista ui-folha" :aria-busy="carregando">
        <li v-for="(modelo, indice) in modelos" :key="modelo.id" class="ui-linha mp__item">
          <span class="ui-ladrilho mp__icone" aria-hidden="true"><i class="ph ph-path" /></span>
          <span class="ui-linha__texto mp__texto">
            <strong class="ui-linha__titulo">{{ modelo.nome }}</strong>
            <span class="ui-linha__meta">{{ meta(modelo) }}</span>
            <span class="mp__passos" :title="rotulos.resumoDosPassos(modelo)">
              {{ rotulos.resumoDosPassos(modelo) }}
            </span>
          </span>
          <span v-if="podeMexer" class="ui-linha__fim mp__acoes">
            <template v-if="!arquivados">
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-arrow-up"
                :aria-label="t('planoCronico.modelos.subir', { nome: modelo.nome })"
                :disabled="indice === 0 || mexendo !== null"
                @click="mover(indice, -1)"
              />
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-arrow-down"
                :aria-label="t('planoCronico.modelos.descer', { nome: modelo.nome })"
                :disabled="indice === modelos.length - 1 || mexendo !== null"
                @click="mover(indice, 1)"
              />
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-pencil-simple"
                :label="t('planoCronico.modelos.editar')"
                :aria-label="t('planoCronico.modelos.editarDe', { nome: modelo.nome })"
                :disabled="mexendo !== null"
                @click="abrir(modelo)"
              />
            </template>
            <Button
              v-else
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-arrow-counter-clockwise"
              :label="t('planoCronico.modelos.desarquivar')"
              :loading="mexendo === modelo.id"
              :disabled="noLimite || (mexendo !== null && mexendo !== modelo.id)"
              :title="noLimite ? t('planoCronico.modelos.noLimite') : undefined"
              @click="desarquivar(modelo)"
            />
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-dots-three"
              :aria-label="t('planoCronico.modelos.maisAcoes', { nome: modelo.nome })"
              aria-haspopup="menu"
              :loading="mexendo === modelo.id && !arquivados"
              :disabled="mexendo !== null && mexendo !== modelo.id"
              @click="abrirMenu($event, modelo)"
            />
          </span>
        </li>
      </ul>
    </div>

    <template #sempre>
      <Menu ref="menu" :model="itensDoMenu" popup />
      <ModeloDePlanoGaveta
        v-if="podeMexer"
        v-model:visible="gavetaAberta"
        :escopo="escopo"
        :modelo="emEdicao"
        @salvou="aoSalvar"
        @mudou="carregar()"
      />
    </template>
  </UiPagina>
</template>

<style scoped>
.mp {
  display: grid;
  gap: 16px;
}

.mp__filtros {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px 20px;
}

.mp__pilulas {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 12px;
}

.mp__limite {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.mp__limite--cheio {
  color: var(--atencao-tinta);
  font-weight: 600;
}

.mp__item {
  align-items: center;
}

.mp__icone {
  flex: 0 0 auto;
}

.mp__texto {
  display: grid;
  gap: 2px;
  min-width: 0;
}

/* Os passos numa linha só: o detalhe inteiro mora na gaveta. */
.mp__passos {
  overflow: hidden;
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mp__acoes {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
}

.mp__vazio {
  display: grid;
  justify-items: center;
  gap: 10px;
  text-align: center;
}

.mp__vazio > i {
  color: var(--tinta-2);
  font-size: 28px;
}

.mp__vazio p {
  margin: 0;
  color: var(--tinta);
  font-size: 14.5px;
}
</style>
