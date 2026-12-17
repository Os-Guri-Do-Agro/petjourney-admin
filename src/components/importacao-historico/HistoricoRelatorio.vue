<script setup lang="ts">
/**
 * O relatório da importação do histórico, linha por linha (guia, "Relatório"), de 50 em 50: a
 * planilha e a linha, o destino, o motivo e, depois do desfazer, o desfecho (saiu, ou ficou porque a
 * equipe mexeu). Filtra pela planilha, pelo destino ou desfecho e, nas que não entram ou já existiam,
 * pelo motivo. 30 dias depois do fim, o resumo e o código do animal somem; ficam a linha, o destino
 * e o motivo.
 */
import Button from 'primevue/button'
import Select from 'primevue/select'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import '@/components/parceiro/estabelecimento/gaveta.css'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useRotulosDoCadastro } from '@/components/cadastro/useRotulosDoCadastro'
import {
  ICONE_DO_TIPO,
  TOM_DO_DESTINO,
  useRotulosDoHistorico,
} from '@/components/importacao-historico/useRotulosDoHistorico'
import {
  LINHAS_DO_RELATORIO_POR_PAGINA,
  listarLinhasDoHistorico,
  type DesfechoDoHistorico,
  type DestinoDoHistorico,
  type LinhaDoRelatorioDoHistorico,
  type MotivoDoHistorico,
  type TipoDeHistorico,
} from '@/service/parceiro/importacao-historico-service'
import { useImportacaoDoHistoricoStore } from '@/stores/importacao-do-historico'
import { useParceiroStore } from '@/stores/parceiro'
import { criarUltimaLeitura } from '@/utils/ultima-leitura'

const { t } = useI18n()
const store = useImportacaoDoHistoricoStore()
const parceiro = useParceiroStore()
const rotulos = useRotulosDoCadastro()
const rotulosDoHistorico = useRotulosDoHistorico()

const DESTINOS: readonly DestinoDoHistorico[] = ['ENTRA', 'DUPLICADO', 'FORA', 'DUVIDA']
const DESFECHOS: readonly DesfechoDoHistorico[] = [
  'DESFEITA',
  'FICOU_EDITADO',
  'FICOU_REGISTRO_POSTERIOR',
  'NADA_A_DESFAZER',
]

/** Saiu fica neutro; o que ficou porque a equipe mexeu, em atenção; sem nada a tirar, só o contorno. */
const TOM_DO_DESFECHO: Readonly<Record<DesfechoDoHistorico, string>> = {
  DESFEITA: '',
  FICOU_EDITADO: 'ui-selo--atencao',
  FICOU_REGISTRO_POSTERIOR: 'ui-selo--atencao',
  NADA_A_DESFAZER: 'ui-selo--contorno',
}

const importacao = computed(() => store.importacao)
const resumo = computed(() => store.resumo)

/* ---------------------------------------------------------------------------- filtros */

const TODAS = 'todas'

const tipo = ref<TipoDeHistorico | typeof TODAS>(TODAS)
/** `d:DESTINO` ou `x:DESFECHO`. */
const mostrar = ref<string>(TODAS)
const motivo = ref<MotivoDoHistorico | typeof TODAS>(TODAS)

const tiposComLinhas = computed(
  () => resumo.value?.porTipo.filter((item) => item.linhas > 0).map((item) => item.tipo) ?? [],
)

const opcoesDeTipo = computed(() => [
  { valor: TODAS, rotulo: t('importacaoHistorico.relatorio.todasAsPlanilhas') },
  ...tiposComLinhas.value.map((valor) => ({ valor, rotulo: rotulosDoHistorico.tipo(valor) })),
])

/** Quantas linhas de cada destino (pela prévia, que vale depois de confirmar). */
const porDestino = computed<Partial<Record<DestinoDoHistorico, number>>>(() => {
  if (!resumo.value) return {}
  const soma = (campo: 'entram' | 'duplicados' | 'naoEntram' | 'emDuvida') =>
    resumo.value!.porTipo.reduce((total, item) => total + item[campo], 0)
  return {
    ENTRA: soma('entram'),
    DUPLICADO: soma('duplicados'),
    FORA: soma('naoEntram'),
    DUVIDA: soma('emDuvida'),
  }
})

/* No filtro, a frase do motivo vai sem o ponto final, com a contagem depois. */
function comContagem(rotulo: string, n: number | undefined) {
  const curto = rotulo.replace(/[.。]$/u, '')
  return n === undefined ? curto : `${curto} · ${rotulos.numero(n)}`
}

const opcoesDeMostrar = computed(() => [
  { valor: TODAS, rotulo: t('importacaoHistorico.relatorio.todas') },
  ...DESTINOS.filter((destino) => porDestino.value[destino] !== 0).map((destino) => ({
    valor: `d:${destino}`,
    rotulo: comContagem(rotulosDoHistorico.destino(destino), porDestino.value[destino]),
  })),
  ...(importacao.value?.desfazer
    ? DESFECHOS.map((desfecho) => ({
        valor: `x:${desfecho}`,
        rotulo: t(`importacaoHistorico.desfecho.${desfecho}`),
      }))
    : []),
])

/** O motivo, nas que não entram e nas que já existiam (os da prévia, o mais comum primeiro). */
const motivosDoFiltro = computed(() => {
  if (!resumo.value) return []
  const lista =
    mostrar.value === 'd:FORA'
      ? resumo.value.foraPorMotivo
      : mostrar.value === 'd:DUPLICADO'
        ? resumo.value.duplicadosPorMotivo
        : []
  return [...lista].sort((a, b) => b.linhas - a.linhas)
})

const opcoesDeMotivo = computed(() => [
  { valor: TODAS, rotulo: t('importacaoHistorico.relatorio.todosOsMotivos') },
  ...motivosDoFiltro.value.map((item) => ({
    valor: item.motivo,
    rotulo: comContagem(rotulosDoHistorico.motivo(item.motivo), item.linhas),
  })),
])

watch(mostrar, () => {
  motivo.value = TODAS
})

/* ----------------------------------------------------------------------------- leitura */

const linhas = ref<LinhaDoRelatorioDoHistorico[]>([])
const proximo = ref<string | null>(null)
const carregando = ref(true)
const erro = ref('')
const leitura = criarUltimaLeitura()

async function carregar(mais = false) {
  const id = importacao.value?.id
  if (!id) return

  const vez = leitura.nova()
  carregando.value = true
  erro.value = ''

  const [qual, valor] = mostrar.value.split(':') as ['d' | 'x' | typeof TODAS, string | undefined]

  try {
    const pagina = await listarLinhasDoHistorico(
      id,
      {
        tipo: tipo.value === TODAS ? undefined : tipo.value,
        destino: qual === 'd' ? (valor as DestinoDoHistorico) : undefined,
        desfecho: qual === 'x' ? (valor as DesfechoDoHistorico) : undefined,
        motivo: motivo.value === TODAS ? undefined : motivo.value,
        cursor: mais ? proximo.value : null,
        limite: LINHAS_DO_RELATORIO_POR_PAGINA,
      },
      parceiro.parceiroId ? { parceiroId: parceiro.parceiroId } : undefined,
    )
    if (!leitura.valendo(vez)) return
    linhas.value = mais ? [...linhas.value, ...pagina.itens] : pagina.itens
    proximo.value = pagina.proximoCursor ?? null
  } catch (err) {
    if (!leitura.valendo(vez)) return
    erro.value = lerErroDoCadastro(err, t('importacaoHistorico.relatorio.erro')).mensagem
  } finally {
    if (leitura.valendo(vez)) carregando.value = false
  }
}

onMounted(() => void carregar())
watch([tipo, mostrar, motivo], () => void carregar())

/* A gravação parou ou acabou, ou o desfazer acabou: o destino, o desfecho e a ficha mudaram. */
watch(
  () => importacao.value?.status,
  (novo, antigo) => {
    if (novo && antigo && novo !== antigo && novo !== 'PROCESSANDO' && novo !== 'DESFAZENDO') {
      void carregar()
    }
  },
)

watch(
  () => importacao.value?.id,
  (novo, antigo) => {
    if (novo && novo !== antigo) {
      tipo.value = TODAS
      mostrar.value = TODAS
      void carregar()
    }
  },
)

/* ------------------------------------------------------------------------------ linha */

function meta(linha: LinhaDoRelatorioDoHistorico) {
  return [
    linha.codigoAnimal
      ? t('importacaoHistorico.relatorio.codigoAnimal', { codigo: linha.codigoAnimal })
      : '',
    linha.dia ? rotulos.dia(linha.dia) : '',
  ].filter(Boolean)
}

/* O peso vem da API como "12.5 kg": na tela, no formato do idioma. */
function resumoDa(linha: LinhaDoRelatorioDoHistorico) {
  const kg = linha.tipo === 'PESO' ? linha.resumo?.match(/^(\d+(?:\.\d+)?) kg$/) : null
  return kg ? rotulos.peso(Number(kg[1])) : linha.resumo
}

function motivosDa(linha: LinhaDoRelatorioDoHistorico) {
  return linha.motivos.map((codigo) => rotulosDoHistorico.motivo(codigo)).join(' ')
}
</script>

<template>
  <section class="ui-folha ui-cartao hrel" aria-labelledby="hrel-titulo">
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-rows" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="hrel-titulo" class="ui-cartao__titulo">
          {{ t('importacaoHistorico.relatorio.titulo') }}
        </h2>
        <p class="ui-cartao__descricao">
          {{
            importacao?.dadosApagadosEm
              ? t('importacaoHistorico.relatorio.apagados')
              : t('importacaoHistorico.relatorio.texto')
          }}
        </p>
      </span>
    </header>

    <div class="hrel__filtros">
      <Select
        v-if="tiposComLinhas.length > 1"
        v-model="tipo"
        :options="opcoesDeTipo"
        option-label="rotulo"
        option-value="valor"
        class="hrel__filtro"
        :aria-label="t('importacaoHistorico.relatorio.filtroPlanilha')"
      />
      <Select
        v-model="mostrar"
        :options="opcoesDeMostrar"
        option-label="rotulo"
        option-value="valor"
        class="hrel__filtro"
        :aria-label="t('importacaoHistorico.relatorio.filtroMostrar')"
      />
      <Select
        v-if="motivosDoFiltro.length > 1"
        v-model="motivo"
        :options="opcoesDeMotivo"
        option-label="rotulo"
        option-value="valor"
        class="hrel__filtro hrel__filtro--motivo"
        :aria-label="t('importacaoHistorico.relatorio.filtroMotivo')"
      />
    </div>

    <p v-if="erro" class="eg__erro" role="alert">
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

    <div v-else-if="carregando && !linhas.length" class="hrel__esqueleto" aria-busy="true">
      <Skeleton v-for="n in 4" :key="n" height="3.25rem" />
    </div>

    <p v-else-if="!linhas.length" class="hrel__vazio">
      {{ t('importacaoHistorico.relatorio.vazio') }}
    </p>

    <ul v-else class="ui-lista hrel__lista" :aria-busy="carregando">
      <li
        v-for="linha in linhas"
        :key="`${linha.tipo}:${linha.numeroLinha}`"
        class="ui-linha hrel__linha"
        :data-destino="linha.destino"
      >
        <span class="ui-linha__texto">
          <strong class="ui-linha__titulo hrel__titulo">
            <i :class="ICONE_DO_TIPO[linha.tipo]" aria-hidden="true" />
            <span class="ui-num">
              {{ rotulosDoHistorico.tipo(linha.tipo) }} ·
              {{ t('clinico.migracao.comum.linha', { n: rotulos.numero(linha.numeroLinha) }) }}
            </span>
            <span class="ui-selo" :class="TOM_DO_DESTINO[linha.destino]">
              {{ rotulosDoHistorico.destino(linha.destino) }}
            </span>
            <span v-if="linha.desfecho" class="ui-selo" :class="TOM_DO_DESFECHO[linha.desfecho]">
              {{ t(`importacaoHistorico.desfecho.${linha.desfecho}`) }}
            </span>
          </strong>
          <span v-if="linha.resumo || meta(linha).length" class="ui-linha__meta hrel__meta">
            <bdi v-if="linha.resumo">{{ resumoDa(linha) }}</bdi>
            <span v-for="item in meta(linha)" :key="item" class="ui-num">{{ item }}</span>
          </span>
          <span v-if="linha.motivos.length" class="hrel__motivos">{{ motivosDa(linha) }}</span>
        </span>
        <span v-if="linha.pacienteId" class="ui-linha__fim">
          <RouterLink :to="`/clinica/ficha/${linha.pacienteId}`" class="hrel__abrir">
            {{ t('importacaoHistorico.relatorio.abrirFicha') }}
            <i class="ph ph-arrow-right" aria-hidden="true" />
          </RouterLink>
        </span>
      </li>
    </ul>

    <footer v-if="proximo !== null && !erro" class="ui-cartao__pe hrel__pe">
      <Button
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-caret-down"
        :label="t('importacaoHistorico.relatorio.mais')"
        :loading="carregando"
        @click="carregar(true)"
      />
    </footer>
  </section>
</template>

<style scoped>
.hrel {
  display: grid;
  gap: 12px;
}

.hrel__filtros {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.hrel__filtro {
  min-width: 12rem;
}

.hrel__filtro--motivo {
  min-width: 16rem;
  max-width: 100%;
}

.hrel__esqueleto {
  display: grid;
  gap: 10px;
}

.hrel__vazio {
  margin: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.hrel__linha {
  align-items: flex-start;
}

.hrel__titulo {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.hrel__titulo > i {
  color: var(--tinta-2);
  font-size: 16px;
}

.hrel__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 12px;
  overflow-wrap: anywhere;
}

.hrel__motivos {
  display: block;
  margin-top: 4px;
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
}

.hrel__abrir {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--tinta);
  font-size: 13.5px;
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
}

.hrel__abrir:hover {
  text-decoration: underline;
}

.hrel__abrir i:dir(rtl) {
  transform: scaleX(-1);
}

.hrel__pe {
  display: flex;
  justify-content: center;
}
</style>
