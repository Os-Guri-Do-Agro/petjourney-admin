<script setup lang="ts">
/**
 * Repasses › Meu repasse (PJ-OO96QR, guia "repasse, maquininhas, convênios e conciliação", 1b): quem
 * atende vê a **própria** participação, sem perguntar ao financeiro. Quem pede é quem aparece: a
 * tela nunca manda `profissionalId` (a API devolve 400).
 *
 * Uma caixa por assunto: o resumo ("Em conferência (pode mudar)", "Conferido, a receber", o último
 * pago e o pago no ano) e as linhas do período, agrupadas pelo fechamento (número da conta, item,
 * o que entrou e a participação; sem cliente nem paciente, de propósito). O período vai no alto
 * (`?dias=`, padrão 90), com "carregar mais" pelo cursor. Login sem ficha de profissional
 * (`SEM_CADASTRO_DE_PROFISSIONAL`) vê só o aviso para pedir ao gestor; quem gere a equipe ganha o
 * atalho para ligar o cadastro.
 */
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { somarDias } from '@/components/financeiro/a-pagar'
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
  meuRepasse,
  PERIODO_PADRAO_DO_MEU_REPASSE,
  PERIODOS_DO_MEU_REPASSE,
  type LinhaDoMeuRepasse,
  type MeuRepasse,
  type StatusDoFechamento,
} from '@/service/parceiro/financeiro-repasse-service'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { store, parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const podeLigarCadastro = computed(() => store.temPermissao('equipe.gerir'))

function periodoDoLink() {
  const valor = Number(route.query.dias)
  return (PERIODOS_DO_MEU_REPASSE as readonly number[]).includes(valor)
    ? valor
    : PERIODO_PADRAO_DO_MEU_REPASSE
}

const dias = ref<number>(periodoDoLink())
const opcoesDePeriodo = computed(() =>
  PERIODOS_DO_MEU_REPASSE.map((valor) => ({
    valor,
    rotulo: t(`financeiro.repasse.meu.periodo.d${valor}`),
  })),
)

const dados = ref<MeuRepasse | null>(null)
const linhas = ref<LinhaDoMeuRepasse[]>([])
const proximoCursor = ref<string | null>(null)
const carregando = ref(true)
const lendo = ref(false)
const carregandoMais = ref(false)
const erro = ref('')

const semCadastro = computed(() => dados.value?.motivo === 'SEM_CADASTRO_DE_PROFISSIONAL')
const resumo = computed(() => dados.value?.resumo ?? null)

function filtro(cursor: string | null = null) {
  const hoje = diaDaApi(new Date())
  return { de: somarDias(hoje, -(dias.value - 1)), ate: hoje, cursor }
}

/** Cada busca nova invalida a anterior: a resposta que chega atrasada não pisa na nova. */
let pedido = 0

async function buscar() {
  const atual = ++pedido
  lendo.value = true
  erro.value = ''
  try {
    const lido = await meuRepasse(filtro(), parceiroQuery())
    if (atual !== pedido) return
    dados.value = lido
    linhas.value = lido.linhas
    proximoCursor.value = lido.proximoCursor ?? null
  } catch (err) {
    if (atual !== pedido) return
    erro.value = lerErroDoFinanceiro(err, t('financeiro.repasse.meu.erro')).mensagem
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
    const pagina = await meuRepasse(filtro(proximoCursor.value), parceiroQuery())
    if (atual !== pedido) return
    linhas.value = [...linhas.value, ...pagina.linhas]
    proximoCursor.value = pagina.proximoCursor ?? null
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.repasse.meu.erro'))
    /* Cursor vencido (o período mudou no meio do caminho): começa de novo. */
    if (lido.codigo === 'CURSOR_INVALIDO') void buscar()
    else erro.value = lido.mensagem
  } finally {
    carregandoMais.value = false
  }
}

onMounted(() => void buscar())

watch(dias, (valor) => {
  const query: Record<string, unknown> = { ...route.query, dias: String(valor) }
  if (valor === PERIODO_PADRAO_DO_MEU_REPASSE) delete query.dias
  void router.replace({ query: query as Record<string, string> })
  void buscar()
})

/* ---------------------------------------------------------------------------- as linhas */

const SELO: Record<StatusDoFechamento, string> = {
  ABERTO: 'ui-selo--atencao',
  FECHADO: 'ui-selo--contorno',
  PAGO: 'ui-selo--ok',
  CANCELADO: 'ui-selo--contorno',
}

function periodo(p: { inicio: string; fim: string }) {
  return t('financeiro.repasse.fechamentos.periodo', {
    de: rotulos.dia(p.inicio),
    ate: rotulos.dia(p.fim),
  })
}

/** As linhas vêm do fechamento mais recente para o mais antigo: cada fechamento vira um grupo. */
const grupos = computed(() => {
  const lista: {
    chave: string
    fechamento: LinhaDoMeuRepasse['fechamento']
    linhas: LinhaDoMeuRepasse[]
  }[] = []
  for (const linha of linhas.value) {
    const f = linha.fechamento
    const chave = `${f.inicio}|${f.fim}|${f.status}`
    const ultimo = lista[lista.length - 1]
    if (ultimo && ultimo.chave === chave) ultimo.linhas.push(linha)
    else lista.push({ chave, fechamento: f, linhas: [linha] })
  }
  return lista
})

function regraDaLinha(linha: LinhaDoMeuRepasse) {
  const r = linha.regra
  if (!r) return ''
  return r.modo === 'PERCENTUAL'
    ? t('financeiro.repasse.regras.percentualDoRecebido', {
        pct: ((r.percentualBp ?? 0) / 100).toLocaleString(rotulos.intl(), {
          maximumFractionDigits: 2,
        }),
      })
    : t('financeiro.repasse.regras.valorPorUnidade', { valor: reais(r.valorFixoCentavos ?? 0) })
}
</script>

<template>
  <UiPagina
    class="tela-meu-repasse"
    :resumo="t('financeiro.repasse.meu.resumo')"
    :carregando="carregando"
    :erro="erro && !dados ? erro : ''"
    @tentar-de-novo="buscar"
  >
    <!-- Login sem ficha de profissional: só o aviso -->
    <UiVazioIlustrado
      v-if="semCadastro"
      icone="ph ph-identification-card"
      :titulo="t('financeiro.repasse.meu.semCadastro.titulo')"
      :texto="t('financeiro.repasse.meu.semCadastro.texto')"
      data-sem-cadastro
    >
      <template v-if="podeLigarCadastro" #acao>
        <Button
          :as="RouterLink"
          to="/parceiro/equipe"
          icon="ph ph-users-three"
          :label="t('financeiro.repasse.meu.semCadastro.acao')"
          data-abrir-equipe
        />
      </template>
    </UiVazioIlustrado>

    <template v-else-if="dados">
      <div class="mr__filtros" role="search">
        <SelectButton
          v-model="dias"
          :options="opcoesDePeriodo"
          option-label="rotulo"
          option-value="valor"
          :allow-empty="false"
          :aria-label="t('financeiro.repasse.meu.periodo.rotulo')"
          data-filtro-periodo
        />
      </div>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>

      <div class="mr__caixas" :class="{ 'mr__caixas--velhas': lendo }">
        <!-- O resumo -->
        <dl v-if="resumo" class="ui-folha mr__resumo" data-resumo>
          <div data-em-aberto>
            <dt>{{ t('financeiro.repasse.meu.emAberto') }}</dt>
            <dd>
              <template v-if="resumo.emAberto">
                <strong class="ui-num">{{ reais(resumo.emAberto.participacaoCentavos) }}</strong>
                <small>{{ periodo(resumo.emAberto) }}</small>
              </template>
              <strong v-else>—</strong>
            </dd>
          </div>
          <div data-a-pagar>
            <dt>{{ t('financeiro.repasse.meu.aPagar') }}</dt>
            <dd>
              <strong class="ui-num">{{ reais(resumo.aPagarCentavos) }}</strong>
            </dd>
          </div>
          <div data-ultimo-pago>
            <dt>{{ t('financeiro.repasse.meu.ultimoPago') }}</dt>
            <dd>
              <template v-if="resumo.ultimoPago">
                <strong class="ui-num">{{ reais(resumo.ultimoPago.participacaoCentavos) }}</strong>
                <small>{{
                  resumo.ultimoPago.pagoEm
                    ? t('financeiro.repasse.meu.pagoEm', {
                        dia: rotulos.diaEHora(resumo.ultimoPago.pagoEm),
                      })
                    : periodo(resumo.ultimoPago)
                }}</small>
              </template>
              <strong v-else>—</strong>
            </dd>
          </div>
          <div data-pago-no-ano>
            <dt>{{ t('financeiro.repasse.meu.pagoNoAno') }}</dt>
            <dd>
              <strong class="ui-num">{{ reais(resumo.pagoNoAnoCentavos) }}</strong>
            </dd>
          </div>
        </dl>

        <!-- As linhas -->
        <section class="ui-folha ui-cartao" aria-labelledby="mr-linhas" data-linhas>
          <header class="ui-cartao__cabeca">
            <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-list-checks" /></span>
            <span class="ui-cartao__titulos">
              <h2 id="mr-linhas" class="ui-cartao__titulo">
                {{ t('financeiro.repasse.meu.linhas.titulo') }}
              </h2>
              <p class="ui-cartao__descricao">
                {{ t('financeiro.repasse.meu.linhas.descricao') }}
              </p>
            </span>
          </header>

          <div v-if="lendo && !linhas.length" class="mr__esqueleto" aria-busy="true">
            <Skeleton v-for="n in 3" :key="n" width="100%" height="2.6rem" />
          </div>

          <UiVazioIlustrado
            v-else-if="!linhas.length"
            aninhado
            icone="ph ph-receipt"
            :titulo="t('financeiro.repasse.meu.linhas.vazio')"
            :texto="t('financeiro.repasse.meu.linhas.vazioDica')"
            data-sem-linhas
          />

          <div v-else class="mr__grupos">
            <section
              v-for="grupo in grupos"
              :key="grupo.chave"
              class="mr__grupo"
              :data-grupo="grupo.chave"
            >
              <h3 class="mr__grupo-titulo">
                <span>{{ periodo(grupo.fechamento) }}</span>
                <span class="ui-selo" :class="SELO[grupo.fechamento.status]" data-selo>{{
                  t(`financeiro.repasse.meu.status.${grupo.fechamento.status}`)
                }}</span>
              </h3>
              <ul class="ui-lista">
                <li
                  v-for="linha in grupo.linhas"
                  :key="linha.id"
                  class="ui-linha mr__linha"
                  :class="{ 'mr__linha--estorno': linha.participacaoCentavos < 0 }"
                  :data-linha="linha.id"
                >
                  <span class="ui-linha__texto">
                    <strong class="ui-linha__titulo">
                      {{ linha.descricao }}
                      <span v-if="linha.quantidade !== 1" class="mr__qtd"
                        >× {{ linha.quantidade }}</span
                      >
                    </strong>
                    <span class="ui-linha__meta">
                      {{ t('financeiro.notas.contaNumero', { numero: linha.comandaNumero }) }}
                      <template v-if="linha.dia"> · {{ rotulos.dia(linha.dia) }}</template>
                      <template v-if="regraDaLinha(linha)"> · {{ regraDaLinha(linha) }}</template>
                    </span>
                    <span
                      v-if="linha.participacaoCentavos < 0"
                      class="ui-selo ui-selo--risco mr__estorno"
                      data-estorno
                      >{{ t('financeiro.repasse.meu.estorno') }}</span
                    >
                  </span>
                  <span class="mr__valores">
                    <strong
                      class="ui-num"
                      :class="{ mr__negativo: linha.participacaoCentavos < 0 }"
                      data-participacao
                      >{{ reais(linha.participacaoCentavos) }}</strong
                    >
                    <small class="ui-num">{{
                      t('financeiro.repasse.meu.sobre', { valor: reais(linha.recebidoCentavos) })
                    }}</small>
                  </span>
                </li>
              </ul>
            </section>
          </div>

          <Button
            v-if="proximoCursor"
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-arrow-down"
            :label="t('financeiro.notas.carregarMais')"
            :loading="carregandoMais"
            class="mr__mais"
            data-carregar-mais
            @click="carregarMais"
          />
        </section>
      </div>
    </template>
  </UiPagina>
</template>

<style scoped>
.mr__filtros {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-bottom: 0.9rem;
}

.mr__caixas {
  display: grid;
  gap: 1rem;
}

.mr__caixas--velhas {
  opacity: 0.6;
}

.mr__resumo {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem 2.5rem;
  margin: 0;
  padding: 0.9rem 1.2rem;
}

.mr__resumo div {
  display: grid;
  align-content: start;
  gap: 0.15rem;
}

.mr__resumo dt {
  color: var(--tinta-2);
  font-size: 0.82rem;
}

.mr__resumo dd {
  display: grid;
  gap: 0.1rem;
  margin: 0;
  color: var(--tinta);
}

.mr__resumo dd strong {
  font-weight: 700;
}

.mr__resumo dd small {
  color: var(--tinta-2);
  font-size: 0.78rem;
}

.mr__esqueleto {
  display: grid;
  gap: 0.5rem;
}

.mr__grupos {
  display: grid;
  gap: 1rem;
}

.mr__grupo {
  display: grid;
  gap: 0.35rem;
}

.mr__grupo-titulo {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  color: var(--tinta-2);
  font-size: 0.85rem;
  font-weight: 600;
}

.mr__linha {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.75rem;
}

.mr__linha--estorno {
  background: color-mix(in oklab, var(--risco-fundo) 45%, transparent);
}

.mr__qtd {
  color: var(--tinta-2);
  font-weight: 500;
}

.mr__estorno {
  justify-self: start;
  margin-top: 0.2rem;
}

.mr__valores {
  display: grid;
  justify-items: end;
  gap: 0.1rem;
}

.mr__valores small {
  color: var(--tinta-2);
  font-size: 0.78rem;
}

.mr__negativo {
  color: var(--risco-tinta);
}

.mr__mais {
  justify-self: start;
}
</style>
