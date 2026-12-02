<script setup lang="ts">
/**
 * Lançar itens na conta (PJ-R0S6GP, `POST /financeiro/comandas/:id/itens`, de 1 a 50 por vez).
 *
 * A busca é na tabela de preços, só com os itens ativos (o desativado não aparece para lançar). Cada
 * item escolhido vai para "Para lançar", com a quantidade e o animal (quando a conta tem mais de
 * um; com um só, ele já vem marcado). Quem gere preços (`precos.gerir`) também lança item avulso,
 * com descrição, tipo e preço. O preço é o da tabela: muda depois, na conta, se o item for livre.
 */
import Button from 'primevue/button'
import IconField from 'primevue/iconfield'
import InputIcon from 'primevue/inputicon'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import {
  centavosDeReais,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  ITENS_POR_LANCAMENTO_MAX,
  lancarItens,
  listarPrecos,
  PRECO_MAX_CENTAVOS,
  TIPOS_DE_ITEM,
  type ContaDoCliente,
  type ItemDePreco,
  type ItemParaConta,
  type ResumoDaConta,
  type TipoDeItem,
} from '@/service/parceiro/financeiro-service'

const props = defineProps<{ conta: ContaDoCliente }>()
const emit = defineEmits<{ lancados: [resumo: ResumoDaConta]; mudou: [] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { store, parceiroQuery } = useParceiroPortal()
const { reais, intl } = useDinheiro()

const podeAvulso = computed(() => store.temPermissao('precos.gerir'))

type Linha = {
  chave: number
  item: ItemDePreco | null
  descricao: string
  tipo: TipoDeItem
  preco: number | null
  quantidade: number | null
  pacienteId: string | null
}

const termo = ref('')
const resultados = ref<ItemDePreco[]>([])
const buscando = ref(false)
const linhas = ref<Linha[]>([])
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
let chave = 0

const animais = computed(
  () => (props.conta.pacientes ?? []) as unknown as { id: string; nome: string }[],
)
const opcoesDeAnimal = computed(() => animais.value.map((a) => ({ valor: a.id, rotulo: a.nome })))
const animalPadrao = computed(() => (animais.value.length === 1 ? animais.value[0]!.id : null))

const opcoesDeTipo = computed(() =>
  TIPOS_DE_ITEM.map((valor) => ({ valor, rotulo: t(`financeiro.precos.tipos.${valor}`) })),
)

watch(aberta, (agora) => {
  if (!agora) return
  termo.value = ''
  linhas.value = []
  tentou.value = false
  erro.value = ''
  void buscar()
})

/** Cada busca nova invalida a anterior. */
let pedido = 0
let espera: ReturnType<typeof setTimeout> | undefined

async function buscar() {
  const atual = ++pedido
  buscando.value = true
  try {
    const pagina = await listarPrecos({ q: termo.value }, parceiroQuery())
    if (atual === pedido) resultados.value = pagina.itens.filter((i) => i.ativo)
  } catch {
    if (atual === pedido) resultados.value = []
  } finally {
    if (atual === pedido) buscando.value = false
  }
}

watch(termo, () => {
  clearTimeout(espera)
  espera = setTimeout(() => void buscar(), 300)
})

const cheio = computed(() => linhas.value.length >= ITENS_POR_LANCAMENTO_MAX)

function adicionar(item: ItemDePreco) {
  if (cheio.value) return
  const igual = linhas.value.find(
    (l) => l.item?.id === item.id && l.pacienteId === animalPadrao.value,
  )
  if (igual) {
    igual.quantidade = (igual.quantidade ?? 0) + 1
    return
  }
  linhas.value.push({
    chave: ++chave,
    item,
    descricao: item.nome,
    tipo: item.tipo,
    preco: item.precoCentavos / 100,
    quantidade: 1,
    pacienteId: animalPadrao.value,
  })
}

function adicionarAvulso() {
  if (cheio.value) return
  linhas.value.push({
    chave: ++chave,
    item: null,
    descricao: '',
    tipo: 'SERVICO',
    preco: null,
    quantidade: 1,
    pacienteId: animalPadrao.value,
  })
}

function remover(linha: Linha) {
  linhas.value = linhas.value.filter((l) => l.chave !== linha.chave)
}

function linhaInvalida(linha: Linha) {
  if (!linha.quantidade || linha.quantidade <= 0) return true
  if (!linha.item) return !linha.descricao.trim() || linha.preco === null
  return false
}

const totalPrevisto = computed(() =>
  linhas.value.reduce(
    (soma, l) => soma + Math.round((centavosDeReais(l.preco) ?? 0) * (l.quantidade ?? 0)),
    0,
  ),
)

function paraApi(linha: Linha): ItemParaConta {
  const base = {
    quantidade: linha.quantidade ?? 1,
    ...(linha.pacienteId ? { pacienteId: linha.pacienteId } : {}),
  }
  if (linha.item) return { ...base, itemCobravelId: linha.item.id }
  return {
    ...base,
    tipo: linha.tipo,
    descricao: linha.descricao.trim(),
    precoUnitarioCentavos: centavosDeReais(linha.preco) ?? 0,
  }
}

async function lancar() {
  tentou.value = true
  erro.value = ''
  if (!linhas.value.length || linhas.value.some(linhaInvalida)) return

  salvando.value = true
  try {
    const resumo = await lancarItens(props.conta.id, linhas.value.map(paraApi), parceiroQuery())
    toast.add({
      severity: 'success',
      summary: t('financeiro.lancar.lancados', { n: linhas.value.length }, linhas.value.length),
      life: 3000,
    })
    emit('lancados', resumo)
    aberta.value = false
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.lancar.erro'))
    erro.value = lido.mensagem
    if (lido.codigo === 'COMANDA_NAO_ABERTA' || lido.codigo === 'FINANCEIRO_ALTERADO') emit('mudou')
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.lancar.titulo')"
    icone="ph ph-list-plus"
    largura="36rem"
  >
    <form id="lancar-itens" class="eg" novalidate @submit.prevent="lancar">
      <!-- A tabela de preços -->
      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.lancar.daTabela') }}</h3>
        <IconField>
          <InputIcon class="ph ph-magnifying-glass" />
          <InputText
            v-model="termo"
            type="search"
            class="li__busca"
            :placeholder="t('financeiro.lancar.buscar')"
            :aria-label="t('financeiro.lancar.buscar')"
            autofocus
          />
        </IconField>

        <ul
          class="li__resultados"
          :aria-busy="buscando"
          :aria-label="t('financeiro.lancar.resultados')"
        >
          <li v-for="item in resultados" :key="item.id">
            <Button
              type="button"
              class="li__resultado"
              severity="secondary"
              text
              :disabled="cheio || salvando"
              :aria-label="t('financeiro.lancar.adicionar', { item: item.nome })"
              @click="adicionar(item)"
            >
              <span class="li__resultado-texto">
                <strong>{{ item.nome }}</strong>
                <small>{{ t(`financeiro.precos.tipos.${item.tipo}`) }}</small>
              </span>
              <span class="ui-num">{{ reais(item.precoCentavos) }}</span>
              <i class="ph ph-plus-circle li__mais" aria-hidden="true" />
            </Button>
          </li>
          <li v-if="!buscando && !resultados.length" class="li__nada">
            {{
              termo.trim() ? t('financeiro.lancar.nadaNaBusca') : t('financeiro.lancar.tabelaVazia')
            }}
          </li>
        </ul>

        <Button
          v-if="podeAvulso"
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-plus"
          :label="t('financeiro.lancar.avulso')"
          :disabled="cheio || salvando"
          class="li__avulso"
          @click="adicionarAvulso"
        />
      </section>

      <!-- O que vai entrar na conta -->
      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">
          {{ t('financeiro.lancar.paraLancar', { n: linhas.length }) }}
        </h3>

        <p v-if="!linhas.length" class="eg__dica">{{ t('financeiro.lancar.escolha') }}</p>

        <ul v-else class="li__linhas">
          <li v-for="linha in linhas" :key="linha.chave" class="li__linha">
            <div class="li__linha-topo">
              <strong v-if="linha.item">{{ linha.descricao }}</strong>
              <InputText
                v-else
                v-model="linha.descricao"
                :placeholder="t('financeiro.lancar.descricaoAvulso')"
                :aria-label="t('financeiro.lancar.descricaoAvulso')"
                :invalid="tentou && !linha.descricao.trim()"
                maxlength="120"
                class="li__descricao"
              />
              <Button
                type="button"
                size="small"
                severity="danger"
                outlined
                icon="ph ph-x"
                :aria-label="
                  t('financeiro.lancar.remover', {
                    item: linha.descricao || t('financeiro.lancar.avulso'),
                  })
                "
                @click="remover(linha)"
              />
            </div>

            <div class="li__campos">
              <Select
                v-if="!linha.item"
                v-model="linha.tipo"
                :options="opcoesDeTipo"
                option-label="rotulo"
                option-value="valor"
                :aria-label="t('financeiro.precos.gaveta.tipo')"
              />
              <InputNumber
                v-if="!linha.item"
                v-model="linha.preco"
                mode="currency"
                currency="BRL"
                :locale="intl()"
                :min="0"
                :max="PRECO_MAX_CENTAVOS / 100"
                :invalid="tentou && linha.preco === null"
                :input-props="{ 'aria-label': t('financeiro.precos.gaveta.preco') }"
              />
              <span v-else class="li__preco ui-num">
                {{
                  t('financeiro.contaDoCliente.cada', {
                    valor: reais(centavosDeReais(linha.preco)),
                  })
                }}
              </span>

              <InputNumber
                v-model="linha.quantidade"
                show-buttons
                button-layout="horizontal"
                :min="0.001"
                :step="1"
                :max-fraction-digits="3"
                :locale="intl()"
                increment-button-icon="ph ph-plus"
                decrement-button-icon="ph ph-minus"
                class="li__quantidade"
                :invalid="tentou && !linha.quantidade"
                :input-props="{ 'aria-label': t('financeiro.lancar.quantidade') }"
              />

              <Select
                v-if="animais.length > 1"
                v-model="linha.pacienteId"
                :options="opcoesDeAnimal"
                option-label="rotulo"
                option-value="valor"
                show-clear
                :placeholder="t('financeiro.lancar.animal')"
                :aria-label="t('financeiro.lancar.animal')"
              />
            </div>
          </li>
        </ul>

        <p v-if="cheio" class="eg__aviso">
          <i class="ph ph-info" aria-hidden="true" />
          <span>{{ t('financeiro.lancar.limite', { n: ITENS_POR_LANCAMENTO_MAX }) }}</span>
        </p>

        <p v-if="linhas.length" class="li__previsto">
          <span>{{ t('financeiro.lancar.previsto') }}</span>
          <strong class="ui-num">{{ reais(totalPrevisto) }}</strong>
        </p>
      </section>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
    </form>

    <template #pe>
      <Button
        type="button"
        :label="t('cadastro.cancelar')"
        severity="secondary"
        outlined
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="lancar-itens"
        icon="ph ph-check"
        :label="t('financeiro.lancar.confirmar', { n: linhas.length }, linhas.length)"
        :loading="salvando"
        :disabled="!linhas.length"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.li__busca {
  width: 100%;
}

.li__resultados {
  display: grid;
  gap: 0.3rem;
  max-height: 15rem;
  margin: 0;
  padding: 0.25rem;
  overflow-y: auto;
  border-radius: 0.85rem;
  background: var(--superficie-2);
  list-style: none;
}

.li__resultado.p-button {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.75rem;
  width: 100%;
  padding: 0.55rem 0.7rem;
  border: 0;
  border-radius: 0.65rem;
  background: transparent;
  color: var(--tinta);
  font: inherit;
  text-align: start;
  cursor: pointer;
  transition: background 150ms ease-out;
}

.li__resultado.p-button:hover:not(:disabled),
.li__resultado.p-button:focus-visible {
  background: var(--superficie-1, color-mix(in oklab, var(--tinta) 6%, transparent));
  outline: none;
}

.li__resultado.p-button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.li__resultado-texto {
  display: grid;
}

.li__resultado-texto small {
  color: var(--tinta-3);
}

.li__mais {
  color: var(--musgo);
  font-size: 1.25rem;
}

.li__nada {
  padding: 0.6rem 0.7rem;
  color: var(--tinta-3);
  font-size: 0.9rem;
}

.li__avulso {
  justify-self: start;
}

.li__linhas {
  display: grid;
  gap: 0.6rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.li__linha {
  display: grid;
  gap: 0.6rem;
  padding: 0.7rem 0.8rem;
  border: 1px solid color-mix(in oklab, var(--tinta) 12%, transparent);
  border-radius: 0.85rem;
}

.li__linha-topo {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.li__descricao {
  flex: 1;
}

.li__campos {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
}

.li__preco {
  color: var(--tinta-2);
}

.li__quantidade :deep(input) {
  width: 3.5rem;
  text-align: center;
}

.li__previsto {
  display: flex;
  justify-content: space-between;
  margin: 0;
  padding: 0.6rem 0.8rem;
  border-radius: 0.75rem;
  background: var(--superficie-2);
}

@media (prefers-reduced-motion: reduce) {
  .li__resultado.p-button {
    transition: none;
  }
}
</style>
