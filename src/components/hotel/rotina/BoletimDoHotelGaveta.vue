<script setup lang="ts">
/**
 * Escrever o boletim ao responsável (E7-05c, guia e7 44). As sugestões vêm no idioma do
 * responsável; as contagens do período ajudam a contar o dia (e a medicação atrasada pede
 * conferência antes de dizer que está tudo bem); o diário é texto **interno** da equipe, ponto de
 * partida para editar, nunca enviado sozinho. Até 3 fotos do diário desta estadia.
 *
 * Nasce rascunho, ou retido quando há ocorrência grave sem contato (só sai depois da ligação). Um
 * aberto por estadia (409 `BOLETIM_HOTEL_JA_ABERTO`); o texto não muda depois de gravado.
 *
 * Enquanto o período não chega, esqueleto no lugar dele (item 10.5 do teste de 10/12/2026). As fotos
 * se escolhem pela miniatura, com a marca em cima e o limite dito (item 11.2); sem foto que possa ir,
 * a gaveta diz o que fazer para levar uma. Com a API do vídeo (spec B4, `videoDisponivel`), até 1
 * vídeo do diário vai junto.
 */
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import Skeleton from 'primevue/skeleton'
import Textarea from 'primevue/textarea'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useRotulosDasReservas } from '@/components/hotel/reservas/useRotulosDasReservas'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import {
  comporBoletimDoHotel,
  FOTOS_DO_BOLETIM_MAX,
  lerModelosDoBoletimDoHotel,
  TEXTO_DO_BOLETIM_DO_HOTEL_MAX,
  type BoletimDoHotel,
  type ModelosDoBoletimDoHotel,
} from '@/service/parceiro/hotel-boletim-service'
import {
  VIDEOS_DO_BOLETIM_MAX,
  type ComporBoletimComVideo,
  type EntradaDoBoletimComVideo,
} from '@/service/parceiro/hotel-video-service'

import MiniaturaDoDiario from './MiniaturaDoDiario.vue'

const props = defineProps<{ hospedagemId: string; paciente: string }>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ escrito: [boletim: BoletimDoHotel]; jaAberto: [texto: string] }>()

const { t, te } = useI18n()
const rotulos = useRotulosDasReservas()
const { parceiroQuery } = useParceiroPortal()
const chaveador = criarChaveadorDeIdempotencia()

const modelos = ref<ModelosDoBoletimDoHotel | null>(null)
const texto = ref('')
const fotos = ref<string[]>([])
const videos = ref<string[]>([])
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const lendo = ref(false)
const erroDosModelos = ref('')

async function lerModelos() {
  lendo.value = true
  erroDosModelos.value = ''
  try {
    modelos.value = await lerModelosDoBoletimDoHotel(props.hospedagemId, parceiroQuery())
  } catch (err) {
    erroDosModelos.value = lerErroDoCadastro(err, t('boletimDoHotel.erroModelos')).mensagem
  } finally {
    lendo.value = false
  }
}

watch(aberta, (agora) => {
  if (!agora) return
  texto.value = ''
  fotos.value = []
  videos.value = []
  tentou.value = false
  erro.value = ''
  modelos.value = null
  chaveador.concluir()
  void lerModelos()
})

function usar(valor: string) {
  texto.value = texto.value.trim() ? `${texto.value.trim()}\n\n${valor}` : valor
}

const CONTAGENS = [
  'refeicoesAceitas',
  'refeicoesRecusadas',
  'agua',
  'passeios',
  'higiene',
  'banhoETosa',
  'adestramento',
  'medicacoesDadas',
  'medicacoesNaoDadas',
  'cuidados',
] as const

const contagens = computed(() => {
  const tarefas = modelos.value?.tarefas
  if (!tarefas) return ''
  return CONTAGENS.filter((chave) => tarefas[chave] > 0)
    .map((chave) => t(`boletimDoHotel.contagem.${chave}`, { n: tarefas[chave] }, tarefas[chave]))
    .join(' · ')
})

function rotuloDoKind(prefixo: string, kind: string) {
  const chave = `${prefixo}.${kind}`
  return te(chave) ? t(chave) : kind
}

const ocorrencias = computed(() =>
  (modelos.value?.ocorrencias ?? [])
    .map(
      (item) =>
        `${rotuloDoKind('rotinaDoHotel.ocorrencia.kind', item.kind)} (${t(`rotinaDoHotel.ocorrencia.gravidade.${item.gravidade}`)}): ${item.quantidade}`,
    )
    .join(' · '),
)

const comFoto = computed(() => modelos.value?.diario.filter((item) => item.fotoDisponivel) ?? [])
const fotosNoLimite = computed(() => fotos.value.length >= FOTOS_DO_BOLETIM_MAX)

/** A API do vídeo manda `videoDisponivel` em cada entrada; sem ele, a escolha não aparece. */
const diarioComVideo = computed(() => (modelos.value?.diario ?? []) as EntradaDoBoletimComVideo[])
const aceitaVideo = computed(() => diarioComVideo.value.some((item) => 'videoDisponivel' in item))
const comVideo = computed(() => diarioComVideo.value.filter((item) => item.videoDisponivel))
const videosNoLimite = computed(() => videos.value.length >= VIDEOS_DO_BOLETIM_MAX)

/** "Passeio" e "9 de dez., 10:30", embaixo da miniatura. */
function legenda(item: { kind: string; registradoEm: string }) {
  return {
    tipo: rotuloDoKind('rotinaDoHotel.diario.kind', item.kind),
    quando: rotulos.quando(item.registradoEm),
  }
}
const valido = computed(() => texto.value.trim().length > 0)

async function escrever() {
  tentou.value = true
  erro.value = ''
  if (!valido.value) return
  const corpo: ComporBoletimComVideo = {
    texto: texto.value.trim(),
    ...(modelos.value ? { idioma: modelos.value.idioma } : {}),
    ...(fotos.value.length ? { fotoDiarioIds: [...fotos.value] } : {}),
    ...(videos.value.length ? { videoDiarioIds: [...videos.value] } : {}),
  }
  salvando.value = true
  try {
    const boletim = await comporBoletimDoHotel(
      props.hospedagemId,
      corpo,
      chaveador.para(corpo),
      parceiroQuery(),
    )
    chaveador.concluir()
    aberta.value = false
    emit('escrito', boletim)
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('boletimDoHotel.erroEscrever'))
    if (lido.codigo === 'BOLETIM_HOTEL_JA_ABERTO') {
      aberta.value = false
      emit('jaAberto', t('boletimDoHotel.jaAberto'))
      return
    }
    erro.value =
      lido.codigo === 'BOLETIM_VIDEOS_DEMAIS'
        ? t('boletimDoHotel.videosDemais', { n: VIDEOS_DO_BOLETIM_MAX })
        : lido.mensagem
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('boletimDoHotel.escrever')"
    icone="ph ph-chat-text"
    largura="38rem"
  >
    <form id="boletim-hotel" class="eg" novalidate @submit.prevent="escrever">
      <p class="eg__dica">{{ t('boletimDoHotel.escreverDica', { pet: paciente }) }}</p>

      <div
        v-if="!modelos && !erroDosModelos"
        class="bh__esqueleto"
        aria-busy="true"
        :aria-label="t('boletimDoHotel.carregandoPeriodo')"
      >
        <Skeleton width="9rem" height="0.9rem" />
        <Skeleton width="100%" height="0.85rem" />
        <Skeleton width="70%" height="0.85rem" />
        <Skeleton width="7rem" height="0.9rem" class="bh__esqueleto-titulo" />
        <Skeleton width="100%" height="3.2rem" border-radius="12px" />
        <Skeleton width="100%" height="3.2rem" border-radius="12px" />
      </div>
      <p v-if="erroDosModelos" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erroDosModelos }}</span>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          :label="t('common.tryAgain')"
          :loading="lendo"
          @click="lerModelos"
        />
      </p>

      <p v-if="modelos?.exigeContato" class="eg__aviso">
        <i class="ph ph-phone-call" aria-hidden="true" />
        <span>{{ t('boletimDoHotel.vaiRetido') }}</span>
      </p>
      <p v-if="modelos?.medicacoesAtrasadas" class="eg__aviso">
        <i class="ph ph-pill" aria-hidden="true" />
        <span>{{
          t(
            'boletimDoHotel.medicacoesAtrasadas',
            { n: modelos.medicacoesAtrasadas },
            modelos.medicacoesAtrasadas,
          )
        }}</span>
      </p>

      <section v-if="modelos" class="eg__secao">
        <span class="eg__rotulo">{{
          t('boletimDoHotel.periodo', { desde: rotulos.quando(modelos.periodoDesde) })
        }}</span>
        <p class="bh__resumo">{{ contagens || t('boletimDoHotel.semRegistros') }}</p>
        <p v-if="ocorrencias" class="bh__resumo">
          {{ t('boletimDoHotel.ocorrencias', { lista: ocorrencias }) }}
        </p>
      </section>

      <section v-if="modelos?.sugestoes.length" class="eg__secao">
        <span class="eg__rotulo">{{ t('boletimDoHotel.sugestoes') }}</span>
        <ul class="bh__lista">
          <li v-for="item in modelos.sugestoes" :key="item.chave">
            <p>{{ item.texto }}</p>
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              :label="t('boletimDoHotel.usar')"
              :disabled="salvando"
              @click="usar(item.texto)"
            />
          </li>
        </ul>
      </section>

      <section v-if="modelos?.diario.length" class="eg__secao">
        <span class="eg__rotulo">{{ t('boletimDoHotel.diarioInterno') }}</span>
        <small class="eg__dica">{{ t('boletimDoHotel.diarioDica') }}</small>
        <ul class="bh__lista">
          <li v-for="item in modelos.diario" :key="item.id">
            <p>
              <strong>{{ rotuloDoKind('rotinaDoHotel.diario.kind', item.kind) }}</strong> ·
              {{ item.texto }}
            </p>
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              :label="t('boletimDoHotel.usarComoBase')"
              :disabled="salvando"
              @click="usar(item.texto)"
            />
          </li>
        </ul>
      </section>

      <section class="eg__secao">
        <label class="eg__rotulo" for="bh-texto">{{ t('boletimDoHotel.texto') }}</label>
        <Textarea
          id="bh-texto"
          v-model="texto"
          rows="6"
          auto-resize
          :maxlength="TEXTO_DO_BOLETIM_DO_HOTEL_MAX"
          :invalid="tentou && !valido"
          :disabled="salvando"
        />
        <small class="eg__dica">{{ t('boletimDoHotel.textoDica') }}</small>
      </section>

      <section v-if="modelos" class="eg__secao">
        <span class="eg__rotulo">
          {{ t('boletimDoHotel.fotos', { n: FOTOS_DO_BOLETIM_MAX }) }}
          <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
        </span>
        <template v-if="comFoto.length">
          <p class="eg__aviso">
            <i class="ph ph-users-three" aria-hidden="true" />
            <span>{{ t('rotinaDoHotel.diario.avisoDaFoto') }}</span>
          </p>
          <p class="bh__contagem" aria-live="polite">
            {{
              fotosNoLimite
                ? t('boletimDoHotel.fotosNoLimite', { max: FOTOS_DO_BOLETIM_MAX })
                : t('boletimDoHotel.fotosEscolhidas', {
                    n: fotos.length,
                    max: FOTOS_DO_BOLETIM_MAX,
                  })
            }}
          </p>
          <ul class="bh__grade">
            <li v-for="item in comFoto" :key="item.id">
              <label
                class="bh__escolha"
                :class="{
                  'bh__escolha--marcada': fotos.includes(item.id),
                  'bh__escolha--travada': fotosNoLimite && !fotos.includes(item.id),
                }"
                :for="`bh-foto-${item.id}`"
              >
                <MiniaturaDoDiario
                  estatica
                  :hospedagem-id="hospedagemId"
                  :registro-id="item.id"
                  :rotulo="legenda(item).tipo"
                />
                <Checkbox
                  v-model="fotos"
                  class="bh__marca"
                  :input-id="`bh-foto-${item.id}`"
                  :value="item.id"
                  :disabled="salvando || (fotosNoLimite && !fotos.includes(item.id))"
                />
                <span class="bh__legenda">
                  <strong>{{ legenda(item).tipo }}</strong>
                  <small>{{ legenda(item).quando }}</small>
                </span>
              </label>
            </li>
          </ul>
        </template>
        <p v-else class="eg__dica">{{ t('boletimDoHotel.semFotos') }}</p>
      </section>

      <section v-if="modelos && aceitaVideo" class="eg__secao">
        <span class="eg__rotulo">
          {{ t('boletimDoHotel.videos', { n: VIDEOS_DO_BOLETIM_MAX }) }}
          <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
        </span>
        <ul v-if="comVideo.length" class="bh__grade">
          <li v-for="item in comVideo" :key="item.id">
            <label
              class="bh__escolha"
              :class="{
                'bh__escolha--marcada': videos.includes(item.id),
                'bh__escolha--travada': videosNoLimite && !videos.includes(item.id),
              }"
              :for="`bh-video-${item.id}`"
            >
              <MiniaturaDoDiario
                estatica
                tipo="video"
                :hospedagem-id="hospedagemId"
                :registro-id="item.id"
                :rotulo="legenda(item).tipo"
              />
              <Checkbox
                v-model="videos"
                class="bh__marca"
                :input-id="`bh-video-${item.id}`"
                :value="item.id"
                :disabled="salvando || (videosNoLimite && !videos.includes(item.id))"
              />
              <span class="bh__legenda">
                <strong>{{ legenda(item).tipo }}</strong>
                <small>{{ legenda(item).quando }}</small>
              </span>
            </label>
          </li>
        </ul>
        <p v-else class="eg__dica">{{ t('boletimDoHotel.semVideos') }}</p>
      </section>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
    </form>
    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('cadastro.cancelar')"
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="boletim-hotel"
        icon="ph ph-check"
        :label="t('boletimDoHotel.salvar')"
        :loading="salvando"
        :disabled="lendo"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.bh__resumo {
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.5;
}

.bh__lista {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.bh__lista li {
  display: grid;
  justify-items: start;
  gap: 8px;
  padding: 10px 0;
}

.bh__lista li + li {
  border-top: 1px solid var(--app-regua, var(--linha-suave));
}

.bh__lista p {
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.5;
  white-space: pre-line;
}

.bh__esqueleto {
  display: grid;
  gap: 8px;
}

.bh__esqueleto-titulo {
  margin-top: 10px;
}

.bh__contagem {
  margin: 0;
  color: var(--tinta-2);
  font-size: 13px;
  font-weight: 600;
}

/* As fotos lado a lado, com a marca no canto de cima: o toque na foto marca e desmarca. */
.bh__grade {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr));
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.bh__escolha {
  --miniatura-lado: 6.5rem;

  position: relative;
  display: grid;
  justify-items: start;
  gap: 6px;
  cursor: pointer;
}

.bh__escolha :deep(.mdd) {
  border-width: 2px;
  border-color: transparent;
  transition: border-color var(--pj-tempo-curto, 140ms) ease-out;
}

.bh__escolha--marcada :deep(.mdd) {
  border-color: var(--p-primary-color);
}

.bh__escolha--travada {
  cursor: not-allowed;
  opacity: 0.5;
}

.bh__marca {
  position: absolute;
  inset-block-start: 8px;
  inset-inline-start: 8px;
}

.bh__legenda {
  display: grid;
  gap: 1px;
  max-width: var(--miniatura-lado);
  color: var(--tinta);
  font-size: 12px;
  line-height: 1.35;
}

.bh__legenda small {
  color: var(--tinta-2);
  font-size: 12px;
}

@media (prefers-reduced-motion: reduce) {
  .bh__escolha :deep(.mdd) {
    transition: none;
  }
}
</style>
