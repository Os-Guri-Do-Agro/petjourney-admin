<script setup lang="ts">
/**
 * Os orçamentos do paciente na ficha (PJ-4DSDCA; guia `orcamento-aprovado.md`, "Quem vê o quê"):
 * os 100 mais novos (`pacientes/:id/orcamentos`), com a situação, o total e o aprovado.
 *
 * Aparece para quem emite (`orcamento.emitir`: o veterinário, o gestor e o dono) e para quem opera o
 * caixa (`caixa.operar`: a recepção e o financeiro, que cobram o aprovado). Só quem emite cria, abre
 * e mexe; a recepção lê a lista sem criar nem enviar.
 *
 * "Novo orçamento" abre a gaveta; o orçamento nasce em rascunho e a tela dele abre em seguida, onde
 * se envia ao responsável.
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRouter } from 'vue-router'

import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  lerErroDoOrcamento,
  orcamentosDoPaciente,
  type OrcamentoDetalhe,
  type OrcamentoResumo,
} from '@/service/parceiro/orcamentos-service'

import OrcamentoGaveta from './OrcamentoGaveta.vue'
import { TOM_DO_STATUS, useRotulosDoOrcamento } from './useRotulosDoOrcamento'

const props = withDefaults(
  defineProps<{
    pacienteId: string
    pacienteNome?: string
    /** O paciente inativo (ou com óbito) não ganha orçamento novo. */
    ativo?: boolean
  }>(),
  { pacienteNome: '', ativo: true },
)

const { t } = useI18n()
const router = useRouter()
const { store, parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoOrcamento()

const leClinica = computed(() => Boolean(store.modulo('CLINICA')?.podeLer))
const emite = computed(() => leClinica.value && store.temPermissao('orcamento.emitir'))
/** A aba: quem emite ou quem opera o caixa. */
const podeVer = computed(
  () => emite.value || (leClinica.value && store.temPermissao('caixa.operar')),
)
const podeCriar = computed(
  () =>
    emite.value &&
    props.ativo &&
    Boolean(store.modulo('CLINICA')?.podeEscrever) &&
    !store.aguardaCrmv('orcamento.emitir'),
)

const orcamentos = ref<OrcamentoResumo[]>([])
const cortado = ref(false)
const carregando = ref(false)
const lido = ref(false)
const erro = ref('')
let pedido = 0

async function carregar() {
  if (!podeVer.value) return
  const meu = ++pedido
  carregando.value = true
  erro.value = ''
  try {
    const lista = await orcamentosDoPaciente(props.pacienteId, parceiroQuery())
    if (meu !== pedido) return
    orcamentos.value = lista.itens
    cortado.value = lista.cortado
    lido.value = true
  } catch (err) {
    if (meu !== pedido) return
    erro.value = lerErroDoOrcamento(err, t('orcamento.doPaciente.erro')).mensagem
  } finally {
    if (meu === pedido) carregando.value = false
  }
}

watch(
  () => [props.pacienteId, podeVer.value] as const,
  () => {
    orcamentos.value = []
    lido.value = false
    void carregar()
  },
  { immediate: true },
)

const criando = ref(false)

function aoCriar(criado: OrcamentoDetalhe) {
  void router.push(`/clinica/orcamentos/${criado.id}`)
}

/** "Nº 3 · R$ 1.200,00 · aprovado R$ 900,00 · enviado em 17 de dez." */
function meta(orcamento: OrcamentoResumo) {
  return [
    rotulos.numero(orcamento),
    rotulos.reais(orcamento.totalCentavos),
    orcamento.totalAprovadoCentavos !== null
      ? t('orcamento.doPaciente.aprovado', {
          valor: rotulos.reais(orcamento.totalAprovadoCentavos),
        })
      : '',
    orcamento.enviadoEm
      ? t('orcamento.doPaciente.enviadoEm', { data: rotulos.diaDe(orcamento.enviadoEm) })
      : t('orcamento.doPaciente.criadoEm', { data: rotulos.diaDe(orcamento.criadoEm) }),
  ]
    .filter(Boolean)
    .join(' · ')
}
</script>

<template>
  <section v-if="podeVer" class="ui-folha ui-cartao" aria-labelledby="op-titulo">
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-receipt" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="op-titulo" class="ui-cartao__titulo">{{ t('orcamento.doPaciente.titulo') }}</h2>
        <p class="ui-cartao__descricao">{{ t('orcamento.doPaciente.descricao') }}</p>
      </span>
      <span v-if="podeCriar && orcamentos.length" class="ui-cartao__acoes">
        <Button
          type="button"
          size="small"
          icon="ph ph-plus"
          :label="t('orcamento.doPaciente.novo')"
          @click="criando = true"
        />
      </span>
    </header>

    <p v-if="erro" class="op__erro" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erro }}</span>
      <Button
        type="button"
        size="small"
        severity="secondary"
        outlined
        :label="t('cadastro.tentarDeNovo')"
        @click="carregar()"
      />
    </p>

    <div v-else-if="carregando && !lido" class="op__esqueleto" aria-busy="true">
      <Skeleton v-for="n in 2" :key="n" height="2.6rem" />
    </div>

    <UiVazioIlustrado
      v-else-if="lido && !orcamentos.length"
      aninhado
      icone="ph ph-receipt"
      :titulo="t('orcamento.doPaciente.vazioTitulo')"
      :texto="t('orcamento.doPaciente.vazio')"
    >
      <template v-if="podeCriar" #acao>
        <Button
          type="button"
          icon="ph ph-plus"
          :label="t('orcamento.doPaciente.novo')"
          @click="criando = true"
        />
      </template>
    </UiVazioIlustrado>

    <ul v-else class="ui-lista">
      <li v-for="orcamento in orcamentos" :key="orcamento.id" class="ui-linha op__linha">
        <component
          :is="emite ? RouterLink : 'span'"
          v-bind="emite ? { to: `/clinica/orcamentos/${orcamento.id}` } : {}"
          class="op__link"
          :class="{ 'op__link--clicavel': emite }"
        >
          <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
            <i class="ph ph-receipt" />
          </span>
          <span class="ui-linha__texto">
            <strong class="ui-linha__titulo op__titulo">{{ rotulos.titulo(orcamento) }}</strong>
            <span class="ui-linha__meta">{{ meta(orcamento) }}</span>
          </span>
        </component>
        <span class="ui-linha__fim">
          <span class="ui-selo" :class="TOM_DO_STATUS[orcamento.status]">
            {{ rotulos.status(orcamento.status) }}
          </span>
        </span>
      </li>
    </ul>

    <footer v-if="cortado" class="ui-cartao__pe op__pe">
      <span>{{ t('orcamento.doPaciente.cortado') }}</span>
      <RouterLink
        v-if="emite"
        :to="{ path: '/clinica/orcamentos', query: { pacienteId } }"
        class="op__todos"
      >
        {{ t('orcamento.doPaciente.verTodos') }}
      </RouterLink>
    </footer>

    <OrcamentoGaveta
      v-if="podeCriar"
      v-model:visible="criando"
      :paciente-id="pacienteId"
      :paciente-nome="pacienteNome"
      @salvo="aoCriar"
    />
  </section>
</template>

<style scoped>
.op__esqueleto {
  display: grid;
  gap: 8px;
  padding: 0 24px 20px;
}

.op__erro {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 16px 24px;
  color: var(--risco-tinta);
  font-size: 13.5px;
}

/* O orçamento inteiro a um clique: o nome e a linha de baixo levam a ele; o selo, não. */
.op__link {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  gap: 14px;
  min-width: 0;
  color: inherit;
  text-decoration: none;
}

.op__link--clicavel:hover .op__titulo {
  text-decoration: underline;
}

.op__link--clicavel:focus-visible {
  border-radius: 10px;
  outline: 2px solid var(--pj-lugar, var(--musgo));
  outline-offset: 2px;
}

.op__pe {
  justify-content: space-between;
  color: var(--tinta-2);
  font-size: 13px;
}

.op__todos {
  color: var(--tinta);
  font-weight: 600;
}
</style>
