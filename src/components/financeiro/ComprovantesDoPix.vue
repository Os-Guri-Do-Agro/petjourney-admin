<script setup lang="ts">
/**
 * Os comprovantes da cobrança Pix (PJ-KHXYOS, guia "Pix sem provedor e recibo", seção 4).
 *
 * A prova de que o dinheiro caiu: o print do app do banco (JPG, PNG, WEBP) ou o PDF do extrato,
 * até 10 MB e 5 por cobrança, na cobrança pendente ou confirmada. A lista mostra cada um, e "Abrir"
 * pede um link de 15 minutos (que não fica guardado na tela). Com 5, o botão de anexar some.
 * Na cobrança cancelada ou vencida (`somenteLeitura`), só a lista, e só se houver algum.
 */
import Button from 'primevue/button'
import FileUpload, { type FileUploadUploaderEvent } from 'primevue/fileupload'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDoFinanceiro } from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  anexarComprovantePix,
  COMPROVANTES_POR_COBRANCA,
  listarComprovantesPix,
  TIPOS_DE_COMPROVANTE,
  urlDoComprovantePix,
  type ComprovanteDePix,
} from '@/service/parceiro/financeiro-pix-service'
import { abrirAbaVazia, levarAoArquivo } from '@/utils/arquivo-assinado'

const props = defineProps<{
  cobrancaId: string
  /** A cobrança não aceita mais comprovante (cancelada ou vencida): só a lista. */
  somenteLeitura?: boolean
}>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoFinanceiro()

const itens = ref<ComprovanteDePix[]>([])
const enviando = ref(false)
const abrindo = ref<string | null>(null)
const erro = ref('')

/* O `clear()` existe no FileUpload, mas o tipo do PrimeVue só declara o `upload()`. */
const escolha = ref<{ clear: () => void } | null>(null)

async function carregar() {
  try {
    itens.value = (await listarComprovantesPix(props.cobrancaId, parceiroQuery())).itens
  } catch {
    itens.value = []
  }
}

watch(
  () => props.cobrancaId,
  () => {
    itens.value = []
    erro.value = ''
    void carregar()
  },
  { immediate: true },
)

const podeAnexar = computed(() => itens.value.length < COMPROVANTES_POR_COBRANCA)

async function aoEscolher(evento: FileUploadUploaderEvent) {
  const arquivo = Array.isArray(evento.files) ? evento.files[0] : evento.files
  escolha.value?.clear()
  if (!arquivo || enviando.value) return
  enviando.value = true
  erro.value = ''

  try {
    const novo = await anexarComprovantePix(props.cobrancaId, arquivo, parceiroQuery())
    itens.value = [...itens.value, novo]
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.comprovantePix.erro')).mensagem
  } finally {
    enviando.value = false
  }
}

/**
 * O link assinado vem com `?download` (o arquivo baixaria): sem ele, o mesmo link abre a imagem ou
 * o PDF na aba, como o guia pede.
 */
function paraAbrirNaAba(url: string) {
  try {
    const endereco = new URL(url)
    endereco.searchParams.delete('download')
    return endereco.toString()
  } catch {
    return url
  }
}

/** O link vale 15 minutos e não fica guardado: a aba abre no toque e recebe o endereço depois. */
async function abrir(comprovante: ComprovanteDePix) {
  abrindo.value = comprovante.id
  const janela = abrirAbaVazia()
  try {
    const { url } = await urlDoComprovantePix(props.cobrancaId, comprovante.id, parceiroQuery())
    levarAoArquivo(janela, paraAbrirNaAba(url))
  } catch (err) {
    janela?.close()
    erro.value = lerErroDoFinanceiro(err, t('financeiro.comprovantePix.erroAoAbrir')).mensagem
  } finally {
    abrindo.value = null
  }
}

function tamanho(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`
}
</script>

<template>
  <section
    v-if="!somenteLeitura || itens.length"
    class="cpv"
    aria-labelledby="cpv-titulo"
    data-comprovantes
  >
    <h4 id="cpv-titulo" class="cpv__titulo">
      {{
        t('financeiro.comprovantePix.titulo', {
          n: itens.length,
          max: COMPROVANTES_POR_COBRANCA,
        })
      }}
    </h4>

    <ul v-if="itens.length" class="cpv__lista">
      <li v-for="(c, i) in itens" :key="c.id" class="cpv__item" data-comprovante>
        <i
          :class="c.mime === 'application/pdf' ? 'ph ph-file-pdf' : 'ph ph-image'"
          aria-hidden="true"
        />
        <span class="cpv__texto">
          {{ t('financeiro.comprovantePix.item', { n: i + 1 }) }}
          <small>{{ rotulos.diaEHora(c.enviadoEm) }} · {{ tamanho(c.bytes) }}</small>
        </span>
        <Button
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-arrow-square-out"
          :label="t('financeiro.comprovantePix.abrir')"
          :loading="abrindo === c.id"
          data-abrir-comprovante
          @click="abrir(c)"
        />
      </li>
    </ul>

    <template v-if="somenteLeitura" />
    <div v-else-if="podeAnexar" class="cpv__anexar">
      <FileUpload
        ref="escolha"
        mode="basic"
        :accept="TIPOS_DE_COMPROVANTE.join(',')"
        auto
        custom-upload
        choose-icon="ph ph-paperclip"
        :choose-label="t('financeiro.comprovantePix.anexar')"
        :disabled="enviando"
        data-anexar-comprovante
        @uploader="aoEscolher"
      />
      <small class="eg__dica">{{ t('financeiro.comprovantePix.dica') }}</small>
    </div>
    <p v-else class="eg__dica" data-limite>{{ t('financeiro.comprovantePix.limite') }}</p>

    <p v-if="erro" class="eg__erro" role="alert" data-erro-comprovante>
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erro }}</span>
    </p>
  </section>
</template>

<style scoped>
.cpv {
  display: grid;
  gap: 0.5rem;
  justify-self: stretch;
  padding-top: 0.75rem;
  border-top: 1px solid var(--linha);
  text-align: start;
}

.cpv__titulo {
  margin: 0;
  font-size: 0.9rem;
  color: var(--tinta-2);
}

.cpv__lista {
  display: grid;
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.cpv__item {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.6rem;
  padding: 0.5rem 0.65rem;
  border-radius: 0.75rem;
  background: var(--superficie-2);
}

.cpv__texto {
  display: grid;
  font-weight: 600;
}

.cpv__texto small {
  color: var(--tinta-2);
  font-weight: 400;
}

.cpv__anexar {
  display: grid;
  gap: 0.3rem;
  justify-items: start;
}
</style>
