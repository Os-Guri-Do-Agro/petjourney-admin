<script setup lang="ts">
/**
 * O logo da empresa (perfil da empresa, 16/12/2026): aparece para os responsáveis no perfil da
 * casa no app, na página pública e nos convites, e no topo do menu do portal.
 *
 * O quadro mostra o logo inteiro sobre branco (`contain`: logo de empresa é feito para fundo claro
 * e vem em qualquer proporção, sem recorte); sem logo, as iniciais da casa no lugar. Só o DONO
 * envia, troca e tira (`podeEditar`). A API reduz a imagem antes de gravar (lacuna D49, rota pedida
 * ao Nicolas): até ela chegar, o envio responde 404 e a tela diz isso em vez de um erro genérico.
 */
import Button from 'primevue/button'
import FileUpload, { type FileUploadSelectEvent } from 'primevue/fileupload'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import {
  LOGO_ACEITO,
  TETOS_DO_LOGO,
  ehLogoAceito,
  enviarLogo,
  removerLogo,
  semRotaDoLogo,
} from '@/service/parceiro/estabelecimento-service'
import { ehImagemGrandeDemais, excessoDoArquivo } from '@/service/parceiro/upload-de-imagem'

const props = defineProps<{
  logoUrl: string | null
  nome: string
  podeEditar: boolean
  parceiroId?: string
}>()

const emit = defineEmits<{ trocado: [logoUrl: string | null] }>()

const { t } = useI18n()
const toast = useToast()

/**
 * O FileUpload escondido: `choose` abre a escolha do arquivo; `clear` limpa a cada escolha, para a
 * mesma imagem poder ir de novo.
 */
const envio = ref<{ choose: () => void; clear: () => void } | null>(null)
const ocupado = ref<'enviando' | 'tirando' | null>(null)
const problema = ref('')
/** O endereço não abriu (arquivo apagado, rede): as iniciais voltam no lugar. */
const falhou = ref(false)

watch(
  () => props.logoUrl,
  () => {
    falhou.value = false
  },
)

const comLogo = computed(() => Boolean(props.logoUrl) && !falhou.value)

/** Até duas letras do nome, pulando as ligações ("Clínica e Hotel Demo" vira "CH"). */
const iniciais = computed(() => {
  const ligacoes = new Set(['e', 'de', 'da', 'do', 'das', 'dos', '&', '-'])
  const palavras = props.nome
    .trim()
    .split(/\s+/)
    .filter((p) => p && !ligacoes.has(p.toLocaleLowerCase()))
  const letra = (p?: string) => (p ? (Array.from(p)[0] ?? '') : '')

  return (
    palavras.length > 1 ? letra(palavras[0]) + letra(palavras[1]) : letra(palavras[0])
  ).toLocaleUpperCase()
})

const params = computed(() => (props.parceiroId ? { parceiroId: props.parceiroId } : undefined))

async function escolher(evento: FileUploadSelectEvent) {
  const arquivo = (evento.files as File[] | undefined)?.[0]
  envio.value?.clear()
  if (!arquivo || ocupado.value) return
  problema.value = ''

  if (!ehLogoAceito(arquivo)) {
    problema.value = t('parceiro.estabelecimento.logo.tipo')
    return
  }

  const excesso = excessoDoArquivo(arquivo, TETOS_DO_LOGO)

  if (excesso) {
    problema.value = excesso.jpeg
      ? t('parceiro.estabelecimento.logo.grandeForaDoJpeg', { n: excesso.teto, jpeg: excesso.jpeg })
      : t('parceiro.estabelecimento.logo.grande', { n: excesso.teto })
    return
  }

  ocupado.value = 'enviando'

  try {
    const { logoUrl } = await enviarLogo(arquivo, params.value)
    emit('trocado', logoUrl)
    toast.add({
      severity: 'success',
      summary: t(
        props.logoUrl
          ? 'parceiro.estabelecimento.logo.trocado'
          : 'parceiro.estabelecimento.logo.enviado',
      ),
      life: 3500,
    })
  } catch (err) {
    // O 422 IMAGEM_GRANDE_DEMAIS e os outros trazem a mensagem da API, já no idioma da sessão.
    problema.value = semRotaDoLogo(err)
      ? t('parceiro.estabelecimento.logo.semRota')
      : ehImagemGrandeDemais(err) || err instanceof Error
        ? err.message
        : t('parceiro.estabelecimento.toast.erro')
  } finally {
    ocupado.value = null
  }
}

async function tirar() {
  if (ocupado.value) return
  problema.value = ''
  ocupado.value = 'tirando'

  try {
    await removerLogo(params.value)
    emit('trocado', null)
    toast.add({
      severity: 'success',
      summary: t('parceiro.estabelecimento.logo.tirado'),
      life: 3500,
    })
  } catch (err) {
    problema.value = semRotaDoLogo(err)
      ? t('parceiro.estabelecimento.logo.semRota')
      : err instanceof Error
        ? err.message
        : t('parceiro.estabelecimento.toast.erro')
  } finally {
    ocupado.value = null
  }
}
</script>

<template>
  <div class="logo">
    <div
      class="logo__quadro"
      :class="{ 'logo__quadro--vazio': !comLogo }"
      role="img"
      :aria-label="t('parceiro.estabelecimento.logo.alt', { nome })"
      :aria-busy="ocupado ? true : undefined"
    >
      <img v-if="comLogo" :src="logoUrl!" alt="" @error="falhou = true" />
      <span v-else aria-hidden="true">{{ iniciais }}</span>
      <span v-if="ocupado" class="logo__ocupado" aria-hidden="true">
        <i class="ph ph-circle-notch ph-spin" />
      </span>
    </div>

    <div class="logo__texto">
      <p class="logo__onde">{{ t('parceiro.estabelecimento.logo.onde') }}</p>
      <p class="logo__dica">{{ t('parceiro.estabelecimento.logo.dica') }}</p>

      <div v-if="podeEditar" class="logo__acoes">
        <!-- O FileUpload só escolhe o arquivo, escondido: o modo básico escreve "Nenhum arquivo
             escolhido" ao lado do botão, e aqui o arquivo sobe na hora em que é escolhido. -->
        <FileUpload
          ref="envio"
          mode="basic"
          :accept="LOGO_ACEITO"
          custom-upload
          :disabled="ocupado !== null"
          @select="escolher"
        />
        <Button
          :label="
            t(
              comLogo
                ? 'parceiro.estabelecimento.logo.trocar'
                : 'parceiro.estabelecimento.logo.enviar',
            )
          "
          icon="ph ph-upload-simple"
          severity="secondary"
          outlined
          size="small"
          :loading="ocupado === 'enviando'"
          :disabled="ocupado === 'tirando'"
          @click="envio?.choose()"
        />
        <Button
          v-if="logoUrl"
          :label="t('parceiro.estabelecimento.logo.tirar')"
          icon="ph ph-trash"
          severity="secondary"
          text
          size="small"
          :loading="ocupado === 'tirando'"
          :disabled="ocupado === 'enviando'"
          @click="tirar"
        />
      </div>

      <p v-if="problema" class="logo__problema" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        {{ problema }}
      </p>
    </div>
  </div>
</template>

<style scoped>
.logo {
  display: flex;
  align-items: flex-start;
  gap: 20px;
}

.logo__quadro {
  position: relative;
  display: grid;
  flex: none;
  width: 96px;
  height: 96px;
  overflow: hidden;
  place-items: center;
  border: 1px solid var(--linha-suave);
  border-radius: 22px;
  /* Logo de empresa é desenhado para fundo claro: branco também no tema escuro. */
  background: #fff;
}

.logo__quadro img {
  width: 80px;
  height: 80px;
  object-fit: contain;
}

.logo__quadro--vazio {
  border-color: transparent;
  background: var(--salvia);
  color: var(--sobre-salvia);
  font-size: 30px;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.logo__ocupado {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: rgb(255 255 255 / 72%);
  color: var(--tinta);
  font-size: 24px;
}

.logo__texto {
  display: grid;
  min-width: 0;
  gap: 4px;
}

.logo__onde {
  margin: 0;
  color: var(--tinta);
  font-size: 14.5px;
  line-height: 1.45;
}

.logo__dica {
  margin: 0;
  color: var(--tinta-2);
  font-size: 13px;
}

.logo__acoes {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}

/* O FileUpload só serve para escolher o arquivo: o botão dele, e o "Nenhum arquivo escolhido", não aparecem. */
.logo__acoes :deep(.p-fileupload) {
  display: none;
}

.logo__problema {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 6px 0 0;
  color: var(--risco-tinta);
  font-size: 13px;
  line-height: 1.4;
}

.logo__problema i {
  margin-top: 2px;
}
</style>
