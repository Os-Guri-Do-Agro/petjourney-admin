<script setup lang="ts">
/**
 * Caixa › Meu caixa (PJ-2ZCBI8, guia "financeiro da clínica (núcleo)", rotas de caixa).
 *
 * Cada pessoa do balcão abre o próprio caixa com o fundo de troco e fecha no fim do dia contando o
 * dinheiro. Dinheiro só entra com caixa aberto.
 *
 * **Contagem cega:** esta tela nunca mostra quanto dinheiro deveria estar na gaveta (a API manda o
 * `dinheiroNaGavetaCentavos`, mas ele fica guardado). O esperado e a diferença só aparecem depois
 * que a pessoa fecha com o valor contado (`FecharCaixaGaveta`). O que entrou em Pix, cartão e as
 * outras formas aparece com o valor, para conferir contra a maquininha e o extrato; o dinheiro
 * aparece só pela quantidade.
 *
 * Sem caixa aberto (`GET /caixa/atual` com `sessao: null`): o vazio que ensina, com "Abrir caixa".
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import AbrirCaixaGaveta from '@/components/financeiro/AbrirCaixaGaveta.vue'
import FecharCaixaGaveta from '@/components/financeiro/FecharCaixaGaveta.vue'
import MovimentoDoCaixaGaveta from '@/components/financeiro/MovimentoDoCaixaGaveta.vue'
import SessaoDeCaixaGaveta from '@/components/financeiro/SessaoDeCaixaGaveta.vue'
import { lerErroDoFinanceiro, useDinheiro } from '@/components/financeiro/regras-do-financeiro'
import {
  ICONE_DO_LANCAMENTO,
  useRotulosDoFinanceiro,
} from '@/components/financeiro/useRotulosDoFinanceiro'
import UiPagina from '@/components/ui/UiPagina.vue'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  obterCaixaAtual,
  obterSessaoDeCaixa,
  type LancamentoDaSessao,
  type SessaoDeCaixa,
  type TipoDeMovimentoDoCaixa,
} from '@/service/parceiro/financeiro-service'

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

const sessao = ref<SessaoDeCaixa | null>(null)
const carregando = ref(true)
const jaCarregou = ref(false)
const erro = ref('')

async function carregar() {
  carregando.value = true
  erro.value = ''

  try {
    const atual = await obterCaixaAtual(parceiroQuery())
    /* O livro da sessão só vem no detalhe. */
    sessao.value = atual.sessao ? await obterSessaoDeCaixa(atual.sessao.id, parceiroQuery()) : null
    jaCarregou.value = true
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.caixa.erro')).mensagem
  } finally {
    carregando.value = false
  }
}

onMounted(() => void carregar())

const aberto = computed(() => sessao.value?.status === 'ABERTA')

const resumo = computed(() => {
  const s = sessao.value
  if (!jaCarregou.value) return t('financeiro.caixa.resumoCarregando')
  if (!s) return t('financeiro.caixa.resumoFechado')

  return t('financeiro.caixa.resumoAberto', {
    hora: rotulos.hora(s.abertaEm),
    fundo: reais(s.fundoDeTrocoCentavos),
  })
})

/** Dinheiro sai só pela quantidade (contagem cega); as outras formas, com o valor. */
const formas = computed(() =>
  (sessao.value?.porForma ?? []).filter((f) => f.quantidade > 0 || f.valorCentavos !== 0),
)

const lancamentos = computed(() =>
  [...(sessao.value?.lancamentos ?? [])].sort((a, b) =>
    b.registradoEm.localeCompare(a.registradoEm),
  ),
)

function descricao(l: LancamentoDaSessao) {
  return l.descricao || rotulos.tipoDeLancamento(l.tipo)
}

/* Com descrição, o tipo vai embaixo; sem ela, o tipo já é o título e embaixo fica só a hora. */
function metaDoLancamento(l: LancamentoDaSessao) {
  const hora = rotulos.hora(l.registradoEm)
  return l.descricao ? `${rotulos.tipoDeLancamento(l.tipo)} · ${hora}` : hora
}

/* ---------------------------------------------------------------------------------- gavetas */

const abrirAberta = ref(false)
const fecharAberta = ref(false)
const movimentoAberto = ref(false)
const tipoDoMovimento = ref<TipoDeMovimentoDoCaixa>('sangria')

function movimentar(tipo: TipoDeMovimentoDoCaixa) {
  tipoDoMovimento.value = tipo
  movimentoAberto.value = true
}

/* A resposta já é a sessão; o livro (com o movimento novo) vem da releitura. */
function aoMovimentar(nova: SessaoDeCaixa) {
  sessao.value = { ...nova, lancamentos: sessao.value?.lancamentos }
  void carregar()
}

/* A resposta do abrir já é a sessão: a tela não pisca "fechado" enquanto relê o livro. */
function aoAbrir(aberta: SessaoDeCaixa) {
  sessao.value = aberta
  void carregar()
}

/* O fechamento fica à vista (com "Ver a sessão") até sair da tela: a recepção revê o próprio caixa. */
const ultimaFechada = ref<SessaoDeCaixa | null>(null)

function aoFechar(fechada: SessaoDeCaixa) {
  ultimaFechada.value = fechada
  sessao.value = null
}

const resultadoDaUltima = computed(() => {
  const d = ultimaFechada.value?.diferencaCentavos ?? 0
  if (d === 0) return { texto: t('financeiro.sessoes.bateu'), classe: 'ui-selo--ok' }
  if (d < 0)
    return { texto: t('financeiro.sessoes.aMenos', { valor: reais(-d) }), classe: 'ui-selo--risco' }
  return { texto: t('financeiro.sessoes.aMais', { valor: reais(d) }), classe: 'ui-selo--atencao' }
})

/* A sessão por dentro (livro e conferência) abre pela gaveta, pelo `?sessao=` do endereço. */
const route = useRoute()
const router = useRouter()

const sessaoNaGaveta = computed(() =>
  typeof route.query.sessao === 'string' && route.query.sessao ? route.query.sessao : null,
)

const gavetaDaSessao = computed({
  get: () => Boolean(sessaoNaGaveta.value),
  set: (aberta: boolean) => {
    if (aberta) return
    const query = { ...route.query }
    delete query.sessao
    void router.replace({ query })
  },
})

function verSessao(id: string) {
  void router.replace({ query: { ...route.query, sessao: id } })
}

/* O vazio que ensina: abrir com o fundo, receber, fechar contando. */
const passosDoGuia = computed<PassoDoGuia[]>(() => [
  {
    id: 'abrir',
    icone: 'ph ph-lock-key-open',
    titulo: t('financeiro.caixa.guia.abrir.titulo'),
    texto: t('financeiro.caixa.guia.abrir.texto'),
    acao: {
      rotulo: t('financeiro.caixa.abrir'),
      icone: 'ph ph-lock-key-open',
      aoClicar: () => (abrirAberta.value = true),
    },
  },
  {
    id: 'receber',
    icone: 'ph ph-receipt',
    titulo: t('financeiro.caixa.guia.receber.titulo'),
    texto: t('financeiro.caixa.guia.receber.texto'),
  },
  {
    id: 'fechar',
    icone: 'ph ph-lock-key',
    titulo: t('financeiro.caixa.guia.fechar.titulo'),
    texto: t('financeiro.caixa.guia.fechar.texto'),
  },
])
</script>

<template>
  <UiPagina
    class="tela-meu-caixa"
    :resumo="resumo"
    :carregando="carregando && !jaCarregou"
    :erro="erro && !jaCarregou ? erro : ''"
    @tentar-de-novo="carregar"
  >
    <template #acoes>
      <template v-if="aberto">
        <Button
          type="button"
          icon="ph ph-arrow-down-left"
          severity="secondary"
          outlined
          :label="t('financeiro.movimento.reforcar')"
          @click="movimentar('suprimento')"
        />
        <Button
          type="button"
          icon="ph ph-arrow-up-right"
          severity="secondary"
          outlined
          :label="t('financeiro.movimento.retirar')"
          @click="movimentar('sangria')"
        />
      </template>
      <Button
        v-if="aberto"
        type="button"
        icon="ph ph-lock-key"
        :label="t('financeiro.caixa.fechar')"
        @click="fecharAberta = true"
      />
      <Button
        v-else-if="jaCarregou"
        type="button"
        icon="ph ph-lock-key-open"
        :label="t('financeiro.caixa.abrir')"
        @click="abrirAberta = true"
      />
    </template>

    <p v-if="erro && jaCarregou" class="eg__erro mc__erro" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erro }}</span>
    </p>

    <!-- O caixa que acabou de fechar: o resultado e o caminho para rever a sessão. -->
    <section
      v-if="jaCarregou && !sessao && ultimaFechada"
      class="ui-folha mc__ultimo"
      data-ultimo-fechamento
    >
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-lock-key" /></span>
      <span class="mc__ultimo-texto">
        <strong>{{
          t('financeiro.caixa.ultimo', { hora: rotulos.hora(ultimaFechada.fechadaEm) })
        }}</strong>
        <span class="ui-selo" :class="resultadoDaUltima.classe">{{ resultadoDaUltima.texto }}</span>
      </span>
      <Button
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-eye"
        :label="t('financeiro.caixa.verSessao')"
        @click="verSessao(ultimaFechada.id)"
      />
    </section>

    <!-- Sem caixa aberto: o caminho do dia, com o botão de abrir. -->
    <section v-if="jaCarregou && !sessao" class="ui-folha">
      <UiVazioIlustrado
        aninhado
        icone="ph ph-cash-register"
        :titulo="t('financeiro.caixa.fechado.titulo')"
        :texto="t('financeiro.caixa.fechado.texto')"
        :guia-titulo="t('financeiro.caixa.guia.titulo')"
        :passos="passosDoGuia"
      />
    </section>

    <div v-else-if="sessao" class="mc">
      <!-- O que entrou desde a abertura, por forma. -->
      <section class="ui-folha ui-cartao" aria-labelledby="mc-formas">
        <header class="ui-cartao__cabeca">
          <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-cash-register" /></span>
          <span class="ui-cartao__titulos">
            <h2 id="mc-formas" class="ui-cartao__titulo">
              {{ t('financeiro.caixa.formas.titulo') }}
            </h2>
            <p class="ui-cartao__descricao">
              {{
                t('financeiro.caixa.formas.descricao', {
                  nome: sessao.operadorNome ?? t('financeiro.caixa.voce'),
                  hora: rotulos.hora(sessao.abertaEm),
                })
              }}
            </p>
          </span>
        </header>

        <dl class="mc__fundo">
          <dt>{{ t('financeiro.caixa.fundo') }}</dt>
          <dd class="ui-num">{{ reais(sessao.fundoDeTrocoCentavos) }}</dd>
        </dl>

        <ul v-if="formas.length" class="ui-lista">
          <li v-for="f in formas" :key="f.forma" class="ui-linha mc__forma">
            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo">{{ rotulos.forma(f.forma) }}</strong>
              <span class="ui-linha__meta">
                {{ t('financeiro.caixa.formas.quantidade', { n: f.quantidade }, f.quantidade) }}
              </span>
            </span>
            <span v-if="f.forma === 'DINHEIRO'" class="mc__cego">
              <i class="ph ph-eye-slash" aria-hidden="true" />
              {{ t('financeiro.caixa.formas.dinheiroNoFechamento') }}
            </span>
            <strong v-else class="ui-num">{{ reais(f.valorCentavos) }}</strong>
          </li>
        </ul>
        <p v-else class="mc__nada">{{ t('financeiro.caixa.formas.nada') }}</p>
      </section>

      <!-- O livro da sessão: cada entrada e saída, da mais nova para a mais antiga. -->
      <section class="ui-folha ui-cartao" aria-labelledby="mc-livro">
        <header class="ui-cartao__cabeca">
          <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-list-bullets" /></span>
          <span class="ui-cartao__titulos">
            <h2 id="mc-livro" class="ui-cartao__titulo">
              {{ t('financeiro.caixa.livro.titulo') }}
            </h2>
            <p class="ui-cartao__descricao">{{ t('financeiro.caixa.livro.descricao') }}</p>
          </span>
        </header>

        <ul v-if="carregando && !lancamentos.length" class="ui-lista" aria-busy="true">
          <li v-for="n in 3" :key="n" class="ui-linha">
            <Skeleton width="14rem" height="0.95rem" />
          </li>
        </ul>

        <ul v-else-if="lancamentos.length" class="ui-lista">
          <li v-for="l in lancamentos" :key="l.id" class="ui-linha mc__lancamento">
            <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
              <i :class="ICONE_DO_LANCAMENTO[l.tipo] ?? 'ph ph-swap'" />
            </span>
            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo">{{ descricao(l) }}</strong>
              <span class="ui-linha__meta">
                {{ metaDoLancamento(l) }}
              </span>
            </span>
            <strong class="ui-num" :class="{ mc__saida: l.valorCentavos < 0 }">
              {{ reais(l.valorCentavos) }}
            </strong>
          </li>
        </ul>

        <p v-else class="mc__nada">{{ t('financeiro.caixa.livro.vazio') }}</p>
      </section>
    </div>

    <AbrirCaixaGaveta v-model:visible="abrirAberta" @aberto="aoAbrir" @ja-aberto="carregar" />
    <MovimentoDoCaixaGaveta
      v-if="sessao"
      v-model:visible="movimentoAberto"
      :sessao="sessao"
      :tipo="tipoDoMovimento"
      @feito="aoMovimentar"
    />
    <FecharCaixaGaveta
      v-if="sessao"
      v-model:visible="fecharAberta"
      :sessao="sessao"
      @fechado="aoFechar"
      @mudou="carregar"
    />
    <SessaoDeCaixaGaveta v-model:visible="gavetaDaSessao" :sessao-id="sessaoNaGaveta" />
  </UiPagina>
</template>

<style scoped>
.mc__ultimo {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.75rem 1rem;
  margin-bottom: 1rem;
}

.mc__ultimo-texto {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.mc {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 24rem), 1fr));
  gap: 1.25rem;
  align-items: start;
}

.mc__erro {
  margin-bottom: 1rem;
}

.mc__fundo {
  display: flex;
  justify-content: space-between;
  margin: 0 0 0.5rem;
  padding: 0.75rem 0.85rem;
  border-radius: 0.75rem;
  background: var(--superficie-2);
}

.mc__fundo dt {
  color: var(--tinta-2);
}

.mc__fundo dd {
  margin: 0;
  font-weight: 650;
}

.mc__forma,
.mc__lancamento {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.75rem;
}

.mc__lancamento {
  grid-template-columns: auto minmax(0, 1fr) auto;
}

.mc__cego {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--tinta-3);
  font-size: 0.85rem;
  text-align: end;
}

.mc__saida {
  color: var(--risco-tinta);
}

.mc__nada {
  margin: 0.25rem 0 0;
  color: var(--tinta-3);
  font-size: 0.9rem;
}
</style>
