<script setup lang="ts">
/**
 * Abrir o caixa (PJ-2ZCBI8, `POST /financeiro/caixa/abrir`): o fundo de troco contado na abertura
 * e, quando a clínica tem mais de uma gaveta, qual. O fundo fica fora do livro: não é receita.
 * Um caixa aberto por pessoa: `CAIXA_JA_ABERTO` (aberto em outra aba, por exemplo) leva ao caixa.
 */
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import Select from 'primevue/select'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import {
  centavosDeReais,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  abrirCaixa,
  FUNDO_DE_TROCO_MAX_CENTAVOS,
  listarContasFinanceiras,
  type ContaFinanceira,
  type SessaoDeCaixa,
} from '@/service/parceiro/financeiro-service'

const emit = defineEmits<{ aberto: [sessao: SessaoDeCaixa]; 'ja-aberto': [] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const { intl } = useDinheiro()

const fundo = ref<number | null>(null)
const gaveta = ref<string | null>(null)
const gavetas = ref<ContaFinanceira[]>([])
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const jaAberto = ref(false)

watch(aberta, async (agora) => {
  if (!agora) return
  fundo.value = null
  tentou.value = false
  erro.value = ''
  jaAberto.value = false

  try {
    const contas = await listarContasFinanceiras(parceiroQuery())
    gavetas.value = contas.filter((c) => c.tipo === 'CAIXA' && c.ativa)
    gaveta.value = gavetas.value.find((c) => c.padrao)?.id ?? gavetas.value[0]?.id ?? null
  } catch {
    /* Sem a lista, a API usa a gaveta padrão. */
    gavetas.value = []
    gaveta.value = null
  }
})

const opcoesDeGaveta = computed(() => gavetas.value.map((c) => ({ valor: c.id, rotulo: c.nome })))
const fundoInvalido = computed(() => tentou.value && fundo.value === null)

async function abrir() {
  tentou.value = true
  erro.value = ''
  const fundoDeTrocoCentavos = centavosDeReais(fundo.value)
  if (fundoDeTrocoCentavos === null) return

  salvando.value = true

  try {
    const sessao = await abrirCaixa(
      {
        fundoDeTrocoCentavos,
        ...(gavetas.value.length > 1 && gaveta.value ? { contaFinanceiraId: gaveta.value } : {}),
      },
      parceiroQuery(),
    )

    toast.add({ severity: 'success', summary: t('financeiro.caixa.abertoAviso'), life: 3000 })
    emit('aberto', sessao)
    aberta.value = false
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.caixa.erroAoAbrir'))
    erro.value = lido.mensagem
    jaAberto.value = lido.codigo === 'CAIXA_JA_ABERTO'
  } finally {
    salvando.value = false
  }
}

function verMeuCaixa() {
  emit('ja-aberto')
  aberta.value = false
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.caixa.abrirTitulo')"
    icone="ph ph-lock-key-open"
  >
    <form id="abrir-caixa" class="eg" novalidate @submit.prevent="abrir">
      <p class="eg__dica">{{ t('financeiro.caixa.abrirDica') }}</p>

      <div v-if="gavetas.length > 1" class="eg__secao">
        <label class="eg__rotulo" for="ac-gaveta">{{ t('financeiro.caixa.gaveta') }}</label>
        <Select
          v-model="gaveta"
          input-id="ac-gaveta"
          :options="opcoesDeGaveta"
          option-label="rotulo"
          option-value="valor"
          :disabled="salvando"
        />
      </div>

      <div class="eg__secao">
        <label class="eg__rotulo" for="ac-fundo">{{ t('financeiro.caixa.fundo') }}</label>
        <InputNumber
          v-model="fundo"
          input-id="ac-fundo"
          mode="currency"
          currency="BRL"
          :locale="intl()"
          :min="0"
          :max="FUNDO_DE_TROCO_MAX_CENTAVOS / 100"
          :invalid="fundoInvalido"
          :disabled="salvando"
          autofocus
        />
        <small v-if="fundoInvalido" class="eg__invalido">{{
          t('financeiro.caixa.fundoObrigatorio')
        }}</small>
        <p class="eg__dica">{{ t('financeiro.caixa.fundoDica') }}</p>
      </div>

      <div v-if="erro" class="ac__erro" role="alert">
        <p class="eg__erro">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
        </p>
        <Button
          v-if="jaAberto"
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-cash-register"
          :label="t('financeiro.caixa.verMeuCaixa')"
          @click="verMeuCaixa"
        />
      </div>
    </form>

    <template #pe>
      <Button
        type="button"
        :label="t('cadastro.cancelar')"
        severity="secondary"
        outlined
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="abrir-caixa"
        icon="ph ph-lock-key-open"
        :label="t('financeiro.caixa.abrir')"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.ac__erro {
  display: grid;
  gap: 0.6rem;
  justify-items: start;
}
</style>
