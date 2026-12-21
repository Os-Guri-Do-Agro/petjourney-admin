<script setup lang="ts">
/**
 * Os modelos de prontuário (guia `modelos-de-prontuario.md`, 3.1 a 3.4 e 3.8): os da clínica
 * (`/clinica/modelos-de-prontuario`, `catalogo.gerir`: o dono e o gestor, PJ-3W5DE8) ou os seus
 * (`/clinica/meus-modelos-de-prontuario`, `prontuario.escrever` com CRMV, PJ-R83N8I). As duas telas
 * são a aba "Modelos de prontuário" da Biblioteca clínica (desde 20/12/2026; antes, duas abas de
 * Prontuários), com a pílula "Da clínica | Meus" para trocar, e usam este componente com o `escopo`
 * de cada uma.
 *
 * A lista é por parte do atendimento (anamnese, exame físico, evolução): a ordem de uma parte é a
 * ordem do seletor no atendimento, e arrastar a linha (ou as setas, no toque e no teclado) manda a
 * parte inteira (`PUT .../ordem`). A primeira leitura da lista da clínica cria os 6 modelos iniciais,
 * marcados "Inicial". Duplicar, copiar para os meus (ou para a clínica), arquivar e desarquivar como
 * nos kits: o arquivado sai do seletor e volta para o fim da parte quando desarquivado. Editar ou
 * arquivar não muda o atendimento antigo (ele guarda o retrato do modelo).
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
  arquivarModelo,
  desarquivarModelo,
  duplicarModelo,
  listarModelos,
  ordenarModelos,
  SECOES_DO_MODELO,
  type EscopoDoModelo,
  type ListaDeModelos,
  type ModeloDeProntuario,
  type ResumoDoModelo,
  type SecaoDoModelo,
} from '@/service/parceiro/modelos-de-prontuario-service'

import ModeloGaveta from './ModeloGaveta.vue'
import { ICONE_DA_SECAO, useRotulosDoModelo } from './useRotulosDoModelo'

const props = defineProps<{ escopo: EscopoDoModelo }>()

const { t } = useI18n()
const toast = useToast()
const route = useRoute()
const router = useRouter()
const { store, parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoModelo()

const daClinica = computed(() => props.escopo === 'CLINICA')

/* ------------------------------------------------------------------------------ quem pode */

/**
 * Quem abre a tela escreve nela (a API pede a mesma permissão para ler e para mexer), com a Clínica
 * para escrever. O pessoal pede o CRMV conferido: sem ele, a API recusa.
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

/* ------------------------------------------------------------------- a parte e o filtro */

const secao = computed<SecaoDoModelo>(() => {
  const valor = route.query.parte
  return SECOES_DO_MODELO.find((item) => item === valor) ?? 'ANAMNESE'
})
const arquivados = computed(() => route.query.ver === 'arquivados')

const opcoesDaSecao = computed(() =>
  SECOES_DO_MODELO.map((valor) => ({
    valor,
    rotulo: rotulos.secao(valor),
    icone: ICONE_DA_SECAO[valor],
  })),
)

const opcoesDoFiltro = computed(() => [
  { valor: false, rotulo: t('modelosProntuario.lista.emUso') },
  { valor: true, rotulo: t('modelosProntuario.lista.arquivados') },
])

function trocar(mudanca: { parte?: SecaoDoModelo; arquivados?: boolean }) {
  const parte = mudanca.parte ?? secao.value
  const verArquivados = mudanca.arquivados ?? arquivados.value
  const query: Record<string, string> = {}
  if (parte !== 'ANAMNESE') query.parte = parte
  if (verArquivados) query.ver = 'arquivados'
  void router.replace({ query })
}

/* ------------------------------------------------------------------------------- a lista */

const lista = ref<ListaDeModelos | null>(null)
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
    const resposta = await listarModelos(
      props.escopo,
      { secao: secao.value, arquivados: arquivados.value },
      parceiroQuery(),
    )
    if (meu !== pedido) return
    lista.value = resposta
  } catch (err) {
    if (meu !== pedido) return
    erro.value = lerErroDoCadastro(err, t('modelosProntuario.lista.erro')).mensagem
  } finally {
    if (meu === pedido) carregando.value = false
  }
}

watch(
  () => [props.escopo, secao.value, arquivados.value] as const,
  () => {
    lista.value = null
    void carregar()
  },
  { immediate: true },
)

/* ------------------------------------------------------------------------------- a gaveta */

const gavetaAberta = ref(false)
const emEdicao = ref<ResumoDoModelo | null>(null)

function abrir(modelo: ResumoDoModelo | null) {
  emEdicao.value = modelo
  gavetaAberta.value = true
}

function aoSalvar(salvo: ModeloDeProntuario) {
  toast.add({
    severity: 'success',
    summary: emEdicao.value
      ? t('modelosProntuario.lista.salvo', { nome: salvo.nome })
      : t('modelosProntuario.lista.criado', { nome: salvo.nome }),
    life: 4000,
  })
  /* O modelo novo pode ser de outra parte: a lista vai para a parte dele, em uso. */
  if (salvo.secao !== secao.value || arquivados.value) {
    trocar({ parte: salvo.secao, arquivados: false })
  } else void carregar()
}

/* --------------------------------------------------------------------------------- ações */

const mexendo = ref<string | null>(null)
/** A frase que o leitor de tela ouve depois de mudar a ordem. */
const avisoDaOrdem = ref('')

function avisarErro(err: unknown) {
  toast.add({
    severity: 'error',
    summary: lerErroDoCadastro(err, t('cadastro.erros.salvar')).mensagem,
    life: 6000,
  })
}

/** Manda a ordem nova da parte; a tela já mostra a ordem e volta à da API se der erro. */
async function gravarOrdem(ids: string[], movido: ResumoDoModelo) {
  const atual = lista.value
  if (!atual) return
  const porId = new Map(atual.itens.map((modelo) => [modelo.id, modelo]))
  lista.value = { ...atual, itens: ids.map((id) => porId.get(id)!).filter(Boolean) }
  mexendo.value = movido.id

  try {
    lista.value = await ordenarModelos(props.escopo, secao.value, ids, parceiroQuery())
    avisoDaOrdem.value = t('modelosProntuario.lista.ordemSalva', {
      nome: movido.nome,
      posicao: ids.indexOf(movido.id) + 1,
    })
  } catch (err) {
    /* `MODELO_ORDEM_DESATUALIZADA`: alguém criou ou arquivou enquanto isso; a lista relida manda. */
    avisarErro(err)
    await carregar()
  } finally {
    mexendo.value = null
  }
}

function mover(indice: number, passo: -1 | 1) {
  const ids = modelos.value.map((modelo) => modelo.id)
  const alvo = indice + passo
  if (alvo < 0 || alvo >= ids.length) return
  ;[ids[indice], ids[alvo]] = [ids[alvo]!, ids[indice]!]
  void gravarOrdem(ids, modelos.value[indice]!)
}

/* Arrastar a linha: solta antes da linha de baixo (ou no fim). */
const arrastado = ref<string | null>(null)
const alvoDoArraste = ref<number | null>(null)

const podeArrastar = computed(
  () => podeMexer.value && !arquivados.value && mexendo.value === null && modelos.value.length > 1,
)

function comecarArraste(evento: DragEvent, modelo: ResumoDoModelo) {
  if (!podeArrastar.value) return
  arrastado.value = modelo.id
  if (evento.dataTransfer) {
    evento.dataTransfer.effectAllowed = 'move'
    evento.dataTransfer.setData('text/plain', modelo.id)
  }
}

function passarPor(indice: number) {
  if (arrastado.value) alvoDoArraste.value = indice
}

function soltar(indice: number) {
  const id = arrastado.value
  arrastado.value = null
  alvoDoArraste.value = null
  if (!id) return
  const ids = modelos.value.map((modelo) => modelo.id)
  const de = ids.indexOf(id)
  if (de < 0 || de === indice) return
  ids.splice(de, 1)
  ids.splice(indice, 0, id)
  void gravarOrdem(ids, modelos.value[de]!)
}

function terminarArraste() {
  arrastado.value = null
  alvoDoArraste.value = null
}

async function duplicar(modelo: ResumoDoModelo, destino: EscopoDoModelo) {
  mexendo.value = modelo.id
  try {
    const copia = await duplicarModelo(
      destino,
      modelo.id,
      novaChaveDeIdempotencia(),
      parceiroQuery(),
    )
    toast.add({
      severity: 'success',
      summary:
        destino === props.escopo
          ? t('modelosProntuario.lista.duplicado', { nome: copia.nome })
          : t(`modelosProntuario.lista.copiadoPara.${destino}`, { nome: copia.nome }),
      life: 4000,
    })
    if (destino === props.escopo) {
      if (arquivados.value) trocar({ arquivados: false })
      else await carregar()
    }
  } catch (err) {
    avisarErro(err)
  } finally {
    mexendo.value = null
  }
}

async function arquivar(modelo: ResumoDoModelo) {
  mexendo.value = modelo.id
  try {
    await arquivarModelo(props.escopo, modelo.id, parceiroQuery())
    toast.add({
      severity: 'success',
      summary: t('modelosProntuario.lista.arquivado', { nome: modelo.nome }),
      life: 4000,
    })
    await carregar()
  } catch (err) {
    avisarErro(err)
  } finally {
    mexendo.value = null
  }
}

async function desarquivar(modelo: ResumoDoModelo) {
  mexendo.value = modelo.id
  try {
    await desarquivarModelo(props.escopo, modelo.id, parceiroQuery())
    toast.add({
      severity: 'success',
      summary: t('modelosProntuario.lista.desarquivado', { nome: modelo.nome }),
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
const doMenu = ref<ResumoDoModelo | null>(null)

const itensDoMenu = computed<MenuItem[]>(() => {
  const modelo = doMenu.value
  if (!modelo) return []
  const outro: EscopoDoModelo = daClinica.value ? 'PESSOAL' : 'CLINICA'
  const itens: MenuItem[] = [
    {
      label: t('modelosProntuario.lista.duplicar'),
      icon: 'ph ph-copy',
      disabled: noLimite.value,
      command: () => void duplicar(modelo, props.escopo),
    },
  ]
  if (podeCopiarParaOutro.value) {
    itens.push({
      label: t(`modelosProntuario.lista.copiarPara.${outro}`),
      icon: daClinica.value ? 'ph ph-user' : 'ph ph-buildings',
      command: () => void duplicar(modelo, outro),
    })
  }
  if (!modelo.arquivadoEm) {
    itens.push({
      label: t('modelosProntuario.lista.arquivar'),
      icon: 'ph ph-archive',
      command: () => void arquivar(modelo),
    })
  }

  return itens
})

function abrirMenu(evento: Event, modelo: ResumoDoModelo) {
  doMenu.value = modelo
  menu.value?.toggle(evento)
}

/* --------------------------------------------------------------------------------- textos */

const fraseDoLimite = computed(() =>
  limites.value
    ? t('modelosProntuario.lista.limite', {
        ativos: limites.value.ativos,
        maximo: limites.value.maximoDeAtivos,
      })
    : '',
)

/* O vazio que ensina: montar, aplicar no atendimento e o obrigatório que trava só o finalizar. */
const passosDoGuia = computed<PassoDoGuia[]>(() => {
  const passo = (id: string, icone: string, acao?: PassoDoGuia['acao']): PassoDoGuia => ({
    id,
    icone,
    titulo: t(`modelosProntuario.guia.${id}.titulo`),
    texto: t(`modelosProntuario.guia.${id}.texto`),
    acao,
  })

  return [
    passo(
      'monte',
      'ph ph-note-pencil',
      podeMexer.value
        ? {
            rotulo: t('modelosProntuario.lista.novo'),
            icone: 'ph ph-plus',
            aoClicar: () => abrir(null),
          }
        : undefined,
    ),
    passo('aplique', 'ph ph-stethoscope'),
    passo('obrigatorio', 'ph ph-asterisk'),
  ]
})
</script>

<template>
  <UiPagina
    class="tela-modelos-de-prontuario"
    :titulo="t(`modelosProntuario.titulo.${escopo}`)"
    :resumo="t(`modelosProntuario.resumo.${escopo}`)"
    icone="ph ph-note-pencil"
  >
    <template v-if="podeMexer" #acoes>
      <Button
        type="button"
        icon="ph ph-plus"
        :label="t('modelosProntuario.lista.novo')"
        :disabled="noLimite"
        :title="noLimite ? t('modelosProntuario.lista.noLimite') : undefined"
        @click="abrir(null)"
      />
    </template>

    <div class="ml">
      <div class="ml__filtros">
        <!-- Da clínica ou os meus (a aba da Biblioteca clínica junta as duas listas). -->
        <div class="ml__pilulas">
          <UiVariantesDaAba />
          <SelectButton
            :model-value="secao"
            :options="opcoesDaSecao"
            option-label="rotulo"
            option-value="valor"
            :allow-empty="false"
            :aria-label="t('modelosProntuario.lista.parte')"
            data-partes
            @update:model-value="(parte: SecaoDoModelo) => trocar({ parte })"
          >
            <template #option="{ option }">
              <i :class="option.icone" aria-hidden="true" />
              <span>{{ option.rotulo }}</span>
            </template>
          </SelectButton>
        </div>
        <div class="ml__filtros-fim">
          <span
            v-if="fraseDoLimite && !arquivados"
            class="ml__limite"
            :class="{ 'ml__limite--cheio': noLimite }"
          >
            <i v-if="noLimite" class="ph ph-warning-circle" aria-hidden="true" />
            {{ fraseDoLimite }}
          </span>
          <SelectButton
            :model-value="arquivados"
            :options="opcoesDoFiltro"
            option-label="rotulo"
            option-value="valor"
            :allow-empty="false"
            :aria-label="t('modelosProntuario.lista.filtro')"
            @update:model-value="(valor: boolean) => trocar({ arquivados: valor })"
          />
        </div>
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
        icone="ph ph-note-pencil"
        :titulo="t(`modelosProntuario.vazio.${escopo}`, { parte: rotulos.secao(secao) })"
        :texto="t('modelosProntuario.vazioTexto')"
        :guia-titulo="t('modelosProntuario.guia.titulo')"
        :passos="passosDoGuia"
      />

      <section v-else-if="lista && !modelos.length" class="ui-folha ui-vazio ml__vazio">
        <i class="ph ph-archive" aria-hidden="true" />
        <p>{{ t('modelosProntuario.lista.semArquivados', { parte: rotulos.secao(secao) }) }}</p>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          :label="t('modelosProntuario.lista.verEmUso')"
          @click="trocar({ arquivados: false })"
        />
      </section>

      <template v-else-if="modelos.length">
        <p v-if="podeArrastar" class="ml__dica">{{ t('modelosProntuario.lista.dicaDaOrdem') }}</p>
        <TransitionGroup tag="ul" name="ml" class="ui-lista ui-folha" :aria-busy="carregando">
          <li
            v-for="(modelo, indice) in modelos"
            :key="modelo.id"
            class="ui-linha ml__item"
            :class="{
              'ml__item--arrastado': arrastado === modelo.id,
              'ml__item--alvo': alvoDoArraste === indice && arrastado !== modelo.id,
            }"
            :data-modelo="modelo.id"
            :draggable="podeArrastar"
            @dragstart="comecarArraste($event, modelo)"
            @dragover.prevent="passarPor(indice)"
            @drop.prevent="soltar(indice)"
            @dragend="terminarArraste"
          >
            <i v-if="podeArrastar" class="ph ph-dots-six-vertical ml__alca" aria-hidden="true" />
            <span class="ui-ladrilho ml__icone" aria-hidden="true">
              <i :class="ICONE_DA_SECAO[modelo.secao]" />
            </span>
            <span class="ui-linha__texto ml__texto">
              <span class="ml__nome">
                <strong class="ui-linha__titulo">{{ modelo.nome }}</strong>
                <span v-if="modelo.inicial" class="ui-selo" data-inicial>
                  {{ t('modelosProntuario.lista.inicial') }}
                </span>
              </span>
              <span class="ui-linha__meta">{{ rotulos.meta(modelo) }}</span>
            </span>
            <span v-if="podeMexer" class="ui-linha__fim ml__acoes">
              <template v-if="!arquivados">
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-arrow-up"
                  :aria-label="t('modelosProntuario.lista.subir', { nome: modelo.nome })"
                  :disabled="indice === 0 || mexendo !== null"
                  @click="mover(indice, -1)"
                />
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-arrow-down"
                  :aria-label="t('modelosProntuario.lista.descer', { nome: modelo.nome })"
                  :disabled="indice === modelos.length - 1 || mexendo !== null"
                  @click="mover(indice, 1)"
                />
                <Button
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-pencil-simple"
                  :label="t('modelosProntuario.lista.editar')"
                  :aria-label="t('modelosProntuario.lista.editarDe', { nome: modelo.nome })"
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
                :label="t('modelosProntuario.lista.desarquivar')"
                :loading="mexendo === modelo.id"
                :disabled="noLimite || (mexendo !== null && mexendo !== modelo.id)"
                :title="noLimite ? t('modelosProntuario.lista.noLimite') : undefined"
                @click="desarquivar(modelo)"
              />
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-dots-three"
                :aria-label="t('modelosProntuario.lista.maisAcoes', { nome: modelo.nome })"
                aria-haspopup="menu"
                :loading="mexendo === modelo.id && !arquivados"
                :disabled="mexendo !== null && mexendo !== modelo.id"
                @click="abrirMenu($event, modelo)"
              />
            </span>
          </li>
        </TransitionGroup>
      </template>
      <p class="sr-only" aria-live="polite">{{ avisoDaOrdem }}</p>
    </div>

    <template #sempre>
      <Menu ref="menu" :model="itensDoMenu" popup />
      <ModeloGaveta
        v-if="podeMexer"
        v-model:visible="gavetaAberta"
        :escopo="escopo"
        :modelo="emEdicao"
        :secao-inicial="secao"
        @salvou="aoSalvar"
        @mudou="carregar()"
      />
    </template>
  </UiPagina>
</template>

<style scoped>
.ml {
  display: grid;
  gap: 16px;
}

.ml__filtros {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px 20px;
}

.ml__pilulas {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 12px;
}

.ml__filtros-fim {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 16px;
}

.ml__filtros :deep(.p-togglebutton-content) {
  gap: 8px;
}

.ml__limite {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.ml__limite--cheio {
  color: var(--atencao-tinta);
  font-weight: 600;
}

.ml__dica {
  margin: 0 0 -6px;
  color: var(--tinta-2);
  font-size: 13px;
}

.ml__item {
  flex-wrap: wrap;
  align-items: center;
}

.ml__item[draggable='true'] {
  cursor: grab;
}

/* A linha que sai do lugar fica clara; a de destino ganha o fio em cima, onde ela vai entrar. */
.ml__item--arrastado {
  opacity: 0.45;
}

.ml__item--alvo {
  box-shadow: inset 0 2px 0 var(--musgo, var(--tinta));
}

.ml__alca {
  flex: 0 0 auto;
  color: var(--tinta-2);
  font-size: 18px;
}

.ml__icone {
  flex: 0 0 auto;
}

/* Com a gaveta aberta a lista fica estreita: as ações descem para a linha de baixo, o nome não quebra palavra a palavra. */
.ml__texto {
  display: grid;
  flex: 1 1 14rem;
  gap: 2px;
  min-width: 0;
}

.ml__nome {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  min-width: 0;
}

.ml__acoes {
  display: inline-flex;
  margin-inline-start: auto;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
}

.ml__vazio {
  display: grid;
  justify-items: center;
  gap: 10px;
  text-align: center;
}

.ml__vazio > i {
  color: var(--tinta-2);
  font-size: 28px;
}

.ml__vazio p {
  margin: 0;
  color: var(--tinta);
  font-size: 14.5px;
}

/* A linha que muda de lugar desliza para o novo (Regra 4: explica a mudança). */
.ml-move {
  transition: transform 180ms ease-out;
}

@media (prefers-reduced-motion: reduce) {
  .ml-move {
    transition: none;
  }
}
</style>
