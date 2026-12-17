<script setup lang="ts">
/**
 * O menu no alto (formato "Menu no alto", Configurações → Aparência e menu da conta).
 *
 * Sem barra lateral: a tela ganha a largura inteira e o menu vira uma faixa branca no alto, com a
 * empresa à esquerda, o Início e um botão por espaço no meio, e as ferramentas da conta à direita
 * (pendência, avisos, a pessoa). Cada espaço abre um painel com as seções dele lado a lado: o título
 * da seção em cima e as telas embaixo, cada uma com o nome das abas que ela tem — quem abre o menu
 * da Clínica vê de uma vez o que mora em "Dia a dia", "Atendimento" e "Gestão".
 *
 * O espaço da tela atual fica aceso; o destino atual, aceso dentro do painel. Até 900 px a moldura
 * volta à gaveta de sempre (o `AppShell` decide).
 */
import Popover from 'primevue/popover'
import { computed, ref, watch, type ComponentPublicInstance } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'

import ShellAjuda from '@/components/layout/ShellAjuda.vue'
import ShellAvisos from '@/components/layout/ShellAvisos.vue'
import ShellConta from '@/components/layout/ShellConta.vue'
import ShellEmpresa from '@/components/layout/ShellEmpresa.vue'
import ShellPendencia from '@/components/layout/ShellPendencia.vue'
import { tomMaisGrave, type Destino, type Espaco, type Localizacao } from '@/navegacao/espacos'
import type { DestinoNoMenu } from '@/navegacao/menu-da-api'
import { useParceiroStore } from '@/stores/parceiro'

const props = withDefaults(
  defineProps<{
    espacos: Espaco[]
    aqui: Localizacao
    /** O topo do menu da pessoa (PJ-1DOHZZ): o que pede atenção e os fixados, num painel próprio. */
    atencao?: DestinoNoMenu[]
    fixados?: DestinoNoMenu[]
  }>(),
  { atencao: () => [], fixados: () => [] },
)

const { t } = useI18n()
const route = useRoute()
const parceiroStore = useParceiroStore()

/**
 * O logo da empresa no lugar da pata (perfil da empresa, 16/12/2026). O endereço que não abriu
 * (arquivo apagado, rede) volta para a pata; um logo novo tenta de novo.
 */
const logoQueFalhou = ref<string | null>(null)
const logoDaEmpresa = computed(() => {
  const logo = parceiroStore.parceiroLogo

  return logo && logo !== logoQueFalhou.value ? logo : null
})

const noInicio = computed(() => route.path === '/inicio')

const empresas = ref<InstanceType<typeof ShellEmpresa> | null>(null)
const empresasAbertas = ref(false)

/* Um painel por espaço: clicar no vizinho fecha o aberto (clique fora) e abre o dele. */
const paineis = new Map<string, InstanceType<typeof Popover>>()
const aberto = ref<string | null>(null)

function guardarPainel(id: string, el: Element | ComponentPublicInstance | null) {
  if (el) {
    paineis.set(id, el as unknown as InstanceType<typeof Popover>)
  } else {
    paineis.delete(id)
  }
}

function alternar(espaco: Espaco, evento: Event) {
  paineis.get(espaco.id)?.toggle(evento)
}

function fecharPaineis() {
  for (const painel of paineis.values()) {
    painel.hide()
  }
}

/* Escolher uma tela fecha o painel; trocar de tela por outro caminho (link, voltar) também. */
watch(() => route.fullPath, fecharPaineis)

/*
 * O topo da pessoa: um botão antes dos espaços, com o painel dos dois grupos lado a lado. O nome do
 * botão é o do grupo que tem item ("Fixados" quando há os dois); o selo soma o que pede atenção.
 */
const gruposDoTopo = computed(() =>
  [
    { id: 'atencao', rotulo: t('menuPersonalizado.barra.atencao'), itens: props.atencao },
    { id: 'fixados', rotulo: t('menuPersonalizado.barra.fixados'), itens: props.fixados },
  ].filter((grupo) => grupo.itens.length > 0),
)

const botaoDoTopo = computed(() => {
  if (!gruposDoTopo.value.length) return null

  const soAtencao = props.fixados.length === 0
  const selo = props.atencao.reduce((soma, item) => soma + (item.destino.selo ?? 0), 0)

  return {
    rotulo: soAtencao ? t('menuPersonalizado.barra.atencao') : t('menuPersonalizado.barra.fixados'),
    icone: soAtencao ? 'ph ph-warning-circle' : 'ph ph-push-pin',
    selo: selo || undefined,
    tom: tomMaisGrave(props.atencao.map((item) => item.destino.tom)),
    ativo: [...props.atencao, ...props.fixados].some((item) =>
      destinoAtivo(item.espaco, item.destino),
    ),
  }
})

const ID_DO_TOPO = 'topo-da-pessoa'

function alternarTopo(evento: Event) {
  paineis.get(ID_DO_TOPO)?.toggle(evento)
}

function destinoAtivo(espaco: Espaco, destino: Destino) {
  return props.aqui.espaco?.id === espaco.id && props.aqui.destino?.id === destino.id
}

/** O que mora dentro da tela, pelo nome das abas: "Calendário · Pedidos · Lista de espera". */
function abasDe(destino: Destino) {
  return destino.abas.length > 1 ? destino.abas.map((aba) => aba.rotulo).join(' · ') : ''
}
</script>

<template>
  <header class="topo-app">
    <div class="topo-app__marca-area">
      <button
        type="button"
        class="topo-app__marca"
        data-tour="seletor-de-clinica"
        aria-haspopup="menu"
        :aria-expanded="empresasAbertas"
        :aria-label="`${parceiroStore.parceiroNome}: ${t('shell.user.trocarEmpresa')}`"
        :title="`${parceiroStore.parceiroNome}\n${t('shell.user.trocarEmpresa')}`"
        @click="empresas?.alternar($event)"
      >
        <!-- O logo da empresa, quando ela tem um (perfil da empresa, 16/12/2026); senão, a pata. -->
        <span
          class="topo-app__pata"
          :class="{ 'topo-app__pata--logo': logoDaEmpresa }"
          aria-hidden="true"
        >
          <img
            v-if="logoDaEmpresa"
            :src="logoDaEmpresa"
            alt=""
            @error="logoQueFalhou = logoDaEmpresa"
          />
          <img v-else src="/pata.png" alt="" />
        </span>
        <strong class="topo-app__empresa" dir="auto">{{ parceiroStore.parceiroNome }}</strong>
        <i class="ph ph-caret-up-down topo-app__trocar" aria-hidden="true" />
      </button>
      <ShellEmpresa ref="empresas" @aberto="empresasAbertas = $event" />
    </div>

    <nav class="topo-app__nav" data-tour="menu-principal" :aria-label="t('shell.barra.navegacao')">
      <RouterLink
        class="topo-app__item"
        :class="{ 'topo-app__item--ativo': noInicio }"
        to="/inicio"
        :aria-current="noInicio ? 'page' : undefined"
      >
        <i class="ph ph-house-simple topo-app__icone" aria-hidden="true" />
        <span>{{ t('shell.barra.inicio') }}</span>
      </RouterLink>

      <div v-if="botaoDoTopo" class="topo-app__espaco topo-app__espaco--pessoa">
        <button
          type="button"
          class="topo-app__item"
          :class="{
            'topo-app__item--ativo': botaoDoTopo.ativo,
            'topo-app__item--aberto': aberto === ID_DO_TOPO,
          }"
          aria-haspopup="true"
          :aria-expanded="aberto === ID_DO_TOPO"
          :aria-controls="`menu-do-espaco-${ID_DO_TOPO}`"
          :aria-label="botaoDoTopo.rotulo"
          :title="botaoDoTopo.rotulo"
          @click="alternarTopo($event)"
        >
          <i
            class="topo-app__icone topo-app__icone--pessoa"
            :class="[botaoDoTopo.icone, { 'topo-app__icone--atencao': !fixados.length }]"
            aria-hidden="true"
          />
          <span class="topo-app__rotulo-da-pessoa">{{ botaoDoTopo.rotulo }}</span>
          <span
            v-if="botaoDoTopo.selo"
            class="topo-selo"
            :class="`topo-selo--${botaoDoTopo.tom ?? 'neutro'}`"
          >
            {{ botaoDoTopo.selo }}
          </span>
          <i class="ph ph-caret-down topo-app__seta" aria-hidden="true" />
        </button>

        <Popover
          :ref="(el) => guardarPainel(ID_DO_TOPO, el)"
          @show="aberto = ID_DO_TOPO"
          @hide="aberto === ID_DO_TOPO && (aberto = null)"
        >
          <nav
            :id="`menu-do-espaco-${ID_DO_TOPO}`"
            class="topo-menu"
            :style="{ '--colunas': gruposDoTopo.length }"
            :aria-label="botaoDoTopo.rotulo"
          >
            <section
              v-for="grupo in gruposDoTopo"
              :key="grupo.id"
              class="topo-menu__secao"
              :aria-labelledby="`topo-grupo-${grupo.id}`"
            >
              <h3 :id="`topo-grupo-${grupo.id}`" class="topo-menu__titulo">
                {{ grupo.rotulo }}
              </h3>
              <ul class="topo-menu__lista">
                <li
                  v-for="item in grupo.itens"
                  :key="item.chave"
                  :class="`pj-lugar--${item.espaco.lugar}`"
                >
                  <RouterLink
                    class="topo-menu__destino"
                    :class="{
                      'topo-menu__destino--ativo': destinoAtivo(item.espaco, item.destino),
                      'topo-menu__destino--bloqueado': item.destino.bloqueado,
                    }"
                    :to="item.destino.to"
                    active-class=""
                    exact-active-class=""
                    :aria-current="destinoAtivo(item.espaco, item.destino) ? 'page' : undefined"
                    :title="item.destino.tituloDoSelo"
                    @click="fecharPaineis"
                  >
                    <span class="topo-menu__icone topo-menu__icone--lugar" aria-hidden="true"
                      ><i :class="item.destino.icone"
                    /></span>
                    <span class="topo-menu__texto">
                      <strong>{{ item.destino.rotulo }}</strong>
                      <small>{{ item.espaco.rotulo }}</small>
                    </span>
                    <i
                      v-if="item.destino.bloqueado"
                      class="ph ph-lock-simple topo-menu__cadeado"
                      aria-hidden="true"
                    />
                    <span
                      v-else-if="item.destino.selo"
                      class="topo-selo"
                      :class="`topo-selo--${item.destino.tom ?? 'neutro'}`"
                      :aria-label="item.destino.tituloDoSelo"
                    >
                      {{ item.destino.selo }}
                    </span>
                  </RouterLink>
                </li>
              </ul>
            </section>
          </nav>
        </Popover>
      </div>

      <div
        v-for="espaco in espacos"
        :key="espaco.id"
        class="topo-app__espaco"
        :class="`pj-lugar--${espaco.lugar}`"
      >
        <button
          type="button"
          class="topo-app__item"
          :class="{
            'topo-app__item--ativo': aqui.espaco?.id === espaco.id,
            'topo-app__item--aberto': aberto === espaco.id,
          }"
          aria-haspopup="true"
          :aria-expanded="aberto === espaco.id"
          :aria-controls="`menu-do-espaco-${espaco.id}`"
          @click="alternar(espaco, $event)"
        >
          <span class="topo-app__ladrilho" aria-hidden="true"><i :class="espaco.icone" /></span>
          <span>{{ espaco.rotulo }}</span>
          <span
            v-if="espaco.selo"
            class="topo-selo"
            :class="`topo-selo--${espaco.tom ?? 'neutro'}`"
          >
            {{ espaco.selo }}
          </span>
          <i class="ph ph-caret-down topo-app__seta" aria-hidden="true" />
        </button>

        <Popover
          :ref="(el) => guardarPainel(espaco.id, el)"
          @show="aberto = espaco.id"
          @hide="aberto === espaco.id && (aberto = null)"
        >
          <nav
            :id="`menu-do-espaco-${espaco.id}`"
            class="topo-menu"
            :class="`pj-lugar--${espaco.lugar}`"
            :style="{ '--colunas': espaco.secoes.length }"
            :aria-label="t('settings.aparencia.formato.menuDoEspaco', { espaco: espaco.rotulo })"
          >
            <section
              v-for="secao in espaco.secoes"
              :key="secao.id"
              class="topo-menu__secao"
              :aria-labelledby="`topo-secao-${espaco.id}-${secao.id}`"
            >
              <h3 :id="`topo-secao-${espaco.id}-${secao.id}`" class="topo-menu__titulo">
                {{ secao.rotulo }}
              </h3>
              <ul class="topo-menu__lista">
                <li v-for="destino in secao.destinos" :key="destino.id">
                  <RouterLink
                    class="topo-menu__destino"
                    :class="{
                      'topo-menu__destino--ativo': destinoAtivo(espaco, destino),
                      'topo-menu__destino--bloqueado': destino.bloqueado,
                    }"
                    :to="destino.to"
                    active-class=""
                    exact-active-class=""
                    :aria-current="destinoAtivo(espaco, destino) ? 'page' : undefined"
                    :title="destino.tituloDoSelo"
                    @click="fecharPaineis"
                  >
                    <span class="topo-menu__icone" aria-hidden="true"
                      ><i :class="destino.icone"
                    /></span>
                    <span class="topo-menu__texto">
                      <strong>{{ destino.rotulo }}</strong>
                      <small v-if="abasDe(destino)">{{ abasDe(destino) }}</small>
                    </span>
                    <i
                      v-if="destino.bloqueado"
                      class="ph ph-lock-simple topo-menu__cadeado"
                      aria-hidden="true"
                    />
                    <span
                      v-else-if="destino.selo"
                      class="topo-selo"
                      :class="`topo-selo--${destino.tom ?? 'neutro'}`"
                      :aria-label="destino.tituloDoSelo"
                    >
                      {{ destino.selo }}
                    </span>
                  </RouterLink>
                </li>
              </ul>
            </section>
          </nav>
        </Popover>
      </div>
    </nav>

    <div class="topo-app__ferramentas">
      <ShellPendencia recolhida />
      <ShellAvisos recolhida />
      <ShellAjuda recolhida />
      <ShellConta recolhida />
    </div>
  </header>
</template>

<style scoped>
/*
 * A faixa do alto: branca como a página, separada dela só pela régua de véu (o menu do app). A
 * faixa sálvia da tela vem logo embaixo, e é ela que diz onde se está.
 */
.topo-app {
  position: relative;
  z-index: 40;
  display: flex;
  flex: none;
  min-height: 64px;
  align-items: center;
  gap: 16px;
  padding: 10px 20px;
  border-bottom: 1px solid var(--app-regua, var(--linha));
  background: var(--app-fundo, var(--superficie));
  color: var(--app-tinta, var(--tinta));
}

/* As palavras da barra (texto do sino, nome na conta) somem: aqui cada ferramenta é só o ícone. */
.topo-app :deep(.shell-rotulo) {
  display: none;
}

/* ------------------------------------------------------------------------------- a empresa */

.topo-app__marca-area {
  display: flex;
  min-width: 0;
  flex: 0 1 auto;
}

.topo-app__marca {
  display: flex;
  max-width: 240px;
  min-width: 0;
  align-items: center;
  gap: 10px;
  padding: 5px 10px 5px 5px;
  border: 0;
  border-radius: 14px;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font: inherit;
  text-align: start;
}

.topo-app__marca:hover {
  background: var(--app-toque, var(--superficie-2));
}

.topo-app__marca:focus-visible,
.topo-app__item:focus-visible {
  outline: 2px solid var(--app-salvia-texto, var(--musgo));
  outline-offset: 2px;
}

/* A pata no quadradinho sálvia do destaque, como no topo da barra lateral. */
.topo-app__pata {
  display: grid;
  width: 36px;
  height: 36px;
  flex: none;
  place-items: center;
  border-radius: 11px;
  background: var(--app-destaque, #76938d);
}

.topo-app__pata img {
  width: 24px;
  height: 24px;
  object-fit: contain;
}

/* Logo de empresa é feito para fundo claro: quadro branco, o logo inteiro dentro. */
.topo-app__pata--logo {
  overflow: hidden;
  background: #fff;
}

.topo-app__pata--logo img {
  width: 28px;
  height: 28px;
  object-fit: contain;
}

.topo-app__empresa {
  overflow: hidden;
  font-size: 14.5px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.topo-app__trocar {
  flex: none;
  color: var(--app-texto-2, var(--tinta-2));
  font-size: 15px;
}

/* ---------------------------------------------------------------------------- os espaços */

.topo-app__nav {
  display: flex;
  min-width: 0;
  flex: 1;
  align-items: center;
  gap: 4px;
}

.topo-app__espaco {
  display: flex;
}

.topo-app__item {
  display: inline-flex;
  height: 42px;
  align-items: center;
  gap: 9px;
  padding: 0 12px 0 8px;
  border: 0;
  border-radius: 13px;
  background: transparent;
  color: var(--app-tinta, var(--tinta));
  cursor: pointer;
  font: inherit;
  font-size: 14.5px;
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
  transition: background-color var(--pj-tempo-curto) var(--pj-curva-chega);
}

.topo-app__item:hover,
.topo-app__item--aberto {
  background: var(--app-toque, var(--superficie-2));
}

/* Onde se está: o véu da sálvia, como a pílula escolhida do app. */
.topo-app__item--ativo,
.topo-app__item--ativo:hover {
  background: var(--app-veu-forte, var(--superficie-2));
  font-weight: 700;
}

.topo-app__icone {
  width: 28px;
  color: var(--app-salvia-texto, var(--musgo));
  font-size: 19px;
  text-align: center;
}

/* O ícone do espaço no quadradinho pastel da cor dele (Clínica azul, Hotel lilás, Portal âmbar). */
.topo-app__ladrilho {
  display: grid;
  width: 28px;
  height: 28px;
  flex: none;
  place-items: center;
  border-radius: 9px;
  background: var(--pj-lugar-fundo);
  color: var(--pj-lugar-tinta);
  font-size: 16px;
}

/* O topo da pessoa: o alfinete (ou o aviso, quando só há o que pede atenção) na tinta da casa. */
.topo-app__icone--pessoa {
  width: 22px;
  font-size: 18px;
}

.topo-app__icone--atencao {
  color: var(--atencao-tinta);
}

/* No painel do topo, o ícone de cada tela leva a cor do espaço de onde ela veio. */
.topo-menu__icone.topo-menu__icone--lugar {
  background: var(--pj-lugar-fundo);
  color: var(--pj-lugar-tinta);
}

.topo-app__seta {
  color: var(--app-texto-2, var(--tinta-2));
  font-size: 12px;
  transition: transform var(--pj-tempo-medio) var(--pj-curva-chega);
}

.topo-app__item--aberto .topo-app__seta {
  transform: rotate(180deg);
}

/* ------------------------------------------------------------------------ as ferramentas */

.topo-app__ferramentas {
  display: flex;
  flex: none;
  align-items: center;
  gap: 6px;
}

/* O sino e a conta vieram do pé da barra: aqui são quadrados de 40 px. */
.topo-app__ferramentas :deep(.sino) {
  width: 40px;
  height: 40px;
  padding: 0;
  justify-content: center;
}

.topo-app__ferramentas :deep(.sino__icone) {
  width: 40px;
  height: 40px;
  border-radius: 13px;
}

.topo-app__ferramentas :deep(.pendencia-icone) {
  margin: 0;
}

.topo-app__ferramentas :deep(.conta__botao) {
  width: auto;
  padding: 3px;
  border: 0;
  border-radius: 999px;
  background: transparent;
}

.topo-app__ferramentas :deep(.conta__botao:hover) {
  background: var(--app-veu, var(--superficie-2));
}

/* ------------------------------------------------------------------------------- os selos */

.topo-selo {
  display: inline-grid;
  min-width: 22px;
  height: 22px;
  flex: none;
  padding: 0 6px;
  place-items: center;
  border-radius: 999px;
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  font-weight: 700;
  line-height: 1;
}

.topo-selo--neutro {
  background: var(--app-veu-forte, var(--superficie-2));
  color: var(--app-salvia-texto, var(--tinta-2));
}

.topo-selo--atencao {
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
}

.topo-selo--risco {
  background: var(--risco-fundo);
  color: var(--risco-tinta);
}

/* ------------------------------------------------------------------------------ o painel
 * As seções lado a lado, uma coluna cada. Cada tela leva embaixo o nome das abas: o que tem
 * dentro dela, sem abrir.
 */
.topo-menu {
  display: grid;
  width: min(calc(var(--colunas, 3) * 292px), calc(100vw - 48px));
  gap: 6px 14px;
  padding: 6px;
  grid-template-columns: repeat(var(--colunas, 3), minmax(0, 1fr));
}

.topo-menu__secao {
  display: grid;
  min-width: 0;
  align-content: start;
  gap: 4px;
}

.topo-menu__titulo {
  margin: 0;
  padding: 4px 10px 6px;
  border-bottom: 1px solid var(--app-regua, var(--linha-suave));
  color: var(--app-texto-2, var(--tinta-2));
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.01em;
}

.topo-menu__lista {
  display: grid;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.topo-menu__destino {
  display: flex;
  min-height: 48px;
  align-items: center;
  gap: 11px;
  padding: 6px 10px 6px 6px;
  border-radius: 13px;
  color: var(--app-tinta, var(--tinta));
  text-decoration: none;
  transition: background-color var(--pj-tempo-curto) var(--pj-curva-chega);
}

.topo-menu__destino:hover {
  background: var(--app-toque, var(--superficie-2));
}

.topo-menu__destino:focus-visible {
  outline: 2px solid var(--app-salvia-texto, var(--musgo));
  outline-offset: -2px;
}

.topo-menu__icone {
  display: grid;
  width: 34px;
  height: 34px;
  flex: none;
  place-items: center;
  border-radius: 11px;
  background: var(--app-veu, var(--superficie-2));
  color: var(--app-salvia-texto, var(--musgo));
  font-size: 18px;
}

.topo-menu__texto {
  display: grid;
  min-width: 0;
  flex: 1;
  gap: 1px;
}

.topo-menu__texto strong {
  font-size: 14px;
  font-weight: 650;
}

/* As abas inteiras, em até duas linhas: cortadas ("Lista de e…"), não diziam o que tem dentro. */
.topo-menu__texto small {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  color: var(--app-texto-2, var(--tinta-2));
  font-size: 12px;
  line-height: 1.35;
}

/* A tela atual: a pílula cheia do app, texto e ícone brancos. */
.topo-menu__destino--ativo,
.topo-menu__destino--ativo:hover {
  background: var(--app-destaque, var(--musgo));
  color: #fff;
}

.topo-menu__destino--ativo .topo-menu__icone {
  background: var(--app-vidro, rgb(0 0 0 / 13%));
  color: #fff;
}

.topo-menu__destino--ativo .topo-menu__texto small {
  color: rgb(255 255 255 / 85%);
}

.topo-menu__destino--ativo .topo-selo {
  background: #fff;
  color: var(--risco-tinta);
}

.topo-menu__destino--bloqueado {
  opacity: 0.7;
}

.topo-menu__cadeado {
  font-size: 13px;
}

/* No tablet deitado, cada espaço só com o quadradinho e o nome; a empresa encolhe primeiro. */
@media (max-width: 1100px) {
  .topo-app {
    gap: 10px;
    padding-inline: 14px;
  }

  .topo-app__marca {
    max-width: 180px;
  }

  .topo-app__item {
    padding-inline: 8px 10px;
  }
}

/*
 * Sem a seta abaixo de 1240 px: com o Financeiro (14/12/2026) a fileira chega a cinco espaços (seis
 * fora da produção, com a Saúde pública) e passava por cima do sino entre 1024 e 1220 px.
 */
@media (max-width: 1240px) {
  .topo-app__seta {
    display: none;
  }
}

@media (max-width: 1439px) {
  /*
   * O topo da pessoa fica só com o ícone (o nome vai no `title`), e o selo vai para o canto dele:
   * com a largura do botão inteiro a fileira passava por cima do sino em 1024 px.
   */
  .topo-app__rotulo-da-pessoa {
    display: none;
  }

  .topo-app__espaco--pessoa .topo-app__item {
    position: relative;
    padding-inline: 8px;
  }

  .topo-app__espaco--pessoa .topo-selo {
    position: absolute;
    top: 3px;
    min-width: 16px;
    height: 16px;
    padding: 0 4px;
    font-size: 10px;
    inset-inline-end: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .topo-app__item,
  .topo-app__seta,
  .topo-menu__destino {
    transition: none;
  }
}
</style>
