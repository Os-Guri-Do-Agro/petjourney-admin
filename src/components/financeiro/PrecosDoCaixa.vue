<script setup lang="ts">
/**
 * Caixa › Preços (PJ-XDDWZM, guia "financeiro da clínica (núcleo)", seção Rotas e "Quem vê o quê").
 *
 * A tabela do que a clínica cobra: serviços, procedimentos, vacinas e produtos, com busca e filtro
 * por tipo. A lista vem em páginas de 100 (`temMais` vira "Carregar mais"). Quem gere preços
 * (`precos.gerir`) cria, edita e desativa na gaveta; a recepção só consulta. O custo só aparece
 * quando a API manda o campo (`precos.gerir` ou `financeiro.ler`): para o resto ele não vem, e a
 * tela não mostra coluna vazia. Os serviços do hotel moram numa caixa à parte, só para leitura:
 * o preço deles é editado na casa do hotel.
 */
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import IconField from 'primevue/iconfield'
import InputIcon from 'primevue/inputicon'
import InputText from 'primevue/inputtext'
import SelectButton from 'primevue/selectbutton'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import PrecoGaveta from '@/components/financeiro/PrecoGaveta.vue'
import { lerErroDoFinanceiro, useDinheiro } from '@/components/financeiro/regras-do-financeiro'
import UiPagina from '@/components/ui/UiPagina.vue'
import type { PassoDoGuia } from '@/components/ui/UiPassos.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  listarPrecos,
  TIPOS_DE_ITEM,
  type ItemDePreco,
  type ServicoDoHotelNaTabela,
  type TipoDeItem,
} from '@/service/parceiro/financeiro-service'

const { t, te } = useI18n()
const { store, parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()

const podeGerir = computed(() => store.temPermissao('precos.gerir'))

/* O SelectButton não marca a opção de valor `null`: "Todos" tem um valor próprio. */
const TODOS = 'TODOS'
type FiltroDeTipo = TipoDeItem | typeof TODOS

const termo = ref('')
const tipo = ref<FiltroDeTipo>(TODOS)
const inativos = ref(false)

const itens = ref<ItemDePreco[]>([])
const doHotel = ref<ServicoDoHotelNaTabela[]>([])
const pagina = ref(1)
const temMais = ref(false)
const carregando = ref(true)
const carregandoMais = ref(false)
const jaCarregou = ref(false)
const erro = ref('')

const ICONE_DO_TIPO: Record<TipoDeItem, string> = {
  SERVICO: 'ph ph-stethoscope',
  PROCEDIMENTO: 'ph ph-bandaids',
  VACINA: 'ph ph-syringe',
  PRODUTO: 'ph ph-package',
  DIARIA_HOTEL: 'ph ph-bed',
  OUTRO: 'ph ph-tag',
}

const opcoesDeTipo = computed(() => [
  { valor: TODOS, rotulo: t('financeiro.precos.filtro.todos') },
  ...TIPOS_DE_ITEM.map((valor) => ({ valor, rotulo: t(`financeiro.precos.tiposPlural.${valor}`) })),
])

const filtrando = computed(() => Boolean(termo.value.trim()) || tipo.value !== TODOS)

/** O custo só aparece quando a API mandou o campo (quem não pode ver nem recebe). */
const mostraCusto = computed(() => itens.value.some((item) => 'custoCentavos' in item))

/** Cada busca nova invalida a anterior: a resposta que chega atrasada não pisa na nova. */
let pedido = 0

function filtroAtual(numero: number) {
  return {
    q: termo.value,
    tipo: tipo.value === TODOS ? null : tipo.value,
    incluirInativos: inativos.value,
    pagina: numero,
  }
}

async function buscar() {
  const atual = ++pedido
  carregando.value = true
  erro.value = ''

  try {
    const resposta = await listarPrecos(filtroAtual(1), parceiroQuery())

    if (atual !== pedido) return

    itens.value = resposta.itens
    doHotel.value = resposta.doHotel
    temMais.value = resposta.temMais
    pagina.value = 1
    jaCarregou.value = true
  } catch (err) {
    if (atual !== pedido) return

    erro.value = lerErroDoFinanceiro(err, t('financeiro.precos.erro')).mensagem
  } finally {
    if (atual === pedido) carregando.value = false
  }
}

async function carregarMais() {
  if (!temMais.value) return

  const atual = pedido
  carregandoMais.value = true

  try {
    const resposta = await listarPrecos(filtroAtual(pagina.value + 1), parceiroQuery())

    if (atual !== pedido) return

    itens.value = [...itens.value, ...resposta.itens]
    temMais.value = resposta.temMais
    pagina.value += 1
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.precos.erro')).mensagem
  } finally {
    carregandoMais.value = false
  }
}

/* A busca espera a pessoa parar de digitar; o filtro busca na hora. */
let espera: ReturnType<typeof setTimeout> | undefined

watch(termo, () => {
  clearTimeout(espera)
  espera = setTimeout(() => void buscar(), 300)
})

watch([tipo, inativos], () => void buscar())

onMounted(() => void buscar())
onUnmounted(() => clearTimeout(espera))

function meta(item: ItemDePreco) {
  return [
    t(`financeiro.precos.tipos.${item.tipo}`),
    item.codigo ? t('financeiro.precos.codigoCurto', { codigo: item.codigo }) : '',
    item.unidade ? t('financeiro.precos.porUnidade', { unidade: item.unidade }) : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

function nomeDoServicoDoHotel(servico: ServicoDoHotelNaTabela) {
  const chave = `casaDoHotel.servicoKind.${servico.kind}`

  return te(chave) ? t(chave) : servico.kind
}

/* ----------------------------------------------------------------------------------- gaveta */

const gavetaAberta = ref(false)
const emEdicao = ref<ItemDePreco | null>(null)

function novoItem() {
  emEdicao.value = null
  gavetaAberta.value = true
}

function editar(item: ItemDePreco) {
  emEdicao.value = item
  gavetaAberta.value = true
}

/** O item salvo entra no lugar dele (ou some, se saiu do filtro de ativos), sem recarregar a lista. */
function aoSalvar(item: ItemDePreco) {
  const indice = itens.value.findIndex((atual) => atual.id === item.id)
  const ficaNaLista = item.ativo || inativos.value

  if (indice >= 0) {
    if (ficaNaLista) itens.value.splice(indice, 1, item)
    else itens.value.splice(indice, 1)

    return
  }

  void buscar()
}

/*
 * O vazio que ensina: sem nada na tabela, o caminho em três etapas, com "Novo item" na primeira
 * para quem gere preços. A busca e o filtro sem resultado ficam só com o recado.
 */
const passosDoGuia = computed<PassoDoGuia[]>(() => {
  const passo = (id: string, icone: string, acao?: PassoDoGuia['acao']): PassoDoGuia => ({
    id,
    icone,
    titulo: t(`financeiro.precos.guia.${id}.titulo`),
    texto: t(`financeiro.precos.guia.${id}.texto`),
    acao,
  })

  return [
    passo(
      'cadastrar',
      'ph ph-tag',
      podeGerir.value
        ? { rotulo: t('financeiro.precos.novo'), icone: 'ph ph-plus', aoClicar: novoItem }
        : undefined,
    ),
    passo('atendimento', 'ph ph-stethoscope'),
    passo('conta', 'ph ph-receipt'),
  ]
})
</script>

<template>
  <UiPagina
    class="tela-precos"
    :resumo="t('financeiro.precos.resumo')"
    :carregando="carregando && !jaCarregou"
    :erro="erro && !jaCarregou ? erro : ''"
    @tentar-de-novo="buscar"
  >
    <template v-if="podeGerir" #acoes>
      <Button
        type="button"
        icon="ph ph-plus"
        :label="t('financeiro.precos.novo')"
        @click="novoItem"
      />
    </template>

    <!-- A busca e o filtro ficam fora da caixa, em cima; a lista mora na caixa. -->
    <div class="pr__procura" role="search">
      <IconField class="pr__busca">
        <InputIcon class="ph ph-magnifying-glass" />
        <InputText
          v-model="termo"
          type="search"
          maxlength="120"
          :aria-label="t('financeiro.precos.buscar')"
          :placeholder="t('financeiro.precos.buscar')"
        />
      </IconField>
      <SelectButton
        v-model="tipo"
        :options="opcoesDeTipo"
        option-label="rotulo"
        option-value="valor"
        :allow-empty="false"
        :aria-label="t('financeiro.precos.filtro.rotulo')"
      />
      <label class="pr__inativos">
        <Checkbox v-model="inativos" binary input-id="pr-inativos" />
        <span>{{ t('financeiro.precos.mostrarInativos') }}</span>
      </label>
    </div>

    <section class="pr ui-folha" :aria-label="t('financeiro.precos.titulo')">
      <p v-if="erro && jaCarregou" class="pr__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          :label="t('cadastro.tentarDeNovo')"
          @click="buscar"
        />
      </p>

      <ul v-if="carregando && !itens.length" class="ui-lista" aria-busy="true">
        <li v-for="n in 5" :key="n" class="ui-linha pr__esqueleto">
          <Skeleton shape="circle" size="2.25rem" />
          <span class="ui-linha__texto">
            <Skeleton width="12rem" height="0.95rem" />
            <Skeleton width="8rem" height="0.8rem" />
          </span>
        </li>
      </ul>

      <UiVazioIlustrado
        v-else-if="!itens.length && (filtrando || inativos)"
        aninhado
        icone="ph ph-magnifying-glass"
        :titulo="t('financeiro.precos.vazio.busca')"
      />

      <UiVazioIlustrado
        v-else-if="!itens.length"
        aninhado
        icone="ph ph-tag"
        :titulo="t('financeiro.precos.vazio.titulo')"
        :texto="
          podeGerir ? t('financeiro.precos.vazio.texto') : t('financeiro.precos.vazio.semPermissao')
        "
        :guia-titulo="t('financeiro.precos.guia.titulo')"
        :passos="passosDoGuia"
      />

      <template v-else>
        <div class="pr__cabeca" aria-hidden="true">
          <span>{{ t('financeiro.precos.colunas.item') }}</span>
          <span v-if="mostraCusto" class="pr__num">{{ t('financeiro.precos.colunas.custo') }}</span>
          <span class="pr__num">{{ t('financeiro.precos.colunas.preco') }}</span>
          <span v-if="podeGerir" class="pr__acao" />
        </div>

        <ul class="ui-lista pr__lista" :class="{ 'pr__lista--velha': carregando }">
          <li
            v-for="item in itens"
            :key="item.id"
            class="ui-linha pr__linha"
            :class="{ 'pr__linha--inativa': !item.ativo, 'pr__linha--com-custo': mostraCusto }"
          >
            <span class="pr__icone" aria-hidden="true"
              ><i :class="ICONE_DO_TIPO[item.tipo]"
            /></span>

            <span class="ui-linha__texto">
              <strong class="ui-linha__titulo pr__nome">
                {{ item.nome }}
                <span v-if="!item.ativo" class="ui-selo ui-selo--contorno">
                  {{ t('financeiro.precos.inativo') }}
                </span>
                <span
                  v-if="item.precoLivre"
                  class="ui-selo"
                  :title="t('financeiro.precos.precoLivreDica')"
                >
                  {{ t('financeiro.precos.precoLivre') }}
                </span>
              </strong>
              <span class="ui-linha__meta">{{ meta(item) }}</span>
            </span>

            <span v-if="mostraCusto" class="pr__num pr__custo">
              <span class="pr__rotulo-movel">{{ t('financeiro.precos.colunas.custo') }}</span>
              {{ typeof item.custoCentavos === 'number' ? reais(item.custoCentavos) : '-' }}
            </span>

            <strong class="pr__num pr__preco ui-num">{{ reais(item.precoCentavos) }}</strong>

            <span v-if="podeGerir" class="pr__acao">
              <Button
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-pencil-simple"
                :label="t('financeiro.precos.editar')"
                :aria-label="t('financeiro.precos.editarItem', { nome: item.nome })"
                @click="editar(item)"
              />
            </span>
          </li>
        </ul>

        <div v-if="temMais" class="pr__mais">
          <Button
            type="button"
            severity="secondary"
            outlined
            icon="ph ph-arrow-down"
            :label="t('financeiro.precos.carregarMais')"
            :loading="carregandoMais"
            @click="carregarMais"
          />
        </div>
      </template>
    </section>

    <!-- Os serviços do hotel: o preço deles é editado na casa do hotel, aqui só se consulta. -->
    <section
      v-if="doHotel.length && tipo === TODOS && !termo.trim()"
      class="ui-folha ui-cartao pr-hotel"
      aria-labelledby="pr-hotel-titulo"
    >
      <header class="ui-cartao__cabeca">
        <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-bed" /></span>
        <span class="ui-cartao__titulos">
          <h2 id="pr-hotel-titulo" class="ui-cartao__titulo">
            {{ t('financeiro.precos.hotel.titulo') }}
          </h2>
          <p class="ui-cartao__descricao">{{ t('financeiro.precos.hotel.descricao') }}</p>
        </span>
      </header>

      <ul class="ui-lista">
        <li
          v-for="servico in doHotel"
          :key="servico.id"
          class="ui-linha pr__linha pr__linha--hotel"
          :class="{ 'pr__linha--inativa': !servico.ativo }"
        >
          <span class="pr__icone" aria-hidden="true"><i class="ph ph-lock-simple" /></span>
          <span class="ui-linha__texto">
            <strong class="ui-linha__titulo pr__nome">
              {{ nomeDoServicoDoHotel(servico) }}
              <span v-if="!servico.ativo" class="ui-selo ui-selo--contorno">
                {{ t('financeiro.precos.inativo') }}
              </span>
            </strong>
            <span class="ui-linha__meta">
              {{
                servico.porDiaria
                  ? t('financeiro.precos.hotel.porDiaria')
                  : t('financeiro.precos.hotel.porEstadia')
              }}
              · {{ t('financeiro.precos.hotel.soLeitura') }}
            </span>
          </span>
          <strong class="pr__num pr__preco ui-num">{{ reais(servico.precoCentavos) }}</strong>
        </li>
      </ul>
    </section>

    <PrecoGaveta v-model:visible="gavetaAberta" :item="emEdicao" @salvo="aoSalvar" />
  </UiPagina>
</template>

<style scoped>
.pr {
  display: grid;
  gap: 0.9rem;
}

.pr__procura {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem 1rem;
  margin-bottom: 1rem;
}

.pr__busca {
  flex: 1 1 16rem;
  max-width: 24rem;
}

.pr__busca :deep(input) {
  width: 100%;
}

.pr__inativos {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.9rem;
  color: var(--tinta-2, inherit);
  cursor: pointer;
}

.pr__erro {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  margin: 0;
  color: var(--risco-tinta);
}

.pr__cabeca,
.pr__linha {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) 8.5rem auto;
  align-items: center;
  gap: 0.25rem 1rem;
}

.pr__linha--com-custo,
.pr__cabeca:has(.pr__num + .pr__num) {
  grid-template-columns: auto minmax(0, 1fr) 7.5rem 8.5rem auto;
}

.pr__cabeca {
  padding-inline: 0.85rem;
  font-size: 0.78rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--tinta-3, var(--tinta-2));
}

.pr__cabeca > span:first-child {
  grid-column: 1 / 3;
}

.pr__linha--hotel {
  grid-template-columns: auto minmax(0, 1fr) 8.5rem;
}

.pr__icone {
  display: inline-grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 0.75rem;
  background: var(--superficie-2);
  color: var(--musgo);
  font-size: 1.1rem;
}

.pr__nome {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.pr__num {
  text-align: end;
  white-space: nowrap;
}

.pr__preco {
  font-size: 1rem;
}

.pr__custo {
  color: var(--tinta-2);
  font-size: 0.9rem;
}

.pr__rotulo-movel {
  display: none;
}

.pr__acao {
  display: flex;
  justify-content: flex-end;
  min-width: 6.5rem;
}

.pr__linha--inativa .ui-linha__titulo,
.pr__linha--inativa .pr__preco {
  color: var(--tinta-3, var(--tinta-2));
}

.pr__lista--velha {
  opacity: 0.6;
  transition: opacity 150ms ease-out;
}

.pr__esqueleto {
  display: flex;
  gap: 0.85rem;
  align-items: center;
}

.pr__mais {
  display: flex;
  justify-content: center;
}

.pr-hotel {
  margin-top: 1.25rem;
}

@media (max-width: 900px) {
  .pr__cabeca {
    display: none;
  }

  .pr__linha,
  .pr__linha--com-custo {
    grid-template-columns: auto minmax(0, 1fr) auto;
  }

  .pr__custo {
    grid-column: 2;
    text-align: start;
  }

  .pr__rotulo-movel {
    display: inline;
  }

  .pr__acao {
    grid-column: 1 / -1;
    justify-content: flex-start;
    min-width: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pr__lista--velha {
    transition: none;
  }
}
</style>
