<script setup lang="ts">
/**
 * O boleto e a nota da conta a pagar (PJ-KVI0J5, guia "contas a pagar, DRE e fluxo"): PDF, JPG ou
 * PNG, até 10 MB e 5 por conta, junto da conta para pagar e para o contador.
 *
 * A lista vem com a conta. "Abrir" pede um link curto na hora (que não fica guardado na tela) e
 * abre o arquivo na aba; "Remover" tira o anexo; "Anexar" manda o arquivo, e a recusa da API
 * (tipo, tamanho, pixels, ilegível, o sexto anexo) aparece no campo. Com 5, o botão de anexar some;
 * a conta cancelada só deixa ver.
 */
import Button from 'primevue/button'
import FileUpload, { type FileUploadUploaderEvent } from 'primevue/fileupload'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDoFinanceiro } from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  anexarNaContaAPagar,
  ANEXOS_POR_CONTA_A_PAGAR,
  removerAnexoDaContaAPagar,
  TAMANHO_MAX_DO_ANEXO_A_PAGAR,
  TIPOS_DE_ANEXO_A_PAGAR,
  urlDoAnexoDaContaAPagar,
  type AnexoDaContaAPagar,
} from '@/service/parceiro/financeiro-a-pagar-service'
import { abrirAbaVazia, levarAoArquivo, paraAbrirNaAba } from '@/utils/arquivo-assinado'

const props = defineProps<{
  contaId: string
  anexos: AnexoDaContaAPagar[]
  /** Quem gere o financeiro, com a conta não cancelada: anexa e remove. */
  podeMexer: boolean
}>()
const emit = defineEmits<{ mudou: [anexos: AnexoDaContaAPagar[]] }>()

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoFinanceiro()

const itens = ref<AnexoDaContaAPagar[]>([...props.anexos])
watch(
  () => props.anexos,
  (agora) => (itens.value = [...agora]),
)

const enviando = ref(false)
const abrindo = ref<string | null>(null)
const removendo = ref<string | null>(null)
const erro = ref('')
const motivo = ref('')

/* O `clear()` existe no FileUpload, mas o tipo do PrimeVue só declara o `upload()`. */
const escolha = ref<{ clear: () => void } | null>(null)

const podeAnexar = computed(() => props.podeMexer && itens.value.length < ANEXOS_POR_CONTA_A_PAGAR)

const MOTIVOS = ['TIPO', 'TAMANHO', 'PIXELS', 'ILEGIVEL', 'ANEXOS_DEMAIS']

function lerErro(err: unknown, generico: string) {
  const lido = lerErroDoFinanceiro(err, generico)
  erro.value = lido.mensagem
  const reason = lido.reason || String(lido.detalhes.reason ?? '')
  motivo.value =
    lido.codigo === 'ANEXO_FINANCEIRO_INVALIDO' && MOTIVOS.includes(reason)
      ? t(`financeiro.aPagar.anexos.motivo.${reason}`)
      : lido.codigo === 'IMAGEM_GRANDE_DEMAIS'
        ? t('financeiro.aPagar.anexos.motivo.PIXELS')
        : ''
}

async function aoEscolher(evento: FileUploadUploaderEvent) {
  const arquivo = Array.isArray(evento.files) ? evento.files[0] : evento.files
  escolha.value?.clear()
  if (!arquivo || enviando.value) return
  erro.value = ''
  motivo.value = ''
  /* Mais de 10 MB nem sobe: a API recusaria depois de receber tudo. */
  if (arquivo.size > TAMANHO_MAX_DO_ANEXO_A_PAGAR) {
    erro.value = t('financeiro.aPagar.anexos.grandeDemais', { nome: arquivo.name })
    return
  }
  enviando.value = true
  try {
    const novo = await anexarNaContaAPagar(props.contaId, arquivo, parceiroQuery())
    itens.value = [...itens.value, novo]
    emit('mudou', itens.value)
    toast.add({ severity: 'success', summary: t('financeiro.aPagar.anexos.anexado'), life: 3000 })
  } catch (err) {
    lerErro(err, t('financeiro.aPagar.anexos.erro'))
  } finally {
    enviando.value = false
  }
}

/** O link vale pouco e não fica guardado: a aba abre no toque e recebe o endereço depois. */
async function abrir(anexo: AnexoDaContaAPagar) {
  abrindo.value = anexo.id
  const janela = abrirAbaVazia()
  try {
    const { url } = await urlDoAnexoDaContaAPagar(props.contaId, anexo.id, parceiroQuery())
    levarAoArquivo(janela, paraAbrirNaAba(url))
  } catch (err) {
    janela?.close()
    lerErro(err, t('financeiro.aPagar.anexos.erroAoAbrir'))
  } finally {
    abrindo.value = null
  }
}

async function remover(anexo: AnexoDaContaAPagar) {
  removendo.value = anexo.id
  erro.value = ''
  motivo.value = ''
  try {
    await removerAnexoDaContaAPagar(props.contaId, anexo.id, parceiroQuery())
    itens.value = itens.value.filter((a) => a.id !== anexo.id)
    emit('mudou', itens.value)
    toast.add({ severity: 'success', summary: t('financeiro.aPagar.anexos.removido'), life: 3000 })
  } catch (err) {
    lerErro(err, t('financeiro.aPagar.anexos.erroAoRemover'))
  } finally {
    removendo.value = null
  }
}

function tamanho(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`
}
</script>

<template>
  <section class="eg__grupo acp" aria-labelledby="acp-titulo" data-anexos>
    <h3 id="acp-titulo" class="eg__grupo-titulo">
      {{ t('financeiro.aPagar.anexos.titulo', { n: itens.length, max: ANEXOS_POR_CONTA_A_PAGAR }) }}
    </h3>

    <ul v-if="itens.length" class="acp__lista">
      <li v-for="anexo in itens" :key="anexo.id" class="acp__item" :data-anexo="anexo.nomeArquivo">
        <i
          :class="anexo.mime === 'application/pdf' ? 'ph ph-file-pdf' : 'ph ph-image'"
          aria-hidden="true"
        />
        <span class="acp__texto">
          <span class="acp__nome">{{ anexo.nomeArquivo }}</span>
          <small>{{ rotulos.diaEHora(anexo.enviadoEm) }} · {{ tamanho(anexo.tamanhoBytes) }}</small>
        </span>
        <span class="acp__acoes">
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-arrow-square-out"
            :label="t('financeiro.comprovantePix.abrir')"
            :loading="abrindo === anexo.id"
            data-abrir-anexo
            @click="abrir(anexo)"
          />
          <Button
            v-if="podeMexer"
            type="button"
            size="small"
            severity="danger"
            outlined
            icon="ph ph-trash"
            :aria-label="t('financeiro.aPagar.anexos.remover', { nome: anexo.nomeArquivo })"
            :loading="removendo === anexo.id"
            data-remover-anexo
            @click="remover(anexo)"
          />
        </span>
      </li>
    </ul>
    <p v-else class="eg__dica">{{ t('financeiro.aPagar.anexos.vazio') }}</p>

    <div v-if="podeAnexar" class="acp__anexar">
      <FileUpload
        ref="escolha"
        mode="basic"
        :accept="TIPOS_DE_ANEXO_A_PAGAR.join(',')"
        auto
        custom-upload
        choose-icon="ph ph-paperclip"
        :choose-label="t('financeiro.aPagar.anexos.anexar')"
        :disabled="enviando"
        data-anexar
        @uploader="aoEscolher"
      />
      <small class="eg__dica">{{ t('financeiro.aPagar.anexos.dica') }}</small>
    </div>
    <p v-else-if="podeMexer" class="eg__dica" data-limite>
      {{ t('financeiro.aPagar.anexos.limite') }}
    </p>

    <div v-if="erro" class="acp__erro" role="alert" data-erro-anexo>
      <p class="eg__erro">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
      <p v-if="motivo" class="eg__dica" data-motivo>{{ motivo }}</p>
    </div>
  </section>
</template>

<style scoped>
.acp__lista {
  display: grid;
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.acp__item {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.6rem;
  padding: 0.5rem 0.65rem;
  border-radius: 0.75rem;
  background: var(--superficie-2);
}

.acp__texto {
  display: grid;
  min-width: 0;
}

.acp__nome {
  overflow: hidden;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.acp__texto small {
  color: var(--tinta-2);
}

.acp__acoes {
  display: inline-flex;
  gap: 0.35rem;
}

.acp__anexar {
  display: grid;
  gap: 0.3rem;
  justify-items: start;
}

.acp__erro {
  display: grid;
  gap: 0.3rem;
}
</style>
