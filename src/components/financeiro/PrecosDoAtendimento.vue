<script setup lang="ts">
/**
 * Caixa › Preços do atendimento (PJ-HLUNUW, guia "financeiro integrado ao atendimento, à vacina e
 * ao hotel", seção "Preços do atendimento e das vacinas").
 *
 * É o que faz a conta nascer com o preço certo: cada tipo de atendimento e cada vacina ligado a um
 * item da tabela de preços. Sem item (ou com item a R$ 0 de preço livre) a conta nasce a R$ 0 e a
 * recepção digita o valor: isso fica em destaque na linha. Escolher no seletor já liga; "Soltar"
 * tira o vínculo. O seletor só oferece o que serve (tipo de atendimento: serviço, procedimento ou
 * outro; vacina: vacina) e avisa o item que já cobra outro alvo, porque um item cobra um alvo só
 * (a API responde `PRECO_VINCULO_INVALIDO`). Abre com `precos.gerir` (financeiro, gestão e dono).
 */
import Button from 'primevue/button'
import Select from 'primevue/select'
import { useToast } from 'primevue/usetoast'
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import { lerErroDoFinanceiro, useDinheiro } from '@/components/financeiro/regras-do-financeiro'
import UiPagina from '@/components/ui/UiPagina.vue'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  ligarPrecoDaVacina,
  ligarPrecoDoTipo,
  listarItensParaLigar,
  obterPrecosDasIntegracoes,
  TIPOS_PARA_ATENDIMENTO,
  TIPOS_PARA_VACINA,
  type ItemVinculado,
  type KindDeAtendimento,
  type TipoComPreco,
  type VacinaComPreco,
} from '@/service/parceiro/financeiro-integracoes-service'
import type { ItemDePreco } from '@/service/parceiro/financeiro-service'

const { t } = useI18n()
const toast = useToast()
const router = useRouter()
const { parceiroQuery } = useParceiroPortal()
const { reais } = useDinheiro()

type Alvo = 'tipo' | 'vacina'
type Linha = TipoComPreco | VacinaComPreco

const tipos = ref<TipoComPreco[]>([])
const vacinas = ref<VacinaComPreco[]>([])
const itensDeAtendimento = ref<ItemDePreco[]>([])
const itensDeVacina = ref<ItemDePreco[]>([])
const carregando = ref(true)
const jaCarregou = ref(false)
const erro = ref('')

/** O que está escolhido em cada linha (o seletor é controlado: o erro volta ao que era). */
const escolhas = reactive<Record<string, string | null>>({})
const salvando = ref<string | null>(null)
const errosDaLinha = reactive<Record<string, { texto: string; recarregar: boolean }>>({})

const ICONE_DO_KIND: Record<KindDeAtendimento, string> = {
  CONSULTA: 'ph ph-stethoscope',
  RETORNO: 'ph ph-arrow-counter-clockwise',
  VACINA: 'ph ph-syringe',
  EXAME: 'ph ph-microscope',
  CIRURGIA: 'ph ph-first-aid',
  BANHO: 'ph ph-drop',
  EMERGENCIA: 'ph ph-siren',
}

async function carregar() {
  carregando.value = true
  erro.value = ''

  try {
    const [mapa, deAtendimento, deVacina] = await Promise.all([
      obterPrecosDasIntegracoes(parceiroQuery()),
      listarItensParaLigar(TIPOS_PARA_ATENDIMENTO, parceiroQuery()),
      listarItensParaLigar(TIPOS_PARA_VACINA, parceiroQuery()),
    ])

    tipos.value = mapa.tiposDeAtendimento
    vacinas.value = mapa.vacinas
    itensDeAtendimento.value = deAtendimento
    itensDeVacina.value = deVacina

    for (const linha of [...mapa.tiposDeAtendimento, ...mapa.vacinas]) {
      escolhas[linha.id] = linha.item?.id ?? null
      delete errosDaLinha[linha.id]
    }

    jaCarregou.value = true
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.precosDoAtendimento.erro')).mensagem
  } finally {
    carregando.value = false
  }
}

onMounted(() => void carregar())

/** Os ativos primeiro, na ordem da API; os desativados no fim. */
const tiposOrdenados = computed(() =>
  [...tipos.value].sort((a, b) => Number(b.ativo) - Number(a.ativo)),
)

const semPrecoNosTipos = computed(() => tipos.value.filter((tipo) => tipo.semPreco).length)
const semPrecoNasVacinas = computed(() => vacinas.value.filter((vacina) => vacina.semPreco).length)

/** Quem cada item já cobra (um item cobra um alvo só), para o aviso no seletor e no erro. */
const alvoDoItem = computed(() => {
  const mapa = new Map<string, string>()

  for (const linha of [...tipos.value, ...vacinas.value]) {
    if (linha.item) mapa.set(linha.item.id, linha.nome)
  }

  return mapa
})

type Opcao = {
  valor: string
  nome: string
  precoCentavos: number
  precoLivre: boolean
  jaCobra: string | null
}

function opcaoDe(item: ItemDePreco | ItemVinculado, linha: Linha): Opcao {
  const alvo = alvoDoItem.value.get(item.id)

  return {
    valor: item.id,
    nome: item.nome,
    precoCentavos: item.precoCentavos,
    precoLivre: item.precoLivre,
    jaCobra: alvo && alvo !== linha.nome ? alvo : null,
  }
}

/** As opções do seletor; o item ligado entra mesmo se saiu da lista (desativado, por exemplo). */
function opcoes(alvo: Alvo, linha: Linha): Opcao[] {
  const itens = alvo === 'tipo' ? itensDeAtendimento.value : itensDeVacina.value
  const lista = itens.map((item) => opcaoDe(item, linha))

  if (linha.item && !lista.some((opcao) => opcao.valor === linha.item!.id)) {
    lista.unshift(opcaoDe(linha.item, linha))
  }

  return lista
}

function substituir(alvo: Alvo, salva: Linha) {
  if (alvo === 'tipo') {
    tipos.value = tipos.value.map((tipo) => (tipo.id === salva.id ? (salva as TipoComPreco) : tipo))
  } else {
    vacinas.value = vacinas.value.map((vacina) =>
      vacina.id === salva.id ? (salva as VacinaComPreco) : vacina,
    )
  }
}

function nomeDoAlvo(detalhes: Readonly<Record<string, unknown>>) {
  const id =
    typeof detalhes.tipoDeAtendimentoId === 'string'
      ? detalhes.tipoDeAtendimentoId
      : typeof detalhes.vacinaId === 'string'
        ? detalhes.vacinaId
        : ''

  return [...tipos.value, ...vacinas.value].find((linha) => linha.id === id)?.nome ?? ''
}

function erroDoVinculo(err: unknown, alvo: Alvo) {
  const lido = lerErroDoFinanceiro(err, t('financeiro.precosDoAtendimento.erroAoLigar'))

  if (lido.codigo !== 'PRECO_VINCULO_INVALIDO') return { texto: lido.mensagem, recarregar: false }

  if (lido.reason === 'ITEM_JA_VINCULADO') {
    const nome = nomeDoAlvo(lido.detalhes)

    return {
      texto: nome
        ? t('financeiro.precosDoAtendimento.erros.itemJaLigado', { alvo: nome })
        : t('financeiro.precosDoAtendimento.erros.itemJaLigadoSemNome'),
      recarregar: false,
    }
  }

  if (lido.reason === 'TIPO_DO_ITEM') {
    return {
      texto:
        alvo === 'tipo'
          ? t('financeiro.precosDoAtendimento.erros.tipoDoItemAtendimento')
          : t('financeiro.precosDoAtendimento.erros.tipoDoItemVacina'),
      recarregar: false,
    }
  }

  if (lido.reason === 'ALVO_JA_VINCULADO') {
    return { texto: t('financeiro.precosDoAtendimento.erros.alvoJaLigado'), recarregar: true }
  }

  return { texto: lido.mensagem, recarregar: false }
}

/** Escolher no seletor liga na hora; `null` solta. O erro volta o seletor ao que era. */
async function ligar(alvo: Alvo, linha: Linha, itemId: string | null) {
  const antes = linha.item?.id ?? null

  escolhas[linha.id] = itemId
  delete errosDaLinha[linha.id]
  if (itemId === antes) return

  salvando.value = linha.id

  try {
    const salva =
      alvo === 'tipo'
        ? await ligarPrecoDoTipo(linha.id, itemId, parceiroQuery())
        : await ligarPrecoDaVacina(linha.id, itemId, parceiroQuery())

    substituir(alvo, salva)
    escolhas[linha.id] = salva.item?.id ?? null
    toast.add({
      severity: 'success',
      summary: salva.semPreco
        ? t('financeiro.precosDoAtendimento.ficouSemPreco', { nome: salva.nome })
        : t('financeiro.precosDoAtendimento.ligado', {
            nome: salva.nome,
            preco: reais(salva.item!.precoCentavos),
          }),
      life: 3000,
    })
  } catch (err) {
    escolhas[linha.id] = antes
    errosDaLinha[linha.id] = erroDoVinculo(err, alvo)
  } finally {
    salvando.value = null
  }
}

function precoDaLinha(linha: Linha) {
  if (!linha.item || linha.semPreco) return ''

  return t('financeiro.precosDoAtendimento.entraA', { preco: reais(linha.item.precoCentavos) })
}

function irParaATabela() {
  void router.push('/clinica/caixa/precos')
}

const vazioDeTudo = computed(() => jaCarregou.value && !tipos.value.length && !vacinas.value.length)

/** As duas caixas, com o que muda de uma para a outra. */
const caixas = computed(() => [
  {
    alvo: 'tipo' as const,
    id: 'pa-tipos',
    icone: 'ph ph-stethoscope',
    titulo: t('financeiro.precosDoAtendimento.tipos.titulo'),
    descricao: t('financeiro.precosDoAtendimento.tipos.descricao'),
    vazio: t('financeiro.precosDoAtendimento.tipos.vazio'),
    semItens: t('financeiro.precosDoAtendimento.tipos.semItens'),
    linhas: tiposOrdenados.value as Linha[],
    semPreco: semPrecoNosTipos.value,
    temItens: itensDeAtendimento.value.length > 0,
  },
  {
    alvo: 'vacina' as const,
    id: 'pa-vacinas',
    icone: 'ph ph-syringe',
    titulo: t('financeiro.precosDoAtendimento.vacinas.titulo'),
    descricao: t('financeiro.precosDoAtendimento.vacinas.descricao'),
    vazio: t('financeiro.precosDoAtendimento.vacinas.vazio'),
    semItens: t('financeiro.precosDoAtendimento.vacinas.semItens'),
    linhas: vacinas.value as Linha[],
    semPreco: semPrecoNasVacinas.value,
    temItens: itensDeVacina.value.length > 0,
  },
])

function iconeDaLinha(alvo: Alvo, linha: Linha) {
  return alvo === 'tipo' ? ICONE_DO_KIND[(linha as TipoComPreco).kind] : 'ph ph-syringe'
}

function inativa(linha: Linha) {
  return 'ativo' in linha && linha.ativo === false
}
</script>

<template>
  <UiPagina
    class="tela-precos-do-atendimento"
    :resumo="t('financeiro.precosDoAtendimento.resumo')"
    :carregando="carregando && !jaCarregou"
    :erro="erro && !jaCarregou ? erro : ''"
    @tentar-de-novo="carregar"
  >
    <template #acoes>
      <Button
        type="button"
        severity="secondary"
        icon="ph ph-tag"
        :label="t('financeiro.precosDoAtendimento.abrirTabela')"
        @click="irParaATabela"
      />
    </template>

    <section v-if="vazioDeTudo" class="ui-folha">
      <UiVazioIlustrado
        aninhado
        icone="ph ph-link-simple"
        :titulo="t('financeiro.precosDoAtendimento.vazio.titulo')"
        :texto="t('financeiro.precosDoAtendimento.vazio.texto')"
      />
    </section>

    <div v-else class="pa">
      <p v-if="erro && jaCarregou" class="pa__erro-geral" role="alert">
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

      <section
        v-for="caixa in caixas"
        :key="caixa.alvo"
        class="ui-folha ui-cartao"
        :aria-labelledby="`${caixa.id}-titulo`"
        :data-caixa="caixa.alvo"
      >
        <header class="ui-cartao__cabeca pa__cabeca">
          <span class="ui-ladrilho" aria-hidden="true"><i :class="caixa.icone" /></span>
          <span class="ui-cartao__titulos">
            <h2 :id="`${caixa.id}-titulo`" class="ui-cartao__titulo">{{ caixa.titulo }}</h2>
            <p class="ui-cartao__descricao">{{ caixa.descricao }}</p>
          </span>
          <span v-if="caixa.semPreco" class="ui-selo ui-selo--atencao pa__contagem">
            {{ t('financeiro.precosDoAtendimento.contagemSemPreco', { n: caixa.semPreco }) }}
          </span>
        </header>

        <p v-if="!caixa.linhas.length" class="pa__nota">
          <i class="ph ph-info" aria-hidden="true" />
          <span>{{ caixa.vazio }}</span>
        </p>

        <template v-else>
          <p v-if="!caixa.temItens" class="pa__nota">
            <i class="ph ph-info" aria-hidden="true" />
            <span>{{ caixa.semItens }}</span>
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-plus"
              :label="t('financeiro.precosDoAtendimento.cadastrarNaTabela')"
              @click="irParaATabela"
            />
          </p>

          <ul class="ui-lista">
            <li
              v-for="linha in caixa.linhas"
              :key="linha.id"
              class="ui-linha pa__linha"
              :class="{ 'pa__linha--inativa': inativa(linha) }"
              :data-linha="linha.nome"
            >
              <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true"
                ><i :class="iconeDaLinha(caixa.alvo, linha)"
              /></span>

              <span class="ui-linha__texto">
                <strong class="ui-linha__titulo pa__nome">
                  {{ linha.nome }}
                  <span v-if="inativa(linha)" class="ui-selo ui-selo--contorno">
                    {{ t('financeiro.precosDoAtendimento.desativado') }}
                  </span>
                </strong>
                <span v-if="linha.semPreco" class="pa__sem-preco">
                  <i class="ph ph-warning" aria-hidden="true" />
                  {{ t('financeiro.precosDoAtendimento.semPreco') }}
                </span>
                <span v-else class="ui-linha__meta pa__entra">{{ precoDaLinha(linha) }}</span>
              </span>

              <span class="pa__controles">
                <Select
                  :model-value="escolhas[linha.id] ?? null"
                  :options="opcoes(caixa.alvo, linha)"
                  option-label="nome"
                  option-value="valor"
                  :filter="opcoes(caixa.alvo, linha).length > 7"
                  :filter-placeholder="t('financeiro.precosDoAtendimento.buscarItem')"
                  :placeholder="t('financeiro.precosDoAtendimento.escolher')"
                  :empty-message="caixa.semItens"
                  :empty-filter-message="t('financeiro.precosDoAtendimento.nadaNaBusca')"
                  :loading="salvando === linha.id"
                  :disabled="salvando === linha.id"
                  :aria-label="t('financeiro.precosDoAtendimento.itemDe', { nome: linha.nome })"
                  class="pa__seletor"
                  @update:model-value="(id: string | null) => ligar(caixa.alvo, linha, id)"
                >
                  <template #option="{ option }">
                    <span class="pa__opcao">
                      <span class="pa__opcao-texto">
                        <span>{{ option.nome }}</span>
                        <small v-if="option.jaCobra" class="pa__opcao-aviso">
                          {{
                            t('financeiro.precosDoAtendimento.jaCobra', { alvo: option.jaCobra })
                          }}
                        </small>
                      </span>
                      <span class="ui-num pa__opcao-preco">{{
                        option.precoLivre && !option.precoCentavos
                          ? t('financeiro.precos.precoLivre')
                          : reais(option.precoCentavos)
                      }}</span>
                    </span>
                  </template>
                </Select>
                <Button
                  v-if="linha.item"
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-link-break"
                  :label="t('financeiro.precosDoAtendimento.soltar')"
                  :aria-label="t('financeiro.precosDoAtendimento.soltarDe', { nome: linha.nome })"
                  :disabled="salvando === linha.id"
                  @click="ligar(caixa.alvo, linha, null)"
                />
                <span v-else class="pa__sem-soltar" aria-hidden="true" />
              </span>

              <p v-if="errosDaLinha[linha.id]" class="pa__erro" role="alert">
                <i class="ph ph-warning-circle" aria-hidden="true" />
                <span>{{ errosDaLinha[linha.id]!.texto }}</span>
                <Button
                  v-if="errosDaLinha[linha.id]!.recarregar"
                  type="button"
                  size="small"
                  severity="secondary"
                  outlined
                  icon="ph ph-arrow-clockwise"
                  :label="t('financeiro.precosDoAtendimento.recarregar')"
                  @click="carregar"
                />
              </p>
            </li>
          </ul>
        </template>
      </section>
    </div>
  </UiPagina>
</template>

<style scoped>
.pa {
  display: grid;
  gap: 1.25rem;
}

.pa__cabeca {
  align-items: center;
}

.pa__contagem {
  margin-inline-start: auto;
  white-space: nowrap;
}

.pa__linha {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.35rem 1rem;
}

.pa__linha--inativa .ui-linha__titulo {
  color: var(--tinta-3, var(--tinta-2));
}

.pa__nome {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.pa__sem-preco {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--atencao-tinta);
  font-size: 0.875rem;
  font-weight: 600;
}

.pa__entra {
  font-variant-numeric: tabular-nums;
}

.pa__controles {
  display: grid;
  grid-template-columns: 20rem 6.5rem;
  align-items: center;
  gap: 0.5rem;
}

.pa__seletor {
  width: 100%;
  min-width: 0;
}

.pa__opcao {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  width: 100%;
}

.pa__opcao-texto {
  display: grid;
  gap: 0.1rem;
  min-width: 0;
}

.pa__opcao-aviso {
  color: var(--tinta-2);
  font-size: 0.78rem;
}

.pa__opcao-preco {
  white-space: nowrap;
}

.pa__erro {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  grid-column: 2 / -1;
  margin: 0;
  color: var(--risco-tinta);
  font-size: 0.9rem;
}

.pa__erro-geral {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  margin: 0;
  color: var(--risco-tinta);
}

.pa__nota {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  margin: 0 0 0.75rem;
  color: var(--tinta-2);
  font-size: 0.9rem;
}

@media (max-width: 900px) {
  .pa__linha {
    grid-template-columns: auto minmax(0, 1fr);
  }

  .pa__controles {
    grid-column: 2;
    grid-template-columns: minmax(0, 20rem) 6.5rem;
  }

  .pa__erro {
    grid-column: 2;
  }
}
</style>
