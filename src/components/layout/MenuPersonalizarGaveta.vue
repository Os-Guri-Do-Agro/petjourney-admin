<script setup lang="ts">
/**
 * "Personalizar menu" (PJ-1DOHZZ, guia `menu-personalizavel.md`): cada pessoa arruma o próprio menu.
 * A arrumação fica na conta dela, por estabelecimento, e vale no portal e no app.
 *
 * - **Abrir o portal em**: o espaço onde o portal abre (ou o Início).
 * - **No topo do menu**: os fixados, até 8, na ordem da pessoa.
 * - **Cada espaço e seção** com as telas que a pessoa abre (o que ela não abre nunca vem): arrastar
 *   pela alça muda a ordem dentro da seção (também pelas setas do teclado), o alfinete fixa no topo,
 *   o olho esconde. Fora das áreas escolhidas pelo dono, a tela aparece apagada, sem ação.
 *
 * Salva sozinho, um `PUT` depois de cada pausa, e a barra muda na hora (a prévia do menu). Sem botão
 * "Salvar": o pé diz o estado. O erro decide pelo `codigo` da API e mostra a `message` dela; com
 * `MENU_VERSAO_MUDOU` a tela relê e mostra o menu de agora.
 *
 * A mesma gaveta arruma o **menu padrão da equipe** (PJ-00PEYS, `GET` e `PUT /menu/padrao`): o que
 * vê quem ainda não arrumou o próprio menu. Só o dono grava; sem `podeEditar` a tela só mostra, e
 * com `MENU_APENAS_DONO` deixa de oferecer a ação. O padrão não tem "Restaurar" nem prévia na barra
 * (a barra é a do dono); depois de salvar, o menu do dono é relido, para o caso de ele seguir o padrão.
 */
import Button from 'primevue/button'
import Select from 'primevue/select'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import ConfirmActionDialog from '@/components/common/ConfirmActionDialog.vue'
import UiLinhasCarregando from '@/components/ui/UiLinhasCarregando.vue'
import { useGavetaDoMenu } from '@/composables/useGavetaDoMenu'
import { useMenuDoParceiro } from '@/composables/useMenuDoParceiro'
import { useMenuPadrao } from '@/composables/useMenuPadrao'
import type { Espaco } from '@/navegacao/espacos'
import {
  alternarFixado,
  alternarOculto,
  ESPACOS_DE_ABERTURA,
  MAXIMO_DE_FIXADOS,
  rascunhoDe,
  reordenarFixados,
  reordenarSecao,
  secoesParaPersonalizar,
  type LinhaDoMenu,
  type MenuLido,
  type Rascunho,
  type SecaoParaPersonalizar,
} from '@/navegacao/menu-da-api'
import { ApiError } from '@/service/api'
import type { ChaveDoMenu, EspacoInicialDoMenu } from '@/service/parceiro/menu-service'

const props = defineProps<{
  /** O mapa inteiro do portal (módulo e permissão), não o recortado pelo menu. */
  espacos: Espaco[]
}>()

/** A pausa depois da última mudança antes de gravar: dez cliques seguidos viram um `PUT`. */
const ESPERA_MS = 600
const GRUPO_DOS_FIXADOS = 'fixados'

const { t } = useI18n()
const gaveta = useGavetaDoMenu()
const menuDoParceiro = useMenuDoParceiro()
const menu = menuDoParceiro.menu
const menuPadrao = useMenuPadrao()

/** Qual menu a gaveta arruma: o da pessoa ou o padrão do estabelecimento (do dono). */
const qual = computed(() => gaveta.aberta.value)
const ehPadrao = computed(() => qual.value === 'padrao')
/** O menu que a tela mostra e arruma. */
const menuDaTela = computed<MenuLido | null>(() =>
  ehPadrao.value ? menuPadrao.padrao.value : menu.value,
)
/** O padrão de quem não é dono vem só para ler: a tela não oferece a ação. */
const podeEditar = computed(() => !ehPadrao.value || (menuPadrao.padrao.value?.podeEditar ?? false))

type Estado = 'carregando' | 'pronto' | 'falhou'
type Salvamento = 'parado' | 'salvando' | 'salvo' | 'restaurado'

const estado = ref<Estado>('carregando')
const rascunho = ref<Rascunho | null>(null)
const salvamento = ref<Salvamento>('parado')
const erro = ref<string | null>(null)
/** Outro aparelho salvou antes: a tela já mostra o menu de agora e pede para conferir. */
const conferir = ref(false)
const confirmarRestaurar = ref(false)
const anuncio = ref('')

let espera: ReturnType<typeof setTimeout> | null = null

const visivel = computed({
  get: () => gaveta.aberta.value !== null,
  set: (aberta: boolean) => {
    if (!aberta) fechar()
  },
})

async function abrir() {
  estado.value = 'carregando'
  erro.value = null
  conferir.value = false
  salvamento.value = 'parado'

  if (ehPadrao.value) {
    const padrao = await menuPadrao.ler().catch(() => null)

    if (!padrao) {
      estado.value = 'falhou'
      return
    }

    rascunho.value = rascunhoDe(padrao)
    estado.value = 'pronto'
    return
  }

  /* Relê ao abrir: a versão de agora evita o 409 de quem arrumou o menu noutro aparelho. */
  await menuDoParceiro.recarregar()

  if (!menu.value || !menuDoParceiro.lidoAgora.value) {
    estado.value = 'falhou'
    return
  }

  rascunho.value = rascunhoDe(menu.value)
  estado.value = 'pronto'
}

watch(
  qual,
  (aberta, antes) => {
    /* Trocar de menu com a gaveta aberta grava o que falta no menu de antes. */
    if (espera && antes) void salvarAgora(antes === 'padrao')
    if (aberta) void abrir()
  },
  { immediate: true },
)

/* ------------------------------------------------------------------------ o que a tela mostra */

const secoes = computed<SecaoParaPersonalizar[]>(() =>
  menuDaTela.value && rascunho.value
    ? secoesParaPersonalizar(props.espacos, menuDaTela.value, rascunho.value)
    : [],
)

/** As seções agrupadas pelo espaço delas, na ordem do mapa. */
const porEspaco = computed(() => {
  const grupos: { espaco: Espaco; secoes: SecaoParaPersonalizar[] }[] = []

  for (const secao of secoes.value) {
    const ultimo = grupos[grupos.length - 1]

    if (ultimo?.espaco.id === secao.espaco.id) ultimo.secoes.push(secao)
    else grupos.push({ espaco: secao.espaco, secoes: [secao] })
  }

  return grupos
})

type LinhaNoTopo = { linha: LinhaDoMenu; espaco: Espaco }

const linhaPorChave = computed(
  () =>
    new Map<ChaveDoMenu, LinhaNoTopo>(
      secoes.value.flatMap((secao) =>
        secao.linhas.map((linha) => [linha.chave, { linha, espaco: secao.espaco }] as const),
      ),
    ),
)

/** Os fixados que esta tela mostra, na ordem do rascunho (ou do arrasto em curso). */
const fixados = computed<LinhaNoTopo[]>(() => {
  const chaves = ordemNaTela(GRUPO_DOS_FIXADOS, rascunho.value?.fixados ?? [])

  return chaves.flatMap((chave) => linhaPorChave.value.get(chave) ?? [])
})

const topoCheio = computed(() => fixados.value.length >= MAXIMO_DE_FIXADOS)

const opcoesDeAbertura = computed(() => {
  const naApi = new Set<string>(menuDaTela.value?.espacos.map((espaco) => espaco.espaco) ?? [])
  const escolhiveis = new Set<string>(ESPACOS_DE_ABERTURA)

  return [
    {
      valor: 'inicio' as EspacoInicialDoMenu,
      rotulo: t('shell.barra.inicio'),
      icone: 'ph ph-house-simple',
    },
    ...props.espacos
      .filter((espaco) => escolhiveis.has(espaco.id) && naApi.has(espaco.id))
      .map((espaco) => ({
        valor: espaco.id as EspacoInicialDoMenu,
        rotulo: espaco.rotulo,
        icone: espaco.icone,
      })),
  ]
})

const valorDaAbertura = computed<EspacoInicialDoMenu>(() => {
  const escolhido = rascunho.value?.espacoInicial

  return opcoesDeAbertura.value.some((opcao) => opcao.valor === escolhido)
    ? (escolhido as EspacoInicialDoMenu)
    : 'inicio'
})

const opcaoDaAbertura = computed(() =>
  opcoesDeAbertura.value.find((opcao) => opcao.valor === valorDaAbertura.value),
)

/* ---------------------------------------------------------------------------- mudar e salvar */

function mudar(novo: Rascunho) {
  if (novo === rascunho.value || !podeEditar.value) return

  rascunho.value = novo
  erro.value = null
  conferir.value = false
  salvamento.value = 'salvando'

  /* A barra é a da pessoa: só o menu dela ganha a prévia. */
  if (!ehPadrao.value) menuDoParceiro.mostrarPrevia(novo)

  if (espera) clearTimeout(espera)
  espera = setTimeout(() => void salvarAgora(), ESPERA_MS)
}

/** `doPadrao` lido na chamada: fechar a gaveta grava o que falta e zera o `qual`. */
async function salvarAgora(doPadrao = ehPadrao.value) {
  if (espera) {
    clearTimeout(espera)
    espera = null
  }

  const enviado = rascunho.value

  if (!enviado) return

  salvamento.value = 'salvando'

  const preferencias = {
    ocultos: enviado.ocultos,
    ordem: enviado.ordem,
    fixados: enviado.fixados,
    espacoInicial: enviado.espacoInicial,
  }

  try {
    const salvo = doPadrao
      ? await menuPadrao.salvar(preferencias)
      : await menuDoParceiro.salvarPreferencias(preferencias)

    /* O dono que segue o padrão vê o padrão novo na barra dele. */
    if (doPadrao && !menu.value?.personalizado) void menuDoParceiro.recarregar()

    if (rascunho.value === enviado && !espera) {
      /* O que a API guardou (ela descarta chave que a pessoa não vê). */
      rascunho.value = rascunhoDe(salvo)
      salvamento.value = 'salvo'
    } else if (rascunho.value && !doPadrao && !ehPadrao.value) {
      /* A pessoa mexeu de novo enquanto este ia: a barra fica com a mudança nova. */
      menuDoParceiro.mostrarPrevia(rascunho.value)
    }
  } catch (falha) {
    tratarErro(falha, doPadrao)
  }
}

function tratarErro(falha: unknown, doPadrao = false) {
  const codigo = falha instanceof ApiError ? falha.codigo : undefined

  /* O 409 já releu o menu; o resto volta ao último que a API devolveu. */
  if (codigo !== 'MENU_VERSAO_MUDOU' && !doPadrao) menuDoParceiro.desfazerPrevia()

  /* A gaveta já mostra o outro menu (trocou no meio da gravação): a tela dele fica como está. */
  if (doPadrao !== ehPadrao.value) return

  if (espera) {
    clearTimeout(espera)
    espera = null
  }

  salvamento.value = 'parado'
  conferir.value = codigo === 'MENU_VERSAO_MUDOU'

  /* Quem não é dono não grava o padrão: a tela deixa de oferecer a ação. */
  if (codigo === 'MENU_APENAS_DONO' && menuPadrao.padrao.value) {
    menuPadrao.padrao.value = { ...menuPadrao.padrao.value, podeEditar: false }
  }

  erro.value =
    falha instanceof ApiError ? falha.message : t('menuPersonalizado.gaveta.erroAoSalvar')

  const base = doPadrao ? menuPadrao.padrao.value : menu.value

  if (base) rascunho.value = rascunhoDe(base)
}

function escolherAbertura(valor: EspacoInicialDoMenu) {
  if (rascunho.value && valor !== valorDaAbertura.value) {
    mudar({ ...rascunho.value, espacoInicial: valor })
  }
}

function fixar(chave: ChaveDoMenu) {
  if (rascunho.value) mudar(alternarFixado(rascunho.value, chave))
}

function esconder(chave: ChaveDoMenu) {
  if (rascunho.value) mudar(alternarOculto(rascunho.value, chave))
}

async function restaurar() {
  if (espera) {
    clearTimeout(espera)
    espera = null
  }

  erro.value = null
  conferir.value = false
  salvamento.value = 'salvando'

  try {
    const restaurado = await menuDoParceiro.restaurarPadrao()

    rascunho.value = rascunhoDe(restaurado)
    salvamento.value = 'restaurado'
  } catch (falha) {
    tratarErro(falha)
  }
}

/** Fechar com mudança esperando a pausa grava na hora: nada se perde. */
function fechar() {
  if (espera) void salvarAgora()

  gaveta.fechar()
}

onBeforeUnmount(() => {
  if (espera) void salvarAgora()
})

/* ------------------------------------------------------------------------------- a ordem */

type Arrasto = {
  grupo: string
  chave: ChaveDoMenu
  ordem: ChaveDoMenu[]
  inicial: ChaveDoMenu[]
  lista: HTMLElement
}

const arrasto = ref<Arrasto | null>(null)

/** A ordem de um grupo na tela: a do arrasto em curso, ou a do rascunho. */
function ordemNaTela(grupo: string, chaves: ChaveDoMenu[]) {
  return arrasto.value?.grupo === grupo ? arrasto.value.ordem : chaves
}

/** As telas que mudam de lugar numa seção (as de fora das áreas ficam no fim, paradas). */
function moveisDaSecao(secao: SecaoParaPersonalizar) {
  return secao.linhas.filter((linha) => !linha.foraDasAreas).map((linha) => linha.chave)
}

function linhasDaSecao(secao: SecaoParaPersonalizar): LinhaDoMenu[] {
  if (arrasto.value?.grupo !== secao.id) return secao.linhas

  const porChave = new Map(secao.linhas.map((linha) => [linha.chave, linha]))
  const moveis = arrasto.value.ordem.flatMap((chave) => porChave.get(chave) ?? [])

  return [...moveis, ...secao.linhas.filter((linha) => linha.foraDasAreas)]
}

function arrastando(grupo: string, chave: ChaveDoMenu) {
  return arrasto.value?.grupo === grupo && arrasto.value.chave === chave
}

function aplicarOrdem(grupo: string, ordem: ChaveDoMenu[]) {
  if (!rascunho.value) return

  mudar(
    grupo === GRUPO_DOS_FIXADOS
      ? reordenarFixados(rascunho.value, ordem)
      : reordenarSecao(rascunho.value, ordem),
  )
}

function comecarArrasto(
  evento: PointerEvent,
  grupo: string,
  chave: ChaveDoMenu,
  chaves: ChaveDoMenu[],
) {
  if (evento.button !== 0) return

  const lista = (evento.currentTarget as HTMLElement | null)?.closest('ul')

  if (!lista) return

  evento.preventDefault()
  arrasto.value = { grupo, chave, ordem: [...chaves], inicial: [...chaves], lista }
  window.addEventListener('pointermove', moverArrasto)
  window.addEventListener('pointerup', soltarArrasto)
  window.addEventListener('pointercancel', cancelarArrasto)
}

/**
 * A linha arrastada vai para o vão em que o ponteiro está. As outras são medidas pelo `offsetTop`,
 * que ignora o deslize em curso: medir pela caixa na tela fazia a linha ir e voltar no meio dele.
 */
function moverArrasto(evento: PointerEvent) {
  const atual = arrasto.value

  if (!atual) return

  const y = evento.clientY - atual.lista.getBoundingClientRect().top
  let destino = 0

  for (const linha of atual.lista.querySelectorAll<HTMLElement>('[data-chave]')) {
    const chave = linha.dataset.chave as ChaveDoMenu

    if (chave === atual.chave || !atual.ordem.includes(chave)) continue
    if (y > linha.offsetTop + linha.offsetHeight / 2) destino += 1
  }

  const ordem = atual.ordem.filter((chave) => chave !== atual.chave)

  ordem.splice(destino, 0, atual.chave)

  if (ordem.join() !== atual.ordem.join()) atual.ordem = ordem
}

function pararDeOuvir() {
  window.removeEventListener('pointermove', moverArrasto)
  window.removeEventListener('pointerup', soltarArrasto)
  window.removeEventListener('pointercancel', cancelarArrasto)
}

function soltarArrasto() {
  const atual = arrasto.value

  pararDeOuvir()
  arrasto.value = null

  if (atual && atual.ordem.join() !== atual.inicial.join()) aplicarOrdem(atual.grupo, atual.ordem)
}

function cancelarArrasto() {
  pararDeOuvir()
  arrasto.value = null
}

onBeforeUnmount(pararDeOuvir)

/** As setas na alça: uma posição por vez, com o foco ficando na alça e o lugar novo anunciado. */
function moverComTeclado(grupo: string, linha: LinhaDoMenu, chaves: ChaveDoMenu[], passo: -1 | 1) {
  const indice = chaves.indexOf(linha.chave)
  const alvo = indice + passo

  if (indice < 0 || alvo < 0 || alvo >= chaves.length) return

  const ordem = chaves.filter((chave) => chave !== linha.chave)

  ordem.splice(alvo, 0, linha.chave)
  aplicarOrdem(grupo, ordem)

  anuncio.value = t('menuPersonalizado.gaveta.posicao', {
    nome: linha.destino.rotulo,
    posicao: alvo + 1,
    total: chaves.length,
  })

  void nextTick(() =>
    document.querySelector<HTMLElement>(`[data-alca="${grupo}:${linha.chave}"]`)?.focus(),
  )
}

/* ---------------------------------------------------------------------------------- o pé */

const textoDoEstado = computed(() => {
  if (salvamento.value === 'salvando') return t('menuPersonalizado.gaveta.salvando')
  if (salvamento.value === 'salvo' && ehPadrao.value) return t('menuPersonalizado.padrao.salvo')
  if (salvamento.value === 'salvo') return t('menuPersonalizado.gaveta.salvo')
  if (salvamento.value === 'restaurado') return t('menuPersonalizado.gaveta.restaurado')

  return ''
})
</script>

<template>
  <CadastroGaveta
    v-model:visible="visivel"
    :titulo="ehPadrao ? t('menuPersonalizado.padrao.titulo') : t('menuPersonalizado.gaveta.titulo')"
    :icone="ehPadrao ? 'ph ph-users-three' : 'ph ph-sliders-horizontal'"
    largura="32rem"
  >
    <p class="eg__dica">
      {{ ehPadrao ? t('menuPersonalizado.padrao.dica') : t('menuPersonalizado.gaveta.dica') }}
    </p>

    <UiLinhasCarregando
      v-if="estado === 'carregando'"
      :linhas="6"
      :rotulo="t('menuPersonalizado.gaveta.carregando')"
    />

    <div v-else-if="estado === 'falhou'" class="mp-falhou">
      <p class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        {{ t('menuPersonalizado.gaveta.erroAoAbrir') }}
      </p>
      <Button
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-arrow-clockwise"
        :label="t('common.tryAgain')"
        @click="abrir"
      />
    </div>

    <template v-else-if="rascunho">
      <!-- Preso no alto da gaveta: quem clicou lá embaixo vê o aviso sem rolar. -->
      <p v-if="erro" class="eg__erro mp-erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>
          {{ erro }}
          <template v-if="conferir">{{ t('menuPersonalizado.gaveta.conferir') }}</template>
        </span>
      </p>

      <!-- O padrão de quem não é dono: a tela mostra, sem oferecer a ação. -->
      <p v-else-if="!podeEditar" class="mp-so-ler">
        <i class="ph ph-lock-simple" aria-hidden="true" />
        {{ t('menuPersonalizado.padrao.soDono') }}
      </p>

      <section class="eg__secao">
        <label class="eg__rotulo" for="mp-abertura">{{
          t('menuPersonalizado.gaveta.abrirEm')
        }}</label>
        <Select
          input-id="mp-abertura"
          :model-value="valorDaAbertura"
          :options="opcoesDeAbertura"
          option-label="rotulo"
          option-value="valor"
          :disabled="!podeEditar"
          @update:model-value="escolherAbertura"
        >
          <template #value>
            <span v-if="opcaoDaAbertura" class="mp-opcao">
              <i :class="opcaoDaAbertura.icone" aria-hidden="true" />
              {{ opcaoDaAbertura.rotulo }}
            </span>
          </template>
          <template #option="{ option }">
            <span class="mp-opcao">
              <i :class="option.icone" aria-hidden="true" />
              {{ option.rotulo }}
            </span>
          </template>
        </Select>
      </section>

      <!-- O topo: os fixados, na ordem da pessoa. -->
      <section class="mp-grupo" aria-labelledby="mp-topo-titulo">
        <header class="mp-grupo__cabeca">
          <h3 id="mp-topo-titulo" class="mp-grupo__titulo">
            <span class="ui-ladrilho ui-ladrilho--p mp-grupo__ladrilho" aria-hidden="true">
              <i class="ph ph-push-pin" />
            </span>
            {{ t('menuPersonalizado.gaveta.noTopo') }}
          </h3>
          <span class="mp-grupo__conta" :class="{ 'mp-grupo__conta--cheio': topoCheio }">
            {{
              t('menuPersonalizado.gaveta.fixadosConta', {
                n: fixados.length,
                max: MAXIMO_DE_FIXADOS,
              })
            }}
          </span>
        </header>

        <p v-if="!fixados.length" class="eg__dica mp-grupo__vazio">
          {{ t('menuPersonalizado.gaveta.semFixados') }}
        </p>
        <TransitionGroup
          v-else
          tag="ul"
          name="mp-linha"
          class="mp-lista"
          :aria-labelledby="'mp-topo-titulo'"
        >
          <li
            v-for="item in fixados"
            :key="item.linha.chave"
            :data-chave="item.linha.chave"
            class="mp-linha"
            :class="[
              `pj-lugar--${item.espaco.lugar}`,
              { 'mp-linha--arrastando': arrastando(GRUPO_DOS_FIXADOS, item.linha.chave) },
            ]"
          >
            <Button
              unstyled
              type="button"
              class="mp-alca"
              :data-alca="`${GRUPO_DOS_FIXADOS}:${item.linha.chave}`"
              :aria-label="t('menuPersonalizado.gaveta.mover', { nome: item.linha.destino.rotulo })"
              :title="t('menuPersonalizado.gaveta.moverDica')"
              :disabled="!podeEditar || fixados.length < 2"
              @pointerdown="
                comecarArrasto(
                  $event,
                  GRUPO_DOS_FIXADOS,
                  item.linha.chave,
                  fixados.map((fixado) => fixado.linha.chave),
                )
              "
              @keydown.up.prevent="
                moverComTeclado(
                  GRUPO_DOS_FIXADOS,
                  item.linha,
                  fixados.map((fixado) => fixado.linha.chave),
                  -1,
                )
              "
              @keydown.down.prevent="
                moverComTeclado(
                  GRUPO_DOS_FIXADOS,
                  item.linha,
                  fixados.map((fixado) => fixado.linha.chave),
                  1,
                )
              "
            >
              <i class="ph ph-dots-six-vertical" aria-hidden="true" />
            </Button>
            <i class="mp-linha__icone" :class="item.linha.destino.icone" aria-hidden="true" />
            <span class="mp-linha__texto">
              <strong>{{ item.linha.destino.rotulo }}</strong>
              <small>{{ item.espaco.rotulo }}</small>
            </span>
            <span v-if="podeEditar" class="mp-linha__acoes">
              <Button
                type="button"
                size="small"
                icon="ph ph-push-pin"
                :aria-pressed="true"
                :aria-label="
                  t('menuPersonalizado.gaveta.fixar', { nome: item.linha.destino.rotulo })
                "
                :title="t('menuPersonalizado.gaveta.fixar', { nome: item.linha.destino.rotulo })"
                @click="fixar(item.linha.chave)"
              />
            </span>
          </li>
        </TransitionGroup>
      </section>

      <!-- Cada espaço, com as seções dele: arrastar, fixar, esconder. -->
      <section
        v-for="grupo in porEspaco"
        :key="grupo.espaco.id"
        class="mp-grupo"
        :class="`pj-lugar--${grupo.espaco.lugar}`"
        :aria-labelledby="`mp-espaco-${grupo.espaco.id}`"
      >
        <header class="mp-grupo__cabeca">
          <h3 :id="`mp-espaco-${grupo.espaco.id}`" class="mp-grupo__titulo">
            <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
              <i :class="grupo.espaco.icone" />
            </span>
            {{ grupo.espaco.rotulo }}
          </h3>
        </header>

        <div v-for="secao in grupo.secoes" :key="secao.id" class="mp-secao">
          <h4 v-if="grupo.secoes.length > 1" :id="`mp-secao-${secao.id}`" class="mp-secao__titulo">
            {{ secao.secao.rotulo }}
          </h4>
          <TransitionGroup
            tag="ul"
            name="mp-linha"
            class="mp-lista"
            :aria-labelledby="
              grupo.secoes.length > 1 ? `mp-secao-${secao.id}` : `mp-espaco-${grupo.espaco.id}`
            "
          >
            <li
              v-for="linha in linhasDaSecao(secao)"
              :key="linha.chave"
              :data-chave="linha.foraDasAreas ? undefined : linha.chave"
              class="mp-linha"
              :class="{
                'mp-linha--oculta': linha.oculto,
                'mp-linha--fora': linha.foraDasAreas,
                'mp-linha--arrastando': arrastando(secao.id, linha.chave),
              }"
            >
              <Button
                v-if="!linha.foraDasAreas"
                unstyled
                type="button"
                class="mp-alca"
                :data-alca="`${secao.id}:${linha.chave}`"
                :aria-label="t('menuPersonalizado.gaveta.mover', { nome: linha.destino.rotulo })"
                :title="t('menuPersonalizado.gaveta.moverDica')"
                :disabled="!podeEditar || moveisDaSecao(secao).length < 2"
                @pointerdown="comecarArrasto($event, secao.id, linha.chave, moveisDaSecao(secao))"
                @keydown.up.prevent="moverComTeclado(secao.id, linha, moveisDaSecao(secao), -1)"
                @keydown.down.prevent="moverComTeclado(secao.id, linha, moveisDaSecao(secao), 1)"
              >
                <i class="ph ph-dots-six-vertical" aria-hidden="true" />
              </Button>
              <span v-else class="mp-alca mp-alca--vazia" aria-hidden="true" />

              <i class="mp-linha__icone" :class="linha.destino.icone" aria-hidden="true" />
              <span class="mp-linha__texto">
                <strong>{{ linha.destino.rotulo }}</strong>
                <small v-if="linha.foraDasAreas">{{
                  t('menuPersonalizado.gaveta.foraDasAreas')
                }}</small>
                <small v-else-if="linha.oculto">{{
                  t('menuPersonalizado.gaveta.escondida')
                }}</small>
              </span>

              <span v-if="!linha.foraDasAreas && podeEditar" class="mp-linha__acoes">
                <Button
                  type="button"
                  size="small"
                  icon="ph ph-push-pin"
                  :severity="linha.fixado ? undefined : 'secondary'"
                  :outlined="!linha.fixado"
                  :aria-pressed="linha.fixado"
                  :aria-label="t('menuPersonalizado.gaveta.fixar', { nome: linha.destino.rotulo })"
                  :title="
                    !linha.fixado && topoCheio
                      ? t('menuPersonalizado.gaveta.cheio', { max: MAXIMO_DE_FIXADOS })
                      : t('menuPersonalizado.gaveta.fixar', { nome: linha.destino.rotulo })
                  "
                  :disabled="!linha.fixado && topoCheio"
                  @click="fixar(linha.chave)"
                />
                <Button
                  type="button"
                  size="small"
                  :icon="linha.oculto ? 'ph ph-eye-slash' : 'ph ph-eye'"
                  severity="secondary"
                  outlined
                  :aria-pressed="linha.oculto"
                  :aria-label="
                    t('menuPersonalizado.gaveta.esconder', { nome: linha.destino.rotulo })
                  "
                  :title="t('menuPersonalizado.gaveta.esconder', { nome: linha.destino.rotulo })"
                  @click="esconder(linha.chave)"
                />
              </span>
            </li>
          </TransitionGroup>
        </div>
      </section>

      <p class="sr-only" aria-live="polite">{{ anuncio }}</p>
    </template>

    <template #pe>
      <span class="mp-estado" aria-live="polite">
        <i
          v-if="salvamento === 'salvo' || salvamento === 'restaurado'"
          class="ph ph-check-circle mp-estado__ok"
          aria-hidden="true"
        />
        {{ textoDoEstado }}
      </span>
      <Button
        v-if="!ehPadrao"
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-arrow-counter-clockwise"
        :label="t('menuPersonalizado.gaveta.restaurar')"
        :disabled="estado !== 'pronto' || !menu?.personalizado"
        @click="confirmarRestaurar = true"
      />
      <Button type="button" :label="t('menuPersonalizado.gaveta.pronto')" @click="fechar" />
    </template>
  </CadastroGaveta>

  <ConfirmActionDialog
    v-model:visible="confirmarRestaurar"
    :title="t('menuPersonalizado.gaveta.restaurarTitulo')"
    :message="t('menuPersonalizado.gaveta.restaurarTexto')"
    :confirm-label="t('menuPersonalizado.gaveta.restaurar')"
    :cancel-label="t('common.cancel')"
    severity="secondary"
    @confirm="restaurar"
  />
</template>

<style scoped>
.mp-falhou {
  display: grid;
  justify-items: start;
  gap: 12px;
}

.mp-erro {
  position: sticky;
  z-index: 3;
  top: 0;
  padding: 10px 12px;
  border: 1px solid var(--linha-suave);
  border-radius: 12px;
  background: var(--superficie);
  box-shadow: 0 8px 20px -14px rgb(16 48 42 / 45%);
}

.mp-so-ler {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 13px;
}

.mp-so-ler i {
  color: var(--tinta-3);
  font-size: 16px;
}

.mp-opcao {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.mp-opcao i {
  color: var(--tinta-2);
  font-size: 16px;
}

/* Cada assunto da gaveta separado do anterior por um fio, sem caixa por item. */
.mp-grupo {
  display: grid;
  gap: 8px;
  padding-top: 18px;
  border-top: 1px solid var(--linha-suave);
}

.mp-grupo__cabeca {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.mp-grupo__titulo {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  color: var(--tinta);
  font-size: 15px;
  font-weight: 650;
}

.mp-grupo__ladrilho {
  background: var(--superficie-2);
  color: var(--tinta-2);
}

.mp-grupo__conta {
  color: var(--tinta-3);
  font-family: var(--font-dados);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

.mp-grupo__conta--cheio {
  color: var(--atencao-tinta);
}

.mp-grupo__vazio {
  padding-inline-start: 40px;
}

.mp-secao {
  display: grid;
  gap: 2px;
}

.mp-secao__titulo {
  margin: 6px 0 2px;
  padding-inline-start: 40px;
  color: var(--tinta-3);
  font-size: 12px;
  font-weight: 650;
  letter-spacing: 0.01em;
}

/* A lista é a referência do `offsetTop` das linhas no arrasto. */
.mp-lista {
  position: relative;
  display: grid;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.mp-linha {
  display: grid;
  min-height: 48px;
  align-items: center;
  gap: 10px;
  padding: 4px 4px 4px 0;
  border-radius: 12px;
  background: var(--superficie);
  grid-template-columns: 30px 22px minmax(0, 1fr) auto;
  transition:
    background-color 150ms ease-out,
    box-shadow 150ms ease-out;
}

.mp-linha:hover {
  background: var(--superficie-2);
}

/* A linha que está sendo arrastada sobe um pouco: é ela que se mexe. */
.mp-linha--arrastando,
.mp-linha--arrastando:hover {
  z-index: 1;
  background: var(--superficie);
  box-shadow:
    0 0 0 1px var(--linha-suave),
    0 10px 24px -12px rgb(16 48 42 / 45%);
}

.mp-linha__icone {
  color: var(--pj-lugar-tinta);
  font-size: 19px;
  text-align: center;
}

.mp-linha__texto {
  display: grid;
  min-width: 0;
  gap: 1px;
}

.mp-linha__texto strong {
  overflow: hidden;
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mp-linha__texto small {
  color: var(--tinta-3);
  font-size: 12px;
}

.mp-linha__acoes {
  display: inline-flex;
  gap: 6px;
}

/* Escondida: continua na lista (para mostrar de novo), apagada. */
.mp-linha--oculta .mp-linha__icone,
.mp-linha--oculta .mp-linha__texto strong {
  opacity: 0.5;
}

.mp-linha--fora {
  background: transparent;
}

.mp-linha--fora .mp-linha__icone,
.mp-linha--fora .mp-linha__texto {
  opacity: 0.55;
}

/* A alça: só o ícone de pegar, sem desenho de botão; o toque não rola a gaveta. */
.mp-alca {
  display: grid;
  width: 30px;
  height: 40px;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--tinta-3);
  cursor: grab;
  font-size: 18px;
  touch-action: none;
}

.mp-alca:disabled {
  cursor: default;
  opacity: 0.35;
}

.mp-alca:focus-visible {
  outline: 2px solid var(--musgo, currentcolor);
  outline-offset: -2px;
}

.mp-linha--arrastando .mp-alca {
  color: var(--tinta);
  cursor: grabbing;
}

.mp-alca--vazia {
  cursor: default;
}

.mp-estado {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-inline-end: auto;
  color: var(--tinta-2);
  font-size: 13px;
}

.mp-estado__ok {
  color: var(--ok-tinta);
  font-size: 16px;
}

/* Linha que muda de lugar, entra ou sai (fixar, arrastar): 180 ms, e nada com movimento reduzido. */
.mp-linha-move,
.mp-linha-enter-active,
.mp-linha-leave-active {
  transition:
    transform 180ms ease-out,
    opacity 180ms ease-out;
}

.mp-linha-enter-from,
.mp-linha-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

.mp-linha-leave-active {
  position: absolute;
  width: 100%;
}

@media (prefers-reduced-motion: reduce) {
  .mp-linha,
  .mp-linha-move,
  .mp-linha-enter-active,
  .mp-linha-leave-active {
    transition: none;
  }
}
</style>
