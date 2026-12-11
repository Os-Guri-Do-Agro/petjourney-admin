<script setup lang="ts">
/**
 * Uma versão publicada dos termos da casa, com o texto inteiro (spec B3,
 * `GET /parceiro/portal/hotel/termos/versoes/:versao`): para a casa reler uma versão anterior ou a
 * que um responsável aceitou no pedido. O esqueleto fica até a leitura voltar; o erro oferece
 * tentar de novo.
 *
 * Larga como a gaveta do pedido (40rem), para abrir por cima dela sem mudar o recuo da página.
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useRotulosDoQuestionario } from '@/components/hotel/questionario/useRotulosDoQuestionario'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  lerVersaoDosTermos,
  type VersaoDosTermosComTexto,
} from '@/service/parceiro/hotel-termos-service'

import LeituraDosTermos from './LeituraDosTermos.vue'

const props = defineProps<{ versao: number | null }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const rotulos = useRotulosDoQuestionario()
const { parceiroQuery } = useParceiroPortal()

const lida = ref<VersaoDosTermosComTexto | null>(null)
const lendo = ref(false)
const erro = ref('')
let leitura = 0

async function carregar() {
  const versao = props.versao
  if (versao === null) return
  const minha = ++leitura
  lendo.value = true
  erro.value = ''
  lida.value = null
  try {
    const resposta = await lerVersaoDosTermos(versao, parceiroQuery())
    if (minha === leitura) lida.value = resposta
  } catch (err) {
    if (minha === leitura)
      erro.value = lerErroDoCadastro(err, t('termosDoHotel.versao.erro')).mensagem
  } finally {
    if (minha === leitura) lendo.value = false
  }
}

watch(aberta, (agora) => {
  if (agora) void carregar()
})

const meta = computed(() => {
  const v = lida.value
  if (!v) return ''
  const quando = rotulos.quando(v.publicadoEm)
  return v.publicadoPorNome
    ? t('termosDoHotel.versao.metaPor', { versao: v.versao, quando, nome: v.publicadoPorNome })
    : t('termosDoHotel.versao.meta', { versao: v.versao, quando })
})

const titulo = computed(() =>
  props.versao === null
    ? t('termosDoHotel.titulo')
    : t('termosDoHotel.versao.titulo', { versao: props.versao }),
)
</script>

<template>
  <CadastroGaveta v-model:visible="aberta" :titulo="titulo" icone="ph ph-signature" largura="40rem">
    <div
      v-if="lendo"
      class="vt__esqueleto"
      aria-busy="true"
      :aria-label="t('termosDoHotel.versao.lendo')"
    >
      <Skeleton width="14rem" height="1.2rem" />
      <Skeleton width="10rem" height="0.85rem" />
      <Skeleton v-for="n in 6" :key="n" :width="n % 3 ? '100%' : '72%'" height="0.9rem" />
    </div>
    <div v-else-if="erro" class="vt__falhou" role="alert">
      <p class="eg__erro">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
      <Button
        type="button"
        severity="secondary"
        outlined
        icon="ph ph-arrow-clockwise"
        :label="t('casaDoHotel.tentarDeNovo')"
        @click="carregar"
      />
    </div>
    <LeituraDosTermos v-else-if="lida" :titulo="lida.titulo" :texto="lida.texto" :meta="meta" />

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('termosDoHotel.fechar')"
        @click="aberta = false"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.vt__esqueleto {
  display: grid;
  gap: 10px;
}

.vt__falhou {
  display: grid;
  justify-items: start;
  gap: 12px;
}
</style>
