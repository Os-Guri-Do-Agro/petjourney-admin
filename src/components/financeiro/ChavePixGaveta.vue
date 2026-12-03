<script setup lang="ts">
/**
 * Uma chave Pix (PJ-EZCHJX): cadastrar (só o DONO) e editar nome, cidade e conta.
 *
 * O nome (até 25) e a cidade (até 15) vão no QR em maiúsculas e sem acento: o campo mostra o texto
 * já convertido, com o contador. Celular só com +55 (fixo dá `PIX_CHAVE_INVALIDA` com
 * `TELEFONE_FIXO`); a mesma chave de novo dá `PIX_CHAVE_DUPLICADA`, e a gaveta oferece abrir a que
 * existe. A chave e o tipo não mudam depois de cadastrados.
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
import { lerErroDoFinanceiro } from '@/components/financeiro/regras-do-financeiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  CIDADE_DO_RECEBEDOR_MAX,
  criarChavePix,
  editarChavePix,
  NOME_DO_RECEBEDOR_MAX,
  textoDoQr,
  TIPOS_DE_CHAVE_PIX,
  type ChavePix,
  type ContaFinanceira,
  type EdicaoDaChavePix,
  type TipoDeChavePix,
} from '@/service/parceiro/financeiro-service'

const props = withDefaults(
  defineProps<{ chave?: ChavePix | null; contas?: ContaFinanceira[]; ehDono: boolean }>(),
  { chave: null, contas: () => [] },
)
const emit = defineEmits<{
  salva: [chave: ChavePix]
  'abrir-existente': [id: string]
  trocar: [chave: ChavePix, mudanca: { ativa: boolean }, aviso: string]
}>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()

const PADRAO = 'PADRAO'

const tipo = ref<TipoDeChavePix>('TELEFONE')
const valor = ref('')
const nome = ref('')
const cidade = ref('')
const conta = ref<string>(PADRAO)
const padrao = ref(false)
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const campoComErro = ref<'chave' | 'nome' | 'cidade' | ''>('')
const duplicadaId = ref<string | null>(null)

function preencher() {
  const c = props.chave
  tipo.value = c?.tipo ?? 'TELEFONE'
  valor.value = c?.chave ?? ''
  nome.value = c?.nomeRecebedor ?? ''
  cidade.value = c?.cidadeRecebedor ?? ''
  conta.value = c?.contaFinanceiraId ?? PADRAO
  padrao.value = false
  tentou.value = false
  erro.value = ''
  campoComErro.value = ''
  duplicadaId.value = null
}

watch(
  aberta,
  (agora) => {
    if (agora) preencher()
  },
  { immediate: true },
)
watch(
  () => props.chave,
  () => {
    if (aberta.value) preencher()
  },
)

const edicao = computed(() => Boolean(props.chave))

const opcoesDeTipo = computed(() =>
  TIPOS_DE_CHAVE_PIX.map((v) => ({ valor: v, rotulo: t(`financeiro.pix.tipos.${v}`) })),
)
const opcoesDeConta = computed(() => [
  { valor: PADRAO, rotulo: t('financeiro.maquininhas.gaveta.contaPadrao') },
  ...props.contas
    .filter((c) => c.ativa && c.tipo === 'BANCO')
    .map((c) => ({ valor: c.id, rotulo: c.nome })),
])

const nomeNoQr = computed(() => textoDoQr(nome.value))
const cidadeNoQr = computed(() => textoDoQr(cidade.value))
const nomeLongo = computed(() => nomeNoQr.value.length > NOME_DO_RECEBEDOR_MAX)
const cidadeLonga = computed(() => cidadeNoQr.value.length > CIDADE_DO_RECEBEDOR_MAX)

const faltaChave = computed(() => tentou.value && !edicao.value && !valor.value.trim())
const faltaNome = computed(() => tentou.value && !nomeNoQr.value)
const faltaCidade = computed(() => tentou.value && !cidadeNoQr.value)

function contaEscolhida() {
  return conta.value === PADRAO ? null : conta.value
}

function lerErro(err: unknown) {
  const lido = lerErroDoFinanceiro(err, t('financeiro.pix.chaves.erroAoSalvar'))
  erro.value = lido.mensagem
  const reason = lido.reason || String(lido.detalhes.reason ?? '')
  if (lido.codigo === 'PIX_CHAVE_INVALIDA') {
    campoComErro.value = reason.startsWith('NOME')
      ? 'nome'
      : reason.startsWith('CIDADE')
        ? 'cidade'
        : 'chave'
    if (reason === 'TELEFONE_FIXO') erro.value = t('financeiro.pix.chaves.useCelular')
  }
  if (lido.codigo === 'PIX_CHAVE_DUPLICADA' && typeof lido.detalhes.chavePixId === 'string') {
    duplicadaId.value = lido.detalhes.chavePixId
  }
}

async function salvar() {
  tentou.value = true
  erro.value = ''
  campoComErro.value = ''
  duplicadaId.value = null
  if (
    faltaChave.value ||
    faltaNome.value ||
    faltaCidade.value ||
    nomeLongo.value ||
    cidadeLonga.value
  )
    return

  salvando.value = true
  try {
    let salva: ChavePix
    if (props.chave) {
      const corpo: EdicaoDaChavePix = {}
      if (nome.value.trim() !== props.chave.nomeRecebedor) corpo.nomeRecebedor = nome.value.trim()
      if (cidade.value.trim() !== props.chave.cidadeRecebedor)
        corpo.cidadeRecebedor = cidade.value.trim()
      if (contaEscolhida() !== props.chave.contaFinanceiraId)
        corpo.contaFinanceiraId = contaEscolhida()
      if (!Object.keys(corpo).length) {
        aberta.value = false
        return
      }
      salva = await editarChavePix(props.chave.id, corpo, parceiroQuery())
    } else {
      salva = await criarChavePix(
        {
          tipo: tipo.value,
          chave: valor.value.trim(),
          nomeRecebedor: nome.value.trim(),
          cidadeRecebedor: cidade.value.trim(),
          ...(contaEscolhida() ? { contaFinanceiraId: contaEscolhida()! } : {}),
          ...(padrao.value ? { padrao: true } : {}),
        },
        parceiroQuery(),
      )
    }
    toast.add({
      severity: 'success',
      summary: props.chave ? t('financeiro.pix.chaves.salva') : t('financeiro.pix.chaves.criada'),
      life: 3000,
    })
    emit('salva', salva)
    aberta.value = false
  } catch (err) {
    lerErro(err)
  } finally {
    salvando.value = false
  }
}

function abrirExistente() {
  if (duplicadaId.value) emit('abrir-existente', duplicadaId.value)
}

function trocarSituacao() {
  const c = props.chave
  if (!c) return
  aberta.value = false
  emit(
    'trocar',
    c,
    { ativa: !c.ativa },
    c.ativa ? t('financeiro.pix.chaves.desativada') : t('financeiro.pix.chaves.reativada'),
  )
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="
      edicao ? t('financeiro.pix.chaves.editarTitulo') : t('financeiro.pix.chaves.novaTitulo')
    "
    icone="ph ph-pix-logo"
    largura="32rem"
  >
    <form id="chave-pix" class="eg" novalidate @submit.prevent="salvar">
      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.pix.chaves.gaveta.chave') }}</h3>

        <div class="eg__secao">
          <span id="cpg-tipo" class="eg__rotulo">{{ t('financeiro.pix.chaves.gaveta.tipo') }}</span>
          <p v-if="chave" class="cpg__fixo">
            {{ t(`financeiro.pix.tipos.${chave.tipo}`) }} · {{ chave.chave }}
          </p>
          <SelectButton
            v-else
            v-model="tipo"
            :options="opcoesDeTipo"
            option-label="rotulo"
            option-value="valor"
            :allow-empty="false"
            aria-labelledby="cpg-tipo"
            :disabled="salvando"
          />
        </div>

        <div v-if="!chave" class="eg__secao">
          <label class="eg__rotulo" for="cpg-chave">{{
            t('financeiro.pix.chaves.gaveta.valor')
          }}</label>
          <InputText
            id="cpg-chave"
            v-model="valor"
            maxlength="77"
            :placeholder="t(`financeiro.pix.exemplos.${tipo}`)"
            :invalid="faltaChave || campoComErro === 'chave'"
            :disabled="salvando"
          />
          <small v-if="campoComErro === 'chave' && erro" class="eg__invalido" role="alert">{{
            erro
          }}</small>
          <p v-else class="eg__dica">{{ t(`financeiro.pix.dicas.${tipo}`) }}</p>
        </div>
        <p v-else class="eg__dica">{{ t('financeiro.pix.chaves.naoMuda') }}</p>
      </section>

      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.pix.chaves.gaveta.noQr') }}</h3>

        <div class="eg__secao">
          <label class="eg__rotulo" for="cpg-nome">{{
            t('financeiro.pix.chaves.gaveta.nome')
          }}</label>
          <InputText
            id="cpg-nome"
            v-model="nome"
            maxlength="60"
            :invalid="faltaNome || nomeLongo || campoComErro === 'nome'"
            :disabled="salvando"
          />
          <p class="cpg__qr" :class="{ 'cpg__qr--longo': nomeLongo }" aria-live="polite">
            <span class="ui-num">{{ nomeNoQr || '-' }}</span>
            <span>{{ nomeNoQr.length }}/{{ NOME_DO_RECEBEDOR_MAX }}</span>
          </p>
          <small v-if="campoComErro === 'nome' && erro" class="eg__invalido" role="alert">{{
            erro
          }}</small>
        </div>

        <div class="eg__secao">
          <label class="eg__rotulo" for="cpg-cidade">{{
            t('financeiro.pix.chaves.gaveta.cidade')
          }}</label>
          <InputText
            id="cpg-cidade"
            v-model="cidade"
            maxlength="40"
            :invalid="faltaCidade || cidadeLonga || campoComErro === 'cidade'"
            :disabled="salvando"
          />
          <p class="cpg__qr" :class="{ 'cpg__qr--longo': cidadeLonga }" aria-live="polite">
            <span class="ui-num">{{ cidadeNoQr || '-' }}</span>
            <span>{{ cidadeNoQr.length }}/{{ CIDADE_DO_RECEBEDOR_MAX }}</span>
          </p>
          <small v-if="campoComErro === 'cidade' && erro" class="eg__invalido" role="alert">{{
            erro
          }}</small>
        </div>
        <p class="eg__dica">{{ t('financeiro.pix.chaves.gaveta.noQrDica') }}</p>
      </section>

      <section class="eg__grupo">
        <div class="eg__secao">
          <label class="eg__rotulo" for="cpg-conta">{{
            t('financeiro.pix.chaves.gaveta.conta')
          }}</label>
          <Select
            v-model="conta"
            input-id="cpg-conta"
            :options="opcoesDeConta"
            option-label="rotulo"
            option-value="valor"
            :disabled="salvando"
          />
        </div>

        <div v-if="!chave && ehDono" class="eg__chave">
          <span class="cpg__chave-texto">
            <label class="eg__rotulo" for="cpg-padrao">{{
              t('financeiro.pix.chaves.gaveta.padrao')
            }}</label>
            <span class="eg__dica">{{ t('financeiro.pix.chaves.gaveta.padraoDica') }}</span>
          </span>
          <ToggleSwitch v-model="padrao" input-id="cpg-padrao" :disabled="salvando" />
        </div>
      </section>

      <section v-if="chave && ehDono" class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.precos.gaveta.situacao') }}</h3>
        <p class="eg__dica">
          {{
            chave.ativa
              ? t('financeiro.pix.chaves.desativarDica')
              : t('financeiro.pix.chaves.reativarDica')
          }}
        </p>
        <div>
          <Button
            type="button"
            :severity="chave.ativa ? 'danger' : 'secondary'"
            outlined
            :icon="chave.ativa ? 'ph ph-prohibit' : 'ph ph-arrow-counter-clockwise'"
            :label="
              chave.ativa
                ? t('financeiro.pix.chaves.desativar')
                : t('financeiro.pix.chaves.reativar')
            "
            :disabled="salvando"
            @click="trocarSituacao"
          />
        </div>
      </section>

      <div v-if="erro && !campoComErro" class="cpg__erro" role="alert">
        <p class="eg__erro">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
        </p>
        <Button
          v-if="duplicadaId"
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-arrow-square-out"
          :label="t('financeiro.pix.chaves.abrirExistente')"
          @click="abrirExistente"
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
        form="chave-pix"
        icon="ph ph-check"
        :label="edicao ? t('financeiro.precos.salvar') : t('financeiro.pix.chaves.cadastrar')"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.cpg__fixo {
  margin: 0;
  padding: 0.55rem 0.75rem;
  border-radius: 0.6rem;
  background: var(--superficie-2);
  color: var(--tinta);
  font-weight: 600;
}

.cpg__qr {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  margin: 0;
  padding: 0.4rem 0.65rem;
  border-radius: 0.55rem;
  background: var(--superficie-2);
  color: var(--tinta-2);
  font-size: 0.85rem;
  letter-spacing: 0.02em;
}

.cpg__qr--longo {
  background: var(--risco-fundo);
  color: var(--risco-tinta);
}

.cpg__chave-texto {
  display: grid;
  gap: 0.2rem;
}

.cpg__erro {
  display: grid;
  gap: 0.6rem;
  justify-items: start;
}
</style>
