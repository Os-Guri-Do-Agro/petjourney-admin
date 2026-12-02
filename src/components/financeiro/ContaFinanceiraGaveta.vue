<script setup lang="ts">
/**
 * Nova conta da clínica (PJ-4ZN63A, `POST /financeiro/contas`, `financeiro.gerir`): nome, tipo e,
 * para banco, o código COMPE, a agência e o número. "Padrão do tipo" passa o posto da padrão
 * anterior para esta (a API faz a troca). Até 50 contas por clínica (`FINANCEIRO_LIMITE`).
 */
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import ToggleSwitch from 'primevue/toggleswitch'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { BANCOS, codigoDeBancoValido } from '@/components/financeiro/bancos'
import { lerErroDoFinanceiro } from '@/components/financeiro/regras-do-financeiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  AGENCIA_MAX,
  criarContaFinanceira,
  NOME_DA_CONTA_MAX,
  NUMERO_DA_CONTA_MAX,
  TIPOS_DE_CONTA,
  type ContaFinanceira,
  type TipoDeContaFinanceira,
} from '@/service/parceiro/financeiro-service'

const emit = defineEmits<{ criada: [conta: ContaFinanceira] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()

const OUTRO_BANCO = 'OUTRO'

const nome = ref('')
const tipo = ref<TipoDeContaFinanceira>('BANCO')
const banco = ref<string | null>(null)
const outroCodigo = ref('')
const agencia = ref('')
const numero = ref('')
const padrao = ref(false)

const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')

watch(aberta, (agora) => {
  if (!agora) return
  nome.value = ''
  tipo.value = 'BANCO'
  banco.value = null
  outroCodigo.value = ''
  agencia.value = ''
  numero.value = ''
  padrao.value = false
  tentou.value = false
  erro.value = ''
})

const opcoesDeTipo = computed(() =>
  TIPOS_DE_CONTA.map((valor) => ({ valor, rotulo: t(`financeiro.contas.tipos.${valor}`) })),
)

const opcoesDeBanco = computed(() => [
  ...BANCOS.map((b) => ({ valor: b.codigo, rotulo: `${b.codigo} · ${b.nome}` })),
  { valor: OUTRO_BANCO, rotulo: t('financeiro.contas.gaveta.outroBanco') },
])

const ehBanco = computed(() => tipo.value === 'BANCO')

const codigoDoBanco = computed(() =>
  banco.value === OUTRO_BANCO ? outroCodigo.value.trim() : (banco.value ?? ''),
)

const nomeInvalido = computed(() => tentou.value && !nome.value.trim())
const codigoInvalido = computed(
  () =>
    tentou.value &&
    ehBanco.value &&
    banco.value === OUTRO_BANCO &&
    !codigoDeBancoValido(outroCodigo.value.trim()),
)

/** O nome que a tela sugere ao escolher o banco, enquanto a pessoa não escreveu outro. */
watch(banco, (codigo) => {
  if (nome.value.trim() || !codigo || codigo === OUTRO_BANCO) return
  const escolhido = BANCOS.find((b) => b.codigo === codigo)
  if (escolhido) nome.value = escolhido.nome
})

async function salvar() {
  tentou.value = true
  erro.value = ''

  if (!nome.value.trim() || codigoInvalido.value) return

  salvando.value = true

  try {
    const conta = await criarContaFinanceira(
      {
        nome: nome.value.trim(),
        tipo: tipo.value,
        ...(padrao.value ? { padrao: true } : {}),
        ...(ehBanco.value && codigoDoBanco.value ? { banco: codigoDoBanco.value } : {}),
        ...(ehBanco.value && agencia.value.trim() ? { agencia: agencia.value.trim() } : {}),
        ...(ehBanco.value && numero.value.trim() ? { numero: numero.value.trim() } : {}),
      },
      parceiroQuery(),
    )

    toast.add({ severity: 'success', summary: t('financeiro.contas.criada'), life: 3000 })
    emit('criada', conta)
    aberta.value = false
  } catch (err) {
    erro.value = lerErroDoFinanceiro(err, t('financeiro.contas.erroAoCriar')).mensagem
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.contas.gaveta.titulo')"
    icone="ph ph-bank"
  >
    <form id="conta-financeira" class="eg" novalidate @submit.prevent="salvar">
      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.contas.gaveta.qualConta') }}</h3>

        <div class="eg__secao">
          <span id="cf-tipo" class="eg__rotulo">{{ t('financeiro.contas.gaveta.tipo') }}</span>
          <SelectButton
            v-model="tipo"
            :options="opcoesDeTipo"
            option-label="rotulo"
            option-value="valor"
            :allow-empty="false"
            aria-labelledby="cf-tipo"
            :disabled="salvando"
          />
          <p class="eg__dica">{{ t(`financeiro.contas.gaveta.dicaDoTipo.${tipo}`) }}</p>
        </div>

        <div v-if="ehBanco" class="eg__secao">
          <label class="eg__rotulo" for="cf-banco">
            {{ t('financeiro.contas.gaveta.banco') }}
            <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
          </label>
          <Select
            v-model="banco"
            input-id="cf-banco"
            :options="opcoesDeBanco"
            option-label="rotulo"
            option-value="valor"
            filter
            :filter-placeholder="t('financeiro.contas.gaveta.buscarBanco')"
            :placeholder="t('financeiro.contas.gaveta.escolhaBanco')"
            show-clear
            :disabled="salvando"
          />
        </div>

        <div v-if="ehBanco && banco === OUTRO_BANCO" class="eg__secao">
          <label class="eg__rotulo" for="cf-codigo">
            {{ t('financeiro.contas.gaveta.codigoDoBanco') }}
          </label>
          <InputText
            id="cf-codigo"
            v-model="outroCodigo"
            inputmode="numeric"
            maxlength="3"
            :invalid="codigoInvalido"
            :disabled="salvando"
            placeholder="000"
          />
          <small v-if="codigoInvalido" class="eg__invalido">
            {{ t('financeiro.contas.gaveta.codigoInvalido') }}
          </small>
        </div>

        <div class="eg__secao">
          <label class="eg__rotulo" for="cf-nome">{{ t('financeiro.contas.gaveta.nome') }}</label>
          <InputText
            id="cf-nome"
            v-model="nome"
            :maxlength="NOME_DA_CONTA_MAX"
            :invalid="nomeInvalido"
            :disabled="salvando"
            :placeholder="t('financeiro.contas.gaveta.nomeExemplo')"
          />
          <small v-if="nomeInvalido" class="eg__invalido">
            {{ t('financeiro.contas.gaveta.nomeObrigatorio') }}
          </small>
        </div>

        <div v-if="ehBanco" class="eg__linha">
          <div class="eg__secao">
            <label class="eg__rotulo" for="cf-agencia">
              {{ t('financeiro.contas.gaveta.agencia') }}
              <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
            </label>
            <InputText
              id="cf-agencia"
              v-model="agencia"
              :maxlength="AGENCIA_MAX"
              :disabled="salvando"
            />
          </div>
          <div class="eg__secao">
            <label class="eg__rotulo" for="cf-numero">
              {{ t('financeiro.contas.gaveta.numero') }}
              <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
            </label>
            <InputText
              id="cf-numero"
              v-model="numero"
              :maxlength="NUMERO_DA_CONTA_MAX"
              :disabled="salvando"
            />
          </div>
        </div>
      </section>

      <section class="eg__grupo">
        <div class="eg__chave">
          <span class="cf__chave-texto">
            <label class="eg__rotulo" for="cf-padrao">
              {{ t('financeiro.contas.gaveta.padrao') }}
            </label>
            <span class="eg__dica">{{ t('financeiro.contas.gaveta.padraoDica') }}</span>
          </span>
          <ToggleSwitch v-model="padrao" input-id="cf-padrao" :disabled="salvando" />
        </div>
      </section>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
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
        form="conta-financeira"
        icon="ph ph-check"
        :label="t('financeiro.contas.gaveta.criar')"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.cf__chave-texto {
  display: grid;
  gap: 0.2rem;
}
</style>
