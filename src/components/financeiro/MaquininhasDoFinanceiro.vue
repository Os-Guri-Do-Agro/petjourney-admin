<script setup lang="ts">
/**
 * Configuração do financeiro › Maquininhas (PJ-MZFI6G, guia "repasse, maquininhas, convênios e
 * conciliação", seção 2).
 *
 * Uma caixa por maquininha: nome, adquirente, onde o dinheiro cai e a antecipação, e a grade das
 * taxas (débito, crédito à vista e as faixas do parcelado; a bandeira só aparece quando é exceção).
 * Sem taxa para a combinação, o balcão não recebe em cartão (`MAQUININHA_SEM_TAXA`). Mudar ou
 * remover taxa vale para as vendas novas: a venda guarda a taxa da hora.
 *
 * A recepção não abre esta tela: ela vê a lista (nome, adquirente, ativa) no pagamento, sem taxas.
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import { useToast } from 'primevue/usetoast'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import ConfirmActionDialog from '@/components/common/ConfirmActionDialog.vue'
import MaquininhaGaveta from '@/components/financeiro/MaquininhaGaveta.vue'
import { lerErroDoFinanceiro } from '@/components/financeiro/regras-do-financeiro'
import TaxaGaveta from '@/components/financeiro/TaxaGaveta.vue'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  listarContasFinanceiras,
  listarMaquininhas,
  MODALIDADES,
  removerTaxa,
  type ContaFinanceira,
  type Maquininha,
  type TaxaDaMaquininha,
} from '@/service/parceiro/financeiro-service'

const props = defineProps<{ podeGerir: boolean }>()

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoFinanceiro()

const maquininhas = ref<Maquininha[]>([])
const contas = ref<ContaFinanceira[]>([])
const carregando = ref(true)
const erro = ref('')

async function carregar() {
  carregando.value = true
  erro.value = ''

  try {
    const [lista, contasDaClinica] = await Promise.all([
      listarMaquininhas({ incluirInativos: true }, parceiroQuery()),
      listarContasFinanceiras(parceiroQuery()).catch(() => [] as ContaFinanceira[]),
    ])
    maquininhas.value = lista
    contas.value = contasDaClinica
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.maquininhas.erro')).mensagem
  } finally {
    carregando.value = false
  }
}

onMounted(() => void carregar())

/** As ativas primeiro, por nome. */
const ordenadas = computed(() =>
  [...maquininhas.value].sort(
    (a, b) => Number(b.ativa) - Number(a.ativa) || a.nome.localeCompare(b.nome),
  ),
)

/** A grade: débito, crédito à vista e o parcelado pela faixa; "todas as bandeiras" antes da exceção. */
function grade(maquininha: Maquininha) {
  return [...(maquininha.taxas ?? [])].sort(
    (a, b) =>
      MODALIDADES.indexOf(a.modalidade) - MODALIDADES.indexOf(b.modalidade) ||
      a.parcelasDe - b.parcelasDe ||
      Number(Boolean(a.bandeira)) - Number(Boolean(b.bandeira)) ||
      (a.bandeira ?? '').localeCompare(b.bandeira ?? ''),
  )
}

function temExcecao(maquininha: Maquininha) {
  return (maquininha.taxas ?? []).some((taxa) => taxa.bandeira)
}

function ondeCai(maquininha: Maquininha) {
  const conta = contas.value.find((c) => c.id === maquininha.contaFinanceiraId)

  return conta
    ? t('financeiro.maquininhas.caiEm', { conta: conta.nome })
    : t('financeiro.maquininhas.caiNoPadrao')
}

function meta(maquininha: Maquininha) {
  return [
    rotulos.adquirente(maquininha.adquirente),
    'contaFinanceiraId' in maquininha ? ondeCai(maquininha) : '',
    maquininha.recebeParceladoDeUmaVez ? t('financeiro.maquininhas.antecipacao') : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

/* ---------------------------------------------------------------------------------- gavetas */

const gavetaDaMaquininha = ref(false)
const maquininhaEmEdicao = ref<Maquininha | null>(null)
const gavetaDaTaxa = ref(false)
const maquininhaDaTaxa = ref<Maquininha | null>(null)
const taxaEmEdicao = ref<TaxaDaMaquininha | null>(null)

function novaMaquininha() {
  maquininhaEmEdicao.value = null
  gavetaDaMaquininha.value = true
}

function editarMaquininha(maquininha: Maquininha) {
  maquininhaEmEdicao.value = maquininha
  gavetaDaMaquininha.value = true
}

function novaTaxa(maquininha: Maquininha) {
  maquininhaDaTaxa.value = maquininha
  taxaEmEdicao.value = null
  gavetaDaTaxa.value = true
}

function editarTaxa(maquininha: Maquininha, taxa: TaxaDaMaquininha) {
  maquininhaDaTaxa.value = maquininha
  taxaEmEdicao.value = taxa
  gavetaDaTaxa.value = true
}

function aoSalvarMaquininha(salva: Maquininha) {
  const indice = maquininhas.value.findIndex((m) => m.id === salva.id)
  if (indice >= 0) maquininhas.value.splice(indice, 1, salva)
  else maquininhas.value.push(salva)
}

function aoSalvarTaxa(maquininhaId: string, taxa: TaxaDaMaquininha) {
  const maquininha = maquininhas.value.find((m) => m.id === maquininhaId)
  if (!maquininha) return

  const taxas = [...(maquininha.taxas ?? [])]
  const indice = taxas.findIndex((x) => x.id === taxa.id)
  if (indice >= 0) taxas.splice(indice, 1, taxa)
  else taxas.push(taxa)
  maquininha.taxas = taxas
}

/* Remover pede confirmação: a taxa some da grade e as vendas novas deixam de usá-la. */
const aRemover = ref<{ maquininha: Maquininha; taxa: TaxaDaMaquininha } | null>(null)
const confirmacaoAberta = ref(false)

function confirmarRemocao(maquininha: Maquininha, taxa: TaxaDaMaquininha) {
  aRemover.value = { maquininha, taxa }
  confirmacaoAberta.value = true
}

async function removerConfirmada() {
  const alvo = aRemover.value
  confirmacaoAberta.value = false
  if (alvo) await remover(alvo.maquininha, alvo.taxa)
}

async function remover(maquininha: Maquininha, taxa: TaxaDaMaquininha) {
  try {
    await removerTaxa(maquininha.id, taxa.id, parceiroQuery())
    maquininha.taxas = (maquininha.taxas ?? []).filter((x) => x.id !== taxa.id)
    toast.add({
      severity: 'success',
      summary: t('financeiro.maquininhas.taxaRemovida'),
      life: 3000,
    })
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: lerErroDoFinanceiro(err, t('financeiro.maquininhas.erroAoRemover')).mensagem,
      life: 6000,
    })
  }
}

/* O vazio que ensina: cadastrar, pôr as taxas e receber em cartão no balcão. */
const passosDoGuia = computed<PassoDoGuia[]>(() => {
  const passo = (id: string, icone: string, acao?: PassoDoGuia['acao']): PassoDoGuia => ({
    id,
    icone,
    titulo: t(`financeiro.maquininhas.guia.${id}.titulo`),
    texto: t(`financeiro.maquininhas.guia.${id}.texto`),
    acao,
  })

  return [
    passo(
      'cadastrar',
      'ph ph-credit-card',
      props.podeGerir
        ? {
            rotulo: t('financeiro.maquininhas.nova'),
            icone: 'ph ph-plus',
            aoClicar: novaMaquininha,
          }
        : undefined,
    ),
    passo('taxas', 'ph ph-percent'),
    passo('balcao', 'ph ph-cash-register'),
  ]
})

defineExpose({ novaMaquininha })
</script>

<template>
  <div class="mq">
    <p v-if="erro && maquininhas.length" class="eg__erro" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erro }}</span>
    </p>

    <section v-if="carregando && !maquininhas.length" class="ui-folha ui-cartao" aria-busy="true">
      <Skeleton width="12rem" height="1.1rem" />
      <Skeleton width="20rem" height="0.9rem" />
      <Skeleton width="100%" height="6rem" />
    </section>

    <section v-else-if="erro && !maquininhas.length" class="ui-folha ui-cartao">
      <p class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          :label="t('cadastro.tentarDeNovo')"
          @click="carregar"
        />
      </p>
    </section>

    <section v-else-if="!maquininhas.length" class="ui-folha">
      <UiVazioIlustrado
        aninhado
        icone="ph ph-credit-card"
        :titulo="t('financeiro.maquininhas.vazio.titulo')"
        :texto="t('financeiro.maquininhas.vazio.texto')"
        :guia-titulo="t('financeiro.maquininhas.guia.titulo')"
        :passos="passosDoGuia"
      />
    </section>

    <section
      v-for="maquininha in ordenadas"
      :key="maquininha.id"
      class="ui-folha ui-cartao mq__cartao"
      :class="{ 'mq__cartao--inativa': !maquininha.ativa }"
      :aria-labelledby="`mq-${maquininha.id}`"
    >
      <header class="ui-cartao__cabeca">
        <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-credit-card" /></span>
        <span class="ui-cartao__titulos">
          <h2 :id="`mq-${maquininha.id}`" class="ui-cartao__titulo mq__titulo">
            {{ maquininha.nome }}
            <span v-if="!maquininha.ativa" class="ui-selo ui-selo--contorno">
              {{ t('financeiro.maquininhas.desativada') }}
            </span>
          </h2>
          <p class="ui-cartao__descricao">{{ meta(maquininha) }}</p>
        </span>
        <span v-if="podeGerir" class="mq__acoes">
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-pencil-simple"
            :label="t('financeiro.maquininhas.editar')"
            @click="editarMaquininha(maquininha)"
          />
          <Button
            type="button"
            size="small"
            icon="ph ph-plus"
            :label="t('financeiro.maquininhas.novaTaxa')"
            @click="novaTaxa(maquininha)"
          />
        </span>
      </header>

      <UiVazioIlustrado
        v-if="!(maquininha.taxas ?? []).length"
        aninhado
        icone="ph ph-percent"
        :titulo="t('financeiro.maquininhas.semTaxa.titulo')"
        :texto="t('financeiro.maquininhas.semTaxa.texto')"
      />

      <table v-else class="mq__grade">
        <thead>
          <tr>
            <th scope="col">{{ t('financeiro.maquininhas.colunas.modalidade') }}</th>
            <th v-if="temExcecao(maquininha)" scope="col">
              {{ t('financeiro.maquininhas.colunas.bandeira') }}
            </th>
            <th scope="col" class="mq__num">{{ t('financeiro.maquininhas.colunas.taxa') }}</th>
            <th scope="col" class="mq__num">{{ t('financeiro.maquininhas.colunas.prazo') }}</th>
            <th v-if="podeGerir" scope="col" class="mq__acao">
              <span class="sr-only">{{ t('financeiro.maquininhas.colunas.acoes') }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="taxa in grade(maquininha)" :key="taxa.id" :data-taxa="taxa.id">
            <th scope="row">{{ rotulos.faixa(taxa) }}</th>
            <td v-if="temExcecao(maquininha)">
              <span v-if="taxa.bandeira" class="ui-selo">{{
                rotulos.bandeira(taxa.bandeira)
              }}</span>
              <span v-else class="mq__todas">{{ t('financeiro.maquininhas.todasBandeiras') }}</span>
            </td>
            <td class="mq__num ui-num">{{ rotulos.percentual(taxa.taxaBp) }}</td>
            <td class="mq__num">{{ rotulos.prazo(taxa.prazoDias) }}</td>
            <td v-if="podeGerir" class="mq__acao">
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-pencil-simple"
                :aria-label="t('financeiro.maquininhas.editarTaxa', { taxa: rotulos.faixa(taxa) })"
                @click="editarTaxa(maquininha, taxa)"
              />
              <Button
                type="button"
                size="small"
                severity="danger"
                outlined
                icon="ph ph-trash"
                :aria-label="
                  t('financeiro.maquininhas.removerTaxa.rotulo', { taxa: rotulos.faixa(taxa) })
                "
                @click="confirmarRemocao(maquininha, taxa)"
              />
            </td>
          </tr>
        </tbody>
      </table>
    </section>

    <p v-if="maquininhas.length" class="mq__dica">
      <i class="ph ph-info" aria-hidden="true" />
      <span>{{ t('financeiro.maquininhas.dica') }}</span>
    </p>

    <ConfirmActionDialog
      v-model:visible="confirmacaoAberta"
      :title="t('financeiro.maquininhas.removerTaxa.titulo')"
      :message="
        aRemover
          ? t('financeiro.maquininhas.removerTaxa.texto', {
              taxa: rotulos.faixa(aRemover.taxa),
              maquininha: aRemover.maquininha.nome,
            })
          : ''
      "
      :confirm-label="t('financeiro.maquininhas.removerTaxa.confirmar')"
      :cancel-label="t('cadastro.cancelar')"
      @confirm="removerConfirmada"
    />

    <MaquininhaGaveta
      v-model:visible="gavetaDaMaquininha"
      :maquininha="maquininhaEmEdicao"
      :contas="contas"
      @salva="aoSalvarMaquininha"
    />
    <TaxaGaveta
      v-if="maquininhaDaTaxa"
      v-model:visible="gavetaDaTaxa"
      :maquininha="maquininhaDaTaxa"
      :taxa="taxaEmEdicao"
      @salva="(taxa) => maquininhaDaTaxa && aoSalvarTaxa(maquininhaDaTaxa.id, taxa)"
      @abrir-existente="(taxa) => maquininhaDaTaxa && editarTaxa(maquininhaDaTaxa, taxa)"
    />
  </div>
</template>

<style scoped>
.mq {
  display: grid;
  gap: 1.25rem;
}

.mq__titulo {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.mq__acoes {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-inline-start: auto;
}

.mq__cartao--inativa .ui-cartao__titulo {
  color: var(--tinta-3);
}

.mq__grade {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.925rem;
}

.mq__grade th,
.mq__grade td {
  padding: 0.6rem 0.75rem;
  text-align: start;
  border-bottom: 1px solid var(--linha, color-mix(in oklab, var(--tinta) 10%, transparent));
}

.mq__grade thead th {
  color: var(--tinta-3);
  font-size: 0.78rem;
  font-weight: 600;
}

.mq__grade tbody th {
  font-weight: 600;
  color: var(--tinta);
}

.mq__grade tbody tr:last-child th,
.mq__grade tbody tr:last-child td {
  border-bottom: 0;
}

.mq__num {
  text-align: end !important;
  white-space: nowrap;
}

.mq__acao {
  width: 1%;
  white-space: nowrap;
  text-align: end !important;
}

.mq__acao :deep(.p-button + .p-button) {
  margin-inline-start: 0.4rem;
}

.mq__todas {
  color: var(--tinta-3);
}

.mq__grade tr.mq__grade--destaque th,
.mq__grade tr.mq__grade--destaque td {
  background: var(--atencao-fundo);
}

.mq__dica {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  color: var(--tinta-2);
  font-size: 0.875rem;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
</style>
