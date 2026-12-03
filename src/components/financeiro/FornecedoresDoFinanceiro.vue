<script setup lang="ts">
/**
 * Financeiro › Fornecedores (PJ-687N09, guia "contas a pagar, DRE e fluxo", "Fornecedores"): quem a
 * clínica paga, a base das contas a pagar.
 *
 * A lista vai por nome, 20 por vez pelo cursor ("Carregar mais"), com a busca por parte do nome ou
 * do CPF/CNPJ e a situação (ativos por padrão). Cada linha mostra o documento com a pontuação, o
 * contato e a categoria que a conta deste fornecedor já sugere. Ler é `financeiro.ler` (a recepção
 * nem vê a tela); cadastrar e mudar, `financeiro.gerir`.
 */
import Button from 'primevue/button'
import IconField from 'primevue/iconfield'
import InputIcon from 'primevue/inputicon'
import InputText from 'primevue/inputtext'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import FornecedorGaveta from '@/components/financeiro/FornecedorGaveta.vue'
import { documentoNaTela, telefoneDoFornecedorNaTela } from '@/components/financeiro/fornecedores'
import { lerErroDoFinanceiro } from '@/components/financeiro/regras-do-financeiro'
import UiPagina from '@/components/ui/UiPagina.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import {
  BUSCA_DO_FORNECEDOR_MAX,
  listarCategorias,
  listarFornecedores,
  obterFornecedor,
  SITUACOES_DO_FORNECEDOR,
  type Categoria,
  type Fornecedor,
  type SituacaoDoFornecedor,
} from '@/service/parceiro/financeiro-service'

const { t } = useI18n()
const { store, parceiroQuery } = useParceiroPortal()

const podeGerir = computed(() => store.temPermissao('financeiro.gerir'))

const busca = ref('')
const situacao = ref<SituacaoDoFornecedor>('ATIVOS')
const fornecedores = ref<Fornecedor[]>([])
const categorias = ref<Categoria[]>([])
const proximoCursor = ref<string | null>(null)
const carregando = ref(true)
const carregandoMais = ref(false)
const jaCarregou = ref(false)
const erro = ref('')

const opcoesDeSituacao = computed(() =>
  SITUACOES_DO_FORNECEDOR.map((valor) => ({
    valor,
    rotulo: t(`financeiro.fornecedores.situacao.${valor}`),
  })),
)

function filtro(cursor: string | null = null) {
  return { busca: busca.value, situacao: situacao.value, cursor }
}

/** Cada busca nova invalida a anterior: a resposta que chega atrasada não pisa na nova. */
let pedido = 0

async function buscar() {
  const atual = ++pedido
  carregando.value = true
  erro.value = ''
  try {
    const pagina = await listarFornecedores(filtro(), parceiroQuery())
    if (atual !== pedido) return
    fornecedores.value = pagina.itens
    proximoCursor.value = pagina.proximoCursor ?? null
    jaCarregou.value = true
  } catch (err) {
    if (atual !== pedido) return
    erro.value = lerErroDoFinanceiro(err, t('financeiro.fornecedores.erro')).mensagem
  } finally {
    if (atual === pedido) carregando.value = false
  }
}

async function carregarMais() {
  if (!proximoCursor.value) return
  const atual = pedido
  carregandoMais.value = true
  try {
    const pagina = await listarFornecedores(filtro(proximoCursor.value), parceiroQuery())
    if (atual !== pedido) return
    fornecedores.value = [...fornecedores.value, ...pagina.itens]
    proximoCursor.value = pagina.proximoCursor ?? null
  } catch (err) {
    if (err instanceof ApiError && err.codigo === 'CURSOR_INVALIDO') void buscar()
    else erro.value = lerErroDoFinanceiro(err, t('financeiro.fornecedores.erro')).mensagem
  } finally {
    carregandoMais.value = false
  }
}

/* A busca espera a pessoa parar de digitar. */
let espera: ReturnType<typeof setTimeout> | undefined
watch(busca, () => {
  if (espera) clearTimeout(espera)
  espera = setTimeout(() => void buscar(), 350)
})
watch(situacao, () => void buscar())
onUnmounted(() => {
  if (espera) clearTimeout(espera)
})

onMounted(() => {
  void buscar()
  void listarCategorias(parceiroQuery())
    .then((lista) => (categorias.value = lista))
    .catch(() => undefined)
})

const filtrando = computed(() => Boolean(busca.value.trim()) || situacao.value !== 'ATIVOS')

function nomeDaCategoria(id: string | null | undefined) {
  return id ? (categorias.value.find((c) => c.id === id)?.nome ?? '') : ''
}

function meta(fornecedor: Fornecedor) {
  return [
    documentoNaTela(fornecedor.documento),
    telefoneDoFornecedorNaTela(fornecedor.telefone),
    fornecedor.email ?? '',
    nomeDaCategoria(fornecedor.categoriaPadraoId),
  ]
    .filter(Boolean)
    .join(' · ')
}

/* ---------------------------------------------------------------------------------- gaveta */

const gavetaAberta = ref(false)
const emEdicao = ref<Fornecedor | null>(null)

function novo() {
  emEdicao.value = null
  gavetaAberta.value = true
}

function editar(fornecedor: Fornecedor) {
  emEdicao.value = fornecedor
  gavetaAberta.value = true
}

/** O salvo entra na lista na hora; depois relê (a ordem e a situação podem ter mudado). */
function aoSalvar(salvo: Fornecedor) {
  const existe = fornecedores.value.some((f) => f.id === salvo.id)
  fornecedores.value = existe
    ? fornecedores.value.map((f) => (f.id === salvo.id ? salvo : f))
    : [salvo, ...fornecedores.value]
  void buscar()
}

function aoApagar(id: string) {
  fornecedores.value = fornecedores.value.filter((f) => f.id !== id)
  void buscar()
}

/** O duplicado: abre o que já existe (pode não estar na página que a lista carregou). */
async function abrirExistente(id: string) {
  try {
    const existente =
      fornecedores.value.find((f) => f.id === id) ?? (await obterFornecedor(id, parceiroQuery()))
    editar(existente)
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.fornecedores.erro')).mensagem
  }
}
</script>

<template>
  <UiPagina
    class="tela-fornecedores"
    :resumo="t('financeiro.fornecedores.resumo')"
    :carregando="carregando && !jaCarregou"
    :erro="erro && !jaCarregou ? erro : ''"
    @tentar-de-novo="buscar"
  >
    <template v-if="podeGerir" #acoes>
      <Button
        type="button"
        icon="ph ph-plus"
        :label="t('financeiro.fornecedores.novo')"
        data-novo-fornecedor
        @click="novo"
      />
    </template>

    <!-- Os filtros ficam fora da caixa, em cima. -->
    <div class="fn__filtros" role="search">
      <IconField class="fn__busca">
        <InputIcon class="ph ph-magnifying-glass" />
        <InputText
          v-model="busca"
          type="search"
          :maxlength="BUSCA_DO_FORNECEDOR_MAX"
          :placeholder="t('financeiro.fornecedores.busca')"
          :aria-label="t('financeiro.fornecedores.busca')"
          data-busca
        />
      </IconField>
      <SelectButton
        v-model="situacao"
        :options="opcoesDeSituacao"
        option-label="rotulo"
        option-value="valor"
        :allow-empty="false"
        :aria-label="t('financeiro.fornecedores.situacao.rotulo')"
        data-filtro-situacao
      />
    </div>

    <section class="ui-folha fn" :aria-label="t('financeiro.fornecedores.lista')">
      <p v-if="erro && jaCarregou" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>

      <ul v-if="carregando && !fornecedores.length" class="ui-lista" aria-busy="true">
        <li v-for="n in 4" :key="n" class="ui-linha fn__esqueleto">
          <Skeleton shape="circle" size="2.25rem" />
          <span class="ui-linha__texto">
            <Skeleton width="14rem" height="0.95rem" />
            <Skeleton width="18rem" height="0.8rem" />
          </span>
        </li>
      </ul>

      <!-- O vazio que chama: cadastrar o primeiro. -->
      <UiVazioIlustrado
        v-else-if="!fornecedores.length && !filtrando"
        aninhado
        icone="ph ph-truck"
        :titulo="t('financeiro.fornecedores.vazio.titulo')"
        :texto="t('financeiro.fornecedores.vazio.texto')"
        data-vazio
      >
        <template v-if="podeGerir" #acao>
          <Button
            type="button"
            icon="ph ph-plus"
            :label="t('financeiro.fornecedores.novo')"
            @click="novo"
          />
        </template>
      </UiVazioIlustrado>
      <UiVazioIlustrado
        v-else-if="!fornecedores.length"
        aninhado
        icone="ph ph-magnifying-glass"
        :titulo="t('financeiro.fornecedores.vazio.filtro')"
        data-vazio
      />

      <ul v-else class="ui-lista" :class="{ 'fn__lista--velha': carregando }">
        <li
          v-for="fornecedor in fornecedores"
          :key="fornecedor.id"
          class="ui-linha fn__linha"
          :class="{ 'fn__linha--inativo': !fornecedor.ativo }"
          :data-fornecedor="fornecedor.nome"
        >
          <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true"
            ><i class="ph ph-truck"
          /></span>
          <span class="ui-linha__texto">
            <strong class="ui-linha__titulo fn__titulo">
              <span>{{ fornecedor.nome }}</span>
              <span v-if="!fornecedor.ativo" class="ui-selo ui-selo--contorno">{{
                t('financeiro.fornecedores.desativado')
              }}</span>
            </strong>
            <span v-if="meta(fornecedor)" class="ui-linha__meta ui-num" data-meta>{{
              meta(fornecedor)
            }}</span>
          </span>
          <Button
            v-if="podeGerir"
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-pencil-simple"
            :label="t('financeiro.maquininhas.editar')"
            :aria-label="t('financeiro.planoDeContas.editarNome', { nome: fornecedor.nome })"
            data-editar
            @click="editar(fornecedor)"
          />
        </li>
      </ul>

      <div v-if="proximoCursor && fornecedores.length" class="fn__mais">
        <Button
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-arrow-down"
          :label="t('financeiro.fornecedores.carregarMais')"
          :loading="carregandoMais"
          data-carregar-mais
          @click="carregarMais"
        />
      </div>
    </section>

    <FornecedorGaveta
      v-model:visible="gavetaAberta"
      :fornecedor="emEdicao"
      :categorias="categorias"
      @salvo="aoSalvar"
      @apagado="aoApagar"
      @abrir-existente="abrirExistente"
    />
  </UiPagina>
</template>

<style scoped>
.fn__filtros {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem 1rem;
  margin-bottom: 1rem;
}

.fn__busca {
  flex: 1 1 18rem;
  max-width: 28rem;
}

.fn__busca :deep(input) {
  width: 100%;
}

.fn__linha {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.25rem 1rem;
}

.fn__titulo {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.fn__linha--inativo .ui-linha__titulo {
  color: var(--tinta-3, var(--tinta-2));
}

.fn__lista--velha {
  opacity: 0.6;
}

.fn__mais {
  display: flex;
  justify-content: center;
  padding-top: 0.75rem;
}

.fn__esqueleto {
  display: flex;
  align-items: center;
  gap: 0.85rem;
}
</style>
