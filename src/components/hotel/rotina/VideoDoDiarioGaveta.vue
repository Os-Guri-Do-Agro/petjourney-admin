<script setup lang="ts">
/**
 * O vídeo de um registro do diário (spec B4): o player com o pôster e, para quem escreve no
 * diário, "Tirar o som" (o som sai do arquivo, no servidor, e não volta) e "Apagar o vídeo". As duas
 * pedem confirmação na própria gaveta antes de ir à API; o erro fica aqui, o aviso de feito vem na
 * estadia depois que a gaveta fecha.
 *
 * O vídeo "Sem som" já toca mudo (`muted`): o arquivo nem tem faixa de áudio.
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  apagarVideoDoDiario,
  tirarSomDoVideo,
  type ItemDoDiarioComVideo,
  type RegistroDoDiarioComVideo,
  type UrlDoVideoDoDiario,
} from '@/service/parceiro/hotel-video-service'

import { useArquivosDoDiario } from './useArquivosDoDiario'
import { duracaoLegivel } from './video-do-diario'

const props = defineProps<{
  hospedagemId: string
  item: ItemDoDiarioComVideo | null
  /** "Passeio · 9 de dez., 10:30 · Ana". */
  legenda: string
  podeEscrever: boolean
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{
  mudou: [registroId: string, registro: RegistroDoDiarioComVideo | null, aviso: string]
}>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const arquivos = useArquivosDoDiario()

const lido = ref<UrlDoVideoDoDiario | null>(null)
const lendo = ref(false)
const erroDaLeitura = ref('')
const confirmando = ref<'som' | 'apagar' | null>(null)
const salvando = ref(false)
const erro = ref('')

async function ler() {
  const item = props.item
  if (!item) return
  lendo.value = true
  erroDaLeitura.value = ''
  try {
    lido.value = await arquivos.video(props.hospedagemId, item.id)
  } catch (err) {
    lido.value = null
    erroDaLeitura.value = lerErroDoCadastro(err, t('rotinaDoHotel.diario.video.erro')).mensagem
  } finally {
    lendo.value = false
  }
}

watch(aberta, (agora) => {
  if (!agora) return
  lido.value = null
  confirmando.value = null
  erro.value = ''
  void ler()
})

/** A URL venceu com a gaveta aberta (pausa longa): pede outra e continua. */
function falhouAoTocar() {
  if (!props.item || lendo.value) return
  arquivos.esquecerVideo(props.hospedagemId, props.item.id)
  void ler()
}

const semSom = computed(() => Boolean(props.item?.video?.semSom ?? lido.value?.semSom))
const duracao = computed(() =>
  duracaoLegivel(props.item?.video?.duracaoSeg ?? lido.value?.duracaoSeg ?? null),
)
const pronto = computed(() => props.item?.video?.status === 'PRONTO')

async function confirmar() {
  const item = props.item
  const acao = confirmando.value
  if (!item || !acao) return
  salvando.value = true
  erro.value = ''
  try {
    if (acao === 'som') {
      const registro = await tirarSomDoVideo(props.hospedagemId, item.id, parceiroQuery())
      arquivos.esquecerVideo(props.hospedagemId, item.id)
      aberta.value = false
      emit('mudou', item.id, registro, t('rotinaDoHotel.diario.video.somTirado'))
    } else {
      await apagarVideoDoDiario(props.hospedagemId, item.id, parceiroQuery())
      arquivos.esquecerVideo(props.hospedagemId, item.id)
      aberta.value = false
      emit('mudou', item.id, null, t('rotinaDoHotel.diario.video.apagado'))
    }
  } catch (err) {
    erro.value = lerErroDoCadastro(err, t('rotinaDoHotel.diario.video.erroAcao')).mensagem
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('rotinaDoHotel.diario.video.titulo')"
    icone="ph ph-video-camera"
    largura="40rem"
  >
    <div class="vd">
      <div class="vd__tela">
        <Skeleton v-if="lendo && !lido" width="100%" height="100%" border-radius="16px" />
        <video
          v-else-if="lido"
          :key="lido.url"
          class="vd__video"
          :src="lido.url"
          :poster="lido.posterUrl ?? undefined"
          :muted="semSom"
          controls
          playsinline
          preload="metadata"
          @error="falhouAoTocar"
        />
        <div v-else-if="erroDaLeitura" class="vd__falha">
          <i class="ph ph-film-strip" aria-hidden="true" />
          <span>{{ erroDaLeitura }}</span>
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-arrow-clockwise"
            :label="t('common.tryAgain')"
            @click="ler"
          />
        </div>
      </div>

      <p class="vd__legenda">
        <span>{{ legenda }}</span>
        <span v-if="duracao" class="vd__duracao">{{ duracao }}</span>
        <span v-if="semSom" class="ui-selo ui-selo--contorno vd__selo">
          <i class="ph ph-speaker-slash" aria-hidden="true" />
          {{ t('rotinaDoHotel.diario.video.semSom') }}
        </span>
      </p>

      <p v-if="confirmando === 'som'" class="eg__aviso">
        <i class="ph ph-speaker-slash" aria-hidden="true" />
        <span>{{ t('rotinaDoHotel.diario.video.tirarSomConfirmar') }}</span>
      </p>
      <p v-else-if="confirmando === 'apagar'" class="eg__aviso">
        <i class="ph ph-trash" aria-hidden="true" />
        <span>{{ t('rotinaDoHotel.diario.video.apagarConfirmar') }}</span>
      </p>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
    </div>

    <template #pe>
      <template v-if="confirmando">
        <Button
          type="button"
          severity="secondary"
          outlined
          :label="t('rotinaDoHotel.diario.video.voltar')"
          :disabled="salvando"
          @click="confirmando = null"
        />
        <Button
          type="button"
          :severity="confirmando === 'apagar' ? 'danger' : undefined"
          :icon="confirmando === 'apagar' ? 'ph ph-trash' : 'ph ph-speaker-slash'"
          :label="
            confirmando === 'apagar'
              ? t('rotinaDoHotel.diario.video.apagar')
              : t('rotinaDoHotel.diario.video.tirarSom')
          "
          :loading="salvando"
          @click="confirmar"
        />
      </template>
      <template v-else>
        <Button
          v-if="podeEscrever && item?.video"
          type="button"
          severity="danger"
          outlined
          icon="ph ph-trash"
          :label="t('rotinaDoHotel.diario.video.apagar')"
          @click="confirmando = 'apagar'"
        />
        <Button
          v-if="podeEscrever && pronto && !semSom"
          type="button"
          severity="secondary"
          outlined
          icon="ph ph-speaker-slash"
          :label="t('rotinaDoHotel.diario.video.tirarSom')"
          @click="confirmando = 'som'"
        />
        <Button
          type="button"
          :label="t('rotinaDoHotel.atrasadas.fechar')"
          @click="aberta = false"
        />
      </template>
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.vd {
  display: grid;
  gap: 14px;
}

/* 16:9, com o vídeo inteiro dentro (o do celular em pé fica com faixas, sem cortar). */
.vd__tela {
  display: grid;
  overflow: hidden;
  aspect-ratio: 16 / 9;
  border-radius: 16px;
  background: #10302a;
}

.vd__video {
  width: 100%;
  height: 100%;
  object-fit: contain;
  background: #10302a;
}

.vd__falha {
  display: grid;
  align-content: center;
  justify-items: center;
  gap: 10px;
  padding: 16px;
  background: var(--superficie-2);
  color: var(--tinta-2);
  font-size: 14px;
  text-align: center;
}

.vd__falha i {
  font-size: 28px;
}

.vd__legenda {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 14px;
}

.vd__duracao {
  color: var(--tinta);
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

.vd__selo {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
</style>
