<script setup lang="ts">
/**
 * Um convênio (PJ-1C88SD, guia "repasse, maquininhas, convênios e conciliação", seção 3): o nome
 * (único na clínica), o CNPJ (vai à API só com os 14 dígitos), em quantos dias paga (0 a 180,
 * padrão 30), a glosa prevista (o desconto do contrato) e um contato da empresa. Na edição, mudar
 * prazo e glosa vale para os recebimentos novos; desativar tira o convênio do balcão.
 */
import Button from 'primevue/button'
import InputMask from 'primevue/inputmask'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import ToggleSwitch from 'primevue/toggleswitch'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { documentoNaTela } from '@/components/financeiro/fornecedores'
import { lerErroDoFinanceiro } from '@/components/financeiro/regras-do-financeiro'
import {
  bpDePercentual,
  percentualDeBp,
  useRotulosDoFinanceiro,
} from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  CONTATO_DO_CONVENIO_MAX,
  criarConvenio,
  editarConvenio,
  NOME_DO_CONVENIO_MAX,
  PRAZO_DO_CONVENIO_MAX,
  PRAZO_DO_CONVENIO_PADRAO,
  type Convenio,
  type EdicaoDoConvenio,
} from '@/service/parceiro/financeiro-service'
import { isValidCnpj } from '@/utils/validation/cnpj'

const props = withDefaults(defineProps<{ convenio?: Convenio | null }>(), { convenio: null })
const emit = defineEmits<{ salvo: [convenio: Convenio] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoFinanceiro()

const nome = ref('')
const cnpj = ref('')
const prazo = ref<number | null>(PRAZO_DO_CONVENIO_PADRAO)
const glosa = ref<number | null>(0)
const contato = ref('')
const ativo = ref(true)

const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const erroDoNome = ref('')

watch(
  aberta,
  (agora) => {
    if (!agora) return
    const c = props.convenio
    nome.value = c?.nome ?? ''
    cnpj.value = documentoNaTela(c?.documento)
    prazo.value = c?.prazoDias ?? PRAZO_DO_CONVENIO_PADRAO
    glosa.value = c?.taxaBp !== undefined ? percentualDeBp(c.taxaBp) : 0
    contato.value = c?.contato ?? ''
    ativo.value = c?.ativo ?? true
    tentou.value = false
    erro.value = ''
    erroDoNome.value = ''
  },
  { immediate: true },
)

watch(nome, () => {
  erroDoNome.value = ''
})

/** Só os dígitos do CNPJ (a máscara fica na tela). */
const digitosDoCnpj = computed(() => cnpj.value.replace(/\D/g, ''))

const nomeInvalido = computed(() => tentou.value && !nome.value.trim())
const cnpjInvalido = computed(
  () => tentou.value && digitosDoCnpj.value.length > 0 && !isValidCnpj(digitosDoCnpj.value),
)
const prazoInvalido = computed(
  () =>
    tentou.value &&
    (prazo.value === null || prazo.value < 0 || prazo.value > PRAZO_DO_CONVENIO_MAX),
)
const glosaInvalida = computed(
  () => tentou.value && (glosa.value === null || glosa.value < 0 || glosa.value > 100),
)

function mudancas(c: Convenio): EdicaoDoConvenio {
  const corpo: EdicaoDoConvenio = {}
  const novoNome = nome.value.trim()
  const novoCnpj = digitosDoCnpj.value || null
  const novoContato = contato.value.trim() || null
  const novaGlosa = bpDePercentual(glosa.value) ?? 0
  if (novoNome !== c.nome) corpo.nome = novoNome
  if (novoCnpj !== (c.documento ?? null)) corpo.documento = novoCnpj
  if (prazo.value !== null && prazo.value !== c.prazoDias) corpo.prazoDias = prazo.value
  if (novaGlosa !== c.taxaBp) corpo.taxaBp = novaGlosa
  if (novoContato !== (c.contato ?? null)) corpo.contato = novoContato
  if (ativo.value !== c.ativo) corpo.ativo = ativo.value
  return corpo
}

async function salvar() {
  tentou.value = true
  erro.value = ''
  if (
    !nome.value.trim() ||
    cnpjInvalido.value ||
    prazoInvalido.value ||
    glosaInvalida.value ||
    erroDoNome.value ||
    salvando.value
  ) {
    return
  }

  salvando.value = true
  try {
    let salvo: Convenio
    if (props.convenio) {
      const corpo = mudancas(props.convenio)
      if (!Object.keys(corpo).length) {
        aberta.value = false
        return
      }
      salvo = await editarConvenio(props.convenio.id, corpo, parceiroQuery())
    } else {
      salvo = await criarConvenio(
        {
          nome: nome.value.trim(),
          ...(digitosDoCnpj.value ? { documento: digitosDoCnpj.value } : {}),
          prazoDias: prazo.value ?? PRAZO_DO_CONVENIO_PADRAO,
          taxaBp: bpDePercentual(glosa.value) ?? 0,
          ...(contato.value.trim() ? { contato: contato.value.trim() } : {}),
        },
        parceiroQuery(),
      )
    }
    toast.add({
      severity: 'success',
      summary: props.convenio ? t('financeiro.convenios.salvo') : t('financeiro.convenios.criado'),
      life: 3000,
    })
    emit('salvo', salvo)
    aberta.value = false
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.convenios.erroAoSalvar'))
    if (lido.codigo === 'FINANCEIRO_NOME_DUPLICADO') {
      erroDoNome.value = t('financeiro.convenios.gaveta.nomeDuplicado')
    } else {
      erro.value = lido.mensagem
    }
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="
      convenio
        ? t('financeiro.convenios.gaveta.editarTitulo')
        : t('financeiro.convenios.gaveta.novoTitulo')
    "
    icone="ph ph-shield-plus"
  >
    <form id="convenio" class="eg" novalidate @submit.prevent="salvar">
      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.convenios.gaveta.qual') }}</h3>

        <div class="eg__secao">
          <label class="eg__rotulo" for="cv-nome">{{
            t('financeiro.convenios.gaveta.nome')
          }}</label>
          <InputText
            id="cv-nome"
            v-model="nome"
            :maxlength="NOME_DO_CONVENIO_MAX"
            :invalid="nomeInvalido || Boolean(erroDoNome)"
            :disabled="salvando"
            :placeholder="t('financeiro.convenios.gaveta.nomeExemplo')"
            autocomplete="off"
          />
          <small v-if="nomeInvalido" class="eg__invalido">
            {{ t('financeiro.convenios.gaveta.nomeObrigatorio') }}
          </small>
          <small v-if="erroDoNome" class="eg__invalido" role="alert" data-nome-duplicado>
            {{ erroDoNome }}
          </small>
        </div>

        <div class="eg__secao">
          <label class="eg__rotulo" for="cv-cnpj">
            {{ t('financeiro.convenios.gaveta.cnpj') }}
            <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
          </label>
          <InputMask
            id="cv-cnpj"
            v-model="cnpj"
            mask="99.999.999/9999-99"
            :auto-clear="false"
            placeholder="00.000.000/0000-00"
            :invalid="cnpjInvalido"
            :disabled="salvando"
          />
          <small v-if="cnpjInvalido" class="eg__invalido">
            {{ t('financeiro.convenios.gaveta.cnpjInvalido') }}
          </small>
        </div>
      </section>

      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.convenios.gaveta.pagamento') }}</h3>

        <div class="eg__linha">
          <div class="eg__secao">
            <label class="eg__rotulo" for="cv-prazo">{{
              t('financeiro.convenios.gaveta.prazo')
            }}</label>
            <InputNumber
              v-model="prazo"
              input-id="cv-prazo"
              :min="0"
              :max="PRAZO_DO_CONVENIO_MAX"
              :suffix="t('financeiro.convenios.gaveta.diasSufixo')"
              :invalid="prazoInvalido"
              :disabled="salvando"
            />
          </div>
          <div class="eg__secao">
            <label class="eg__rotulo" for="cv-glosa">{{
              t('financeiro.convenios.gaveta.glosa')
            }}</label>
            <InputNumber
              v-model="glosa"
              input-id="cv-glosa"
              :min="0"
              :max="100"
              :min-fraction-digits="0"
              :max-fraction-digits="2"
              :locale="rotulos.intl()"
              suffix=" %"
              :invalid="glosaInvalida"
              :disabled="salvando"
            />
          </div>
        </div>
        <small v-if="prazoInvalido || glosaInvalida" class="eg__invalido">
          {{ t('financeiro.convenios.gaveta.prazoEGlosa', { max: PRAZO_DO_CONVENIO_MAX }) }}
        </small>
        <p class="eg__dica">
          {{
            convenio
              ? t('financeiro.convenios.gaveta.valeParaNovos')
              : t('financeiro.convenios.gaveta.prazoDica')
          }}
        </p>
      </section>

      <section class="eg__grupo">
        <div class="eg__secao">
          <label class="eg__rotulo" for="cv-contato">
            {{ t('financeiro.convenios.gaveta.contato') }}
            <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
          </label>
          <InputText
            id="cv-contato"
            v-model="contato"
            :maxlength="CONTATO_DO_CONVENIO_MAX"
            :disabled="salvando"
            :placeholder="t('financeiro.convenios.gaveta.contatoExemplo')"
            autocomplete="off"
          />
        </div>
      </section>

      <section v-if="convenio" class="eg__grupo">
        <div class="eg__chave">
          <span class="cv__chave-texto">
            <label class="eg__rotulo" for="cv-ativo">{{
              t('financeiro.convenios.gaveta.ativo')
            }}</label>
            <span class="eg__dica">{{ t('financeiro.convenios.gaveta.ativoDica') }}</span>
          </span>
          <ToggleSwitch v-model="ativo" input-id="cv-ativo" :disabled="salvando" data-ativo />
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
        form="convenio"
        icon="ph ph-check"
        :label="
          convenio
            ? t('financeiro.convenios.gaveta.salvar')
            : t('financeiro.convenios.gaveta.criar')
        "
        :loading="salvando"
        data-salvar-convenio
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.cv__chave-texto {
  display: grid;
  gap: 0.2rem;
}
</style>
