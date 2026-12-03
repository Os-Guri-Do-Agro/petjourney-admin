<script setup lang="ts">
/**
 * Financeiro › Sessões de caixa (PJ-6KH4AI, guia "financeiro da clínica (núcleo)", seção Rotas).
 *
 * Os caixas de todas as pessoas num lugar só, para quem lê o financeiro (`financeiro.ler`; a
 * recepção vê só o próprio, em Caixa › Meu caixa). Filtro por situação e pelo período da abertura
 * (a API usa 30 dias quando não vem período); em cada linha, quem operou, o fundo, o esperado, o
 * contado e a diferença. A lista vem por cursor ("Carregar mais" com os mesmos filtros). A linha
 * abre a sessão por dentro, com o livro e o "Conferir" (PJ-9NOGHV), pelo `?sessao=` do endereço.
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import SessaoDeCaixaGaveta from '@/components/financeiro/SessaoDeCaixaGaveta.vue'
import {
  diaDaApi,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import UiPagina from '@/components/ui/UiPagina.vue'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import {
  listarSessoesDeCaixa,
  STATUS_DA_SESSAO,
  type SessaoDeCaixa,
  type StatusDaSessao,
} from '@/service/parceiro/financeiro-service'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

/* O SelectButton não marca a opção de valor `null`: "Todos" tem um valor próprio. */
const TODAS = 'TODAS'
type FiltroDeStatus = StatusDaSessao | typeof TODAS

const status = ref<FiltroDeStatus>(TODAS)
const periodo = ref<Date[] | null>(null)

const sessoes = ref<SessaoDeCaixa[]>([])
const proximoCursor = ref<string | null>(null)
const carregando = ref(true)
const carregandoMais = ref(false)
const jaCarregou = ref(false)
const erro = ref('')

const opcoesDeStatus = computed(() => [
  { valor: TODAS, rotulo: t('financeiro.sessoes.filtro.TODAS') },
  ...STATUS_DA_SESSAO.map((valor) => ({ valor, rotulo: t(`financeiro.sessoes.filtro.${valor}`) })),
])

const periodoCompleto = computed(() =>
  periodo.value?.[0] && periodo.value?.[1] ? [periodo.value[0], periodo.value[1]] : null,
)

const filtrando = computed(() => status.value !== TODAS || Boolean(periodoCompleto.value))

function filtro(cursor: string | null = null) {
  return {
    status: status.value === TODAS ? null : status.value,
    de: periodoCompleto.value ? diaDaApi(periodoCompleto.value[0]!) : null,
    ate: periodoCompleto.value ? diaDaApi(periodoCompleto.value[1]!) : null,
    cursor,
  }
}

/** Cada busca nova invalida a anterior: a resposta que chega atrasada não pisa na nova. */
let pedido = 0

async function buscar() {
  const atual = ++pedido
  carregando.value = true
  erro.value = ''

  try {
    const pagina = await listarSessoesDeCaixa(filtro(), parceiroQuery())
    if (atual !== pedido) return
    sessoes.value = pagina.itens
    proximoCursor.value = pagina.proximoCursor
    jaCarregou.value = true
  } catch (err) {
    if (atual !== pedido) return
    erro.value = lerErroDoFinanceiro(err, t('financeiro.sessoes.erro')).mensagem
  } finally {
    if (atual === pedido) carregando.value = false
  }
}

/** A página seguinte, pelo cursor, com os mesmos filtros (o cursor não vale com outros). */
async function carregarMais() {
  if (!proximoCursor.value) return
  const atual = pedido
  carregandoMais.value = true

  try {
    const pagina = await listarSessoesDeCaixa(filtro(proximoCursor.value), parceiroQuery())
    if (atual !== pedido) return
    sessoes.value = [...sessoes.value, ...pagina.itens]
    proximoCursor.value = pagina.proximoCursor
  } catch (err) {
    if (err instanceof ApiError && err.codigo === 'CURSOR_INVALIDO') void buscar()
    else erro.value = lerErroDoFinanceiro(err, t('financeiro.sessoes.erro')).mensagem
  } finally {
    carregandoMais.value = false
  }
}

watch(status, () => void buscar())
watch(periodoCompleto, (agora, antes) => {
  if (Boolean(agora) || Boolean(antes)) void buscar()
})

onMounted(() => void buscar())

function limparFiltros() {
  status.value = TODAS
  periodo.value = null
}

/* ------------------------------------------------------------- a sessão por dentro (gaveta) */

const sessaoNaGaveta = computed(() =>
  typeof route.query.sessao === 'string' && route.query.sessao ? route.query.sessao : null,
)

const gavetaAberta = computed({
  get: () => Boolean(sessaoNaGaveta.value),
  set: (aberta: boolean) => {
    if (aberta) return
    const query = { ...route.query }
    delete query.sessao
    void router.replace({ query })
  },
})

function linkDaSessao(sessao: SessaoDeCaixa) {
  return { query: { ...route.query, sessao: sessao.id } }
}

/** A conferida muda na lista na hora (a situação e o selo). */
function aoConferir(conferida: SessaoDeCaixa) {
  sessoes.value = sessoes.value.map((s) => (s.id === conferida.id ? { ...s, ...conferida } : s))
}

/* -------------------------------------------------------------------------------- a linha */

function nome(sessao: SessaoDeCaixa) {
  return sessao.operadorNome || t('financeiro.sessoes.semNome')
}

function meta(sessao: SessaoDeCaixa) {
  return [
    t('financeiro.sessoes.abertoEm', { quando: rotulos.diaEHora(sessao.abertaEm) }),
    sessao.fechadaEm
      ? t('financeiro.sessoes.fechadoEm', { quando: rotulos.diaEHora(sessao.fechadaEm) })
      : '',
    sessao.conferidaEm
      ? t('financeiro.sessoes.conferidoEm', { quando: rotulos.diaEHora(sessao.conferidaEm) })
      : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

type Resultado = { texto: string; classe: string }

/** A diferença é o contado menos o esperado: bateu, a menos ou a mais; o caixa aberto não tem. */
function resultado(sessao: SessaoDeCaixa): Resultado {
  const diferenca = sessao.diferencaCentavos

  if (sessao.status === 'ABERTA' || diferenca === null) {
    return { texto: t('financeiro.sessoes.emAberto'), classe: 'ui-selo--contorno' }
  }
  if (diferenca === 0) return { texto: t('financeiro.sessoes.bateu'), classe: 'ui-selo--ok' }
  if (diferenca < 0) {
    return {
      texto: t('financeiro.sessoes.aMenos', { valor: reais(-diferenca) }),
      classe: 'ui-selo--risco',
    }
  }

  return {
    texto: t('financeiro.sessoes.aMais', { valor: reais(diferenca) }),
    classe: 'ui-selo--atencao',
  }
}

const SELO_DO_STATUS: Record<StatusDaSessao, string> = {
  ABERTA: 'ui-selo--atencao',
  FECHADA: 'ui-selo--contorno',
  CONFERIDA: 'ui-selo--ok',
}

/* O vazio que ensina: abrir, receber e fechar com contagem cega. */
const passosDoGuia = computed<PassoDoGuia[]>(() => [
  {
    id: 'abrir',
    icone: 'ph ph-cash-register',
    titulo: t('financeiro.sessoes.guia.abrir.titulo'),
    texto: t('financeiro.sessoes.guia.abrir.texto'),
    acao: {
      rotulo: t('financeiro.sessoes.irParaMeuCaixa'),
      icone: 'ph ph-arrow-right',
      aoClicar: () => void router.push('/clinica/caixa/sessao'),
    },
  },
  {
    id: 'receber',
    icone: 'ph ph-hand-coins',
    titulo: t('financeiro.sessoes.guia.receber.titulo'),
    texto: t('financeiro.sessoes.guia.receber.texto'),
  },
  {
    id: 'fechar',
    icone: 'ph ph-lock-key',
    titulo: t('financeiro.sessoes.guia.fechar.titulo'),
    texto: t('financeiro.sessoes.guia.fechar.texto'),
  },
])
</script>

<template>
  <UiPagina
    class="tela-sessoes"
    :resumo="t('financeiro.sessoes.resumo')"
    :carregando="carregando && !jaCarregou"
    :erro="erro && !jaCarregou ? erro : ''"
    @tentar-de-novo="buscar"
  >
    <!-- Os filtros ficam fora da caixa, em cima. -->
    <div class="sc__filtros" role="search">
      <SelectButton
        v-model="status"
        :options="opcoesDeStatus"
        option-label="rotulo"
        option-value="valor"
        :allow-empty="false"
        :aria-label="t('financeiro.sessoes.filtro.rotulo')"
      />
      <DatePicker
        v-model="periodo"
        class="sc__periodo"
        selection-mode="range"
        :manual-input="false"
        show-icon
        icon-display="input"
        :placeholder="t('financeiro.sessoes.filtro.periodo')"
        :aria-label="t('financeiro.sessoes.filtro.periodo')"
        :max-date="new Date()"
      />
      <Button
        v-if="filtrando"
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-x"
        :label="t('financeiro.sessoes.filtro.limpar')"
        @click="limparFiltros"
      />
    </div>

    <section class="ui-folha sc" :aria-label="t('financeiro.sessoes.lista')">
      <p v-if="erro && jaCarregou" class="sc__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          :label="t('cadastro.tentarDeNovo')"
          @click="buscar"
        />
      </p>

      <ul v-if="carregando && !sessoes.length" class="ui-lista" aria-busy="true">
        <li v-for="n in 4" :key="n" class="ui-linha sc__esqueleto">
          <Skeleton shape="circle" size="2.25rem" />
          <span class="ui-linha__texto">
            <Skeleton width="12rem" height="0.95rem" />
            <Skeleton width="16rem" height="0.8rem" />
          </span>
        </li>
      </ul>

      <UiVazioIlustrado
        v-else-if="!sessoes.length && !filtrando"
        aninhado
        icone="ph ph-cash-register"
        :titulo="t('financeiro.sessoes.vazio.titulo')"
        :texto="t('financeiro.sessoes.vazio.texto')"
        :guia-titulo="t('financeiro.sessoes.guia.titulo')"
        :passos="passosDoGuia"
      />

      <UiVazioIlustrado
        v-else-if="!sessoes.length"
        aninhado
        icone="ph ph-magnifying-glass"
        :titulo="t('financeiro.sessoes.vazio.filtro')"
      />

      <template v-else>
        <div class="sc__cabeca" aria-hidden="true">
          <span>{{ t('financeiro.sessoes.colunas.pessoa') }}</span>
          <span class="sc__num">{{ t('financeiro.sessoes.colunas.fundo') }}</span>
          <span class="sc__num">{{ t('financeiro.sessoes.colunas.esperado') }}</span>
          <span class="sc__num">{{ t('financeiro.sessoes.colunas.contado') }}</span>
          <span class="sc__num">{{ t('financeiro.sessoes.colunas.diferenca') }}</span>
        </div>

        <ul class="ui-lista" :class="{ 'sc__lista--velha': carregando }">
          <li v-for="sessao in sessoes" :key="sessao.id" :data-sessao="sessao.id">
            <RouterLink
              class="ui-linha ui-linha--clicavel sc__linha"
              :to="linkDaSessao(sessao)"
              replace
            >
              <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
                <i class="ph ph-cash-register" />
              </span>

              <span class="ui-linha__texto">
                <strong class="ui-linha__titulo sc__nome">
                  {{ nome(sessao) }}
                  <span class="ui-selo" :class="SELO_DO_STATUS[sessao.status]">
                    {{ t(`financeiro.sessoes.status.${sessao.status}`) }}
                  </span>
                </strong>
                <span class="ui-linha__meta">{{ meta(sessao) }}</span>
              </span>

              <span class="sc__num sc__valor">
                <span class="sc__rotulo-movel">{{ t('financeiro.sessoes.colunas.fundo') }}</span>
                <span class="ui-num">{{ reais(sessao.fundoDeTrocoCentavos) }}</span>
              </span>

              <span class="sc__num sc__valor">
                <span class="sc__rotulo-movel">{{ t('financeiro.sessoes.colunas.esperado') }}</span>
                <template v-if="sessao.esperadoCentavos !== null">
                  <span class="ui-num">{{ reais(sessao.esperadoCentavos) }}</span>
                </template>
                <template v-else>
                  <span class="ui-num">{{ reais(sessao.dinheiroNaGavetaCentavos) }}</span>
                  <small class="sc__agora">{{ t('financeiro.sessoes.naGaveta') }}</small>
                </template>
              </span>

              <span class="sc__num sc__valor">
                <span class="sc__rotulo-movel">{{ t('financeiro.sessoes.colunas.contado') }}</span>
                <span class="ui-num">{{
                  sessao.contadoCentavos !== null ? reais(sessao.contadoCentavos) : '-'
                }}</span>
              </span>

              <span class="sc__num sc__valor">
                <span class="sc__rotulo-movel">{{
                  t('financeiro.sessoes.colunas.diferenca')
                }}</span>
                <span class="ui-selo" :class="resultado(sessao).classe">{{
                  resultado(sessao).texto
                }}</span>
              </span>
            </RouterLink>
          </li>
        </ul>

        <div v-if="proximoCursor" class="sc__mais">
          <Button
            type="button"
            severity="secondary"
            outlined
            icon="ph ph-arrow-down"
            :label="t('financeiro.sessoes.carregarMais')"
            :loading="carregandoMais"
            @click="carregarMais"
          />
        </div>
      </template>
    </section>

    <SessaoDeCaixaGaveta
      v-model:visible="gavetaAberta"
      :sessao-id="sessaoNaGaveta"
      @conferida="aoConferir"
    />
  </UiPagina>
</template>

<style scoped>
/* A quebra segue a largura da caixa, não a da janela: com a gaveta aberta a página estreita. */
.sc {
  display: grid;
  gap: 0.75rem;
  container-type: inline-size;
}

.sc__filtros {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem 1rem;
  margin-bottom: 1rem;
}

.sc__periodo {
  flex: 0 1 15rem;
}

.sc__erro {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
  margin: 0;
  color: var(--risco-tinta);
}

.sc__cabeca,
.sc__linha {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) 7.5rem 8.5rem 8rem 9.5rem;
  align-items: center;
  gap: 0.25rem 1rem;
}

.sc__cabeca {
  padding-inline: 0.85rem;
  font-size: 0.78rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--tinta-3, var(--tinta-2));
}

.sc__cabeca > span:first-child {
  grid-column: 1 / 3;
}

.sc__nome {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.sc__num {
  text-align: end;
  white-space: nowrap;
}

.sc__valor {
  display: grid;
  justify-items: end;
  gap: 0.1rem;
}

.sc__agora {
  color: var(--tinta-2);
  font-size: 0.75rem;
}

.sc__rotulo-movel {
  display: none;
}

.sc__esqueleto {
  display: flex;
  gap: 0.85rem;
  align-items: center;
}

.sc__lista--velha {
  opacity: 0.6;
  transition: opacity 150ms ease-out;
}

.sc__mais {
  display: flex;
  justify-content: center;
}

@container (max-width: 960px) {
  .sc__cabeca {
    display: none;
  }

  .sc__linha {
    grid-template-columns: auto repeat(4, minmax(0, 1fr));
  }

  .sc__linha > .ui-linha__texto {
    grid-column: 2 / -1;
  }

  .sc__valor {
    grid-row: 2;
    justify-items: start;
    text-align: start;
  }

  /* Os quatro valores na segunda linha, cada um na sua coluna (o ícone fica sozinho na primeira). */
  .sc__valor:nth-of-type(3) {
    grid-column: 2;
  }

  .sc__valor:nth-of-type(4) {
    grid-column: 3;
  }

  .sc__valor:nth-of-type(5) {
    grid-column: 4;
  }

  .sc__valor:nth-of-type(6) {
    grid-column: 5;
  }

  .sc__rotulo-movel {
    display: inline;
    color: var(--tinta-2);
    font-size: 0.75rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .sc__lista--velha {
    transition: none;
  }
}
</style>
