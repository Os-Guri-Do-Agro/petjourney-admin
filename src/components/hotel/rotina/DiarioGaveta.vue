<script setup lang="ts">
/**
 * Escrever no diário da estadia (E7-05b, guia e7 43): o tipo, o texto (1 a 500) e se o boletim
 * pode citar. O texto vai primeiro; o anexo, se houver, vai depois noutra chamada: se ele falhar, o
 * texto já está gravado e a gaveta diz isso. Uma foto por entrada (JPEG, PNG ou WebP até 30 MB,
 * conferido na escolha, antes de mandar). A foto que a API não consegue abrir (422
 * `IMAGEM_GRANDE_DEMAIS`) volta com a frase pronta: ela vai para o campo do anexo, e salvar de
 * novo com outra foto manda só a foto.
 *
 * Com a API do vídeo (spec B4, `aceitaVideo`), o anexo é "Foto ou vídeo": MP4, MOV ou WebM até 100
 * MB e 60 segundos, com a prévia, a duração e a chave "Tirar o som" (o som sai do arquivo, no
 * servidor). `soOVideoDe` abre só o envio do vídeo de um registro que já existe (o "Enviar de novo"
 * do vídeo que não deu para preparar).
 */
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import FileUpload from 'primevue/fileupload'
import Select from 'primevue/select'
import Textarea from 'primevue/textarea'
import ToggleSwitch from 'primevue/toggleswitch'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import {
  enviarFotoDoDiario,
  escreverNoDiario,
  FOTO_DO_DIARIO_ACEITA,
  FOTO_DO_DIARIO_MAX_BYTES,
  KINDS_DO_DIARIO,
  TEXTO_DO_DIARIO_MAX,
  type KindDoDiario,
  type RegistroDoDiario,
} from '@/service/parceiro/hotel-ocorrencias-service'
import {
  apagarVideoDoDiario,
  enviarVideoDoDiario,
  VIDEO_DO_DIARIO_ACEITA,
} from '@/service/parceiro/hotel-video-service'
import { ehImagemGrandeDemais } from '@/service/parceiro/upload-de-imagem'

import {
  conferirVideo,
  duracaoLegivel,
  ehVideo,
  lerDuracaoDoVideo,
  type MotivoDoVideoRecusado,
} from './video-do-diario'

const props = withDefaults(
  defineProps<{ hospedagemId: string; aceitaVideo?: boolean; soOVideoDe?: string | null }>(),
  { aceitaVideo: false, soOVideoDe: null },
)
const aberta = defineModel<boolean>('visible', { default: false })
/** `completo`: o texto e o anexo foram; `false` quando só o texto foi (a gaveta continua aberta). */
const emit = defineEmits<{ escrito: [completo: boolean] }>()

const { t, locale } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const chaveador = criarChaveadorDeIdempotencia()

const kind = ref<KindDoDiario>('OBSERVACAO')
const texto = ref('')
const incluirNoBoletim = ref(true)
const arquivo = ref<File | null>(null)
const tipoDoArquivo = ref<'foto' | 'video' | null>(null)
const envio = ref<{ clear: () => void } | null>(null)
/** O motivo de o arquivo escolhido não ficar (grande demais, longo demais, outro tipo). */
const problema = ref('')
const conferindo = ref(false)
const duracaoDoVideo = ref<number | null>(null)
/** O endereço local da prévia do vídeo (só quando o navegador abre o formato). */
const previa = ref('')
const semSom = ref(false)
/** O texto já gravado quando o anexo falhou: tentar de novo manda só o anexo. */
const gravado = ref<RegistroDoDiario | null>(null)
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')

function soltarPrevia() {
  if (previa.value) URL.revokeObjectURL(previa.value)
  previa.value = ''
}

function limparAnexo() {
  soltarPrevia()
  arquivo.value = null
  tipoDoArquivo.value = null
  duracaoDoVideo.value = null
  problema.value = ''
}

watch(aberta, (agora) => {
  if (!agora) {
    soltarPrevia()
    return
  }
  kind.value = 'OBSERVACAO'
  texto.value = ''
  incluirNoBoletim.value = true
  limparAnexo()
  envio.value?.clear()
  semSom.value = false
  conferindo.value = false
  gravado.value = null
  tentou.value = false
  erro.value = ''
  chaveador.concluir()
})

onBeforeUnmount(soltarPrevia)

const soVideo = computed(() => Boolean(props.soOVideoDe))
const comVideo = computed(() => props.aceitaVideo || soVideo.value)
const aceita = computed(() =>
  soVideo.value
    ? VIDEO_DO_DIARIO_ACEITA
    : comVideo.value
      ? `${FOTO_DO_DIARIO_ACEITA},${VIDEO_DO_DIARIO_ACEITA}`
      : FOTO_DO_DIARIO_ACEITA,
)

const opcoesDeKind = computed(() =>
  KINDS_DO_DIARIO.map((valor) => ({ valor, rotulo: t(`rotinaDoHotel.diario.kind.${valor}`) })),
)

const recusado = (motivo: MotivoDoVideoRecusado) =>
  t(`rotinaDoHotel.diario.video.recusado.${motivo}`)

/** O arquivo que não pode ir não fica escolhido: o campo diz o porquê. */
async function escolher(evento: { files: File[] }) {
  const escolhido = evento.files[0] ?? null
  limparAnexo()
  erro.value = ''
  if (!escolhido) return
  if (comVideo.value && ehVideo(escolhido)) {
    conferindo.value = true
    const duracao = await lerDuracaoDoVideo(escolhido)
    conferindo.value = false
    const motivo = conferirVideo(escolhido, duracao)
    if (motivo) {
      problema.value = recusado(motivo)
      envio.value?.clear()
      return
    }
    arquivo.value = escolhido
    tipoDoArquivo.value = 'video'
    duracaoDoVideo.value = duracao
    if (duracao !== null) previa.value = URL.createObjectURL(escolhido)
    return
  }
  if (soVideo.value) {
    problema.value = recusado('TIPO')
    envio.value?.clear()
    return
  }
  if (escolhido.size > FOTO_DO_DIARIO_MAX_BYTES) {
    problema.value = t('rotinaDoHotel.diario.fotoGrande')
    envio.value?.clear()
    return
  }
  arquivo.value = escolhido
  tipoDoArquivo.value = 'foto'
}

const tamanho = computed(() => {
  if (!arquivo.value) return ''
  const mb = arquivo.value.size / (1024 * 1024)
  return `${new Intl.NumberFormat(locale.value, { maximumFractionDigits: 1 }).format(mb)} MB`
})

const valido = computed(() =>
  soVideo.value
    ? tipoDoArquivo.value === 'video'
    : gravado.value !== null || texto.value.trim().length > 0,
)

/** O motivo do 422 `VIDEO_INVALIDO` vem no `reason`: a mesma frase da escolha. */
function motivoDoErro(err: unknown) {
  const lido = lerErroDoCadastro(err, t('rotinaDoHotel.diario.erro'))
  if (lido.codigo === 'VIDEO_INVALIDO' && err instanceof ApiError) {
    const reason = err.reason ?? err.detalhes.reason
    if (reason === 'TIPO' || reason === 'TAMANHO' || reason === 'DURACAO') return recusado(reason)
  }
  return lido.mensagem
}

/** Mandar de novo o vídeo que falhou: o registro ainda pode ter o vídeo velho; sai antes. */
async function mandarVideo(registroId: string, video: File) {
  try {
    await enviarVideoDoDiario(props.hospedagemId, registroId, video, semSom.value, parceiroQuery())
  } catch (err) {
    const lido = lerErroDoCadastro(err, '')
    if (!soVideo.value || lido.codigo !== 'REGISTRO_JA_TEM_VIDEO') throw err
    await apagarVideoDoDiario(props.hospedagemId, registroId, parceiroQuery())
    await enviarVideoDoDiario(props.hospedagemId, registroId, video, semSom.value, parceiroQuery())
  }
}

async function salvar() {
  tentou.value = true
  erro.value = ''
  if (!valido.value || conferindo.value) return
  salvando.value = true
  try {
    if (!soVideo.value && !gravado.value) {
      const corpo = {
        kind: kind.value,
        texto: texto.value.trim(),
        incluirNoBoletim: incluirNoBoletim.value,
      }
      gravado.value = await escreverNoDiario(
        props.hospedagemId,
        corpo,
        chaveador.para(corpo),
        parceiroQuery(),
      )
      chaveador.concluir()
    }
    const registroId = props.soOVideoDe ?? gravado.value?.id
    if (arquivo.value && registroId) {
      try {
        if (tipoDoArquivo.value === 'video') await mandarVideo(registroId, arquivo.value)
        else
          await enviarFotoDoDiario(props.hospedagemId, registroId, arquivo.value, parceiroQuery())
      } catch (err) {
        if (tipoDoArquivo.value === 'foto' && ehImagemGrandeDemais(err)) {
          limparAnexo()
          envio.value?.clear()
          problema.value = err.message
          erro.value = t('rotinaDoHotel.diario.textoGravado')
          emit('escrito', false)
          return
        }
        const motivo = motivoDoErro(err)
        erro.value = soVideo.value
          ? motivo
          : tipoDoArquivo.value === 'video'
            ? t('rotinaDoHotel.diario.video.falhouEnvio', { motivo })
            : t('rotinaDoHotel.diario.fotoFalhou', { motivo })
        if (!soVideo.value) emit('escrito', false)
        return
      }
    }
    aberta.value = false
    emit('escrito', true)
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('rotinaDoHotel.diario.erro'))
    erro.value =
      lido.codigo === 'PROFISSIONAL_OBRIGATORIO' ? t('rotinaDoHotel.semFicha') : lido.mensagem
  } finally {
    salvando.value = false
  }
}

const titulo = computed(() =>
  soVideo.value ? t('rotinaDoHotel.diario.video.tituloDeNovo') : t('rotinaDoHotel.diario.escrever'),
)
const rotuloDoAnexo = computed(() =>
  soVideo.value
    ? t('rotinaDoHotel.diario.video.rotulo')
    : comVideo.value
      ? t('rotinaDoHotel.diario.fotoOuVideo')
      : t('rotinaDoHotel.diario.foto'),
)
/* O nome do arquivo escolhido o próprio campo mostra ao lado do botão: o rótulo fica o mesmo. */
const escolherRotulo = computed(() => {
  if (soVideo.value) return t('rotinaDoHotel.diario.video.escolher')
  return comVideo.value
    ? t('rotinaDoHotel.diario.escolherFotoOuVideo')
    : t('rotinaDoHotel.diario.escolherFoto')
})
const ehOVideo = computed(() => tipoDoArquivo.value === 'video')
const rotuloDeEnviar = computed(() => {
  if (soVideo.value) return t('rotinaDoHotel.diario.video.enviar')
  if (!gravado.value) return t('cadastro.salvar')
  return ehOVideo.value
    ? t('rotinaDoHotel.diario.video.enviar')
    : t('rotinaDoHotel.diario.enviarFoto')
})
const rotuloDeFechar = computed(() => {
  if (!gravado.value) return t('cadastro.cancelar')
  return ehOVideo.value
    ? t('rotinaDoHotel.diario.video.semVideo')
    : t('rotinaDoHotel.diario.semFoto')
})
</script>

<template>
  <CadastroGaveta v-model:visible="aberta" :titulo="titulo" icone="ph ph-notebook">
    <form id="diario-hotel" class="eg" novalidate @submit.prevent="salvar">
      <template v-if="!gravado && !soVideo">
        <section class="eg__secao">
          <label class="eg__rotulo" for="dg-kind">{{ t('rotinaDoHotel.diario.tipo') }}</label>
          <Select
            v-model="kind"
            input-id="dg-kind"
            :options="opcoesDeKind"
            option-label="rotulo"
            option-value="valor"
            :disabled="salvando"
          />
        </section>
        <section class="eg__secao">
          <label class="eg__rotulo" for="dg-texto">{{ t('rotinaDoHotel.diario.texto') }}</label>
          <Textarea
            id="dg-texto"
            v-model="texto"
            rows="4"
            auto-resize
            :maxlength="TEXTO_DO_DIARIO_MAX"
            :invalid="tentou && !texto.trim()"
            :disabled="salvando"
          />
        </section>
        <label class="dg__marcar" for="dg-boletim">
          <Checkbox v-model="incluirNoBoletim" input-id="dg-boletim" binary :disabled="salvando" />
          <span>{{ t('rotinaDoHotel.diario.incluirNoBoletim') }}</span>
        </label>
      </template>
      <p v-else-if="gravado" class="eg__dica">
        {{
          ehOVideo
            ? t('rotinaDoHotel.diario.video.textoGravado')
            : t('rotinaDoHotel.diario.textoGravado')
        }}
      </p>

      <section class="eg__secao">
        <span class="eg__rotulo">
          {{ rotuloDoAnexo }}
          <span v-if="!soVideo" class="eg__opcional">{{ t('cadastro.opcional') }}</span>
        </span>
        <p class="eg__aviso">
          <i class="ph ph-users-three" aria-hidden="true" />
          <span>{{ t('rotinaDoHotel.diario.avisoDaFoto') }}</span>
        </p>
        <FileUpload
          ref="envio"
          mode="basic"
          :accept="aceita"
          :choose-label="escolherRotulo"
          :choose-icon="comVideo ? 'ph ph-paperclip' : 'ph ph-camera'"
          custom-upload
          :disabled="salvando || conferindo"
          @select="escolher"
        />
        <small v-if="comVideo" class="eg__dica">{{
          t('rotinaDoHotel.diario.video.limites')
        }}</small>
        <small v-if="conferindo" class="eg__dica" role="status">{{
          t('rotinaDoHotel.diario.video.conferindo')
        }}</small>
        <small v-if="problema" class="eg__invalido" role="alert">{{ problema }}</small>

        <div v-if="ehOVideo && arquivo" class="dg__video">
          <video
            v-if="previa"
            class="dg__previa"
            :src="previa"
            :muted="semSom"
            controls
            playsinline
            preload="metadata"
          />
          <p v-else class="eg__aviso">
            <i class="ph ph-info" aria-hidden="true" />
            <span>{{ t('rotinaDoHotel.diario.video.naoLido') }}</span>
          </p>
          <p class="dg__dados">
            <i class="ph ph-video-camera" aria-hidden="true" />
            <span>{{ [duracaoLegivel(duracaoDoVideo), tamanho].filter(Boolean).join(' · ') }}</span>
          </p>
          <label class="dg__chave" for="dg-sem-som">
            <ToggleSwitch v-model="semSom" input-id="dg-sem-som" :disabled="salvando" />
            <span class="dg__chave-texto">
              <strong>{{ t('rotinaDoHotel.diario.video.tirarSom') }}</strong>
              <small>{{ t('rotinaDoHotel.diario.video.tirarSomDica') }}</small>
            </span>
          </label>
        </div>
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
        :label="rotuloDeFechar"
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="diario-hotel"
        icon="ph ph-check"
        :label="rotuloDeEnviar"
        :loading="salvando"
        :disabled="conferindo || (soVideo && !ehOVideo)"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.dg__marcar {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  color: var(--tinta);
  font-size: 14px;
  cursor: pointer;
}

.dg__video {
  display: grid;
  gap: 10px;
  margin-top: 4px;
}

.dg__previa {
  width: 100%;
  max-height: 240px;
  border-radius: 12px;
  background: #10302a;
  object-fit: contain;
}

.dg__dados {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}

.dg__chave {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  cursor: pointer;
}

.dg__chave-texto {
  display: grid;
  gap: 2px;
  color: var(--tinta);
  font-size: 14px;
}

.dg__chave-texto small {
  color: var(--tinta-2);
  font-size: 13px;
  line-height: 1.45;
}
</style>
