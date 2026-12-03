<script setup lang="ts">
/**
 * Recebíveis › Agenda (PJ-6SCBRN, guia "repasse, maquininhas, convênios e conciliação", seção 4):
 * quando o dinheiro do cartão e do convênio cai.
 *
 * Em cima, o período (`?dias=`, de hoje a 60 dias por padrão) e a origem (`?origem=maq:<id>` ou
 * `conv:<id>`). Em destaque, só quando há: "Recebíveis vencidos sem conciliação" (a adquirente
 * atrasou ou falta conciliar), com a quantidade, o líquido e a mais antiga. Depois, uma caixa por
 * assunto: o total do período, o dia a dia (o líquido de cada dia e de cada origem) e o quadro por
 * maquininha e convênio. Cada dia abre as parcelas na gaveta (`?dia=`), com NSU, autorização,
 * bandeira e a conta. Ler é `financeiro.ler`.
 */
import Button from 'primevue/button'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { somarDias } from '@/components/financeiro/a-pagar'
import ParcelasDoRecebivelGaveta from '@/components/financeiro/ParcelasDoRecebivelGaveta.vue'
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
import {
  agendaDeRecebiveis,
  PERIODO_PADRAO_DA_AGENDA,
  PERIODOS_DA_AGENDA,
  type AgendaDeRecebiveis,
  type DiaDeRecebiveis,
  type GrupoDeRecebiveis,
  type OrigemDoRecebivel,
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

function periodoDoLink() {
  const valor = Number(route.query.dias)
  return (PERIODOS_DA_AGENDA as readonly number[]).includes(valor)
    ? valor
    : PERIODO_PADRAO_DA_AGENDA
}

/**
 * `maq:<id>` ou `conv:<id>` no link; sem ele, todas as origens. Na tela, "todas" tem valor próprio:
 * o Select mostra vazio quando o valor escolhido é a string vazia.
 */
const TODAS = 'todas'

function origemDoLink(): string {
  const valor = route.query.origem
  return typeof valor === 'string' && /^(maq|conv):.+/.test(valor) ? valor : TODAS
}

const dias = ref<number>(periodoDoLink())
const origemEscolhida = ref<string>(origemDoLink())

const origem = computed<OrigemDoRecebivel>(() => {
  const valor = origemEscolhida.value
  if (valor.startsWith('maq:')) return { tipo: 'CARTAO', maquininhaId: valor.slice(4) }
  if (valor.startsWith('conv:')) return { tipo: 'CONVENIO', convenioId: valor.slice(5) }
  return { tipo: null }
})

const opcoesDePeriodo = computed(() =>
  PERIODOS_DA_AGENDA.map((valor) => ({
    valor,
    rotulo: t(`financeiro.recebiveis.periodo.d${valor}`),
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

/* ------------------------------------------------------------------------------- a agenda */

const hoje = ref(diaDaApi(new Date()))
const agenda = ref<AgendaDeRecebiveis | null>(null)
const carregando = ref(true)
const lendo = ref(false)
const erro = ref('')

/** Cada busca nova invalida a anterior: a resposta que chega atrasada não pisa na nova. */
let pedido = 0

async function buscar() {
  const atual = ++pedido
  lendo.value = true
  erro.value = ''
  hoje.value = diaDaApi(new Date())
  try {
    const lida = await agendaDeRecebiveis(
      { de: hoje.value, ate: somarDias(hoje.value, dias.value), origem: origem.value },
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

async function lerOrigens() {
  const [m, c] = await Promise.allSettled([
    listarMaquininhas({ incluirInativos: true }, parceiroQuery()),
    listarConvenios({ incluirInativos: true }, parceiroQuery()),
  ])
  maquininhas.value = m.status === 'fulfilled' ? m.value : []
  convenios.value = c.status === 'fulfilled' ? c.value : []
}

onMounted(() => {
  void buscar()
  void lerOrigens()
})

watch([dias, origemEscolhida], ([d, o]) => {
  const query: Record<string, string> = { ...(route.query as Record<string, string>) }
  if (d === PERIODO_PADRAO_DA_AGENDA) delete query.dias
  else query.dias = String(d)
  if (o && o !== TODAS) query.origem = o
  else delete query.origem
  void router.replace({ query })
  void buscar()
})

/* ---------------------------------------------------------------------------- os rótulos */

const vazio = computed(
  () =>
    agenda.value !== null &&
    agenda.value.totais.quantidade === 0 &&
    agenda.value.atrasadas.quantidade === 0,
)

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

function chaveDaOrigem(grupo: GrupoDeRecebiveis) {
  return grupo.tipo === 'CARTAO' ? `maq:${grupo.maquininha?.id}` : `conv:${grupo.convenio?.id}`
}

function linkDoDia(dia: DiaDeRecebiveis) {
  return { query: { ...route.query, dia: dia.dia } }
}

function verVencidas() {
  void router.replace({ query: { ...route.query, vencidas: '1' } })
}
</script>

<template>
  <UiPagina
    class="tela-agenda-de-recebiveis"
    :resumo="t('financeiro.recebiveis.resumo')"
    :carregando="carregando"
    :erro="erro && !agenda ? erro : ''"
    @tentar-de-novo="buscar"
  >
    <div class="ar__filtros" role="search">
      <SelectButton
        v-model="dias"
        :options="opcoesDePeriodo"
        option-label="rotulo"
        option-value="valor"
        :allow-empty="false"
        :aria-label="t('financeiro.recebiveis.periodo.rotulo')"
        data-filtro-periodo
      />
      <Select
        v-model="origemEscolhida"
        :options="opcoesDeOrigem"
        option-label="rotulo"
        option-value="valor"
        :aria-label="t('financeiro.recebiveis.origem.rotulo')"
        class="ar__origem"
        data-filtro-origem
      />
    </div>

    <p v-if="erro && agenda" class="eg__erro" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erro }}</span>
    </p>

    <div v-if="lendo && !agenda" class="ui-folha ui-cartao" aria-busy="true">
      <Skeleton width="14rem" height="1.1rem" />
      <Skeleton width="100%" height="5rem" />
    </div>

    <div v-else-if="agenda" class="ar__caixas" :class="{ 'ar__caixas--velhas': lendo }">
      <!-- Em destaque, só quando há: o que já devia ter caído -->
      <section
        v-if="agenda.atrasadas.quantidade > 0"
        class="ui-folha ar__vencidas"
        aria-labelledby="ar-vencidas"
        data-vencidas
      >
        <span class="ar__vencidas-icone" aria-hidden="true"
          ><i class="ph ph-warning-circle"
        /></span>
        <span class="ar__vencidas-texto">
          <strong id="ar-vencidas">{{ t('financeiro.recebiveis.vencidas.titulo') }}</strong>
          <span>{{
            t(
              'financeiro.recebiveis.vencidas.texto',
              {
                n: agenda.atrasadas.quantidade,
                liquido: reais(agenda.atrasadas.liquidoCentavos),
                dia: rotulos.dia(agenda.atrasadas.maisAntiga),
              },
              agenda.atrasadas.quantidade,
            )
          }}</span>
        </span>
        <Button
          type="button"
          severity="danger"
          outlined
          icon="ph ph-list-magnifying-glass"
          :label="t('financeiro.recebiveis.vencidas.ver')"
          data-ver-vencidas
          @click="verVencidas"
        />
        <Button
          v-if="podeGerir"
          :as="RouterLink"
          to="/clinica/recebiveis/conciliacao"
          severity="danger"
          icon="ph ph-bank"
          :label="t('financeiro.recebiveis.vencidas.conciliar')"
          data-conciliar-vencidas
        />
      </section>

      <UiVazioIlustrado
        v-if="vazio"
        icone="ph ph-credit-card"
        :titulo="t('financeiro.recebiveis.vazio.titulo')"
        :texto="t('financeiro.recebiveis.vazio.texto')"
        data-vazio
      >
        <template v-if="podeGerir" #acao>
          <Button
            :as="RouterLink"
            to="/clinica/financeiro/configuracao"
            icon="ph ph-gear-six"
            :label="t('financeiro.recebiveis.vazio.acao')"
          />
        </template>
      </UiVazioIlustrado>

      <template v-else>
        <!-- O total do período -->
        <dl class="ui-folha ar__totais" data-totais>
          <div class="ar__total-principal">
            <dt>{{ t('financeiro.recebiveis.totais.liquido') }}</dt>
            <dd class="ui-num">{{ reais(agenda.totais.liquidoCentavos) }}</dd>
          </div>
          <div>
            <dt>{{ t('financeiro.recebiveis.totais.bruto') }}</dt>
            <dd class="ui-num">{{ reais(agenda.totais.brutoCentavos) }}</dd>
          </div>
          <div>
            <dt>{{ t('financeiro.recebiveis.totais.taxa') }}</dt>
            <dd class="ui-num">{{ reais(agenda.totais.taxaCentavos) }}</dd>
          </div>
          <div>
            <dt>{{ t('financeiro.recebiveis.totais.parcelas') }}</dt>
            <dd class="ui-num">{{ agenda.totais.quantidade }}</dd>
          </div>
        </dl>

        <p v-if="agenda.truncado" class="ar__aviso" data-truncado>
          <i class="ph ph-warning" aria-hidden="true" />
          <span>{{ t('financeiro.recebiveis.truncado') }}</span>
        </p>

        <div class="ar__colunas">
          <!-- Dia a dia -->
          <section class="ui-folha ui-cartao" aria-labelledby="ar-dias" data-dias>
            <header class="ui-cartao__cabeca">
              <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-calendar-dots" /></span>
              <span class="ui-cartao__titulos">
                <h2 id="ar-dias" class="ui-cartao__titulo">
                  {{ t('financeiro.recebiveis.dias.titulo') }}
                </h2>
                <p class="ui-cartao__descricao">
                  {{ t('financeiro.recebiveis.dias.descricao') }}
                </p>
              </span>
            </header>
            <p v-if="!agenda.dias.length" class="eg__dica" data-sem-dias>
              {{ t('financeiro.recebiveis.dias.vazio') }}
            </p>
            <ul v-else class="ui-lista">
              <li v-for="dia in agenda.dias" :key="dia.dia" :data-dia="dia.dia">
                <RouterLink
                  :to="linkDoDia(dia)"
                  replace
                  class="ui-linha ui-linha--clicavel ar__linha"
                >
                  <span class="ui-linha__texto">
                    <strong class="ui-linha__titulo">{{ diaComSemana(dia.dia) }}</strong>
                    <span class="ui-linha__meta">
                      <template v-for="(grupo, i) in dia.grupos" :key="chaveDaOrigem(grupo)">
                        <template v-if="i > 0"> · </template>{{ nomeDaOrigem(grupo) }}
                        {{ reais(grupo.liquidoCentavos) }}
                      </template>
                    </span>
                  </span>
                  <span class="ar__valores">
                    <strong class="ui-num" data-liquido>{{ reais(dia.liquidoCentavos) }}</strong>
                    <small class="ui-num">{{
                      t('financeiro.recebiveis.brutoMenosTaxa', {
                        bruto: reais(dia.brutoCentavos),
                        taxa: reais(dia.taxaCentavos),
                      })
                    }}</small>
                  </span>
                  <i class="ph ph-caret-right ui-linha__seta" aria-hidden="true" />
                </RouterLink>
              </li>
            </ul>
          </section>

          <!-- Por maquininha e convênio -->
          <section class="ui-folha ui-cartao" aria-labelledby="ar-origens" data-origens>
            <header class="ui-cartao__cabeca">
              <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-credit-card" /></span>
              <span class="ui-cartao__titulos">
                <h2 id="ar-origens" class="ui-cartao__titulo">
                  {{ t('financeiro.recebiveis.origens.titulo') }}
                </h2>
                <p class="ui-cartao__descricao">
                  {{ t('financeiro.recebiveis.origens.descricao') }}
                </p>
              </span>
            </header>
            <p v-if="!agenda.porOrigem.length" class="eg__dica">
              {{ t('financeiro.recebiveis.dias.vazio') }}
            </p>
            <ul v-else class="ui-lista">
              <li
                v-for="grupo in agenda.porOrigem"
                :key="chaveDaOrigem(grupo)"
                class="ui-linha ar__linha ar__linha--origem"
                :data-origem="chaveDaOrigem(grupo)"
              >
                <span class="ui-linha__texto">
                  <strong class="ui-linha__titulo">{{ nomeDaOrigem(grupo) }}</strong>
                  <span class="ui-linha__meta">
                    {{
                      grupo.tipo === 'CARTAO' && grupo.maquininha
                        ? rotulos.adquirente(grupo.maquininha.adquirente)
                        : t('financeiro.recebiveis.convenio')
                    }}
                    ·
                    {{
                      t('financeiro.recebiveis.parcelas', { n: grupo.quantidade }, grupo.quantidade)
                    }}
                  </span>
                </span>
                <span class="ar__valores">
                  <strong class="ui-num">{{ reais(grupo.liquidoCentavos) }}</strong>
                  <small class="ui-num">{{
                    t('financeiro.recebiveis.brutoMenosTaxa', {
                      bruto: reais(grupo.brutoCentavos),
                      taxa: reais(grupo.taxaCentavos),
                    })
                  }}</small>
                </span>
              </li>
            </ul>
          </section>
        </div>
      </template>
    </div>

    <ParcelasDoRecebivelGaveta
      :origem="origem"
      :hoje="hoje"
      :dias="agenda?.dias ?? []"
      :vencidas="agenda?.atrasadas ?? null"
    />
  </UiPagina>
</template>

<style scoped>
.ar__filtros {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-bottom: 0.9rem;
}

.ar__origem {
  min-width: 16rem;
}

.ar__caixas {
  display: grid;
  gap: 1rem;
}

.ar__caixas--velhas {
  opacity: 0.6;
}

.ar__vencidas {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem 1rem;
  padding: 0.9rem 1.2rem;
  background: var(--risco-fundo);
  color: var(--risco-tinta);
}

.ar__vencidas-icone {
  display: grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 0.75rem;
  background: color-mix(in oklab, var(--risco-tinta) 12%, transparent);
  font-size: 1.2rem;
}

.ar__vencidas-texto {
  display: grid;
  flex: 1 1 18rem;
  gap: 0.15rem;
}

.ar__totais {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0.75rem 2.5rem;
  margin: 0;
  padding: 0.9rem 1.2rem;
}

.ar__totais div {
  display: grid;
  gap: 0.15rem;
}

.ar__totais dt {
  color: var(--tinta-2);
  font-size: 0.82rem;
}

.ar__totais dd {
  margin: 0;
  color: var(--tinta);
  font-weight: 700;
}

.ar__total-principal dd {
  font-size: 1.35rem;
}

.ar__aviso {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  padding: 0.6rem 0.8rem;
  border-radius: 0.75rem;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
  font-size: 0.9rem;
}

/* Lado a lado só com espaço para as duas: com a gaveta aberta, a página encolhe e elas empilham. */
.ar__colunas {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 30rem), 1fr));
  align-items: start;
  gap: 1rem;
}

.ar__linha {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.85rem;
}

.ar__linha--origem {
  grid-template-columns: minmax(0, 1fr) auto;
}

.ar__valores {
  display: grid;
  justify-items: end;
  gap: 0.1rem;
}

.ar__valores small {
  color: var(--tinta-2);
  font-size: 0.78rem;
}
</style>
