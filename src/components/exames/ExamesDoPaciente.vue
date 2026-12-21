<script setup lang="ts">
/**
 * Os exames do paciente na ficha (PJ-SIA2RA; guia `exames-estruturados.md`, rotas de histórico e
 * série): os resultados finalizados, do mais recente (o retificado sai, fica a versão que vale), e a
 * evolução de um ou mais parâmetros, cada um no seu gráfico com a faixa.
 *
 * - Recolhida: cinco resultados e "Ver mais" pelo cursor; a evolução só abre quando a pessoa escolhe
 *   o parâmetro (até quatro de uma vez).
 * - A série vem inteira numa leitura (até 24 pontos por parâmetro e 60 parâmetros) e só depois que o
 *   histórico mostrou que há resultado. `truncado` e `parametrosOmitidos` dizem quando havia mais.
 * - Quem entra: `prontuario.ler` (a ficha só mostra esta caixa a quem lê o prontuário).
 */
import Button from 'primevue/button'
import MultiSelect from 'primevue/multiselect'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import UiVazioIlustrado from '@/components/ui/UiVazioIlustrado.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  historicoDeExames,
  lerErroDoExame,
  serieDeExames,
  type ItemDoHistorico,
  type SerieDeExames,
} from '@/service/parceiro/exames-service'

import GraficoDoParametro from './GraficoDoParametro.vue'

const props = defineProps<{ pacienteId: string }>()

const POR_PAGINA = 5
const ESCOLHIDOS_MAX = 4

const { t } = useI18n()
const rotulos = useRotulosDoCadastro()
const { parceiroQuery } = useParceiroPortal()

const itens = ref<ItemDoHistorico[]>([])
const cursor = ref<string | null>(null)
const carregando = ref(false)
const lida = ref(false)
const erro = ref('')

const serie = ref<SerieDeExames | null>(null)
const erroDaSerie = ref('')
const escolhidos = ref<string[]>([])

/** Troca de paciente sem remontar: a leitura velha que chegar depois não vale. */
let leitura = 0

async function carregar(mais = false) {
  const minha = mais ? leitura : ++leitura
  carregando.value = true
  erro.value = ''
  try {
    const pagina = await historicoDeExames(
      props.pacienteId,
      { cursor: mais ? cursor.value : null, limit: POR_PAGINA },
      parceiroQuery(),
    )
    if (minha !== leitura) return
    itens.value = mais ? [...itens.value, ...pagina.itens] : pagina.itens
    cursor.value = pagina.proximoCursor
    lida.value = true
    if (!mais && pagina.itens.length) void carregarSerie(minha)
  } catch (err) {
    if (minha === leitura) erro.value = lerErroDoExame(err, t('exames.historico.erro')).mensagem
  } finally {
    if (minha === leitura) carregando.value = false
  }
}

async function carregarSerie(minha: number) {
  erroDaSerie.value = ''
  try {
    const resposta = await serieDeExames(props.pacienteId, [], parceiroQuery())
    if (minha === leitura) serie.value = resposta
  } catch (err) {
    if (minha === leitura) {
      erroDaSerie.value = lerErroDoExame(err, t('exames.serie.erro')).mensagem
    }
  }
}

watch(
  () => props.pacienteId,
  () => {
    itens.value = []
    cursor.value = null
    lida.value = false
    serie.value = null
    escolhidos.value = []
    void carregar()
  },
  { immediate: true },
)

const opcoes = computed(() =>
  (serie.value?.parametros ?? [])
    .filter((p) => p.pontos.length > 0)
    .map((p) => ({
      valor: p.codigo,
      rotulo: p.unidade ? `${p.nome} · ${p.unidade}` : p.nome,
    })),
)

/** Na ordem em que foram escolhidos: o último escolhido vai para baixo. */
const seriesEscolhidas = computed(() =>
  escolhidos.value
    .map((codigo) => serie.value?.parametros.find((p) => p.codigo === codigo))
    .filter((p) => p !== undefined),
)

function meta(item: ItemDoHistorico) {
  return [
    t('exames.historico.resultadoDe', { dia: rotulos.dia(item.dataDoResultado) }),
    t('exames.historico.valores', { n: item.valores }, item.valores),
    item.foraDaFaixa
      ? t('exames.historico.foraDaFaixa', { n: item.foraDaFaixa }, item.foraDaFaixa)
      : '',
    item.liberado ? t('exames.historico.noApp') : '',
    item.retificacao ? t('exames.historico.retificado') : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

const criticoSemContato = (item: ItemDoHistorico) => item.temCritico && !item.contatoRegistrado
</script>

<template>
  <section class="ui-folha ui-cartao ep" aria-labelledby="ep-titulo" :aria-busy="carregando">
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-flask" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="ep-titulo" class="ui-cartao__titulo">{{ t('exames.historico.titulo') }}</h2>
        <p class="ui-cartao__descricao">{{ t('exames.historico.descricao') }}</p>
      </span>
    </header>

    <p v-if="erro" class="ep__nota ep__erro" role="alert">{{ erro }}</p>

    <ul v-if="itens.length" class="ui-lista" data-historico>
      <li
        v-for="item in itens"
        :key="item.id"
        :class="{ 'ep__item--anulado': item.atendimentoAnulado }"
        :data-resultado="item.id"
      >
        <RouterLink :to="`/clinica/resultados/${item.id}`" class="ui-linha ep__linha">
          <i class="ph ph-flask ep__icone" aria-hidden="true" />
          <span class="ui-linha__texto">
            <strong class="ui-linha__titulo ep__titulo">
              <span class="ep__nome">{{ item.exameNome }}</span>
              <span v-if="item.atendimentoAnulado" class="ui-selo">{{
                t('exames.historico.anulado')
              }}</span>
              <span v-else-if="criticoSemContato(item)" class="ui-selo ui-selo--risco">
                <i class="ph ph-warning-octagon" aria-hidden="true" />
                {{ t('exames.estadoDoResultado.criticoSemContato') }}
              </span>
            </strong>
            <span class="ui-linha__meta">{{ meta(item) }}</span>
          </span>
          <i class="ph ph-caret-right ui-linha__seta" aria-hidden="true" />
        </RouterLink>
      </li>
    </ul>
    <UiVazioIlustrado
      v-else-if="lida && !carregando && !erro"
      aninhado
      icone="ph ph-flask"
      :titulo="t('exames.historico.vazio')"
    />

    <Button
      v-if="cursor"
      type="button"
      severity="secondary"
      outlined
      size="small"
      class="ep__mais"
      :label="t('exames.historico.verMais')"
      :loading="carregando"
      @click="carregar(true)"
    />

    <!-- A evolução: fechada até a pessoa escolher o parâmetro. -->
    <div v-if="opcoes.length" class="ep__evolucao" data-evolucao>
      <label class="eg__rotulo" for="ep-parametros">{{ t('exames.serie.rotulo') }}</label>
      <MultiSelect
        v-model="escolhidos"
        input-id="ep-parametros"
        :options="opcoes"
        option-label="rotulo"
        option-value="valor"
        :selection-limit="ESCOLHIDOS_MAX"
        :filter="opcoes.length > 8"
        display="chip"
        :placeholder="t('exames.serie.escolher')"
        class="ep__escolha"
      />
      <small class="eg__dica">{{ t('exames.serie.dica', { n: ESCOLHIDOS_MAX }) }}</small>
      <GraficoDoParametro v-for="s in seriesEscolhidas" :key="s.codigo" :serie="s" />
      <p v-if="serie?.parametrosOmitidos" class="ep__nota">
        {{ t('exames.serie.omitidos', { n: serie.parametrosOmitidos }, serie.parametrosOmitidos) }}
      </p>
    </div>
    <p v-else-if="erroDaSerie" class="ep__nota ep__erro" role="alert">{{ erroDaSerie }}</p>
  </section>
</template>

<style scoped>
.ep__nota {
  margin: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.ep__erro {
  color: var(--risco-tinta);
}

.ep__linha {
  color: inherit;
  text-decoration: none;
}

.ep__icone {
  flex: none;
  color: var(--tinta-2);
  font-size: 18px;
}

.ep__titulo {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.ep__item--anulado .ep__nome,
.ep__item--anulado .ui-linha__meta {
  text-decoration: line-through;
}

.ep__mais {
  justify-self: start;
}

/* A evolução mora na mesma caixa, separada da lista por um fio. */
.ep__evolucao {
  display: grid;
  /*
   * A coluna não cresce com o conteúdo: com quatro parâmetros escolhidos, os chips do MultiSelect
   * (que não quebram linha) esticavam a coluna, e os gráficos passavam da caixa.
   */
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  padding-top: 14px;
  border-top: 1px solid var(--linha-suave);
}

.ep__escolha {
  width: 100%;
  max-width: 36rem;
}

.ep__evolucao > .gp {
  padding-top: 12px;
}

.ep__evolucao > .gp + .gp {
  border-top: 1px solid var(--linha-suave);
}
</style>
