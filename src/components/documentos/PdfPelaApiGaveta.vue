<script setup lang="ts">
/**
 * O visualizador do PDF que só se lê pela API (ttl-nao-e-teto, PJ-V7KGUO): o do documento anulado
 * e o da receita cancelada. A rota exige o token, então nada de `<a href>` nem `window.open`: o
 * arquivo vem por fetch (`baixar`), vira um object URL e aparece no iframe.
 *
 * Um pedido por abertura: o blob fica enquanto a gaveta está aberta, e o endereço é revogado ao
 * fechar. Nada vai para cache nem para o localStorage (a resposta é `no-store`).
 *
 * O 429 `OCUPADO` mostra a frase da API e "Tentar de novo": a tela nunca repete sozinha.
 */
import Button from 'primevue/button'
import { onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'

import { lerErroDoPdf, type ErroDoPdf } from './pdf-pela-api'

const props = defineProps<{
  titulo: string
  /** A situação, no selo: "Anulado", "Cancelada". */
  selo: string
  /** Depois do selo, quando e como: "em 12 de dezembro de 2026". */
  quando?: string
  motivo?: string | null
  /** Busca o arquivo; `null` enquanto não há o que abrir. */
  baixar: (() => Promise<Blob>) | null
}>()

const visible = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()

const endereco = ref<string | null>(null)
const carregando = ref(false)
const erro = ref<ErroDoPdf | null>(null)

/* O leitor do navegador sem a coluna de miniaturas e na largura da folha: a gaveta já é estreita. */
function naFolha(url: string) {
  return `${url}#navpanes=0&view=FitH`
}

/* Cada abertura tem a sua vez: a resposta que chega depois de fechar (ou de trocar) se descarta. */
let vez = 0

function revogar() {
  vez++
  if (endereco.value) URL.revokeObjectURL(endereco.value)
}

/* Depois da animação de fechar: o iframe sai junto, sem piscar vazio enquanto a gaveta desliza. */
function esvaziar() {
  if (visible.value) return
  endereco.value = null
  erro.value = null
  carregando.value = false
}

async function carregar() {
  const baixar = props.baixar
  if (!baixar) return
  revogar()
  endereco.value = null
  erro.value = null
  const minha = vez
  carregando.value = true
  try {
    const pdf = await baixar()
    if (minha !== vez) return
    endereco.value = URL.createObjectURL(pdf)
  } catch (err) {
    if (minha !== vez) return
    erro.value = lerErroDoPdf(err, {
      naoEncontrado: t('documentos.pdfPelaApi.naoEncontrado'),
      emInstantes: t('documentos.pdfPelaApi.emInstantes'),
      generico: t('documentos.erro.pdf'),
    })
  } finally {
    if (minha === vez) carregando.value = false
  }
}

/* Abriu, ou trocou de arquivo com a gaveta aberta (ela não cobre a lista): um pedido. Fechou: revoga. */
watch(
  () => [visible.value, props.baixar] as const,
  ([aberta, baixar], antes) => {
    if (!aberta) {
      if (antes?.[0]) revogar()
      return
    }
    if (baixar && (!antes?.[0] || baixar !== antes[1])) void carregar()
  },
  { immediate: true },
)

onBeforeUnmount(revogar)
</script>

<template>
  <CadastroGaveta
    v-model:visible="visible"
    :titulo="titulo"
    icone="ph ph-file-pdf"
    largura="52rem"
    class="pv-gaveta"
    @fechou="esvaziar"
  >
    <div class="pv">
      <p class="pv__situacao">
        <span class="ui-selo">{{ selo }}</span>
        <span v-if="quando">{{ quando }}</span>
      </p>
      <p v-if="motivo" class="eg__dica pv__motivo">
        {{ t('documentos.pdfPelaApi.motivo', { motivo }) }}
      </p>

      <div class="pv__folha" :aria-busy="carregando">
        <iframe v-if="endereco" :src="naFolha(endereco)" :title="titulo" class="pv__pdf" />
        <p v-else-if="carregando" class="pv__nota">
          <i class="ph ph-spinner pv__girando" aria-hidden="true" />
          {{ t('documentos.pdfPelaApi.abrindo') }}
        </p>
        <div v-else-if="erro" class="pv__erro" role="alert">
          <p class="pv__erro-texto">
            <i class="ph ph-warning-circle" aria-hidden="true" />
            {{ erro.mensagem }}
          </p>
          <Button
            v-if="erro.tentarDeNovo"
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-arrow-clockwise"
            :label="t('documentos.pdfPelaApi.tentarDeNovo')"
            @click="carregar"
          />
        </div>
      </div>
    </div>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('documentos.pdfPelaApi.fechar')"
        @click="visible = false"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
/* A folha fica com a altura que sobra, com motivo curto ou longo (até 500 letras). */
.pv {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.pv__situacao {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
}

.pv__motivo {
  overflow-wrap: anywhere;
}

.pv__folha {
  flex: 1;
  display: grid;
  place-items: center;
  min-height: 20rem;
  border: 1px solid var(--linha);
  border-radius: 12px;
  background: var(--superficie-2);
  overflow: hidden;
}

.pv__pdf {
  width: 100%;
  height: 100%;
  border: 0;
}

.pv__nota,
.pv__erro-texto {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 13.5px;
  line-height: 1.5;
}

.pv__erro {
  display: grid;
  justify-items: center;
  gap: 12px;
  max-width: 26rem;
  padding: 24px;
  text-align: start;
}

.pv__erro-texto {
  color: var(--risco-tinta);
}

.pv__erro-texto i {
  margin-top: 3px;
}

.pv__girando {
  animation: pv-girar 0.9s linear infinite;
}

@keyframes pv-girar {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .pv__girando {
    animation: none;
  }
}
</style>

<style>
/* O conteúdo da gaveta vira coluna: a `.eg` (e com ela a folha do PDF) estica até o pé. */
.pv-gaveta .p-drawer-content {
  display: flex;
  flex-direction: column;
}

.pv-gaveta .p-drawer-content > .eg {
  flex: 1;
  min-height: 0;
}
</style>
