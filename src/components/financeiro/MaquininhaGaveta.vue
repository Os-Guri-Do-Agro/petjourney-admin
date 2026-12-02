<script setup lang="ts">
/**
 * Uma maquininha de cartão (PJ-MZFI6G): nome (único na clínica), adquirente, a conta onde o líquido
 * cai (banco ou outra, ativa; sem ela, a conciliação usa o banco padrão) e a antecipação automática
 * (o parcelado cai inteiro no prazo da primeira parcela, nas vendas novas). Na edição, desativar
 * tira a maquininha do balcão; as parcelas já geradas seguem na agenda de recebíveis.
 */
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import ToggleSwitch from 'primevue/toggleswitch'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoFinanceiro } from '@/components/financeiro/regras-do-financeiro'
import { useRotulosDoFinanceiro } from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  ADQUIRENTES,
  criarMaquininha,
  editarMaquininha,
  NOME_DA_MAQUININHA_MAX,
  type Adquirente,
  type ContaFinanceira,
  type EdicaoDaMaquininha,
  type Maquininha,
} from '@/service/parceiro/financeiro-service'

const props = withDefaults(
  defineProps<{ maquininha?: Maquininha | null; contas?: ContaFinanceira[] }>(),
  { maquininha: null, contas: () => [] },
)
const emit = defineEmits<{ salva: [maquininha: Maquininha] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoFinanceiro()

const PADRAO = 'PADRAO'

const nome = ref('')
const adquirente = ref<Adquirente | null>(null)
const conta = ref<string>(PADRAO)
const antecipacao = ref(false)
const ativa = ref(true)

const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const erroDoNome = ref('')

watch(aberta, (agora) => {
  if (!agora) return
  const m = props.maquininha
  nome.value = m?.nome ?? ''
  adquirente.value = m?.adquirente ?? null
  conta.value = m?.contaFinanceiraId ?? PADRAO
  antecipacao.value = m?.recebeParceladoDeUmaVez ?? false
  ativa.value = m?.ativa ?? true
  tentou.value = false
  erro.value = ''
  erroDoNome.value = ''
})

watch(nome, () => {
  erroDoNome.value = ''
})

const opcoesDeAdquirente = computed(() =>
  ADQUIRENTES.map((valor) => ({ valor, rotulo: rotulos.adquirente(valor) })),
)

/** Onde o dinheiro cai: banco ou outra, ativa (a gaveta e o cofre não recebem cartão). */
const opcoesDeConta = computed(() => [
  { valor: PADRAO, rotulo: t('financeiro.maquininhas.gaveta.contaPadrao') },
  ...props.contas
    .filter((c) => c.ativa && (c.tipo === 'BANCO' || c.tipo === 'OUTRA'))
    .map((c) => ({ valor: c.id, rotulo: c.nome })),
])

const nomeInvalido = computed(() => tentou.value && !nome.value.trim())
const adquirenteInvalido = computed(() => tentou.value && !adquirente.value)

function contaEscolhida() {
  return conta.value === PADRAO ? null : conta.value
}

function mudancas(m: Maquininha): EdicaoDaMaquininha {
  const corpo: EdicaoDaMaquininha = {}
  if (nome.value.trim() !== m.nome) corpo.nome = nome.value.trim()
  if (adquirente.value && adquirente.value !== m.adquirente) corpo.adquirente = adquirente.value
  if (contaEscolhida() !== (m.contaFinanceiraId ?? null)) corpo.contaFinanceiraId = contaEscolhida()
  if (antecipacao.value !== Boolean(m.recebeParceladoDeUmaVez)) {
    corpo.recebeParceladoDeUmaVez = antecipacao.value
  }
  if (ativa.value !== m.ativa) corpo.ativa = ativa.value
  return corpo
}

async function salvar() {
  tentou.value = true
  erro.value = ''
  if (!nome.value.trim() || !adquirente.value || erroDoNome.value) return

  salvando.value = true

  try {
    let salva: Maquininha

    if (props.maquininha) {
      const corpo = mudancas(props.maquininha)
      if (!Object.keys(corpo).length) {
        aberta.value = false
        return
      }
      salva = await editarMaquininha(props.maquininha.id, corpo, parceiroQuery())
    } else {
      salva = await criarMaquininha(
        {
          nome: nome.value.trim(),
          adquirente: adquirente.value,
          ...(contaEscolhida() ? { contaFinanceiraId: contaEscolhida() } : {}),
          ...(antecipacao.value ? { recebeParceladoDeUmaVez: true } : {}),
        },
        parceiroQuery(),
      )
    }

    toast.add({
      severity: 'success',
      summary: props.maquininha
        ? t('financeiro.maquininhas.salva')
        : t('financeiro.maquininhas.criada'),
      life: 3000,
    })
    emit('salva', salva)
    aberta.value = false
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.maquininhas.erroAoSalvar'))
    if (lido.codigo === 'FINANCEIRO_NOME_DUPLICADO') erroDoNome.value = lido.mensagem
    else erro.value = lido.mensagem
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="
      maquininha
        ? t('financeiro.maquininhas.gaveta.editarTitulo')
        : t('financeiro.maquininhas.gaveta.novaTitulo')
    "
    icone="ph ph-credit-card"
  >
    <form id="maquininha" class="eg" novalidate @submit.prevent="salvar">
      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.maquininhas.gaveta.qual') }}</h3>

        <div class="eg__secao">
          <label class="eg__rotulo" for="mg-nome">{{
            t('financeiro.maquininhas.gaveta.nome')
          }}</label>
          <InputText
            id="mg-nome"
            v-model="nome"
            :maxlength="NOME_DA_MAQUININHA_MAX"
            :invalid="nomeInvalido || Boolean(erroDoNome)"
            :disabled="salvando"
            :placeholder="t('financeiro.maquininhas.gaveta.nomeExemplo')"
          />
          <small v-if="nomeInvalido" class="eg__invalido">
            {{ t('financeiro.maquininhas.gaveta.nomeObrigatorio') }}
          </small>
          <small v-if="erroDoNome" id="mg-nome-erro" class="eg__invalido" role="alert">
            {{ erroDoNome }}
          </small>
        </div>

        <div class="eg__secao">
          <label class="eg__rotulo" for="mg-adquirente">
            {{ t('financeiro.maquininhas.gaveta.adquirente') }}
          </label>
          <Select
            v-model="adquirente"
            input-id="mg-adquirente"
            :options="opcoesDeAdquirente"
            option-label="rotulo"
            option-value="valor"
            :placeholder="t('financeiro.maquininhas.gaveta.escolhaAdquirente')"
            :invalid="adquirenteInvalido"
            :disabled="salvando"
          />
          <small v-if="adquirenteInvalido" class="eg__invalido">
            {{ t('financeiro.maquininhas.gaveta.adquirenteObrigatoria') }}
          </small>
        </div>
      </section>

      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.maquininhas.gaveta.recebimento') }}</h3>

        <div class="eg__secao">
          <label class="eg__rotulo" for="mg-conta">{{
            t('financeiro.maquininhas.gaveta.conta')
          }}</label>
          <Select
            v-model="conta"
            input-id="mg-conta"
            :options="opcoesDeConta"
            option-label="rotulo"
            option-value="valor"
            :disabled="salvando"
          />
          <p class="eg__dica">{{ t('financeiro.maquininhas.gaveta.contaDica') }}</p>
        </div>

        <div class="eg__chave">
          <span class="mg__chave-texto">
            <label class="eg__rotulo" for="mg-antecipacao">
              {{ t('financeiro.maquininhas.gaveta.antecipacao') }}
            </label>
            <span class="eg__dica">{{ t('financeiro.maquininhas.gaveta.antecipacaoDica') }}</span>
          </span>
          <ToggleSwitch v-model="antecipacao" input-id="mg-antecipacao" :disabled="salvando" />
        </div>
      </section>

      <section v-if="maquininha" class="eg__grupo">
        <div class="eg__chave">
          <span class="mg__chave-texto">
            <label class="eg__rotulo" for="mg-ativa">{{
              t('financeiro.maquininhas.gaveta.ativa')
            }}</label>
            <span class="eg__dica">{{ t('financeiro.maquininhas.gaveta.ativaDica') }}</span>
          </span>
          <ToggleSwitch v-model="ativa" input-id="mg-ativa" :disabled="salvando" />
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
        form="maquininha"
        icon="ph ph-check"
        :label="
          maquininha
            ? t('financeiro.maquininhas.gaveta.salvar')
            : t('financeiro.maquininhas.gaveta.criar')
        "
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.mg__chave-texto {
  display: grid;
  gap: 0.2rem;
}
</style>
