<script setup lang="ts">
/**
 * O diário da estadia (E7-05b, guia e7 43): as entradas da equipe e as ocorrências LEVES e
 * MODERADAS, do mais recente, 30 por página (uma fonte por fato: a ocorrência não é copiada; a
 * GRAVE fica na caixa de ocorrências). Estadia encerrada: lê, não escreve.
 *
 * A foto aparece em miniatura na linha (item 11.2 do teste de 10/12/2026), pedida quando a linha
 * chega na tela; o toque abre a foto. O vídeo (spec B4, só quando a API manda o campo `video`):
 * o pôster com a duração e o "Sem som"; enquanto o servidor prepara, "Preparando o vídeo", e a lista
 * relê de tempos em tempos (com teto) até ele ficar pronto; se falhar, "Enviar de novo".
 *
 * Escrever: a gaveta grava; a lista fica "Atualizando" até se reler, e o aviso diz que foi.
 */
import Button from 'primevue/button'
import { useToast } from 'primevue/usetoast'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import VazioDaSecao from '@/components/hotel/estadia/VazioDaSecao.vue'
import { useRotulosDasReservas } from '@/components/hotel/reservas/useRotulosDasReservas'
import UiAtualizando from '@/components/ui/UiAtualizando.vue'
import UiLinhasCarregando from '@/components/ui/UiLinhasCarregando.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { lerDiario, type PaginaDoDiario } from '@/service/parceiro/hotel-ocorrencias-service'
import {
  apiAceitaVideo,
  type ItemDoDiarioComVideo,
  type RegistroDoDiarioComVideo,
} from '@/service/parceiro/hotel-video-service'

import DiarioGaveta from './DiarioGaveta.vue'
import MiniaturaDoDiario from './MiniaturaDoDiario.vue'
import {
  duracaoLegivel,
  INTERVALO_DO_PREPARO_MS,
  RELEITURAS_DO_PREPARO_MAX,
  temVideoPreparando,
} from './video-do-diario'
import VideoDoDiarioGaveta from './VideoDoDiarioGaveta.vue'

const props = defineProps<{ hospedagemId: string; paciente: string; podeEscrever: boolean }>()

const { t, te } = useI18n()
const rotulos = useRotulosDasReservas()
const { parceiroQuery } = useParceiroPortal()
const toast = useToast()

const pagina = ref<PaginaDoDiario | null>(null)
const carregando = ref(false)
const atualizando = ref(false)
const erro = ref('')
const escreverAberta = ref(false)

const itens = computed(() => (pagina.value?.itens ?? []) as ItemDoDiarioComVideo[])
const aceitaVideo = computed(() => apiAceitaVideo(itens.value))

/* ------------------------------------------------------- o vídeo que o servidor prepara */

let releituras = 0
let espera: ReturnType<typeof setTimeout> | null = null
/** Passou do teto de releituras com vídeo ainda preparando: a linha pede para voltar depois. */
const preparoDemorou = ref(false)

function pararDeAcompanhar() {
  if (espera) clearTimeout(espera)
  espera = null
}

function acompanharOPreparo() {
  pararDeAcompanhar()
  if (!temVideoPreparando(itens.value)) {
    releituras = 0
    preparoDemorou.value = false
    return
  }
  if (releituras >= RELEITURAS_DO_PREPARO_MAX) {
    preparoDemorou.value = true
    return
  }
  espera = setTimeout(() => {
    releituras += 1
    void carregar()
  }, INTERVALO_DO_PREPARO_MS)
}

onBeforeUnmount(pararDeAcompanhar)

/** Lê a primeira página (ou a próxima, com `mais`); devolve se leu. */
async function carregar(mais = false) {
  carregando.value = true
  try {
    const lida = await lerDiario(
      props.hospedagemId,
      mais ? pagina.value?.proximoCursor : null,
      parceiroQuery(),
    )
    pagina.value =
      mais && pagina.value ? { ...lida, itens: [...pagina.value.itens, ...lida.itens] } : lida
    erro.value = ''
    if (!mais) acompanharOPreparo()
    return true
  } catch (err) {
    erro.value = lerErroDoCadastro(err, t('rotinaDoHotel.diario.erroAoCarregar')).mensagem
    return false
  } finally {
    carregando.value = false
  }
}

/** A ocorrência nova também entra aqui: a estadia pede a releitura (`ocorrenciaMudou`). */
defineExpose({ carregar: () => carregar() })

onMounted(() => void carregar())
watch(
  () => props.hospedagemId,
  () => {
    pagina.value = null
    releituras = 0
    void carregar()
  },
)

/* ------------------------------------------------------------------------------- a linha */

function rotuloDoKind(tipo: 'REGISTRO' | 'OCORRENCIA', kind: string) {
  const chave =
    tipo === 'OCORRENCIA'
      ? `rotinaDoHotel.ocorrencia.kind.${kind}`
      : `rotinaDoHotel.diario.kind.${kind}`
  return te(chave) ? t(chave) : kind
}

function legenda(item: ItemDoDiarioComVideo) {
  return [rotuloDoKind(item.tipo, item.kind), rotulos.quando(item.em), item.porNome ?? '']
    .filter(Boolean)
    .join(' · ')
}

/* ------------------------------------------------------------------------ as ações e o aviso */

function avisar(resumo: string) {
  toast.add({ severity: 'success', summary: resumo, life: 3000 })
}

/** Depois de uma ação: a lista fica "Atualizando" até se reler; sem a releitura, o aviso diz. */
async function reler() {
  atualizando.value = true
  try {
    const releu = await carregar()
    if (!releu)
      toast.add({ severity: 'warn', summary: t('rotinaDoHotel.diario.naoReleu'), life: 6000 })
  } finally {
    atualizando.value = false
  }
}

/** O texto foi; `completo` diz se o anexo também (senão a gaveta continua aberta, com o motivo). */
async function escrito(completo: boolean) {
  await reler()
  if (completo)
    avisar(
      t(soOVideoDe.value ? 'rotinaDoHotel.diario.video.enviado' : 'rotinaDoHotel.diario.escrito'),
    )
}

/* O "Enviar de novo" do vídeo que não deu para preparar: a mesma gaveta, só com o vídeo. */
const soOVideoDe = ref<string | null>(null)

function escrever() {
  soOVideoDe.value = null
  escreverAberta.value = true
}

function enviarDeNovo(item: ItemDoDiarioComVideo) {
  soOVideoDe.value = item.id
  escreverAberta.value = true
}

const videoAberto = ref(false)
const videoEscolhido = ref<ItemDoDiarioComVideo | null>(null)

function assistir(item: ItemDoDiarioComVideo) {
  videoEscolhido.value = item
  videoAberto.value = true
}

/** O som saiu (o vídeo volta a preparar) ou o vídeo foi apagado: o estado novo já vem da API. */
async function videoMudou(
  registroId: string,
  registro: RegistroDoDiarioComVideo | null,
  aviso: string,
) {
  if (pagina.value) {
    pagina.value = {
      ...pagina.value,
      itens: pagina.value.itens.map((item) =>
        item.tipo === 'REGISTRO' && item.id === registroId
          ? ({ ...item, video: registro?.video ?? null } as ItemDoDiarioComVideo)
          : item,
      ),
    }
  }
  avisar(aviso)
  releituras = 0
  await reler()
}
</script>

<template>
  <section class="ui-folha ui-cartao" aria-labelledby="di-titulo">
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-notebook" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="di-titulo" class="ui-cartao__titulo">{{ t('rotinaDoHotel.diario.titulo') }}</h2>
        <p class="ui-cartao__descricao">{{ t('rotinaDoHotel.diario.descricao') }}</p>
      </span>
      <Button
        v-if="podeEscrever"
        type="button"
        size="small"
        icon="ph ph-plus"
        :label="t('rotinaDoHotel.diario.escrever')"
        @click="escrever"
      />
    </header>

    <p v-if="erro" class="eg__erro di__nota" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erro }}</span>
      <Button
        v-if="!pagina"
        type="button"
        size="small"
        severity="secondary"
        outlined
        :label="t('common.tryAgain')"
        :loading="carregando"
        @click="carregar()"
      />
    </p>

    <UiLinhasCarregando
      v-if="!pagina && !erro"
      :linhas="3"
      com-acao
      :rotulo="t('rotinaDoHotel.diario.carregando')"
    />
    <UiAtualizando
      v-else-if="pagina"
      :ativo="atualizando"
      :rotulo="t('rotinaDoHotel.diario.atualizando')"
    >
      <ul v-if="itens.length" class="ui-lista">
        <li
          v-for="item in itens"
          :key="`${item.tipo}-${item.id}`"
          class="ui-linha di__linha"
          :class="{ 'ui-marca ui-marca--atencao': item.gravidade === 'MODERADA' }"
        >
          <span class="ui-linha__texto">
            <strong class="ui-linha__titulo di__nome">
              {{ rotuloDoKind(item.tipo, item.kind) }}
              <span
                v-if="item.gravidade"
                class="ui-selo"
                :class="item.gravidade === 'MODERADA' ? 'ui-selo--atencao' : 'ui-selo--contorno'"
                >{{ t(`rotinaDoHotel.ocorrencia.gravidade.${item.gravidade}`) }}</span
              >
              <span v-if="item.video?.semSom" class="ui-selo ui-selo--contorno di__selo">
                <i class="ph ph-speaker-slash" aria-hidden="true" />
                {{ t('rotinaDoHotel.diario.video.semSom') }}
              </span>
            </strong>
            <span class="di__texto">{{ item.texto }}</span>
            <span v-if="item.conduta" class="ui-linha__meta">{{
              t('rotinaDoHotel.ocorrencia.condutaFeita', { conduta: item.conduta })
            }}</span>
            <span class="ui-linha__meta">{{
              [rotulos.quando(item.em), item.porNome ?? ''].filter(Boolean).join(' · ')
            }}</span>
            <span v-if="item.video?.status === 'PROCESSANDO'" class="di__video-estado">
              <i class="ph ph-hourglass-medium" aria-hidden="true" />
              {{
                preparoDemorou
                  ? t('rotinaDoHotel.diario.video.preparoDemorou')
                  : t('rotinaDoHotel.diario.video.preparando')
              }}
            </span>
            <span
              v-else-if="item.video?.status === 'FALHOU'"
              class="di__video-estado di__video-estado--falhou"
            >
              <i class="ph ph-warning-circle" aria-hidden="true" />
              {{ t('rotinaDoHotel.diario.video.falhou') }}
              <Button
                v-if="podeEscrever"
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-arrow-clockwise"
                :label="t('rotinaDoHotel.diario.video.enviarDeNovo')"
                @click="enviarDeNovo(item)"
              />
            </span>
          </span>
          <span v-if="item.temFoto || item.video" class="ui-linha__fim di__anexos">
            <MiniaturaDoDiario
              v-if="item.temFoto"
              :hospedagem-id="hospedagemId"
              :registro-id="item.id"
              :rotulo="t('rotinaDoHotel.diario.abrirFoto', { legenda: legenda(item) })"
            />
            <MiniaturaDoDiario
              v-if="item.video?.status === 'PRONTO'"
              :key="`video-${item.id}-${item.video.semSom}`"
              tipo="video"
              :hospedagem-id="hospedagemId"
              :registro-id="item.id"
              :duracao="duracaoLegivel(item.video.duracaoSeg)"
              :rotulo="t('rotinaDoHotel.diario.video.abrir', { legenda: legenda(item) })"
              @abrir="assistir(item)"
            />
            <span
              v-else-if="item.video?.status === 'PROCESSANDO'"
              class="di__preparando"
              aria-hidden="true"
            >
              <i class="ph ph-film-strip" />
            </span>
          </span>
        </li>
      </ul>
      <!-- O "Escrever no diário" é o do título: o vazio não repete o botão. -->
      <VazioDaSecao
        v-else
        icone="ph ph-notebook"
        :frase="t('rotinaDoHotel.diario.vazioFrase', { nome: paciente })"
        :chamada="podeEscrever ? t('rotinaDoHotel.diario.vazioChamada') : ''"
      />
    </UiAtualizando>

    <Button
      v-if="pagina?.proximoCursor"
      type="button"
      size="small"
      severity="secondary"
      outlined
      class="di__mais"
      :label="t('rotinaDoHotel.verMais')"
      :loading="carregando && !atualizando"
      @click="carregar(true)"
    />

    <DiarioGaveta
      v-model:visible="escreverAberta"
      :hospedagem-id="hospedagemId"
      :aceita-video="aceitaVideo"
      :so-o-video-de="soOVideoDe"
      @escrito="escrito"
    />
    <VideoDoDiarioGaveta
      v-model:visible="videoAberto"
      :hospedagem-id="hospedagemId"
      :item="videoEscolhido"
      :legenda="videoEscolhido ? legenda(videoEscolhido) : ''"
      :pode-escrever="podeEscrever"
      @mudou="videoMudou"
    />
  </section>
</template>

<style scoped>
.di__nota {
  margin: 0;
  padding: 0 10px 12px;
}

.di__nome {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
}

.di__selo {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.di__texto {
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.5;
  white-space: pre-line;
}

/* As miniaturas no fim da linha, alinhadas ao alto do texto. */
.di__linha {
  align-items: flex-start;
}

.di__anexos {
  display: inline-flex;
  gap: 8px;
}

.di__preparando {
  display: grid;
  width: 64px;
  height: 64px;
  place-items: center;
  border: 1px dashed var(--linha);
  border-radius: 12px;
  background: var(--superficie-2);
  color: var(--tinta-3);
  font-size: 24px;
}

.di__video-estado {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  color: var(--tinta-2);
  font-size: 13px;
  font-weight: 600;
}

.di__video-estado--falhou {
  color: var(--risco-tinta);
}

.di__mais {
  justify-self: start;
  margin: 4px 10px 12px;
}
</style>
