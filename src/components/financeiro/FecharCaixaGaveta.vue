<script setup lang="ts">
/**
 * Fechar o caixa com contagem cega (PJ-2ZCBI8, `POST /financeiro/caixa/:id/fechar`).
 *
 * 1. **Contar:** a pessoa conta todo o dinheiro da gaveta (com o fundo de troco) e digita. A tela
 *    não mostra o esperado antes disso, nem dá para "corrigir" o contado depois de ver o esperado.
 * 2. **Resultado:** a API fecha e devolve o esperado (fundo + livro da sessão) e a diferença, que
 *    entra no livro como quebra de caixa. Só aqui o esperado aparece.
 *
 * `CAIXA_JA_FECHADO` (fechado em outra aba) e `CAIXA_DE_OUTRA_PESSOA` mostram a frase da API.
 */
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import Textarea from 'primevue/textarea'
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
  fecharCaixa,
  OBSERVACAO_DO_CAIXA_MAX,
  type SessaoDeCaixa,
} from '@/service/parceiro/financeiro-service'

const props = defineProps<{ sessao: SessaoDeCaixa }>()
const emit = defineEmits<{ fechado: [sessao: SessaoDeCaixa]; mudou: [] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const { reais, intl } = useDinheiro()

const contado = ref<number | null>(null)
const observacao = ref('')
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const resultado = ref<SessaoDeCaixa | null>(null)

watch(aberta, (agora) => {
  if (agora) {
    contado.value = null
    observacao.value = ''
    tentou.value = false
    erro.value = ''
    resultado.value = null
    return
  }

  /* Fechou a gaveta depois do resultado: o caixa está fechado. */
  if (resultado.value) emit('fechado', resultado.value)
})

const contadoInvalido = computed(() => tentou.value && contado.value === null)

async function fechar() {
  tentou.value = true
  erro.value = ''
  const contadoCentavos = centavosDeReais(contado.value)
  if (contadoCentavos === null) return

  salvando.value = true

  try {
    resultado.value = await fecharCaixa(
      props.sessao.id,
      {
        contadoCentavos,
        ...(observacao.value.trim() ? { observacao: observacao.value.trim() } : {}),
      },
      parceiroQuery(),
    )
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.caixa.erroAoFechar'))
    erro.value = lido.mensagem
    if (lido.codigo === 'CAIXA_JA_FECHADO') emit('mudou')
  } finally {
    salvando.value = false
  }
}

/** Bateu, faltou ou sobrou: a diferença é o contado menos o esperado. */
const situacao = computed(() => {
  const d = resultado.value?.diferencaCentavos ?? 0
  if (d === 0) return 'bateu'
  return d < 0 ? 'faltou' : 'sobrou'
})
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.caixa.fecharTitulo')"
    icone="ph ph-lock-key"
  >
    <!-- 1. Contar -->
    <form v-if="!resultado" id="fechar-caixa" class="eg" novalidate @submit.prevent="fechar">
      <p class="eg__dica">{{ t('financeiro.caixa.contarDica') }}</p>

      <div class="eg__secao">
        <label class="eg__rotulo" for="fc-contado">{{ t('financeiro.caixa.contado') }}</label>
        <InputNumber
          v-model="contado"
          input-id="fc-contado"
          mode="currency"
          currency="BRL"
          :locale="intl()"
          :min="0"
          :invalid="contadoInvalido"
          :disabled="salvando"
          autofocus
        />
        <small v-if="contadoInvalido" class="eg__invalido">
          {{ t('financeiro.caixa.contadoObrigatorio') }}
        </small>
      </div>

      <div class="eg__secao">
        <label class="eg__rotulo" for="fc-observacao">
          {{ t('financeiro.caixa.observacao') }}
          <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
        </label>
        <Textarea
          id="fc-observacao"
          v-model="observacao"
          rows="3"
          auto-resize
          :maxlength="OBSERVACAO_DO_CAIXA_MAX"
          :disabled="salvando"
        />
      </div>

      <p class="fc__cega">
        <i class="ph ph-eye-slash" aria-hidden="true" />
        <span>{{ t('financeiro.caixa.cegaDica') }}</span>
      </p>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
    </form>

    <!-- 2. Resultado: só agora o esperado aparece. -->
    <section v-else class="fc__resultado" :class="`fc__resultado--${situacao}`" aria-live="polite">
      <span class="fc__selo" aria-hidden="true">
        <i
          :class="
            situacao === 'bateu'
              ? 'ph ph-check-circle'
              : situacao === 'faltou'
                ? 'ph ph-arrow-down'
                : 'ph ph-arrow-up'
          "
        />
      </span>
      <h3 class="fc__titulo">
        {{
          t(`financeiro.caixa.resultado.${situacao}`, {
            valor: reais(Math.abs(resultado.diferencaCentavos ?? 0)),
          })
        }}
      </h3>
      <dl class="fc__numeros">
        <div>
          <dt>{{ t('financeiro.caixa.contado') }}</dt>
          <dd class="ui-num">{{ reais(resultado.contadoCentavos) }}</dd>
        </div>
        <div>
          <dt>{{ t('financeiro.caixa.esperado') }}</dt>
          <dd class="ui-num">{{ reais(resultado.esperadoCentavos) }}</dd>
        </div>
        <div>
          <dt>{{ t('financeiro.caixa.diferenca') }}</dt>
          <dd class="ui-num fc__diferenca">{{ reais(resultado.diferencaCentavos) }}</dd>
        </div>
      </dl>
      <p class="eg__dica">{{ t('financeiro.caixa.resultado.dica') }}</p>
    </section>

    <template #pe>
      <template v-if="!resultado">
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
          form="fechar-caixa"
          icon="ph ph-lock-key"
          :label="t('financeiro.caixa.fechar')"
          :loading="salvando"
        />
      </template>
      <Button
        v-else
        type="button"
        icon="ph ph-check"
        :label="t('financeiro.caixa.concluir')"
        @click="aberta = false"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.fc__cega {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  padding: 0.75rem 0.85rem;
  border-radius: 0.75rem;
  background: var(--superficie-2);
  color: var(--tinta-2);
  font-size: 0.875rem;
  line-height: 1.45;
}

.fc__resultado {
  display: grid;
  justify-items: center;
  gap: 0.85rem;
  padding: 1.25rem 0.5rem;
  text-align: center;
  --fc-fundo: var(--ok-fundo, var(--superficie-2));
  --fc-tinta: var(--ok-tinta, var(--musgo));
}

.fc__resultado--faltou {
  --fc-fundo: var(--risco-fundo);
  --fc-tinta: var(--risco-tinta);
}

.fc__resultado--sobrou {
  --fc-fundo: var(--atencao-fundo);
  --fc-tinta: var(--atencao-tinta);
}

.fc__selo {
  display: inline-grid;
  place-items: center;
  width: 3rem;
  height: 3rem;
  border-radius: 1rem;
  background: var(--fc-fundo);
  color: var(--fc-tinta);
  font-size: 1.5rem;
}

.fc__titulo {
  margin: 0;
  color: var(--tinta);
  font-size: 1.1rem;
  font-weight: 650;
}

.fc__numeros {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.75rem;
  width: 100%;
  margin: 0;
}

.fc__numeros > div {
  display: grid;
  gap: 0.2rem;
  padding: 0.7rem 0.5rem;
  border-radius: 0.75rem;
  background: var(--superficie-2);
}

.fc__numeros dt {
  color: var(--tinta-3);
  font-size: 0.8rem;
}

.fc__numeros dd {
  margin: 0;
  font-weight: 650;
}

.fc__diferenca {
  color: var(--fc-tinta);
}
</style>
