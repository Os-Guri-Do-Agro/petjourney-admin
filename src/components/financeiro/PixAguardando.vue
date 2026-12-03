<script setup lang="ts">
/**
 * O quadro "Pix aguardando confirmação" na tela do caixa (PJ-CNIY09, guia "Pix sem provedor e
 * recibo", seção 5: `GET /pix/cobrancas?status=PENDENTE`).
 *
 * Sem provedor, ninguém avisa que o Pix caiu: a recepção confere o extrato de tempos em tempos. O
 * quadro só aparece com cobrança pendente, mostra as primeiras (valor, conta e até quando vale) e
 * relê sozinho a cada minuto com a tela à vista; a que vence some na hora, sem esperar a API. Cada
 * linha abre a cobrança na gaveta do Pix (`?pix=<id>`), com o QR, "Já caiu, confirmar" e os
 * comprovantes; "Ver todos" leva à lista (Caixa › Pix).
 */
import Button from 'primevue/button'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'

import DetalheDoPix from '@/components/financeiro/DetalheDoPix.vue'
import { useDinheiro } from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  listarCobrancasPix,
  statusNaHora,
  type CobrancaPix,
} from '@/service/parceiro/financeiro-pix-service'

const emit = defineEmits<{
  /** Um Pix confirmado ou cancelado daqui: a lista de contas relê (o saldo mudou). */
  mudou: []
}>()

const { t } = useI18n()
const route = useRoute()
const { parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()
const rotulos = useRotulosDoFinanceiro()

/** O quadro mostra as primeiras; o resto fica em "Ver todos". */
const NA_TELA = 3
const RELER_A_CADA_MS = 60_000

const itens = ref<CobrancaPix[]>([])
const temMais = ref(false)
const agora = ref(Date.now())

let pedido = 0

async function carregar() {
  const atual = ++pedido
  try {
    const pagina = await listarCobrancasPix({ status: 'PENDENTE', limit: 20 }, parceiroQuery())
    if (atual !== pedido) return
    itens.value = pagina.itens
    temMais.value = Boolean(pagina.proximoCursor)
    agora.value = Date.now()
  } catch {
    /* O quadro é um atalho: sem a resposta, fica como estava (a lista de contas segue). */
  }
}

/** A que venceu enquanto a tela estava aberta já não é pendente. */
const pendentes = computed(() =>
  itens.value.filter((c) => statusNaHora(c, agora.value) === 'PENDENTE'),
)
const naTela = computed(() => pendentes.value.slice(0, NA_TELA))
const quantos = computed(() =>
  temMais.value ? `${pendentes.value.length}+` : String(pendentes.value.length),
)

let relogio: ReturnType<typeof setInterval> | undefined

function aoVoltarParaATela() {
  if (document.visibilityState === 'visible') void carregar()
}

onMounted(() => {
  void carregar()
  relogio = setInterval(() => {
    agora.value = Date.now()
    if (document.visibilityState === 'visible') void carregar()
  }, RELER_A_CADA_MS)
  document.addEventListener('visibilitychange', aoVoltarParaATela)
})

onUnmounted(() => {
  if (relogio) clearInterval(relogio)
  document.removeEventListener('visibilitychange', aoVoltarParaATela)
})

function deOnde(cobranca: CobrancaPix) {
  if (cobranca.comandaNumero) {
    return t('financeiro.listaPix.conta', { numero: cobranca.comandaNumero })
  }
  const [n, total] = (cobranca.parcela ?? '').split('/')
  return t('financeiro.listaPix.parcela', { n: n ?? '', total: total ?? '' })
}

function linkDa(cobranca: CobrancaPix) {
  return { query: { ...route.query, pix: cobranca.id } }
}

function aoMudar() {
  void carregar()
  emit('mudou')
}

defineExpose({ carregar })
</script>

<template>
  <section
    v-if="pendentes.length"
    class="ui-folha ui-cartao pxa"
    aria-labelledby="pxa-titulo"
    data-pix-aguardando
  >
    <header class="ui-cartao__cabeca pxa__cabeca">
      <span class="ui-ladrilho ui-ladrilho--atencao" aria-hidden="true">
        <i class="ph ph-pix-logo" />
      </span>
      <span class="ui-cartao__titulos">
        <h2 id="pxa-titulo" class="ui-cartao__titulo">
          {{ t('financeiro.listaPix.painel.titulo') }}
          <span class="ui-selo ui-selo--atencao pxa__quantos" data-quantos>{{ quantos }}</span>
        </h2>
        <p class="ui-cartao__descricao">{{ t('financeiro.listaPix.painel.texto') }}</p>
      </span>
      <Button
        :as="RouterLink"
        to="/clinica/caixa/pix"
        size="small"
        severity="secondary"
        outlined
        icon="ph ph-list"
        :label="t('financeiro.listaPix.painel.verTodos')"
        data-ver-todos-pix
      />
    </header>

    <ul class="ui-lista">
      <li v-for="cobranca in naTela" :key="cobranca.id" :data-pix-pendente="cobranca.id">
        <RouterLink class="ui-linha ui-linha--clicavel pxa__linha" :to="linkDa(cobranca)" replace>
          <span class="ui-linha__texto">
            <strong class="ui-linha__titulo">{{ deOnde(cobranca) }}</strong>
            <span class="ui-linha__meta">
              {{
                t('financeiro.listaPix.valeAte', { quando: rotulos.diaEHora(cobranca.expiraEm) })
              }}
              <template v-if="cobranca.comprovantes > 0">
                ·
                <i class="ph ph-paperclip" aria-hidden="true" />
                {{ t('financeiro.listaPix.comprovantes', cobranca.comprovantes) }}
              </template>
            </span>
          </span>
          <strong class="ui-num pxa__valor">{{ reais(cobranca.valorCentavos) }}</strong>
          <i class="ph ph-caret-right ui-linha__seta" aria-hidden="true" />
        </RouterLink>
      </li>
    </ul>
  </section>
  <!-- Fora do quadro: confirmado o último, o quadro some e a gaveta continua aberta. -->
  <DetalheDoPix @mudou="aoMudar" />
</template>

<style scoped>
.pxa {
  margin-bottom: 1rem;
}

.pxa__cabeca > .p-button {
  flex: none;
}

.pxa__quantos {
  margin-inline-start: 0.4rem;
  vertical-align: middle;
}

.pxa__linha {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.85rem;
}

.pxa__valor {
  font-size: 1.05rem;
}

.ui-linha__meta .ph {
  vertical-align: -0.1em;
}
</style>
