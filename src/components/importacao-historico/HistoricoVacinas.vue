<script setup lang="ts">
/**
 * Passo 3 da importação do histórico: o de-para das vacinas (guia, "Vacinas sem correspondência").
 *
 * Os nomes da planilha que o catálogo não reconheceu vêm primeiro, com as sugestões; para cada um,
 * a vacina do catálogo (global ou da clínica) ou "deixar de fora". Os reconhecidos sozinhos dá para
 * trocar. As escolhas ficam na tela até "Salvar as escolhas" (até 200 por chamada: o de-para tem
 * teto de respostas por hora), e o servidor refaz o plano a cada envio.
 */
import Button from 'primevue/button'
import Select from 'primevue/select'
import Skeleton from 'primevue/skeleton'
import { useToast } from 'primevue/usetoast'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'

import '@/components/parceiro/estabelecimento/gaveta.css'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import { ApiError } from '@/service/api'
import {
  BUSCA_LIMITE_MAX,
  buscarVacinas,
  lerPacote,
  type Vacina,
  type VacinaDaBusca,
} from '@/service/parceiro/catalogos-service'
import {
  RESPOSTAS_POR_CHAMADA,
  listarVacinasDoHistorico,
  type RespostaDeVacina,
  type SituacaoDaVacinaDaPlanilha,
  type VacinaDaPlanilha,
} from '@/service/parceiro/importacao-historico-service'
import { useImportacaoDoHistoricoStore } from '@/stores/importacao-do-historico'
import { useParceiroStore } from '@/stores/parceiro'

const { t } = useI18n()
const toast = useToast()
const store = useImportacaoDoHistoricoStore()
const parceiro = useParceiroStore()
const rotulos = useRotulosDoCadastro()

function query() {
  return parceiro.parceiroId ? { parceiroId: parceiro.parceiroId } : undefined
}

/* ------------------------------------------------------------------------------ leitura */

const itens = ref<VacinaDaPlanilha[]>([])
const proximoCursor = ref<string | null>(null)
const pendentes = ref(0)
const total = ref(0)
const catalogo = shallowRef<Vacina[]>([])
const lendo = ref(false)
const lendoMais = ref(false)
const erroDeLeitura = ref('')

async function lerPagina(cursor: string | null) {
  const id = store.importacao?.id
  if (!id) return null
  return listarVacinasDoHistorico(id, { cursor }, query())
}

async function ler() {
  lendo.value = true
  erroDeLeitura.value = ''
  try {
    const [pagina, pacote] = await Promise.all([
      lerPagina(null),
      catalogo.value.length ? Promise.resolve(null) : lerPacote(query()),
    ])
    if (pacote) catalogo.value = pacote.vacinas
    if (pagina) {
      itens.value = pagina.itens
      proximoCursor.value = pagina.proximoCursor ?? null
      pendentes.value = pagina.pendentes
      total.value = pagina.total
    }
  } catch (err) {
    erroDeLeitura.value = lerErroDoCadastro(err, t('importacaoHistorico.vacinas.erro')).mensagem
  } finally {
    lendo.value = false
  }
}

async function mostrarMais() {
  if (!proximoCursor.value) return
  lendoMais.value = true
  try {
    const pagina = await lerPagina(proximoCursor.value)
    if (pagina) {
      const vistos = new Set(itens.value.map((item) => item.nome))
      itens.value = [...itens.value, ...pagina.itens.filter((item) => !vistos.has(item.nome))]
      proximoCursor.value = pagina.proximoCursor ?? null
      pendentes.value = pagina.pendentes
      total.value = pagina.total
    }
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: lerErroDoCadastro(err, t('importacaoHistorico.vacinas.erro')).mensagem,
      life: 6000,
    })
  } finally {
    lendoMais.value = false
  }
}

onMounted(() => {
  void ler()
  void lerNomesPopulares()
})

/* ------------------------------------------------------------- a busca pelo nome popular */

/*
 * "raiv" não achava a Antirrábica (teste do Luís, 21/12/2026): a lista filtrava só pelo nome do
 * catálogo. A busca de vacinas da API acha pelo nome popular em qualquer idioma ("raiva",
 * "rabies"), pela marca e com erro de digitação; o que ela devolve entra no texto em que a lista
 * procura (`termos`), sem acento como o nome. Ao abrir o passo, as mais comuns já chegam com os
 * nomes populares (a busca sem termo, até 50); cada termo digitado pergunta de novo, pelo que ficou
 * de fora e pelo erro de digitação. Sem a busca (fora do ar, 429), a lista continua pelo nome.
 */
const termosDaVacina = shallowRef(new Map<string, ReadonlySet<string>>())
const procurando = ref(false)
/** Menos que isto acha meio catálogo: a lista local já basta. */
const TERMO_MINIMO = 3
const ESPERA_DA_BUSCA_MS = 300
let esperaDaBusca: ReturnType<typeof setTimeout> | undefined
let ultimaBusca = 0

function guardarAchadas(achadas: readonly VacinaDaBusca[], termo?: string) {
  if (!achadas.length) return
  const novos = new Map(termosDaVacina.value)
  for (const vacina of achadas) {
    const termos = new Set(novos.get(vacina.id))
    for (const nome of [...vacina.sinonimos, ...vacina.nomesComerciais]) {
      termos.add(nome)
    }
    // O termo que o servidor casou por aproximação ("raiba") também passa a achar a vacina.
    if (termo) termos.add(termo)
    novos.set(vacina.id, termos)
  }
  termosDaVacina.value = novos
}

function termosDe(id: string) {
  return [...(termosDaVacina.value.get(id) ?? [])].join(' | ')
}

async function lerNomesPopulares() {
  try {
    guardarAchadas(await buscarVacinas({ limite: BUSCA_LIMITE_MAX }, query()))
  } catch {
    // Sem os nomes populares, a lista procura só pelo nome.
  }
}

/** `esta` é a letra que pediu a busca: só a resposta da última apaga o "Procurando". */
async function procurarNoCatalogo(termo: string, esta: number) {
  try {
    guardarAchadas(await buscarVacinas({ q: termo, limite: BUSCA_LIMITE_MAX }, query()), termo)
  } catch {
    // A lista continua filtrando pelo nome.
  } finally {
    if (esta === ultimaBusca) procurando.value = false
  }
}

function aoFiltrar(evento: { value: string }) {
  clearTimeout(esperaDaBusca)
  const esta = ++ultimaBusca
  const termo = evento.value.trim()
  procurando.value = termo.length >= TERMO_MINIMO
  if (!procurando.value) return
  esperaDaBusca = setTimeout(() => void procurarNoCatalogo(termo, esta), ESPERA_DA_BUSCA_MS)
}

onBeforeUnmount(() => clearTimeout(esperaDaBusca))

/* ----------------------------------------------------------------------------- escolhas */

/** O valor do Select para "deixar de fora" (o \`null\` do Select é "nada escolhido"). */
const FORA = '__fora__'

/** Escolhido na tela e ainda não salvo, por nome. */
const escolhas = ref(new Map<string, string | null>())

function valorDe(item: VacinaDaPlanilha) {
  if (escolhas.value.has(item.nome)) return escolhas.value.get(item.nome) ?? FORA
  if (item.situacao === 'FORA') return FORA
  return item.vacinaId ?? null
}

function escolher(item: VacinaDaPlanilha, valor: string | null) {
  if (valor === null) return
  const vacinaId = valor === FORA ? null : valor
  const salvo =
    item.situacao === 'PENDENTE' ? undefined : item.situacao === 'FORA' ? null : item.vacinaId
  const novas = new Map(escolhas.value)
  if (vacinaId === salvo) novas.delete(item.nome)
  else novas.set(item.nome, vacinaId)
  escolhas.value = novas
}

function rotuloDaVacina(vacina: Pick<Vacina, 'nome' | 'fabricante'>) {
  return vacina.fabricante ? `${vacina.nome} · ${vacina.fabricante}` : vacina.nome
}

const opcoesDoCatalogo = computed(() =>
  [...catalogo.value]
    .sort((a, b) => a.nome.localeCompare(b.nome, rotulos.intl()))
    .map((vacina) => ({
      valor: vacina.id,
      rotulo: rotuloDaVacina(vacina),
      termos: termosDe(vacina.id),
    })),
)

function gruposDe(item: VacinaDaPlanilha) {
  const sugeridas = new Set(item.sugestoes.map((sugestao) => sugestao.vacinaId))
  const grupos = []
  if (item.sugestoes.length) {
    grupos.push({
      rotulo: t('importacaoHistorico.vacinas.grupo.sugestoes'),
      itens: item.sugestoes.map((sugestao) => {
        const doCatalogo = catalogo.value.find((vacina) => vacina.id === sugestao.vacinaId)
        return {
          valor: sugestao.vacinaId,
          rotulo: doCatalogo ? rotuloDaVacina(doCatalogo) : sugestao.nome,
          termos: termosDe(sugestao.vacinaId),
        }
      }),
    })
  }
  grupos.push({
    rotulo: t('importacaoHistorico.vacinas.grupo.catalogo'),
    itens: opcoesDoCatalogo.value.filter((opcao) => !sugeridas.has(opcao.valor)),
  })
  grupos.push({
    rotulo: t('importacaoHistorico.vacinas.grupo.fora'),
    itens: [{ valor: FORA, rotulo: t('importacaoHistorico.vacinas.deixarDeFora'), termos: '' }],
  })
  return grupos
}

const TOM_DA_SITUACAO: Record<SituacaoDaVacinaDaPlanilha, string> = {
  PENDENTE: 'ui-selo--atencao',
  RECONHECIDA: 'ui-selo--ok',
  MAPEADA: 'ui-selo--ok',
  FORA: '',
}

const aSalvar = computed(() => escolhas.value.size)

/* ------------------------------------------------------------------------------ salvar */

const salvando = ref(false)
const erro = ref('')

function lerErroDaEscolha(err: unknown) {
  if (err instanceof ApiError && err.codigo === 'HISTORICO_VACINA_INVALIDA') {
    const nome = err.detalhes.nome
    return typeof nome === 'string' && nome
      ? t('importacaoHistorico.vacinas.invalida', { nome, motivo: err.message })
      : err.message
  }
  return lerErroDoCadastro(err, t('cadastro.erros.salvar')).mensagem
}

async function salvar() {
  const respostas: RespostaDeVacina[] = [...escolhas.value].map(([nome, vacinaId]) => ({
    nome,
    vacinaId,
  }))
  if (!respostas.length) return

  salvando.value = true
  erro.value = ''
  try {
    let duvidas = pendentes.value
    for (let inicio = 0; inicio < respostas.length; inicio += RESPOSTAS_POR_CHAMADA) {
      const lote = respostas.slice(inicio, inicio + RESPOSTAS_POR_CHAMADA)
      const resposta = await store.responderVacinas(lote)
      if (resposta) duvidas = resposta.duvidasAbertas
      aplicar(lote)
    }
    pendentes.value = duvidas
    toast.add({
      severity: 'success',
      summary: t('importacaoHistorico.vacinas.salvas'),
      life: 3000,
    })
  } catch (err) {
    erro.value = lerErroDaEscolha(err)
  } finally {
    salvando.value = false
  }
}

/** O que foi salvo passa a valer na lista: escolhida ou de fora, sem esperar a releitura. */
function aplicar(lote: readonly RespostaDeVacina[]) {
  const porNome = new Map(lote.map((resposta) => [resposta.nome, resposta.vacinaId]))
  itens.value = itens.value.map((item) =>
    porNome.has(item.nome)
      ? {
          ...item,
          vacinaId: porNome.get(item.nome) ?? null,
          situacao: porNome.get(item.nome) ? 'MAPEADA' : 'FORA',
          sugestoes: [],
        }
      : item,
  )
  const novas = new Map(escolhas.value)
  for (const nome of porNome.keys()) novas.delete(nome)
  escolhas.value = novas
}

function verPrevia() {
  store.irPara('previa')
}
</script>

<template>
  <section class="ui-folha ui-cartao hvac" aria-labelledby="hvac-titulo">
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-syringe" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="hvac-titulo" class="ui-cartao__titulo">
          {{ t('importacaoHistorico.vacinas.titulo') }}
        </h2>
        <p class="ui-cartao__descricao">{{ t('importacaoHistorico.vacinas.texto') }}</p>
      </span>
    </header>

    <div v-if="lendo && !itens.length" class="hvac__lendo" role="status">
      <span class="sr-only">{{ t('importacaoHistorico.vacinas.lendo') }}</span>
      <Skeleton v-for="n in 3" :key="n" height="2.6rem" />
    </div>

    <div v-else-if="erroDeLeitura && !itens.length" class="hvac__falha">
      <p class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erroDeLeitura }}</span>
      </p>
      <Button
        type="button"
        size="small"
        severity="secondary"
        outlined
        icon="ph ph-arrow-clockwise"
        :label="t('cadastro.tentarDeNovo')"
        @click="ler"
      />
    </div>

    <p v-else-if="!total" class="eg__dica">{{ t('importacaoHistorico.vacinas.semVacinas') }}</p>

    <template v-else>
      <p class="hvac__contagem ui-num" role="status">
        <template v-if="pendentes">
          {{
            t('importacaoHistorico.vacinas.resumo', {
              pendentes: rotulos.numero(pendentes),
              total: rotulos.numero(total),
            })
          }}
        </template>
        <template v-else>{{ t('importacaoHistorico.vacinas.todas') }}</template>
      </p>

      <ul class="hvac__lista">
        <li
          v-for="item in itens"
          :key="item.nome"
          class="hvac__nome"
          :data-situacao="item.situacao"
          :data-nome="item.nome"
        >
          <span class="hvac__texto">
            <strong
              ><bdi>{{ item.nome }}</bdi></strong
            >
            <span class="hvac__meta">
              <span class="ui-num">{{
                t('clinico.migracao.comum.linhasN', { n: rotulos.numero(item.linhas) }, item.linhas)
              }}</span>
              <span v-if="escolhas.has(item.nome)" class="ui-selo ui-selo--lugar">
                {{ t('importacaoHistorico.vacinas.aSalvar') }}
              </span>
              <span v-else class="ui-selo" :class="TOM_DA_SITUACAO[item.situacao]">
                {{ t(`importacaoHistorico.vacinas.situacao.${item.situacao}`) }}
              </span>
            </span>
          </span>
          <Select
            :model-value="valorDe(item)"
            :options="gruposDe(item)"
            option-group-label="rotulo"
            option-group-children="itens"
            option-label="rotulo"
            option-value="valor"
            class="hvac__campo"
            filter
            :filter-fields="['rotulo', 'termos']"
            :filter-placeholder="t('importacaoHistorico.vacinas.procurar')"
            :placeholder="t('importacaoHistorico.vacinas.escolher')"
            :disabled="salvando"
            :aria-label="t('importacaoHistorico.vacinas.campo', { nome: item.nome })"
            @update:model-value="(valor: string | null) => escolher(item, valor)"
            @filter="aoFiltrar"
          >
            <!-- Enquanto a API procura pelo nome popular, "Nenhum resultado" ainda não é verdade. -->
            <template #emptyfilter>
              {{
                procurando
                  ? t('importacaoHistorico.vacinas.procurando')
                  : t('primevue.emptyFilterMessage')
              }}
            </template>
          </Select>
        </li>
      </ul>

      <Button
        v-if="proximoCursor"
        type="button"
        size="small"
        severity="secondary"
        outlined
        class="hvac__mais"
        :label="t('importacaoHistorico.vacinas.mais')"
        :loading="lendoMais"
        @click="mostrarMais"
      />
    </template>

    <p v-if="erro" class="eg__erro" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erro }}</span>
    </p>

    <footer class="ui-cartao__pe hvac__pe">
      <Button
        v-if="store.recebidas.length"
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-arrow-left"
        :label="t('importacaoHistorico.previa.voltarAoResultado')"
        :disabled="salvando"
        @click="store.irPara('colunas')"
      />
      <span class="hvac__espaco" />
      <Button
        v-if="aSalvar"
        type="button"
        icon="ph ph-floppy-disk"
        :label="t('importacaoHistorico.vacinas.salvar', { n: rotulos.numero(aSalvar) }, aSalvar)"
        :loading="salvando"
        @click="salvar"
      />
      <Button
        v-else
        type="button"
        icon="ph ph-arrow-right"
        icon-pos="right"
        :severity="pendentes ? 'secondary' : undefined"
        :outlined="Boolean(pendentes)"
        :label="t('importacaoHistorico.resultado.continuar')"
        :disabled="lendo"
        @click="verPrevia"
      />
    </footer>
  </section>
</template>

<style scoped>
.hvac__lendo {
  display: grid;
  gap: 10px;
}

.hvac__falha {
  display: grid;
  justify-items: start;
  gap: 10px;
}

.hvac__contagem {
  margin: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.hvac__lista {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
  container: hvac-nomes / inline-size;
}

/* O nome da planilha à esquerda, a vacina do catálogo à direita; no estreito, embaixo. */
.hvac__nome {
  display: grid;
  align-items: center;
  gap: 8px 24px;
  padding: 12px 0;
}

.hvac__nome + .hvac__nome {
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

@container hvac-nomes (min-width: 640px) {
  .hvac__nome {
    grid-template-columns: minmax(0, 1fr) minmax(16rem, 22rem);
  }
}

.hvac__texto {
  display: grid;
  min-width: 0;
  gap: 4px;
}

.hvac__texto strong {
  overflow-wrap: anywhere;
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
}

.hvac__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  color: var(--tinta-2);
  font-size: 13px;
}

.hvac__campo {
  width: 100%;
}

.hvac__mais {
  justify-self: start;
}

.hvac__pe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.hvac__espaco {
  flex: 1;
}
</style>
