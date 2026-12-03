<script setup lang="ts">
/**
 * Repasses › Fechamentos (PJ-YYRYTI, guia "repasse, maquininhas, convênios e conciliação",
 * Fechamentos): o repasse de cada profissional, escolhido no alto (`?profissional=`).
 *
 * Uma caixa por assunto: o resumo (a pagar, em aberto, último pago, pago no ano); "se fechar agora",
 * a prévia até hoje (não grava), com o aviso dos itens sem regra e o atalho para as regras; e os
 * fechamentos, o mais recente primeiro, cada um abrindo na gaveta (`?fechamento=<id>`), onde se
 * confere, fecha, paga e cancela. "Abrir fechamento" pede o período (o primeiro com início).
 * Ler é `financeiro.ler`; abrir, fechar, pagar e cancelar, `financeiro.gerir`.
 */
import Button from 'primevue/button'
import Select from 'primevue/select'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import AbrirFechamentoGaveta from '@/components/financeiro/AbrirFechamentoGaveta.vue'
import FechamentoGaveta from '@/components/financeiro/FechamentoGaveta.vue'
import {
  diaDaApi,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import UiPagina from '@/components/ui/UiPagina.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  listarFechamentos,
  listarRegrasDeRepasse,
  previaDoRepasse,
  resumoDoProfissional,
  type CalculoDoFechamento,
  type Fechamento,
  type PreviaDoRepasse,
  type ResumoDoProfissional,
  type StatusDoFechamento,
} from '@/service/parceiro/financeiro-repasse-service'
import { listarProfissionais, type Profissional } from '@/service/parceiro/profissionais-service'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const { store, parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const podeGerir = computed(() => store.temPermissao('financeiro.gerir'))
const hoje = ref(diaDaApi(new Date()))

const profissionais = ref<Profissional[]>([])
const carregando = ref(true)
const erro = ref('')

const profissionalId = computed({
  get: () =>
    typeof route.query.profissional === 'string' && route.query.profissional
      ? route.query.profissional
      : (profissionais.value[0]?.id ?? null),
  set: (id: string | null) => {
    void router.replace({ query: { ...route.query, profissional: id ?? undefined } })
  },
})
const profissional = computed(
  () => profissionais.value.find((p) => p.id === profissionalId.value) ?? null,
)
const opcoesDeProfissional = computed(() =>
  profissionais.value.map((p) => ({ valor: p.id, rotulo: p.nome })),
)

/* ------------------------------------------------------------------ o do profissional */

const resumo = ref<ResumoDoProfissional | null>(null)
const previa = ref<PreviaDoRepasse | null>(null)
const fechamentos = ref<Fechamento[]>([])
const proximoCursor = ref<string | null>(null)
const temRegra = ref(true)
const lendo = ref(false)

/** O último que vale: o novo começa no dia seguinte ao fim dele. */
const ultimo = computed(() => fechamentos.value.find((f) => f.status !== 'CANCELADO') ?? null)

let pedido = 0
async function lerDoProfissional() {
  const id = profissionalId.value
  if (!id) return
  const atual = ++pedido
  lendo.value = true
  erro.value = ''
  hoje.value = diaDaApi(new Date())
  try {
    const [lista, oResumo, regras] = await Promise.all([
      listarFechamentos({ profissionalId: id }, parceiroQuery()),
      resumoDoProfissional(id, parceiroQuery()),
      listarRegrasDeRepasse({ profissionalId: id }, parceiroQuery()),
    ])
    if (atual !== pedido) return
    fechamentos.value = lista.itens
    proximoCursor.value = lista.proximoCursor ?? null
    resumo.value = oResumo
    const doProfissional = regras.profissionais.find((p) => p.profissional.id === id)
    temRegra.value = Boolean(
      doProfissional &&
      (doProfissional.padrao ||
        doProfissional.porCategoria.length ||
        doProfissional.porItem.length ||
        doProfissional.futuras.length),
    )
    /* "Se fechar agora": até hoje; o primeiro, desde o dia 1 do mês. */
    const primeiro = !lista.itens.some((f) => f.status !== 'CANCELADO')
    previa.value = await previaDoRepasse(
      {
        profissionalId: id,
        fim: hoje.value,
        inicio: primeiro ? `${hoje.value.slice(0, 7)}-01` : null,
      },
      parceiroQuery(),
    ).catch(() => null)
  } catch (err) {
    if (atual !== pedido) return
    erro.value = lerErroDoFinanceiro(err, t('financeiro.repasse.fechamentos.erro')).mensagem
  } finally {
    if (atual === pedido) lendo.value = false
  }
}

async function carregarMais() {
  const id = profissionalId.value
  if (!id || !proximoCursor.value) return
  const pagina = await listarFechamentos(
    { profissionalId: id, cursor: proximoCursor.value },
    parceiroQuery(),
  )
  fechamentos.value = [...fechamentos.value, ...pagina.itens]
  proximoCursor.value = pagina.proximoCursor ?? null
}

async function carregar() {
  carregando.value = true
  erro.value = ''
  try {
    const lista = await listarProfissionais({ ...parceiroQuery(), ativo: true })
    profissionais.value = [...lista].sort((a, b) => a.nome.localeCompare(b.nome, locale.value))
    await lerDoProfissional()
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.repasse.fechamentos.erro')).mensagem
  } finally {
    carregando.value = false
  }
}

onMounted(() => void carregar())
watch(profissionalId, () => {
  if (!carregando.value) void lerDoProfissional()
})

/* ---------------------------------------------------------------------------- a linha */

const SELO: Record<StatusDoFechamento, string> = {
  ABERTO: 'ui-selo--atencao',
  FECHADO: 'ui-selo--contorno',
  PAGO: 'ui-selo--ok',
  CANCELADO: 'ui-selo--contorno',
}

function periodo(f: { inicio: string; fim: string }) {
  return t('financeiro.repasse.fechamentos.periodo', {
    de: rotulos.dia(f.inicio),
    ate: rotulos.dia(f.fim),
  })
}

function linkDo(id: string) {
  return { query: { ...route.query, fechamento: id } }
}

function abrirFechamentoPorId(id: string) {
  void router.replace(linkDo(id))
}

/* ------------------------------------------------------------------------------- abrir */

const abrirAberta = ref(false)

function aoAbrir(criado: CalculoDoFechamento) {
  void lerDoProfissional()
  abrirFechamentoPorId(criado.id)
}
</script>

<template>
  <UiPagina
    class="tela-fechamentos-de-repasse"
    :resumo="t('financeiro.repasse.fechamentos.resumo')"
    :carregando="carregando"
    :erro="erro && !profissionais.length ? erro : ''"
    @tentar-de-novo="carregar"
  >
    <template v-if="podeGerir && profissional && !resumo?.emAberto" #acoes>
      <Button
        type="button"
        icon="ph ph-calendar-plus"
        :label="t('financeiro.repasse.fechamentos.abrir.botao')"
        data-abrir-fechamento
        @click="abrirAberta = true"
      />
    </template>

    <UiVazioIlustrado
      v-if="!profissionais.length"
      icone="ph ph-users-three"
      :titulo="t('financeiro.repasse.regras.semProfissional.titulo')"
      :texto="t('financeiro.repasse.regras.semProfissional.texto')"
    />

    <template v-else>
      <div class="fr__filtros">
        <Select
          v-model="profissionalId"
          :options="opcoesDeProfissional"
          option-label="rotulo"
          option-value="valor"
          :aria-label="t('financeiro.repasse.regras.profissional')"
          class="fr__profissional"
          data-profissional
        />
      </div>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>

      <div v-if="lendo && !resumo" class="ui-folha ui-cartao" aria-busy="true">
        <Skeleton width="12rem" height="1.1rem" />
        <Skeleton width="100%" height="4rem" />
      </div>

      <div v-else-if="resumo" class="fr__caixas" :class="{ 'fr__caixas--velhas': lendo }">
        <!-- O resumo -->
        <dl class="ui-folha fr__resumo" data-resumo>
          <div>
            <dt>{{ t('financeiro.repasse.fechamentos.aPagar') }}</dt>
            <dd class="ui-num">{{ reais(resumo.aPagarCentavos) }}</dd>
          </div>
          <div>
            <dt>{{ t('financeiro.repasse.fechamentos.emAberto') }}</dt>
            <dd>
              <RouterLink
                v-if="resumo.emAberto"
                :to="linkDo(resumo.emAberto.id)"
                class="fr__link"
                data-em-aberto
                >{{ periodo(resumo.emAberto) }}</RouterLink
              >
              <template v-else>—</template>
            </dd>
          </div>
          <div>
            <dt>{{ t('financeiro.repasse.fechamentos.ultimoPago') }}</dt>
            <dd>
              {{
                resumo.ultimoPago
                  ? `${reais(resumo.ultimoPago.totalCentavos)} · ${periodo(resumo.ultimoPago)}`
                  : '—'
              }}
            </dd>
          </div>
          <div>
            <dt>{{ t('financeiro.repasse.fechamentos.pagoNoAno') }}</dt>
            <dd class="ui-num">{{ reais(resumo.pagoNoAnoCentavos) }}</dd>
          </div>
        </dl>

        <!-- Sem regra: nada entra no repasse -->
        <section v-if="!temRegra" class="ui-folha" data-sem-regra-geral>
          <UiVazioIlustrado
            aninhado
            icone="ph ph-handshake"
            :titulo="t('financeiro.repasse.fechamentos.semRegra.titulo')"
            :texto="t('financeiro.repasse.fechamentos.semRegra.texto')"
          >
            <template #acao>
              <Button
                :as="RouterLink"
                :to="`/clinica/repasses/regras?profissional=${encodeURIComponent(profissionalId ?? '')}`"
                icon="ph ph-handshake"
                :label="t('financeiro.repasse.fechamentos.semRegra.acao')"
              />
            </template>
          </UiVazioIlustrado>
        </section>

        <!-- Se fechar agora -->
        <section v-if="previa" class="ui-folha ui-cartao" aria-labelledby="fr-previa" data-previa>
          <header class="ui-cartao__cabeca">
            <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-calculator" /></span>
            <span class="ui-cartao__titulos">
              <h2 id="fr-previa" class="ui-cartao__titulo">
                {{
                  t('financeiro.repasse.fechamentos.previa.agora', {
                    nome: profissional?.nome ?? '',
                  })
                }}
              </h2>
              <p class="ui-cartao__descricao">{{ periodo(previa) }}</p>
            </span>
            <strong class="ui-num fr__total" data-previa-total>{{
              reais(previa.totalCentavos)
            }}</strong>
          </header>
          <p v-if="previa.linhas === 0 && previa.semRegra.itens === 0" class="eg__dica" data-nada>
            {{ t('financeiro.repasse.fechamentos.previa.nada') }}
          </p>
          <p v-else class="eg__dica">
            {{
              t(
                'financeiro.repasse.fechamentos.previa.sobre',
                { n: previa.linhas, base: reais(previa.baseCentavos) },
                previa.linhas,
              )
            }}
          </p>
          <div v-if="previa.semRegra.itens > 0" class="fr__aviso" data-sem-regra>
            <i class="ph ph-warning" aria-hidden="true" />
            <span>{{
              t(
                'financeiro.repasse.fechamentos.previa.semRegra',
                { n: previa.semRegra.itens, base: reais(previa.semRegra.baseCentavos) },
                previa.semRegra.itens,
              )
            }}</span>
            <RouterLink
              :to="`/clinica/repasses/regras?profissional=${encodeURIComponent(profissionalId ?? '')}`"
              class="fr__link"
              >{{ t('financeiro.repasse.fechamentos.semRegra.acao') }}</RouterLink
            >
          </div>
        </section>

        <!-- Os fechamentos -->
        <section class="ui-folha ui-cartao" aria-labelledby="fr-lista" data-fechamentos>
          <header class="ui-cartao__cabeca">
            <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-list-checks" /></span>
            <span class="ui-cartao__titulos">
              <h2 id="fr-lista" class="ui-cartao__titulo">
                {{ t('financeiro.repasse.fechamentos.titulo') }}
              </h2>
              <p class="ui-cartao__descricao">
                {{ t('financeiro.repasse.fechamentos.descricao') }}
              </p>
            </span>
          </header>
          <p v-if="!fechamentos.length" class="eg__dica" data-sem-fechamento>
            {{ t('financeiro.repasse.fechamentos.vazio') }}
          </p>
          <ul v-else class="ui-lista">
            <li
              v-for="f in fechamentos"
              :key="f.id"
              :data-fechamento="f.id"
              :data-status="f.status"
            >
              <RouterLink :to="linkDo(f.id)" replace class="ui-linha ui-linha--clicavel fr__linha">
                <span class="ui-linha__texto">
                  <strong
                    class="ui-linha__titulo"
                    :class="{ fr__cancelado: f.status === 'CANCELADO' }"
                    >{{ periodo(f) }}</strong
                  >
                  <span class="ui-linha__meta">{{
                    t('financeiro.repasse.fechamentos.linhas', { n: f.linhas }, f.linhas)
                  }}</span>
                </span>
                <span class="fr__valores">
                  <strong
                    class="ui-num"
                    :class="{
                      fr__cancelado: f.status === 'CANCELADO',
                      fr__negativo: f.totalCentavos < 0,
                    }"
                    >{{ reais(f.totalCentavos) }}</strong
                  >
                  <span class="ui-selo" :class="SELO[f.status]">{{
                    t(`financeiro.repasse.fechamentos.status.${f.status}`)
                  }}</span>
                </span>
                <i class="ph ph-caret-right ui-linha__seta" aria-hidden="true" />
              </RouterLink>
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
            @click="carregarMais"
          />
        </section>
      </div>
    </template>

    <FechamentoGaveta @mudou="lerDoProfissional" />
    <AbrirFechamentoGaveta
      v-if="profissional"
      v-model:visible="abrirAberta"
      :profissional="profissional"
      :ultimo="ultimo"
      :hoje="hoje"
      @aberto="aoAbrir"
      @abrir="abrirFechamentoPorId"
    />
  </UiPagina>
</template>

<style scoped>
.fr__filtros {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-bottom: 0.9rem;
}

.fr__profissional {
  min-width: 16rem;
}

.fr__caixas {
  display: grid;
  gap: 1rem;
}

.fr__caixas--velhas {
  opacity: 0.6;
}

.fr__resumo {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem 2.5rem;
  margin: 0;
  padding: 0.9rem 1.2rem;
}

.fr__resumo div {
  display: grid;
  gap: 0.15rem;
}

.fr__resumo dt {
  color: var(--tinta-2);
  font-size: 0.82rem;
}

.fr__resumo dd {
  margin: 0;
  color: var(--tinta);
  font-weight: 700;
}

.fr__total {
  margin-inline-start: auto;
  color: var(--tinta);
  font-size: 1.25rem;
}

.fr__aviso {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 0.75rem;
  align-items: center;
  margin: 0;
  padding: 0.6rem 0.8rem;
  border-radius: 0.75rem;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
  font-size: 0.9rem;
}

.fr__aviso span {
  flex: 1 1 16rem;
}

.fr__link {
  color: var(--tinta);
  font-weight: 600;
}

.fr__linha {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.85rem;
}

.fr__valores {
  display: grid;
  justify-items: end;
  gap: 0.25rem;
}

.fr__cancelado {
  color: var(--tinta-3, var(--tinta-2));
  text-decoration: line-through;
}

.fr__negativo {
  color: var(--risco-tinta);
}
</style>
