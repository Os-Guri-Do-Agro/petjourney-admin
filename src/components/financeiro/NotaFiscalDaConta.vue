<script setup lang="ts">
/**
 * A nota fiscal da conta fechada (PJ-45LH65), ao lado dos valores: só aparece com a conta FECHADA e
 * para quem tem `fiscal.emitir` (quem monta decide). Mostra a última nota da conta (emitindo,
 * autorizada com o número, rejeitada com o motivo, cancelada) e, sem nota viva, "Emitir nota fiscal",
 * que abre a prévia.
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import EmitirNotaGaveta from '@/components/financeiro/EmitirNotaGaveta.vue'
import { SELO_DA_NOTA, tituloDaNota } from '@/components/financeiro/fiscal'
import { lerErroDoFinanceiro } from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { listarNotasDaConta, type NotaFiscal } from '@/service/parceiro/financeiro-fiscal-service'

const props = defineProps<{ conta: { id: string; numero: number } }>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoFinanceiro()

const notas = ref<NotaFiscal[]>([])
const carregando = ref(true)
const erro = ref('')
const gavetaAberta = ref(false)

async function carregar() {
  carregando.value = true
  erro.value = ''
  try {
    notas.value = (await listarNotasDaConta(props.conta.id, parceiroQuery())).itens
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.nota.erroAoLer')).mensagem
  } finally {
    carregando.value = false
  }
}

onMounted(() => void carregar())

const ultima = computed(() => notas.value[0] ?? null)
/** Nota emitindo ou autorizada segura a conta: não se emite outra. */
const temNotaViva = computed(() =>
  notas.value.some((n) => n.status === 'EMITINDO' || n.status === 'AUTORIZADA'),
)

function titulo(n: NotaFiscal) {
  return tituloDaNota({ ...n, comandaNumero: null }, t)
}

function meta(n: NotaFiscal) {
  if (n.status === 'EMITINDO' && n.emContingencia)
    return t('financeiro.nota.situacao.contingencia.texto')
  if (n.status === 'REJEITADA') return n.mensagemDoProvedor ?? ''
  if (n.status === 'AUTORIZADA' && n.emitidaEm) {
    return t('financeiro.nota.emitidaEm', { quando: rotulos.diaEHora(n.emitidaEm) })
  }
  if (n.status === 'CANCELADA' && n.canceladaEm) {
    return t('financeiro.nota.canceladaEm', { quando: rotulos.diaEHora(n.canceladaEm) })
  }
  return t('financeiro.nota.criadaEm', { quando: rotulos.diaEHora(n.criadoEm) })
}
</script>

<template>
  <section class="ui-folha ui-cartao" aria-labelledby="nfc-titulo" data-nota-da-conta>
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-invoice" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="nfc-titulo" class="ui-cartao__titulo">{{ t('financeiro.nota.daConta') }}</h2>
      </span>
    </header>

    <Skeleton v-if="carregando && !notas.length" width="100%" height="2.5rem" />

    <p v-else-if="erro" class="eg__erro" role="alert">
      <i class="ph ph-warning-circle" aria-hidden="true" />
      <span>{{ erro }}</span>
    </p>

    <ul v-else-if="ultima" class="ui-lista">
      <li :data-nota="ultima.id" :data-status="ultima.status">
        <RouterLink
          class="ui-linha ui-linha--clicavel nfc__linha"
          :to="`/clinica/notas-fiscais?nota=${encodeURIComponent(ultima.id)}`"
          data-abrir-nota
        >
          <span class="ui-linha__texto">
            <strong class="ui-linha__titulo nfc__titulo">
              {{ titulo(ultima) }}
              <span class="ui-selo" :class="SELO_DA_NOTA[ultima.status]">{{
                t(`financeiro.nota.status.${ultima.status}`)
              }}</span>
            </strong>
            <span class="ui-linha__meta">{{ meta(ultima) }}</span>
          </span>
          <i class="ph ph-caret-right ui-linha__seta" aria-hidden="true" />
        </RouterLink>
      </li>
    </ul>

    <p v-else class="eg__dica">{{ t('financeiro.nota.semNota') }}</p>

    <Button
      v-if="!carregando && !erro && !temNotaViva"
      type="button"
      icon="ph ph-invoice"
      :label="t('financeiro.nota.botao')"
      class="nfc__emitir"
      data-emitir-nota
      @click="gavetaAberta = true"
    />

    <EmitirNotaGaveta v-model:visible="gavetaAberta" :conta="conta" @mudou="carregar" />
  </section>
</template>

<style scoped>
.nfc__titulo {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.nfc__emitir {
  justify-self: stretch;
}
</style>
