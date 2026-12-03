<script setup lang="ts">
/**
 * Recebíveis › Conciliação (PJ-B5LI85, guia "repasse, maquininhas, convênios e conciliação",
 * seção 5): dar baixa no que caiu no banco e desfazer a baixa dada por engano.
 *
 * Três vistas (`?ver=`):
 * - A conciliar (padrão): os lotes abertos, o líquido previsto de uma maquininha ou de um convênio
 *   em um dia, como a agenda mostra. Os vencidos do último ano entram sempre, em destaque; o resto
 *   vai até o vencimento escolhido (`?ate=0|30|60|90`, até hoje por padrão). "Dar baixa" abre a
 *   gaveta do lote (`?lote=`).
 * - Conciliadas: as parcelas já liquidadas, juntas pelo lote, da baixa mais recente para a mais
 *   antiga, com "Desfazer".
 * - Pelo extrato (PJ-0Y53MY, só `financeiro.gerir`): o arquivo OFX ou CSV com a sugestão de cada
 *   linha e o "Liquidar" de cada uma.
 * A origem (`?origem=maq:<id>|conv:<id>`) filtra as duas primeiras. Ver é `financeiro.ler`; dar
 * baixa e desfazer são `financeiro.gerir` (sem ela, os botões não aparecem).
 */
import Button from 'primevue/button'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { somarDias } from '@/components/financeiro/a-pagar'
import {
  CONCILIADAS_DIAS_PARA_FRENTE,
  CONCILIADAS_DIAS_PARA_TRAS,
  HORIZONTE_PADRAO_DA_CONCILIACAO,
  HORIZONTES_DA_CONCILIACAO,
  lotesConciliados,
  lotesDaAgenda,
  type LoteConciliado,
  type LoteDaConciliacao,
} from '@/components/financeiro/conciliacao'
import ConciliarLoteGaveta from '@/components/financeiro/ConciliarLoteGaveta.vue'
import DesfazerConciliacaoGaveta from '@/components/financeiro/DesfazerConciliacaoGaveta.vue'
import ExtratoDaConciliacao from '@/components/financeiro/ExtratoDaConciliacao.vue'
import {
  dataDoDia,
  diaDaApi,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import UiPagina from '@/components/ui/UiPagina.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import {
  agendaDeRecebiveis,
  parcelasDosRecebiveis,
  type AgendaDeRecebiveis,
  type GrupoDeRecebiveis,
  type OrigemDoRecebivel,
  type ParcelaDoRecebivel,
} from '@/service/parceiro/financeiro-recebiveis-service'
import {
  listarConvenios,
  listarMaquininhas,
  type Convenio,
  type Maquininha,
} from '@/service/parceiro/financeiro-service'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { store, parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const podeGerir = computed(() => store.temPermissao('financeiro.gerir'))

/* ------------------------------------------------------------------------------ filtros */

type Vista = 'aconciliar' | 'conciliadas' | 'extrato'

function vistaDoLink(): Vista {
  if (route.query.ver === 'conciliadas') return 'conciliadas'
  /* Ler o extrato é do `financeiro.gerir`: sem ela, a opção nem aparece. */
  if (route.query.ver === 'extrato' && podeGerir.value) return 'extrato'
  return 'aconciliar'
}

function horizonteDoLink() {
  const valor = Number(route.query.ate)
  return (HORIZONTES_DA_CONCILIACAO as readonly number[]).includes(valor)
    ? valor
    : HORIZONTE_PADRAO_DA_CONCILIACAO
}

/** "Todas" tem valor próprio: o Select mostra vazio quando o valor escolhido é a string vazia. */
const TODAS = 'todas'

function origemDoLink(): string {
  const valor = route.query.origem
  return typeof valor === 'string' && /^(maq|conv):.+/.test(valor) ? valor : TODAS
}

const vista = ref<Vista>(vistaDoLink())
const horizonte = ref<number>(horizonteDoLink())
const origemEscolhida = ref<string>(origemDoLink())

const origem = computed<OrigemDoRecebivel>(() => {
  const valor = origemEscolhida.value
  if (valor.startsWith('maq:')) return { tipo: 'CARTAO', maquininhaId: valor.slice(4) }
  if (valor.startsWith('conv:')) return { tipo: 'CONVENIO', convenioId: valor.slice(5) }
  return { tipo: null }
})

const opcoesDeVista = computed(() => [
  { valor: 'aconciliar', rotulo: t('financeiro.recebiveis.conciliacao.vista.aconciliar') },
  { valor: 'conciliadas', rotulo: t('financeiro.recebiveis.conciliacao.vista.conciliadas') },
  ...(podeGerir.value
    ? [{ valor: 'extrato', rotulo: t('financeiro.recebiveis.conciliacao.vista.extrato') }]
    : []),
])

const opcoesDeHorizonte = computed(() =>
  HORIZONTES_DA_CONCILIACAO.map((valor) => ({
    valor,
    rotulo: t(`financeiro.recebiveis.conciliacao.horizonte.d${valor}`),
  })),
)

const maquininhas = ref<Maquininha[]>([])
const convenios = ref<Convenio[]>([])
const opcoesDeOrigem = computed(() => [
  { valor: TODAS, rotulo: t('financeiro.recebiveis.origem.todas') },
  ...maquininhas.value.map((m) => ({
    valor: `maq:${m.id}`,
    rotulo: t('financeiro.recebiveis.origem.maquininha', { nome: m.nome }),
  })),
  ...convenios.value.map((c) => ({
    valor: `conv:${c.id}`,
    rotulo: t('financeiro.recebiveis.origem.convenio', { nome: c.nome }),
  })),
])

async function lerOrigens() {
  const [m, c] = await Promise.allSettled([
    listarMaquininhas({ incluirInativos: true }, parceiroQuery()),
    listarConvenios({ incluirInativos: true }, parceiroQuery()),
  ])
  maquininhas.value = m.status === 'fulfilled' ? m.value : []
  convenios.value = c.status === 'fulfilled' ? c.value : []
}

/* --------------------------------------------------------------------------- a conciliar */

const hoje = ref(diaDaApi(new Date()))
const agenda = ref<AgendaDeRecebiveis | null>(null)
const carregando = ref(true)
const lendo = ref(false)
const erro = ref('')

let pedido = 0

/** Do vencimento escolhido até um ano antes (a API aceita 366 dias): os vencidos entram sempre. */
function janelaAConciliar() {
  const ate = somarDias(hoje.value, horizonte.value)
  return { de: somarDias(ate, -365), ate }
}

async function buscarAConciliar() {
  const atual = ++pedido
  lendo.value = true
  erro.value = ''
  hoje.value = diaDaApi(new Date())
  try {
    const lida = await agendaDeRecebiveis(
      { ...janelaAConciliar(), origem: origem.value },
      parceiroQuery(),
    )
    if (atual !== pedido) return
    agenda.value = lida
    hoje.value = lida.hoje
  } catch (err) {
    if (atual !== pedido) return
    erro.value = lerErroDoFinanceiro(err, t('financeiro.recebiveis.erro')).mensagem
  } finally {
    if (atual === pedido) {
      lendo.value = false
      carregando.value = false
    }
  }
}

const lotes = computed<LoteDaConciliacao[]>(() => lotesDaAgenda(agenda.value?.dias ?? []))
const vencidos = computed(() => lotes.value.filter((l) => l.dia < hoje.value))
const deHoje = computed(() => lotes.value.filter((l) => l.dia === hoje.value))
const proximos = computed(() => lotes.value.filter((l) => l.dia > hoje.value))

const grupos = computed(() =>
  [
    { id: 'vencidos', lotes: vencidos.value, icone: 'ph ph-warning-circle' },
    { id: 'hoje', lotes: deHoje.value, icone: 'ph ph-calendar-check' },
    { id: 'proximos', lotes: proximos.value, icone: 'ph ph-calendar-dots' },
  ].filter((g) => g.lotes.length),
)

/* --------------------------------------------------------------------------- conciliadas */

const conciliadas = ref<ParcelaDoRecebivel[] | null>(null)
const proximoCursor = ref<string | null>(null)
const carregandoMais = ref(false)

function janelaConciliadas() {
  return {
    de: somarDias(hoje.value, -CONCILIADAS_DIAS_PARA_TRAS),
    ate: somarDias(hoje.value, CONCILIADAS_DIAS_PARA_FRENTE),
  }
}

async function buscarConciliadas() {
  const atual = ++pedido
  lendo.value = true
  erro.value = ''
  hoje.value = diaDaApi(new Date())
  try {
    const pagina = await parcelasDosRecebiveis(
      { ...janelaConciliadas(), origem: origem.value, status: 'LIQUIDADA' },
      parceiroQuery(),
    )
    if (atual !== pedido) return
    conciliadas.value = pagina.itens
    proximoCursor.value = pagina.proximoCursor ?? null
  } catch (err) {
    if (atual !== pedido) return
    erro.value = lerErroDoFinanceiro(err, t('financeiro.recebiveis.parcela.erro')).mensagem
  } finally {
    if (atual === pedido) {
      lendo.value = false
      carregando.value = false
    }
  }
}

async function carregarMais() {
  if (!proximoCursor.value || carregandoMais.value) return
  const atual = pedido
  carregandoMais.value = true
  try {
    const pagina = await parcelasDosRecebiveis(
      {
        ...janelaConciliadas(),
        origem: origem.value,
        status: 'LIQUIDADA',
        cursor: proximoCursor.value,
      },
      parceiroQuery(),
    )
    if (atual !== pedido) return
    conciliadas.value = [...(conciliadas.value ?? []), ...pagina.itens]
    proximoCursor.value = pagina.proximoCursor ?? null
  } catch (err) {
    if (err instanceof ApiError && err.codigo === 'CURSOR_INVALIDO') void buscarConciliadas()
    else erro.value = lerErroDoFinanceiro(err, t('financeiro.recebiveis.parcela.erro')).mensagem
  } finally {
    carregandoMais.value = false
  }
}

const lotesJaConciliados = computed<LoteConciliado[]>(() =>
  lotesConciliados(conciliadas.value ?? []),
)

/* ------------------------------------------------------------------------------- buscar */

/** O extrato não busca nada ao abrir: espera o arquivo. A primeira vez monta e fica montado. */
const extratoAberto = ref(vista.value === 'extrato')

function buscar() {
  if (vista.value === 'extrato') {
    extratoAberto.value = true
    carregando.value = false
    return Promise.resolve()
  }
  return vista.value === 'conciliadas' ? buscarConciliadas() : buscarAConciliar()
}

onMounted(() => {
  void buscar()
  void lerOrigens()
})

watch([vista, horizonte, origemEscolhida], ([v, h, o]) => {
  const query: Record<string, string> = { ...(route.query as Record<string, string>) }
  if (v === 'aconciliar') delete query.ver
  else query.ver = v
  if (h === HORIZONTE_PADRAO_DA_CONCILIACAO) delete query.ate
  else query.ate = String(h)
  if (o && o !== TODAS) query.origem = o
  else delete query.origem
  void router.replace({ query })
  void buscar()
})

/* ---------------------------------------------------------------------------- os rótulos */

function diaComSemana(dia: string) {
  return dataDoDia(dia).toLocaleDateString(rotulos.intl(), {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

function nomeDaOrigem(grupo: GrupoDeRecebiveis) {
  return grupo.tipo === 'CARTAO'
    ? (grupo.maquininha?.nome ?? t('financeiro.recebiveis.cartao'))
    : (grupo.convenio?.nome ?? t('financeiro.recebiveis.convenio'))
}

function tipoDaOrigem(grupo: GrupoDeRecebiveis) {
  return grupo.tipo === 'CARTAO' && grupo.maquininha
    ? rotulos.adquirente(grupo.maquininha.adquirente)
    : t('financeiro.recebiveis.convenio')
}

function linkDoLote(lote: LoteDaConciliacao) {
  return { query: { ...route.query, lote: lote.chave } }
}

const ateQuando = computed(() =>
  horizonte.value === 0
    ? t('financeiro.recebiveis.conciliacao.vazio.ateHoje')
    : t('financeiro.recebiveis.conciliacao.vazio.ateDia', {
        dia: rotulos.dia(somarDias(hoje.value, horizonte.value)),
      }),
)

/* -------------------------------------------------------------------------- o desfazer */

const loteADesfazer = ref<LoteConciliado | null>(null)
const desfazendo = ref(false)

function abrirDesfazer(lote: LoteConciliado) {
  loteADesfazer.value = lote
  desfazendo.value = true
}

function mudou() {
  void buscar()
}
</script>

<template>
  <UiPagina
    class="tela-conciliacao"
    :resumo="t('financeiro.recebiveis.conciliacao.resumo')"
    :carregando="carregando"
    :erro="erro && !agenda && !conciliadas ? erro : ''"
    @tentar-de-novo="buscar"
  >
    <div class="cr__filtros" role="search">
      <SelectButton
        v-model="vista"
        :options="opcoesDeVista"
        option-label="rotulo"
        option-value="valor"
        :allow-empty="false"
        :aria-label="t('financeiro.recebiveis.conciliacao.vista.rotulo')"
        data-filtro-vista
      />
      <SelectButton
        v-if="vista === 'aconciliar'"
        v-model="horizonte"
        :options="opcoesDeHorizonte"
        option-label="rotulo"
        option-value="valor"
        :allow-empty="false"
        :aria-label="t('financeiro.recebiveis.conciliacao.horizonte.rotulo')"
        data-filtro-horizonte
      />
      <Select
        v-if="vista !== 'extrato'"
        v-model="origemEscolhida"
        :options="opcoesDeOrigem"
        option-label="rotulo"
        option-value="valor"
        :aria-label="t('financeiro.recebiveis.origem.rotulo')"
        class="cr__origem"
        data-filtro-origem
      />
    </div>

    <p v-if="!podeGerir" class="cr__so-ver" data-so-ver>
      <i class="ph ph-eye" aria-hidden="true" />
      <span>{{ t('financeiro.recebiveis.conciliacao.soVer') }}</span>
    </p>

    <p v-if="erro && (agenda || conciliadas)" class="eg__erro" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erro }}</span>
    </p>

    <!-- A conciliar -->
    <template v-if="vista === 'aconciliar'">
      <div v-if="lendo && !agenda" class="ui-folha ui-cartao" aria-busy="true">
        <Skeleton width="14rem" height="1.1rem" />
        <Skeleton width="100%" height="5rem" />
      </div>

      <div v-else-if="agenda" class="cr__caixas" :class="{ 'cr__caixas--velhas': lendo }">
        <UiVazioIlustrado
          v-if="!lotes.length"
          icone="ph ph-check-circle"
          :titulo="t('financeiro.recebiveis.conciliacao.vazio.titulo', { ate: ateQuando })"
          :texto="t('financeiro.recebiveis.conciliacao.vazio.texto')"
          data-vazio
        >
          <template #acao>
            <div class="cr__vazio-acoes">
              <Button
                v-if="horizonte === 0"
                type="button"
                icon="ph ph-calendar-plus"
                :label="t('financeiro.recebiveis.conciliacao.vazio.proximos')"
                data-ver-proximos
                @click="horizonte = 30"
              />
              <Button
                :as="RouterLink"
                to="/clinica/recebiveis"
                severity="secondary"
                outlined
                icon="ph ph-calendar-dots"
                :label="t('financeiro.recebiveis.conciliacao.vazio.agenda')"
              />
            </div>
          </template>
        </UiVazioIlustrado>

        <section v-else class="ui-folha ui-cartao" aria-labelledby="cr-lotes" data-lotes>
          <header class="ui-cartao__cabeca">
            <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-bank" /></span>
            <span class="ui-cartao__titulos">
              <h2 id="cr-lotes" class="ui-cartao__titulo">
                {{ t('financeiro.recebiveis.conciliacao.lotes.titulo') }}
              </h2>
              <p class="ui-cartao__descricao" data-total-a-conciliar>
                {{
                  t(
                    'financeiro.recebiveis.conciliacao.lotes.total',
                    { n: lotes.length, previsto: reais(agenda.totais.liquidoCentavos) },
                    lotes.length,
                  )
                }}
              </p>
            </span>
          </header>

          <p v-if="agenda.truncado" class="cr__aviso" data-truncado>
            <i class="ph ph-warning" aria-hidden="true" />
            <span>{{ t('financeiro.recebiveis.conciliacao.truncado') }}</span>
          </p>

          <div v-for="grupo in grupos" :key="grupo.id" class="cr__grupo" :data-grupo="grupo.id">
            <h3 class="cr__grupo-titulo" :class="`cr__grupo-titulo--${grupo.id}`">
              <i :class="grupo.icone" aria-hidden="true" />
              {{ t(`financeiro.recebiveis.conciliacao.lotes.${grupo.id}`) }}
            </h3>
            <ul class="ui-lista">
              <li
                v-for="lote in grupo.lotes"
                :key="lote.chave"
                class="ui-linha cr__linha"
                :class="{ 'cr__linha--so-ver': !podeGerir }"
                :data-lote="lote.chave"
              >
                <span class="ui-linha__texto">
                  <strong class="ui-linha__titulo">
                    {{ nomeDaOrigem(lote.grupo) }}
                    <span class="cr__dia">· {{ diaComSemana(lote.dia) }}</span>
                  </strong>
                  <span class="ui-linha__meta">
                    {{ tipoDaOrigem(lote.grupo) }} ·
                    {{
                      t(
                        'financeiro.recebiveis.parcelas',
                        { n: lote.grupo.quantidade },
                        lote.grupo.quantidade,
                      )
                    }}
                    ·
                    {{
                      t('financeiro.recebiveis.brutoMenosTaxa', {
                        bruto: reais(lote.grupo.brutoCentavos),
                        taxa: reais(lote.grupo.taxaCentavos),
                      })
                    }}
                  </span>
                </span>
                <span class="cr__valores">
                  <strong class="ui-num" data-previsto>{{
                    reais(lote.grupo.liquidoCentavos)
                  }}</strong>
                  <small>{{ t('financeiro.recebiveis.conciliacao.previstoCurto') }}</small>
                </span>
                <Button
                  v-if="podeGerir"
                  :as="RouterLink"
                  :to="linkDoLote(lote)"
                  replace
                  size="small"
                  icon="ph ph-check"
                  :label="t('financeiro.recebiveis.conciliacao.darBaixa')"
                  data-dar-baixa
                />
              </li>
            </ul>
          </div>
        </section>
      </div>
    </template>

    <!-- Conciliadas -->
    <template v-else-if="vista === 'conciliadas'">
      <div v-if="lendo && !conciliadas" class="ui-folha ui-cartao" aria-busy="true">
        <Skeleton width="14rem" height="1.1rem" />
        <Skeleton width="100%" height="5rem" />
      </div>

      <div v-else-if="conciliadas" class="cr__caixas" :class="{ 'cr__caixas--velhas': lendo }">
        <UiVazioIlustrado
          v-if="!lotesJaConciliados.length"
          icone="ph ph-bank"
          :titulo="t('financeiro.recebiveis.conciliacao.conciliadas.vazioTitulo')"
          :texto="t('financeiro.recebiveis.conciliacao.conciliadas.vazioTexto')"
          data-vazio-conciliadas
        >
          <template #acao>
            <Button
              type="button"
              icon="ph ph-list-checks"
              :label="t('financeiro.recebiveis.conciliacao.conciliadas.verAConciliar')"
              @click="vista = 'aconciliar'"
            />
          </template>
        </UiVazioIlustrado>

        <section
          v-else
          class="ui-folha ui-cartao"
          aria-labelledby="cr-conciliadas"
          data-conciliadas
        >
          <header class="ui-cartao__cabeca">
            <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-checks" /></span>
            <span class="ui-cartao__titulos">
              <h2 id="cr-conciliadas" class="ui-cartao__titulo">
                {{ t('financeiro.recebiveis.conciliacao.conciliadas.titulo') }}
              </h2>
              <p class="ui-cartao__descricao">
                {{ t('financeiro.recebiveis.conciliacao.conciliadas.descricao') }}
              </p>
            </span>
          </header>
          <ul class="ui-lista">
            <li
              v-for="lote in lotesJaConciliados"
              :key="lote.chave"
              class="ui-linha cr__linha"
              :class="{ 'cr__linha--so-ver': !podeGerir }"
              :data-conciliado="lote.chave"
            >
              <span class="ui-linha__texto">
                <strong class="ui-linha__titulo">
                  {{
                    lote.nome ||
                    (lote.tipo === 'CARTAO'
                      ? t('financeiro.recebiveis.cartao')
                      : t('financeiro.recebiveis.convenio'))
                  }}
                  <span class="cr__dia">· {{ diaComSemana(lote.vencimento) }}</span>
                </strong>
                <span class="ui-linha__meta">
                  {{
                    t(
                      'financeiro.recebiveis.parcelas',
                      { n: lote.parcelas.length },
                      lote.parcelas.length,
                    )
                  }}
                  <template v-if="lote.ultimaBaixa">
                    ·
                    {{
                      t('financeiro.recebiveis.conciliacao.baixaEm', {
                        quando: rotulos.diaEHora(lote.ultimaBaixa),
                      })
                    }}
                  </template>
                </span>
              </span>
              <span class="cr__valores">
                <strong class="ui-num" data-recebido>{{ reais(lote.recebidoCentavos) }}</strong>
                <small>{{ t('financeiro.recebiveis.conciliacao.recebido') }}</small>
              </span>
              <Button
                v-if="podeGerir"
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-arrow-counter-clockwise"
                :label="t('financeiro.recebiveis.conciliacao.desfazer.botao')"
                data-desfazer
                @click="abrirDesfazer(lote)"
              />
            </li>
          </ul>
          <Button
            v-if="proximoCursor"
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-arrow-down"
            :label="t('financeiro.notas.carregarMais')"
            :loading="carregandoMais"
            class="cr__mais"
            data-carregar-mais
            @click="carregarMais"
          />
        </section>
      </div>
    </template>

    <!-- Pelo extrato: fica montado ao trocar de vista, para não perder a leitura -->
    <ExtratoDaConciliacao
      v-if="podeGerir && extratoAberto"
      v-show="vista === 'extrato'"
      :maquininhas="maquininhas"
      :convenios="convenios"
      @mudou="mudou"
    />

    <ConciliarLoteGaveta
      v-if="podeGerir"
      :hoje="hoje"
      :lotes="lotes"
      :maquininhas="maquininhas"
      @mudou="mudou"
    />
    <DesfazerConciliacaoGaveta
      v-if="podeGerir"
      v-model:visible="desfazendo"
      :lote="loteADesfazer"
      @mudou="mudou"
    />
  </UiPagina>
</template>

<style scoped>
.cr__filtros {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-bottom: 0.9rem;
}

.cr__origem {
  min-width: 16rem;
}

.cr__so-ver {
  display: flex;
  gap: 0.5rem;
  margin: 0 0 0.9rem;
  color: var(--tinta-2);
  font-size: 0.9rem;
}

.cr__so-ver i {
  margin-top: 2px;
}

.cr__caixas {
  display: grid;
  gap: 1rem;
}

.cr__caixas--velhas {
  opacity: 0.6;
}

.cr__vazio-acoes {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.6rem;
}

.cr__aviso {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  padding: 0.6rem 0.8rem;
  border-radius: 0.75rem;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
  font-size: 0.9rem;
}

.cr__grupo {
  display: grid;
  gap: 0.4rem;
}

.cr__grupo + .cr__grupo {
  margin-top: 0.6rem;
}

.cr__grupo-titulo {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin: 0;
  color: var(--tinta-2);
  font-size: 0.85rem;
  font-weight: 600;
}

.cr__grupo-titulo--vencidos {
  color: var(--risco-tinta);
}

.cr__linha {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.85rem;
}

.cr__linha--so-ver {
  grid-template-columns: minmax(0, 1fr) auto;
}

.cr__dia {
  color: var(--tinta-2);
  font-weight: 500;
}

.cr__valores {
  display: grid;
  justify-items: end;
  gap: 0.1rem;
}

.cr__valores small {
  color: var(--tinta-2);
  font-size: 0.78rem;
}

.cr__mais {
  justify-self: start;
}
</style>
