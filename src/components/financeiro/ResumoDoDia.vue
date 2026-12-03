<script setup lang="ts">
/**
 * Financeiro › Resumo do dia (PJ-7Z2UJE, guia "financeiro da clínica (núcleo)":
 * `GET /financeiro/resumo-do-dia?dia=`, `financeiro.ler`).
 *
 * O dia sem abrir cada tela. Em destaque, a receita (as contas fechadas no dia) com o ticket médio;
 * ao lado, o recebido por forma (já sem os estornos) e o movimento do livro. O bloco "Agora" não
 * muda com o dia escolhido: contas abertas, crediário (a receber hoje e em atraso) e caixas abertos
 * e para conferir, cada um com o atalho para a tela dele. O dia vem no fuso da clínica (a API
 * responde com o `dia` que usou); "Dia anterior" e "Próximo dia" andam um dia, sem passar de hoje.
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import {
  dataDoDia,
  diaDaApi,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import UiPagina from '@/components/ui/UiPagina.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { obterResumoDoDia, type ResumoDoDia } from '@/service/parceiro/financeiro-service'

const { t, locale } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const resumo = ref<ResumoDoDia | null>(null)
/** Hoje na clínica: o `dia` da primeira resposta (sem `dia`, a API usa hoje). */
const hoje = ref<string | null>(null)
const carregando = ref(true)
const erro = ref('')

let pedido = 0

async function carregar(dia: string | null) {
  const atual = ++pedido
  carregando.value = true
  erro.value = ''

  try {
    const lido = await obterResumoDoDia(dia, parceiroQuery())
    if (atual !== pedido) return
    resumo.value = lido
    if (!hoje.value) hoje.value = lido.dia
  } catch (err) {
    if (atual !== pedido) return
    erro.value = lerErroDoFinanceiro(err, t('financeiro.resumoDoDia.erro')).mensagem
  } finally {
    if (atual === pedido) carregando.value = false
  }
}

onMounted(() => void carregar(null))

/* ---------------------------------------------------------------------------------- o dia */

const dia = computed(() => resumo.value?.dia ?? hoje.value)
const ehHoje = computed(() => Boolean(dia.value) && dia.value === hoje.value)

const dataEscolhida = computed({
  get: () => (dia.value ? dataDoDia(dia.value) : null),
  set: (data: Date | null) => {
    if (data) void carregar(diaDaApi(data))
  },
})
const maximo = computed(() => (hoje.value ? dataDoDia(hoje.value) : new Date()))

function andar(dias: number) {
  if (!dia.value) return
  const data = dataDoDia(dia.value)
  data.setDate(data.getDate() + dias)
  void carregar(diaDaApi(data))
}

const diaPorExtenso = computed(() => {
  if (!dia.value) return ''
  const texto = dataDoDia(dia.value).toLocaleDateString(locale.value, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  return texto.charAt(0).toUpperCase() + texto.slice(1)
})

/* -------------------------------------------------------------------------------- os números */

const formas = computed(() =>
  [...(resumo.value?.recebidoPorForma ?? [])]
    .filter((f) => f.quantidade > 0 || f.valorCentavos !== 0)
    .sort((a, b) => b.valorCentavos - a.valorCentavos),
)
const totalRecebido = computed(() => formas.value.reduce((soma, f) => soma + f.valorCentavos, 0))
const saldoDoLivro = computed(
  () => (resumo.value?.entradasCentavos ?? 0) - (resumo.value?.saidasCentavos ?? 0),
)
</script>

<template>
  <UiPagina
    class="tela-resumo-do-dia"
    :resumo="t('financeiro.resumoDoDia.resumo')"
    :carregando="carregando && !resumo"
    :erro="erro && !resumo ? erro : ''"
    @tentar-de-novo="carregar(dia ?? null)"
  >
    <!-- O dia: anda para trás e para a frente (até hoje) ou escolhe no calendário. -->
    <div class="rd__dia" role="group" :aria-label="t('financeiro.resumoDoDia.dia')">
      <Button
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-caret-left"
        :aria-label="t('financeiro.resumoDoDia.anterior')"
        :disabled="carregando"
        data-dia-anterior
        @click="andar(-1)"
      />
      <DatePicker
        v-model="dataEscolhida"
        class="rd__calendario"
        :manual-input="false"
        show-icon
        icon-display="input"
        :max-date="maximo"
        :aria-label="t('financeiro.resumoDoDia.dia')"
      />
      <Button
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-caret-right"
        :aria-label="t('financeiro.resumoDoDia.proximo')"
        :disabled="carregando || ehHoje"
        data-proximo-dia
        @click="andar(1)"
      />
      <Button
        v-if="!ehHoje"
        type="button"
        severity="secondary"
        outlined
        :label="t('financeiro.resumoDoDia.hoje')"
        :disabled="carregando"
        @click="carregar(hoje)"
      />
      <strong class="rd__por-extenso" data-dia>{{ diaPorExtenso }}</strong>
    </div>

    <p v-if="erro && resumo" class="eg__erro rd__erro" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erro }}</span>
    </p>

    <div v-if="resumo" class="rd" :class="{ 'rd--velho': carregando }">
      <!-- Duas colunas que empilham: a receita e o que pede atenção à esquerda; o dinheiro do dia à direita. -->
      <div class="rd__coluna">
        <!-- Destaque: a receita do dia. -->
        <section class="ui-folha ui-cartao rd__receita" aria-labelledby="rd-receita" data-receita>
          <header class="ui-cartao__cabeca">
            <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-chart-line-up" /></span>
            <span class="ui-cartao__titulos">
              <h2 id="rd-receita" class="ui-cartao__titulo">
                {{ t('financeiro.resumoDoDia.receita') }}
              </h2>
              <p class="ui-cartao__descricao">{{ t('financeiro.resumoDoDia.receitaDica') }}</p>
            </span>
          </header>
          <strong class="ui-num rd__grande">{{ reais(resumo.receitaCentavos) }}</strong>
          <p class="rd__linha">
            {{
              t(
                'financeiro.resumoDoDia.contasFechadas',
                { n: resumo.contasFechadas },
                resumo.contasFechadas,
              )
            }}
            <template v-if="resumo.contasFechadas > 0">
              ·
              {{
                t('financeiro.resumoDoDia.ticketMedio', {
                  valor: reais(resumo.ticketMedioCentavos),
                })
              }}
            </template>
          </p>
        </section>

        <!-- Agora: não depende do dia escolhido. -->
        <section class="ui-folha ui-cartao" aria-labelledby="rd-agora" data-agora>
          <header class="ui-cartao__cabeca">
            <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-clock" /></span>
            <span class="ui-cartao__titulos">
              <h2 id="rd-agora" class="ui-cartao__titulo">
                {{ t('financeiro.resumoDoDia.agora') }}
              </h2>
              <p class="ui-cartao__descricao">{{ t('financeiro.resumoDoDia.agoraDica') }}</p>
            </span>
          </header>
          <ul class="ui-lista">
            <li>
              <RouterLink class="ui-linha ui-linha--clicavel rd__agora" to="/clinica/caixa">
                <span class="ui-linha__texto">
                  <strong class="ui-linha__titulo">{{
                    t(
                      'financeiro.resumoDoDia.contasAbertas',
                      { n: resumo.contasAbertas },
                      resumo.contasAbertas,
                    )
                  }}</strong>
                  <span class="ui-linha__meta">{{
                    t('financeiro.resumoDoDia.saldoDasAbertas')
                  }}</span>
                </span>
                <strong class="ui-num">{{ reais(resumo.saldoDasAbertasCentavos) }}</strong>
                <i class="ph ph-caret-right ui-linha__seta" aria-hidden="true" />
              </RouterLink>
            </li>
            <li>
              <RouterLink
                class="ui-linha ui-linha--clicavel rd__agora"
                to="/clinica/caixa/a-receber"
              >
                <span class="ui-linha__texto">
                  <strong class="ui-linha__titulo">{{
                    t('financeiro.resumoDoDia.aReceberHoje')
                  }}</strong>
                  <span class="ui-linha__meta">{{
                    t('financeiro.resumoDoDia.aReceberHojeDica')
                  }}</span>
                </span>
                <strong class="ui-num">{{ reais(resumo.aReceberNoDiaCentavos) }}</strong>
                <i class="ph ph-caret-right ui-linha__seta" aria-hidden="true" />
              </RouterLink>
            </li>
            <li>
              <RouterLink
                class="ui-linha ui-linha--clicavel rd__agora"
                to="/clinica/caixa/a-receber"
              >
                <span class="ui-linha__texto">
                  <strong class="ui-linha__titulo">{{
                    t('financeiro.resumoDoDia.emAtraso')
                  }}</strong>
                  <span class="ui-linha__meta">{{ t('financeiro.resumoDoDia.emAtrasoDica') }}</span>
                </span>
                <strong class="ui-num" :class="{ rd__risco: resumo.emAtrasoCentavos > 0 }">{{
                  reais(resumo.emAtrasoCentavos)
                }}</strong>
                <i class="ph ph-caret-right ui-linha__seta" aria-hidden="true" />
              </RouterLink>
            </li>
            <li>
              <RouterLink
                class="ui-linha ui-linha--clicavel rd__agora"
                to="/clinica/financeiro/sessoes-de-caixa"
              >
                <span class="ui-linha__texto">
                  <strong class="ui-linha__titulo">{{ t('financeiro.resumoDoDia.caixas') }}</strong>
                  <span class="ui-linha__meta">{{
                    t('financeiro.resumoDoDia.caixasDica', {
                      abertos: resumo.caixasAbertos,
                      conferir: resumo.caixasParaConferir,
                    })
                  }}</span>
                </span>
                <span v-if="resumo.caixasParaConferir > 0" class="ui-selo ui-selo--atencao">{{
                  t(
                    'financeiro.resumoDoDia.paraConferir',
                    { n: resumo.caixasParaConferir },
                    resumo.caixasParaConferir,
                  )
                }}</span>
                <i class="ph ph-caret-right ui-linha__seta" aria-hidden="true" />
              </RouterLink>
            </li>
          </ul>
        </section>
      </div>

      <div class="rd__coluna">
        <!-- O recebido por forma (já sem os estornos). -->
        <section class="ui-folha ui-cartao" aria-labelledby="rd-formas" data-formas>
          <header class="ui-cartao__cabeca">
            <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-hand-coins" /></span>
            <span class="ui-cartao__titulos">
              <h2 id="rd-formas" class="ui-cartao__titulo">
                {{ t('financeiro.resumoDoDia.recebido') }}
              </h2>
              <p class="ui-cartao__descricao">{{ t('financeiro.resumoDoDia.recebidoDica') }}</p>
            </span>
          </header>
          <ul v-if="formas.length" class="ui-lista">
            <li v-for="f in formas" :key="f.forma" class="ui-linha rd__forma">
              <span class="ui-linha__texto">
                <strong class="ui-linha__titulo">{{ rotulos.forma(f.forma) }}</strong>
                <span class="ui-linha__meta">{{
                  t('financeiro.caixa.formas.quantidade', { n: f.quantidade }, f.quantidade)
                }}</span>
              </span>
              <strong class="ui-num">{{ reais(f.valorCentavos) }}</strong>
            </li>
            <li class="ui-linha rd__forma rd__total">
              <span class="ui-linha__titulo">{{ t('financeiro.resumoDoDia.total') }}</span>
              <strong class="ui-num">{{ reais(totalRecebido) }}</strong>
            </li>
          </ul>
          <p v-else class="rd__nada">{{ t('financeiro.resumoDoDia.nadaRecebido') }}</p>
        </section>

        <!-- O livro do dia: o que entrou e o que saiu. -->
        <section class="ui-folha ui-cartao" aria-labelledby="rd-livro" data-livro>
          <header class="ui-cartao__cabeca">
            <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-arrows-down-up" /></span>
            <span class="ui-cartao__titulos">
              <h2 id="rd-livro" class="ui-cartao__titulo">
                {{ t('financeiro.resumoDoDia.livro') }}
              </h2>
              <p class="ui-cartao__descricao">{{ t('financeiro.resumoDoDia.livroDica') }}</p>
            </span>
          </header>
          <dl class="rd__valores">
            <div>
              <dt>{{ t('financeiro.resumoDoDia.entradas') }}</dt>
              <dd class="ui-num">{{ reais(resumo.entradasCentavos) }}</dd>
            </div>
            <div>
              <dt>{{ t('financeiro.resumoDoDia.saidas') }}</dt>
              <dd class="ui-num">- {{ reais(resumo.saidasCentavos) }}</dd>
            </div>
            <div class="rd__valores--saldo">
              <dt>{{ t('financeiro.resumoDoDia.saldo') }}</dt>
              <dd class="ui-num">{{ reais(saldoDoLivro) }}</dd>
            </div>
          </dl>
        </section>
      </div>
    </div>

    <div v-else-if="carregando" class="rd" aria-busy="true">
      <Skeleton v-for="n in 4" :key="n" height="10rem" border-radius="1rem" />
    </div>
  </UiPagina>
</template>

<style scoped>
.rd__dia {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
  margin-bottom: 1rem;
}

.rd__calendario {
  width: 11rem;
}

.rd__por-extenso {
  margin-inline-start: 0.5rem;
  font-size: 1rem;
}

.rd__erro {
  margin-bottom: 1rem;
}

.rd {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 26rem), 1fr));
  gap: 1.25rem;
  align-items: start;
}

.rd__coluna {
  display: grid;
  gap: 1.25rem;
  align-content: start;
}

.rd--velho {
  opacity: 0.6;
  transition: opacity 150ms ease-out;
}

.rd__receita {
  display: grid;
  gap: 0.35rem;
}

.rd__grande {
  font-size: 2rem;
  line-height: 1.1;
}

.rd__linha {
  margin: 0;
  color: var(--tinta-2);
}

.rd__forma {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.75rem;
}

.rd__total {
  font-weight: 700;
}

.rd__nada {
  margin: 0;
  color: var(--tinta-2);
  font-size: 0.9rem;
}

.rd__valores {
  display: grid;
  gap: 0.35rem;
  margin: 0;
}

.rd__valores > div {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
}

.rd__valores dt {
  color: var(--tinta-2);
}

.rd__valores dd {
  margin: 0;
}

.rd__valores--saldo {
  padding-top: 0.35rem;
  border-top: 1px solid var(--linha);
  font-weight: 700;
}

.rd__valores--saldo dt {
  color: var(--tinta-1);
}

.rd__agora {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.75rem;
}

.rd__risco {
  color: var(--risco-tinta);
}

@media (prefers-reduced-motion: reduce) {
  .rd--velho {
    transition: none;
  }
}
</style>
