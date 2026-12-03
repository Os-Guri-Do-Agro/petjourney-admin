<script setup lang="ts">
/**
 * O token do emissor de notas (PJ-DHUX1V, guia "nota fiscal de serviço", seções 1 e 8). O campo é
 * de senha e sempre volta vazio: o token nunca sai da API, a tela mostra só o final e a data
 * ("Token terminado em ab12, salvo em 01/12").
 *
 * Antes de gravar, a API testa o token no ambiente da configuração: recusado
 * (`FISCAL_CREDENCIAL_RECUSADA`), nada é salvo; o emissor fora do ar (`INDISPONIVEL`), o token é
 * salvo sem conferência e a faixa amarela oferece "Testar de novo". Sem os dados fiscais salvos,
 * o campo espera (`FISCAL_NAO_CONFIGURADO`). O passo a passo da Focus NFe fica aberto enquanto não
 * há token.
 */
import Button from 'primevue/button'
import Password from 'primevue/password'
import { useToast } from 'primevue/usetoast'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import ConfirmActionDialog from '@/components/common/ConfirmActionDialog.vue'
import { lerErroDoFinanceiro } from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  removerCredencialFiscal,
  salvarCredencialFiscal,
  testarCredencialFiscal,
  type ConfiguracaoFiscal,
  type TesteDaCredencial,
} from '@/service/parceiro/financeiro-fiscal-service'

const props = defineProps<{ configuracao: ConfiguracaoFiscal }>()
const emit = defineEmits<{ mudou: [] }>()

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoFinanceiro()

const token = ref('')
const salvando = ref(false)
const testando = ref(false)
const erro = ref('')
const erroNoCampo = ref(false)
/** O emissor não respondeu no último salvar ou teste: o token ficou sem conferência. */
const indisponivel = ref(false)
const ajudaAberta = ref(false)

const credencial = computed(() => props.configuracao.credencial)
const ambiente = computed(() => props.configuracao.ambiente)
const salva = computed(() => props.configuracao.salva)
const ocupado = computed(() => salvando.value || testando.value)

/* Sem token, o passo a passo da Focus fica aberto (o vazio ensina). */
const mostrarAjuda = computed(() => ajudaAberta.value || !credencial.value)

/* Digitar outro token tira o erro (o campo que a tela limpa depois de salvar, não). */
watch(token, (agora) => {
  if (!agora) return
  erroNoCampo.value = false
  if (!indisponivel.value) erro.value = ''
})

function lerResultado(resultado: TesteDaCredencial, ok: string) {
  indisponivel.value = resultado.resultado === 'INDISPONIVEL'
  if (!indisponivel.value) toast.add({ severity: 'success', summary: ok, life: 3000 })
}

async function salvar() {
  const valor = token.value.trim()
  if (!valor || ocupado.value || !salva.value) return
  salvando.value = true
  erro.value = ''
  erroNoCampo.value = false
  try {
    const resultado = await salvarCredencialFiscal(valor, parceiroQuery())
    lerResultado(resultado, t('financeiro.fiscal.token.salvo'))
    emit('mudou')
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.fiscal.token.erro'))
    if (lido.codigo === 'FISCAL_CREDENCIAL_RECUSADA') {
      const doErro = String(lido.detalhes.ambiente ?? ambiente.value)
      erro.value = t(
        `financeiro.fiscal.token.recusado.${doErro === 'PRODUCAO' ? 'PRODUCAO' : 'HOMOLOGACAO'}`,
      )
      erroNoCampo.value = true
    } else if (lido.codigo === 'FISCAL_NAO_CONFIGURADO') {
      erro.value = t('financeiro.fiscal.token.salveOsDados')
    } else {
      erro.value = lido.mensagem
    }
  } finally {
    /* O token nunca fica na tela: nem o certo, nem o recusado. */
    token.value = ''
    salvando.value = false
  }
}

async function testar() {
  if (ocupado.value) return
  testando.value = true
  erro.value = ''
  try {
    const resultado = await testarCredencialFiscal(parceiroQuery())
    lerResultado(resultado, t('financeiro.fiscal.token.aceito'))
    emit('mudou')
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.fiscal.token.erroAoTestar'))
    if (lido.codigo === 'FISCAL_CREDENCIAL_RECUSADA') {
      erro.value = t(`financeiro.fiscal.token.recusado.${ambiente.value}`)
    } else if (lido.codigo === 'FISCAL_SEM_CREDENCIAL') {
      erro.value = t('financeiro.fiscal.token.colarDeNovo')
    } else {
      erro.value = lido.mensagem
    }
  } finally {
    testando.value = false
  }
}

const confirmarRemocao = ref(false)

async function remover() {
  confirmarRemocao.value = false
  if (ocupado.value) return
  salvando.value = true
  erro.value = ''
  try {
    await removerCredencialFiscal(parceiroQuery())
    indisponivel.value = false
    toast.add({ severity: 'success', summary: t('financeiro.fiscal.token.removido'), life: 3000 })
    emit('mudou')
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.fiscal.token.erroAoRemover')).mensagem
  } finally {
    salvando.value = false
  }
}

/** O botão "Colar o token" do checklist traz o olho e o cursor para cá. */
async function focar() {
  await nextTick()
  const campo = document.getElementById('cf-token')
  campo?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
  campo?.focus()
}

defineExpose({ focar })
</script>

<template>
  <section class="ui-folha ui-cartao" aria-labelledby="cf-token-titulo" data-token>
    <header class="ui-cartao__cabeca">
      <span class="ui-ladrilho" aria-hidden="true"><i class="ph ph-key" /></span>
      <span class="ui-cartao__titulos">
        <h2 id="cf-token-titulo" class="ui-cartao__titulo">
          {{ t('financeiro.fiscal.token.titulo') }}
        </h2>
        <p class="ui-cartao__descricao">{{ t('financeiro.fiscal.token.descricao') }}</p>
      </span>
    </header>

    <!-- O token que está salvo: só o final e a data -->
    <div v-if="credencial" class="te__salvo" data-credencial>
      <span
        class="ui-ladrilho ui-ladrilho--p"
        :class="credencial.legivel && !indisponivel ? 'ui-ladrilho--ok' : 'ui-ladrilho--atencao'"
        aria-hidden="true"
      >
        <i :class="credencial.legivel && !indisponivel ? 'ph ph-check' : 'ph ph-warning'" />
      </span>
      <span class="te__salvo-texto">
        <strong data-final>{{
          t('financeiro.fiscal.token.terminadoEm', {
            final: credencial.finalDoToken,
            quando: rotulos.diaEHora(credencial.criadaEm),
          })
        }}</strong>
        <span v-if="!credencial.legivel" class="eg__dica">{{
          t('financeiro.fiscal.token.ilegivel')
        }}</span>
      </span>
      <span class="te__salvo-acoes">
        <Button
          v-if="!indisponivel"
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-arrows-clockwise"
          :label="t('financeiro.fiscal.token.testar')"
          :loading="testando"
          :disabled="salvando || !credencial.legivel"
          data-testar
          @click="testar"
        />
        <Button
          type="button"
          size="small"
          severity="danger"
          outlined
          icon="ph ph-trash"
          :label="t('financeiro.fiscal.token.remover')"
          :disabled="ocupado"
          data-remover
          @click="confirmarRemocao = true"
        />
      </span>
    </div>

    <!-- O emissor não respondeu: salvo sem conferência -->
    <div v-if="indisponivel" class="te__faixa" role="status" data-indisponivel>
      <i class="ph ph-cloud-slash" aria-hidden="true" />
      <span>{{ t('financeiro.fiscal.token.indisponivel') }}</span>
      <Button
        type="button"
        size="small"
        severity="secondary"
        icon="ph ph-arrows-clockwise"
        :label="t('financeiro.fiscal.token.testar')"
        :loading="testando"
        data-testar-de-novo
        @click="testar"
      />
    </div>

    <!-- Colar (ou trocar) o token -->
    <form class="te__campo" novalidate @submit.prevent="salvar">
      <label class="eg__rotulo" for="cf-token">
        {{
          credencial
            ? t('financeiro.fiscal.token.trocar', {
                ambiente: t(`financeiro.fiscal.ambienteMinusculo.${ambiente}`),
              })
            : t('financeiro.fiscal.token.colar', {
                ambiente: t(`financeiro.fiscal.ambienteMinusculo.${ambiente}`),
              })
        }}
      </label>
      <div class="te__linha">
        <Password
          v-model="token"
          input-id="cf-token"
          :feedback="false"
          toggle-mask
          autocomplete="off"
          :invalid="erroNoCampo"
          :disabled="!salva || salvando"
          :placeholder="t('financeiro.fiscal.token.placeholder')"
          class="te__senha"
          data-campo-token
        />
        <Button
          type="submit"
          icon="ph ph-floppy-disk"
          :label="t('financeiro.fiscal.token.salvar')"
          :loading="salvando"
          :disabled="!salva || !token.trim() || testando"
          data-salvar-token
        />
      </div>
      <p v-if="erro" class="eg__erro" role="alert" data-erro-token>
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
      <p v-else-if="!salva" class="eg__dica">{{ t('financeiro.fiscal.token.salveOsDados') }}</p>
      <p v-else class="eg__dica">{{ t('financeiro.fiscal.token.dica') }}</p>
    </form>

    <!-- O que fazer na Focus NFe -->
    <div class="te__ajuda">
      <Button
        v-if="credencial"
        type="button"
        size="small"
        severity="secondary"
        outlined
        :icon="ajudaAberta ? 'ph ph-caret-up' : 'ph ph-caret-down'"
        :label="t('financeiro.fiscal.focus.titulo')"
        :aria-expanded="ajudaAberta"
        class="te__ajuda-botao"
        data-ajuda
        @click="ajudaAberta = !ajudaAberta"
      />
      <h3 v-else class="te__ajuda-titulo">{{ t('financeiro.fiscal.focus.titulo') }}</h3>
      <ol v-if="mostrarAjuda" class="te__passos" data-passos-focus>
        <li v-for="n in 4" :key="n">{{ t(`financeiro.fiscal.focus.passo${n}`) }}</li>
      </ol>
    </div>

    <ConfirmActionDialog
      v-model:visible="confirmarRemocao"
      :title="t('financeiro.fiscal.token.removerTitulo')"
      :message="t('financeiro.fiscal.token.removerTexto')"
      :confirm-label="t('financeiro.fiscal.token.remover')"
      :cancel-label="t('cadastro.cancelar')"
      @confirm="remover"
    />
  </section>
</template>

<style scoped>
.te__salvo {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem 0.9rem;
}

.te__salvo-texto {
  display: grid;
  flex: 1 1 16rem;
  gap: 0.15rem;
  color: var(--tinta);
}

.te__salvo-acoes {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.te__faixa {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  padding: 0.7rem 0.9rem;
  border-radius: 0.8rem;
  background: var(--atencao-fundo);
  color: var(--atencao-tinta);
  font-size: 0.925rem;
  font-weight: 600;
}

.te__faixa span {
  flex: 1 1 18rem;
}

.te__campo {
  display: grid;
  gap: 0.45rem;
}

.te__linha {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
}

.te__senha {
  flex: 1 1 20rem;
}

.te__senha :deep(.p-password-input) {
  width: 100%;
}

.te__ajuda {
  display: grid;
  gap: 0.4rem;
  padding-top: 0.75rem;
  border-top: 1px solid var(--linha);
}

.te__ajuda-botao {
  justify-self: start;
}

.te__ajuda-titulo {
  margin: 0;
  color: var(--tinta);
  font-size: 0.95rem;
  font-weight: 700;
}

.te__passos {
  display: grid;
  gap: 0.35rem;
  margin: 0;
  padding-inline-start: 1.25rem;
  color: var(--tinta-2);
  font-size: 0.9rem;
  line-height: 1.5;
}
</style>
