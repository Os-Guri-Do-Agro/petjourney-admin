<script setup lang="ts">
/**
 * O artigo de ajuda pelo endereço (`/ajuda/<slug>`, PJ-4QWZV3): o slug nunca muda depois de
 * publicado, então o link guardado continua abrindo. O artigo despublicado mostra "Este artigo não
 * está mais disponível" (a frase da API) e a busca, que leva à central com o que foi digitado.
 *
 * Um assunto, uma caixa: o artigo inteiro numa caixa em véu.
 */
import IconField from 'primevue/iconfield'
import InputIcon from 'primevue/inputicon'
import InputText from 'primevue/inputtext'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRouter } from 'vue-router'

import UiPagina from '@/components/ui/UiPagina.vue'

import ArtigoDaAjuda from './ArtigoDaAjuda.vue'

defineProps<{ slug: string }>()

const { t } = useI18n()
const router = useRouter()

const busca = ref('')

function buscar() {
  const termo = busca.value.trim()
  void router.push({ path: '/ajuda', query: termo ? { busca: termo } : {} })
}

function abrirOutro(slug: string) {
  void router.push(`/ajuda/${encodeURIComponent(slug)}`)
}
</script>

<template>
  <UiPagina
    class="pagina-do-artigo"
    :titulo="t('ajudaDoPortal.central.titulo')"
    icone="ph ph-question"
    sem-abas
  >
    <template #voltar>
      <RouterLink to="/ajuda" class="pda__voltar">
        <i class="ph ph-arrow-left" aria-hidden="true" />
        {{ t('ajudaDoPortal.artigo.voltarACentral') }}
      </RouterLink>
    </template>

    <section class="ui-folha ui-cartao pda">
      <ArtigoDaAjuda :slug="slug" tela-de-origem="ajuda" @abrir-artigo="abrirOutro">
        <template #busca>
          <form class="pda__busca" role="search" @submit.prevent="buscar">
            <IconField>
              <InputIcon class="ph ph-magnifying-glass" />
              <InputText
                v-model="busca"
                type="search"
                :maxlength="120"
                :placeholder="t('ajudaDoPortal.busca.placeholder')"
                :aria-label="t('ajudaDoPortal.busca.placeholder')"
              />
            </IconField>
          </form>
        </template>
      </ArtigoDaAjuda>
    </section>
  </UiPagina>
</template>

<style scoped>
.pda {
  padding: 24px 28px;
}

.pda__busca,
.pda__busca :deep(.p-iconfield),
.pda__busca :deep(input) {
  width: 100%;
}

.pda__voltar {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--tinta-2);
  font-size: 13.5px;
  text-decoration: none;
}

.pda__voltar:hover {
  color: var(--tinta);
}
</style>
