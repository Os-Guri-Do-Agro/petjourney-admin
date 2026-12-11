<script setup lang="ts">
/**
 * A miniatura de uma foto ou de um vídeo do diário (item 11.2 do teste de 10/12/2026: "fotos do
 * diário e do boletim com prévia"; spec B4 para o vídeo). A URL assinada só é pedida quando a
 * miniatura chega perto da tela, e fica guardada por uns minutos (`useArquivosDoDiario`). Se a
 * imagem falhar (a URL venceu), pede outra uma vez; falhando de novo, mostra o ícone no lugar.
 *
 * A foto abre numa aba no toque (URL pedida na hora, se a guardada venceu); o vídeo avisa quem a
 * usa (`abrir`), que abre o player. `estatica` é a miniatura dentro de uma escolha (o boletim): sem
 * botão, quem toca é a escolha em volta.
 */
import { PhPlay } from '@phosphor-icons/vue'
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import { useToast } from 'primevue/usetoast'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { abrirAbaVazia, levarAoArquivo } from '@/utils/arquivo-assinado'

import { useArquivosDoDiario } from './useArquivosDoDiario'

const props = withDefaults(
  defineProps<{
    hospedagemId: string
    registroId: string
    /** O nome do botão para o leitor de tela ("Abrir a foto: Passeio, 9 de dez., 10:30"). */
    rotulo: string
    tipo?: 'foto' | 'video'
    /** "0:20", no canto do vídeo. */
    duracao?: string
    estatica?: boolean
  }>(),
  { tipo: 'foto', duracao: '', estatica: false },
)
const emit = defineEmits<{ abrir: [] }>()

const { t } = useI18n()
const toast = useToast()
const arquivos = useArquivosDoDiario()

const raiz = ref<HTMLElement | { $el: HTMLElement } | null>(null)
const url = ref('')
const estado = ref<'espera' | 'lendo' | 'pronta' | 'falhou' | 'sem-imagem'>('espera')
let tentativas = 0
let observador: IntersectionObserver | null = null

async function carregar() {
  estado.value = 'lendo'
  try {
    if (props.tipo === 'video') {
      const lida = await arquivos.video(props.hospedagemId, props.registroId)
      url.value = lida.posterUrl ?? ''
      if (!url.value) estado.value = 'sem-imagem'
    } else {
      url.value = (await arquivos.foto(props.hospedagemId, props.registroId)).url
    }
  } catch {
    url.value = ''
    estado.value = 'falhou'
  }
}

/** A imagem não veio: a URL pode ter vencido. Pede outra uma vez antes de desistir. */
function falhou() {
  if (tentativas >= 1) {
    estado.value = 'falhou'
    return
  }
  tentativas += 1
  if (props.tipo === 'video') arquivos.esquecerVideo(props.hospedagemId, props.registroId)
  else arquivos.esquecerFoto(props.hospedagemId, props.registroId)
  void carregar()
}

function elemento(): HTMLElement | null {
  const atual = raiz.value
  if (!atual) return null
  return atual instanceof HTMLElement ? atual : atual.$el
}

function observar() {
  observador?.disconnect()
  const alvo = elemento()
  if (!alvo || typeof IntersectionObserver === 'undefined') {
    void carregar()
    return
  }
  observador = new IntersectionObserver(
    (entradas) => {
      if (!entradas.some((entrada) => entrada.isIntersecting)) return
      observador?.disconnect()
      observador = null
      void carregar()
    },
    { rootMargin: '240px 0px' },
  )
  observador.observe(alvo)
}

onMounted(observar)
onBeforeUnmount(() => observador?.disconnect())
watch(
  () => `${props.hospedagemId}/${props.registroId}/${props.tipo}`,
  () => {
    tentativas = 0
    url.value = ''
    estado.value = 'espera'
    observar()
  },
)

async function abrir() {
  if (props.tipo === 'video') {
    emit('abrir')
    return
  }
  const janela = abrirAbaVazia()
  try {
    const { url: endereco } = await arquivos.foto(props.hospedagemId, props.registroId)
    levarAoArquivo(janela, endereco)
  } catch (err) {
    janela?.close()
    toast.add({
      severity: 'error',
      summary: lerErroDoCadastro(err, t('rotinaDoHotel.diario.erroFoto')).mensagem,
      life: 6000,
    })
  }
}
</script>

<template>
  <component
    :is="estatica ? 'span' : Button"
    ref="raiz"
    class="mdd"
    :class="{ 'mdd--video': tipo === 'video', 'mdd--estatica': estatica }"
    v-bind="estatica ? {} : { type: 'button', text: true, 'aria-label': rotulo, title: rotulo }"
    @click="estatica ? undefined : abrir()"
  >
    <Skeleton
      v-if="estado === 'espera' || estado === 'lendo'"
      class="mdd__esqueleto"
      width="100%"
      height="100%"
      border-radius="0"
    />
    <img
      v-if="url"
      v-show="estado === 'pronta'"
      class="mdd__imagem"
      :src="url"
      alt=""
      decoding="async"
      @load="estado = 'pronta'"
      @error="falhou"
    />
    <i
      v-if="estado === 'falhou' || estado === 'sem-imagem'"
      class="ph mdd__icone"
      :class="tipo === 'video' ? 'ph-film-strip' : 'ph-image-broken'"
      aria-hidden="true"
    />
    <span v-if="tipo === 'video'" class="mdd__play" aria-hidden="true">
      <PhPlay weight="fill" :size="14" />
    </span>
    <span v-if="tipo === 'video' && duracao" class="mdd__duracao" aria-hidden="true">{{
      duracao
    }}</span>
  </component>
</template>

<style scoped>
/* O mesmo desenho da prévia do envio na reserva: quadrado de canto 12, fio fino, imagem cortada. */
.mdd,
.mdd.p-button {
  position: relative;
  display: inline-grid;
  width: var(--miniatura-lado, 64px);
  height: var(--miniatura-lado, 64px);
  min-height: 0;
  flex: none;
  place-items: center;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--linha);
  border-radius: 12px;
  background: var(--superficie-2);
  color: var(--tinta-2);
  font-size: 24px;
}

.mdd.p-button:focus-visible {
  outline: 2px solid var(--p-primary-color);
  outline-offset: 2px;
}

.mdd__esqueleto,
.mdd__imagem {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.mdd__imagem {
  object-fit: cover;
}

.mdd__icone {
  position: relative;
}

/* O play no meio e a duração no canto: legíveis sobre qualquer pôster, nos dois temas. */
.mdd__play {
  position: absolute;
  inset-block-start: 50%;
  inset-inline-start: 50%;
  display: grid;
  width: 28px;
  height: 28px;
  place-items: center;
  border-radius: 999px;
  background: rgb(16 48 42 / 72%);
  color: #fff;
  transform: translate(-50%, -50%);
}

[dir='rtl'] .mdd__play {
  transform: translate(50%, -50%);
}

.mdd__duracao {
  position: absolute;
  inset-block-end: 4px;
  inset-inline-end: 4px;
  padding: 1px 5px;
  border-radius: 6px;
  background: rgb(16 48 42 / 72%);
  color: #fff;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  line-height: 1.4;
}
</style>
