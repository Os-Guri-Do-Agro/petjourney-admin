<script setup lang="ts">
/**
 * O detalhe da cobrança Pix pelo link (`?pix=<id>`), do painel "Pix aguardando confirmação" e da
 * lista de cobranças (PJ-CNIY09, guia "Pix sem provedor e recibo", seção 5): a gaveta do Pix na
 * situação da cobrança e, depois de confirmar, "Mandar recibo" com a conta dela (lida na hora,
 * porque a lista não traz o cliente).
 */
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import CobrarPixGaveta from '@/components/financeiro/CobrarPixGaveta.vue'
import MandarReciboGaveta from '@/components/financeiro/MandarReciboGaveta.vue'
import { lerErroDoFinanceiro } from '@/components/financeiro/regras-do-financeiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  obterConta,
  type ContaDoCliente,
  type RecebimentoDaConta,
} from '@/service/parceiro/financeiro-service'

const emit = defineEmits<{
  /** Confirmada ou cancelada: quem lista relê. */
  mudou: []
}>()

const { t } = useI18n()
const toast = useToast()
const route = useRoute()
const router = useRouter()
const { parceiroQuery } = useParceiroPortal()

const idNoLink = computed(() =>
  typeof route.query.pix === 'string' && route.query.pix ? route.query.pix : null,
)

/* O id fica depois de fechar: a gaveta termina de fechar com a mesma cobrança. */
const cobrancaId = ref<string | null>(idNoLink.value)
watch(idNoLink, (id) => {
  if (id) cobrancaId.value = id
})

const aberta = computed({
  get: () => Boolean(idNoLink.value),
  set: (valor: boolean) => {
    if (valor) return
    const query = { ...route.query }
    delete query.pix
    void router.replace({ query })
  },
})

/* ------------------------------------------------------------------------- mandar recibo */

const mandarAberta = ref(false)
const contaDoRecibo = ref<Pick<
  ContaDoCliente,
  'id' | 'numero' | 'clienteId' | 'clienteNome'
> | null>(null)
const pagamento = ref<RecebimentoDaConta | null>(null)
let contaPedida: Promise<boolean> | null = null

async function carregarConta(id: string) {
  try {
    const conta = await obterConta(id, parceiroQuery())
    contaDoRecibo.value = {
      id: conta.id,
      numero: conta.numero,
      clienteId: conta.clienteId,
      clienteNome: conta.clienteNome,
    }
    return true
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: lerErroDoFinanceiro(err, t('financeiro.listaPix.erroDaConta')).mensagem,
      life: 5000,
    })
    return false
  }
}

function aoMandarRecibo(feito: {
  id: string
  forma: 'PIX'
  valorCentavos: number
  comandaId: string | null
}) {
  if (!feito.comandaId) return
  pagamento.value = feito as unknown as RecebimentoDaConta
  contaPedida = carregarConta(feito.comandaId)
}

/** A gaveta do recibo abre depois que a do Pix termina de fechar (e a conta chegou). */
async function aoFechar() {
  const pedida = contaPedida
  contaPedida = null
  if (pedida && (await pedida)) mandarAberta.value = true
}
</script>

<template>
  <CobrarPixGaveta
    v-if="cobrancaId"
    v-model:visible="aberta"
    :cobranca-id="cobrancaId"
    @confirmada="emit('mudou')"
    @cancelada="emit('mudou')"
    @mandar-recibo="aoMandarRecibo"
    @fechou="aoFechar"
  />
  <MandarReciboGaveta
    v-if="contaDoRecibo"
    v-model:visible="mandarAberta"
    :conta="contaDoRecibo"
    :pagamento="pagamento"
  />
</template>
