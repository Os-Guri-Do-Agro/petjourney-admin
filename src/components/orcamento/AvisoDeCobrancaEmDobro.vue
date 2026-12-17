<script setup lang="ts">
/**
 * A possível cobrança em dobro (PJ-6S5B1U; guia `orcamento-aprovado.md`, "A conta do aprovado"): a
 * conta do orçamento aprovado e outra conta viva do mesmo paciente com o mesmo item da tabela (a
 * consulta do dia e a consulta do orçamento). As duas contas mostram o aviso, com o link para a
 * outra. Nada é cobrado nem tirado sozinho: a recepção decide, e o aviso some na próxima leitura.
 *
 * Recebe as outras contas já lidas (`outras`, a gaveta da conta do atendimento) ou lê sozinho a
 * conta da origem (`origem` e `origemId`: o atendimento ou o orçamento; a tela da conta no caixa e
 * a do orçamento). As duas leituras pedem `caixa.operar`. O número de cada outra conta vem da
 * própria conta (a pendência só traz o id).
 */
import Button from 'primevue/button'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { useDinheiro } from '@/components/financeiro/regras-do-financeiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  obterContaDoAtendimento,
  obterContaDoOrcamento,
  type ContaDaOrigem,
} from '@/service/parceiro/financeiro-integracoes-service'
import { obterConta, type ContaDoCliente } from '@/service/parceiro/financeiro-service'

const props = withDefaults(
  defineProps<{
    /** As outras contas, quando quem usa já leu as pendências. */
    outras?: readonly string[] | null
    /** Sem `outras`: a origem da conta para ler (só o atendimento e o orçamento têm leitura). */
    origem?: string | null
    origemId?: string | null
    /** Muda quando a conta muda (item tirado): o aviso lê de novo. */
    releitura?: unknown
    /** Dentro de uma gaveta ou de outra caixa: uma faixa de aviso, sem a caixa própria. */
    compacto?: boolean
  }>(),
  { outras: null, origem: null, origemId: null, compacto: false },
)

const { t } = useI18n()
const { store, parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()

const operaCaixa = computed(() => store.temPermissao('caixa.operar'))

function duplicadas(situacao: ContaDaOrigem) {
  const ids = situacao.pendencias
    .filter((p) => p.codigo === 'POSSIVEL_DUPLICIDADE' && p.comandaId)
    .map((p) => p.comandaId!)
  return [...new Set(ids)]
}

function lerOrigem() {
  if (!props.origemId) return null
  if (props.origem === 'ATENDIMENTO')
    return obterContaDoAtendimento(props.origemId, parceiroQuery())
  if (props.origem === 'ORCAMENTO') return obterContaDoOrcamento(props.origemId, parceiroQuery())
  return null
}

const ids = ref<string[]>([])
const contas = ref<Record<string, ContaDoCliente | null>>({})
let pedido = 0

async function carregar() {
  const meu = ++pedido
  let lidas: string[] = []
  if (props.outras) {
    lidas = [...new Set(props.outras)]
  } else if (operaCaixa.value) {
    const leitura = lerOrigem()
    if (leitura) {
      try {
        lidas = duplicadas(await leitura)
      } catch {
        /* Sem a leitura, sem o aviso: a conta continua funcionando. */
        lidas = []
      }
    }
  }
  if (meu !== pedido) return
  ids.value = lidas
  const faltam = lidas.filter((id) => !(id in contas.value))
  const novas = await Promise.all(
    faltam.map((id) =>
      obterConta(id, parceiroQuery())
        .then((conta) => [id, conta] as const)
        .catch(() => [id, null] as const),
    ),
  )
  if (meu !== pedido) return
  contas.value = { ...contas.value, ...Object.fromEntries(novas) }
}

watch(
  () => [props.outras?.join(',') ?? null, props.origem, props.origemId, props.releitura] as const,
  () => void carregar(),
  { immediate: true },
)

const linhas = computed(() => ids.value.map((id) => ({ id, conta: contas.value[id] ?? null })))

const texto = computed(() => {
  const [primeira] = linhas.value
  if (linhas.value.length === 1 && primeira?.conta) {
    return t('orcamento.duplicidade.textoUma', { numero: primeira.conta.numero })
  }
  return t('orcamento.duplicidade.texto')
})

function meta(conta: ContaDoCliente) {
  return [
    t(`financeiro.contasDoCliente.origem.${conta.origem}`),
    t(`financeiro.contasDoCliente.status.${conta.status}`),
    reais(conta.totalCentavos),
  ].join(' · ')
}
</script>

<template>
  <!-- Na gaveta da conta e na caixa da conta do orçamento: uma faixa só, com um botão por conta. -->
  <section v-if="compacto && linhas.length" class="acd-faixa" role="status" data-cobranca-em-dobro>
    <i class="ph ph-copy" aria-hidden="true" />
    <span class="acd-faixa__texto">
      <strong>{{ t('orcamento.duplicidade.titulo') }}</strong>
      <span>{{ texto }}</span>
    </span>
    <span class="acd-faixa__contas">
      <Button
        v-for="linha in linhas"
        :key="linha.id"
        :as="RouterLink"
        :to="`/clinica/caixa/conta/${encodeURIComponent(linha.id)}`"
        size="small"
        severity="secondary"
        outlined
        icon="ph ph-arrow-square-out"
        :label="
          linha.conta
            ? t('orcamento.duplicidade.conta', { numero: linha.conta.numero })
            : t('orcamento.duplicidade.outraConta')
        "
        data-outra-conta
      />
    </span>
  </section>

  <section
    v-else-if="linhas.length"
    class="ui-folha ui-cartao acd"
    role="status"
    aria-labelledby="acd-titulo"
    data-cobranca-em-dobro
  >
    <header class="ui-cartao__cabeca ui-cartao__cabeca--atencao">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-copy" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="acd-titulo" class="ui-cartao__titulo">{{ t('orcamento.duplicidade.titulo') }}</h2>
        <p class="ui-cartao__descricao">{{ texto }}</p>
      </span>
    </header>
    <ul class="ui-lista">
      <li v-for="linha in linhas" :key="linha.id">
        <RouterLink
          :to="`/clinica/caixa/conta/${encodeURIComponent(linha.id)}`"
          class="ui-linha ui-linha--clicavel acd__link"
          data-outra-conta
        >
          <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
            <i class="ph ph-receipt" />
          </span>
          <span class="ui-linha__texto">
            <strong class="ui-linha__titulo">
              {{
                linha.conta
                  ? t('orcamento.duplicidade.conta', { numero: linha.conta.numero })
                  : t('orcamento.duplicidade.outraConta')
              }}
            </strong>
            <span v-if="linha.conta" class="ui-linha__meta">{{ meta(linha.conta) }}</span>
          </span>
          <i class="ph ph-arrow-right acd__seta" aria-hidden="true" />
        </RouterLink>
      </li>
    </ul>
  </section>
</template>

<style scoped>
/* A faixa de aviso da gaveta da conta (a mesma das pendências dela). */
.acd-faixa {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: start;
  gap: 0.5rem 0.65rem;
  padding: 0.75rem 0.85rem;
  border-radius: 0.85rem;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
  font-size: 0.9rem;
}

.acd-faixa > i {
  margin-top: 0.15rem;
}

.acd-faixa__contas {
  grid-column: 2;
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.acd-faixa__texto {
  display: grid;
  gap: 0.2rem;
}

.acd__link {
  color: inherit;
  text-decoration: none;
}

.acd__seta {
  margin-inline-start: auto;
  color: var(--tinta-2);
}

[dir='rtl'] .acd__seta {
  transform: scaleX(-1);
}
</style>
