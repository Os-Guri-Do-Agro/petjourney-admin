<script setup lang="ts">
/**
 * A forma do pagamento que entra junto com outra ação (PJ-OJJOMM): o confirmar e o check-out do
 * hotel. Mostra o que entra agora e pede a forma com os campos dela, como o receber na conta:
 *
 * - **Dinheiro:** o caixa de quem recebe precisa estar aberto (dá para abrir ali mesmo, com o fundo
 *   de troco); o valor entregue mostra o troco.
 * - **Cartão:** maquininha, bandeira, parcelas, NSU e autorização.
 * - **Pix, transferência, boleto, outro:** a conta onde o dinheiro cai. **Convênio:** qual.
 *
 * As regras sem tela estão em `forma-do-pagamento.ts`. Quem usa chama `caixaFechou()` quando a API
 * responde `CAIXA_NAO_ABERTO`.
 */
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import {
  ehCartao,
  FORMAS_JUNTO,
  faltaNaEscolha,
  trocoDaEscolha,
  usaConta,
  type EscolhaDaForma,
} from '@/components/financeiro/forma-do-pagamento'
import {
  centavosDeReais,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  abrirCaixa,
  BANDEIRAS,
  listarContasFinanceiras,
  listarConvenios,
  listarMaquininhas,
  obterCaixaAtual,
  PARCELAS_MAX,
  type ContaFinanceira,
  type Convenio,
  type FormaDePagamento,
  type Maquininha,
} from '@/service/parceiro/financeiro-service'

const props = withDefaults(
  defineProps<{
    /** O que entra agora (a diferença do total pago), em centavos. */
    valorCentavos: number
    /** A pessoa já tentou mandar: o que falta aparece marcado. */
    tentou?: boolean
    desligado?: boolean
    /** O começo dos ids dos campos (duas formas na mesma tela não repetem id). */
    prefixo?: string
  }>(),
  { tentou: false, desligado: false, prefixo: 'fp' },
)
const escolha = defineModel<EscolhaDaForma>({ required: true })

const { t } = useI18n()
const { store, parceiroQuery } = useParceiroPortal()
const { reais, intl } = useDinheiro()

const ICONE_DA_FORMA: Record<FormaDePagamento, string> = {
  DINHEIRO: 'ph ph-money',
  CARTAO_CREDITO: 'ph ph-credit-card',
  CARTAO_DEBITO: 'ph ph-cardholder',
  PIX: 'ph ph-pix-logo',
  TRANSFERENCIA: 'ph ph-bank',
  CONVENIO: 'ph ph-shield-plus',
  CREDITO_DO_CLIENTE: 'ph ph-wallet',
  BOLETO: 'ph ph-barcode',
  OUTRO: 'ph ph-dots-three-circle',
}

const opcoesDeForma = computed(() =>
  FORMAS_JUNTO.map((valor) => ({
    valor,
    rotulo: t(`financeiro.formas.${valor}`),
    icone: ICONE_DA_FORMA[valor],
  })),
)

/* ------------------------------------------------------------------------ o que a forma precisa */

const caixaAberto = ref<boolean | null>(null)
const maquininhas = ref<Maquininha[]>([])
const contas = ref<ContaFinanceira[]>([])
const convenios = ref<Convenio[]>([])

async function carregarApoio() {
  const q = parceiroQuery()
  const [caixa, listaDeMaquininhas, listaDeContas, listaDeConvenios] = await Promise.allSettled([
    obterCaixaAtual(q),
    listarMaquininhas({}, q),
    listarContasFinanceiras(q),
    listarConvenios({}, q),
  ])
  caixaAberto.value = caixa.status === 'fulfilled' ? Boolean(caixa.value.sessao) : null
  maquininhas.value =
    listaDeMaquininhas.status === 'fulfilled' ? listaDeMaquininhas.value.filter((m) => m.ativa) : []
  contas.value =
    listaDeContas.status === 'fulfilled'
      ? listaDeContas.value.filter((c) => c.ativa && (c.tipo === 'BANCO' || c.tipo === 'OUTRA'))
      : []
  convenios.value =
    listaDeConvenios.status === 'fulfilled' ? listaDeConvenios.value.filter((c) => c.ativo) : []

  /* Com uma só maquininha (ou convênio), ela já vem escolhida; a conta, a do banco padrão. */
  escolha.value = {
    ...escolha.value,
    maquininhaId:
      escolha.value.maquininhaId ??
      (maquininhas.value.length === 1 ? maquininhas.value[0]!.id : null),
    contaFinanceiraId:
      escolha.value.contaFinanceiraId ??
      contas.value.find((c) => c.tipo === 'BANCO' && c.padrao)?.id ??
      contas.value[0]?.id ??
      null,
    convenioId:
      escolha.value.convenioId ?? (convenios.value.length === 1 ? convenios.value[0]!.id : null),
  }
}

onMounted(() => void carregarApoio())

/** A API disse `CAIXA_NAO_ABERTO`: o caixa fechou no meio (ou nunca abriu). */
function caixaFechou() {
  caixaAberto.value = false
}

defineExpose({ caixaFechou })

/* ---------------------------------------------------------------------------- abrir o caixa aqui */

const fundo = ref<number | null>(null)
const abrindoCaixa = ref(false)
const erroDoCaixa = ref('')

async function abrirMeuCaixa() {
  abrindoCaixa.value = true
  erroDoCaixa.value = ''
  try {
    await abrirCaixa({ fundoDeTrocoCentavos: centavosDeReais(fundo.value) ?? 0 }, parceiroQuery())
    caixaAberto.value = true
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.caixa.erroAoAbrir'))
    if (lido.codigo === 'CAIXA_JA_ABERTO') caixaAberto.value = true
    else erroDoCaixa.value = lido.mensagem
  } finally {
    abrindoCaixa.value = false
  }
}

/* -------------------------------------------------------------------------------------- campos */

function mudar<K extends keyof EscolhaDaForma>(campo: K, valor: EscolhaDaForma[K]) {
  escolha.value = { ...escolha.value, [campo]: valor }
}

const troco = computed(() => trocoDaEscolha(escolha.value, props.valorCentavos))
const falta = computed(() =>
  props.tentou ? faltaNaEscolha(escolha.value, props.valorCentavos) : '',
)
const geraFinanceiro = computed(() => store.temPermissao('financeiro.ler'))

const opcoesDeMaquininha = computed(() =>
  maquininhas.value.map((m) => ({
    valor: m.id,
    rotulo: `${m.nome} · ${t(`financeiro.adquirentes.${m.adquirente}`)}`,
  })),
)
const opcoesDeBandeira = computed(() =>
  BANDEIRAS.map((valor) => ({ valor, rotulo: t(`financeiro.bandeiras.${valor}`) })),
)
const opcoesDeConta = computed(() => contas.value.map((c) => ({ valor: c.id, rotulo: c.nome })))
const opcoesDeConvenio = computed(() =>
  convenios.value.map((c) => ({ valor: c.id, rotulo: c.nome })),
)

const id = (campo: string) => `${props.prefixo}-${campo}`
</script>

<template>
  <section class="fp" data-forma-do-pagamento>
    <p class="fp__entra">
      <span>{{ t('financeiro.receber.entraAgora') }}</span>
      <strong class="ui-num">{{ reais(valorCentavos) }}</strong>
    </p>

    <div class="eg__secao">
      <span :id="id('forma')" class="eg__rotulo">{{ t('financeiro.receber.forma') }}</span>
      <SelectButton
        :model-value="escolha.forma"
        class="fp__formas"
        :options="opcoesDeForma"
        option-label="rotulo"
        option-value="valor"
        :allow-empty="false"
        :aria-labelledby="id('forma')"
        :disabled="desligado"
        @update:model-value="mudar('forma', $event)"
      >
        <template #option="{ option }">
          <i :class="option.icone" aria-hidden="true" />
          <span>{{ option.rotulo }}</span>
        </template>
      </SelectButton>
    </div>

    <!-- Dinheiro -->
    <template v-if="escolha.forma === 'DINHEIRO'">
      <div v-if="caixaAberto === false" class="fp__aviso" data-caixa-fechado>
        <p class="eg__aviso">
          <i class="ph ph-lock-key" aria-hidden="true" />
          <span>{{ t('financeiro.receber.caixaFechado') }}</span>
        </p>
        <div class="fp__abrir">
          <InputNumber
            v-model="fundo"
            mode="currency"
            currency="BRL"
            :locale="intl()"
            :min="0"
            :placeholder="t('financeiro.caixa.fundo')"
            :input-props="{ 'aria-label': t('financeiro.caixa.fundo') }"
            :disabled="abrindoCaixa || desligado"
          />
          <Button
            type="button"
            icon="ph ph-lock-key-open"
            :label="t('financeiro.caixa.abrir')"
            :loading="abrindoCaixa"
            :disabled="desligado"
            @click="abrirMeuCaixa"
          />
        </div>
        <p v-if="erroDoCaixa" class="eg__erro" role="alert">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erroDoCaixa }}</span>
        </p>
      </div>

      <div class="eg__secao">
        <label class="eg__rotulo" :for="id('entregue')">
          {{ t('financeiro.receber.entregue') }}
          <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
        </label>
        <InputNumber
          :model-value="escolha.entregue"
          :input-id="id('entregue')"
          mode="currency"
          currency="BRL"
          :locale="intl()"
          :min="0"
          :invalid="falta === 'ENTREGUE_CURTO'"
          :disabled="desligado"
          @update:model-value="mudar('entregue', $event)"
        />
        <small v-if="falta === 'ENTREGUE_CURTO'" class="eg__invalido">{{
          t('financeiro.receber.entregueCurto')
        }}</small>
      </div>
      <p v-if="troco > 0" class="fp__troco" aria-live="polite">
        <span>{{ t('financeiro.receber.troco') }}</span>
        <strong class="ui-num">{{ reais(troco) }}</strong>
      </p>
    </template>

    <!-- Cartão -->
    <template v-if="ehCartao(escolha.forma)">
      <p v-if="!maquininhas.length" class="eg__aviso">
        <i class="ph ph-credit-card" aria-hidden="true" />
        <span>
          {{
            geraFinanceiro
              ? t('financeiro.receber.semMaquininhaFinanceiro')
              : t('financeiro.receber.semMaquininha')
          }}
          <RouterLink v-if="geraFinanceiro" to="/clinica/financeiro/configuracao" class="fp__link">
            {{ t('financeiro.receber.irParaMaquininhas') }}
          </RouterLink>
        </span>
      </p>
      <template v-else>
        <div class="eg__secao">
          <label class="eg__rotulo" :for="id('maquininha')">{{
            t('financeiro.receber.maquininha')
          }}</label>
          <Select
            :model-value="escolha.maquininhaId"
            :input-id="id('maquininha')"
            :options="opcoesDeMaquininha"
            option-label="rotulo"
            option-value="valor"
            :placeholder="t('financeiro.receber.escolhaMaquininha')"
            :invalid="falta === 'SEM_MAQUININHA'"
            :disabled="desligado"
            @update:model-value="mudar('maquininhaId', $event)"
          />
        </div>
        <div class="eg__linha">
          <div class="eg__secao">
            <label class="eg__rotulo" :for="id('bandeira')">
              {{ t('financeiro.maquininhas.colunas.bandeira') }}
              <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
            </label>
            <Select
              :model-value="escolha.bandeira"
              :input-id="id('bandeira')"
              :options="opcoesDeBandeira"
              option-label="rotulo"
              option-value="valor"
              show-clear
              :disabled="desligado"
              @update:model-value="mudar('bandeira', $event)"
            />
          </div>
          <div v-if="escolha.forma === 'CARTAO_CREDITO'" class="eg__secao">
            <label class="eg__rotulo" :for="id('parcelas')">{{
              t('financeiro.receber.parcelas')
            }}</label>
            <InputNumber
              :model-value="escolha.parcelas"
              :input-id="id('parcelas')"
              :min="1"
              :max="PARCELAS_MAX"
              :suffix="t('financeiro.receber.vezesSufixo')"
              :disabled="desligado"
              @update:model-value="mudar('parcelas', $event)"
            />
          </div>
        </div>
        <div class="eg__linha">
          <div class="eg__secao">
            <label class="eg__rotulo" :for="id('nsu')">
              {{ t('financeiro.receber.nsu') }}
              <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
            </label>
            <InputText
              :id="id('nsu')"
              :model-value="escolha.nsu"
              maxlength="40"
              :disabled="desligado"
              @update:model-value="mudar('nsu', $event ?? '')"
            />
          </div>
          <div class="eg__secao">
            <label class="eg__rotulo" :for="id('autorizacao')">
              {{ t('financeiro.receber.autorizacao') }}
              <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
            </label>
            <InputText
              :id="id('autorizacao')"
              :model-value="escolha.autorizacao"
              maxlength="40"
              :disabled="desligado"
              @update:model-value="mudar('autorizacao', $event ?? '')"
            />
          </div>
        </div>
      </template>
    </template>

    <!-- Pix, transferência, boleto, outro -->
    <div v-if="usaConta(escolha.forma) && contas.length" class="eg__secao">
      <label class="eg__rotulo" :for="id('conta')">{{
        t('financeiro.receber.contaOndeCai')
      }}</label>
      <Select
        :model-value="escolha.contaFinanceiraId"
        :input-id="id('conta')"
        :options="opcoesDeConta"
        option-label="rotulo"
        option-value="valor"
        :disabled="desligado"
        @update:model-value="mudar('contaFinanceiraId', $event)"
      />
    </div>

    <!-- Convênio -->
    <div v-if="escolha.forma === 'CONVENIO'" class="eg__secao">
      <label class="eg__rotulo" :for="id('convenio')">{{ t('financeiro.receber.convenio') }}</label>
      <p v-if="!convenios.length" class="eg__aviso">
        <i class="ph ph-shield-plus" aria-hidden="true" />
        <span>{{ t('financeiro.receber.semConvenio') }}</span>
      </p>
      <Select
        v-else
        :model-value="escolha.convenioId"
        :input-id="id('convenio')"
        :options="opcoesDeConvenio"
        option-label="rotulo"
        option-value="valor"
        :invalid="falta === 'SEM_CONVENIO'"
        :disabled="desligado"
        @update:model-value="mudar('convenioId', $event)"
      />
    </div>
  </section>
</template>

<style scoped>
.fp {
  display: grid;
  gap: 16px;
}

.fp__entra,
.fp__troco {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin: 0;
  padding: 0.7rem 0.85rem;
  border-radius: 0.85rem;
  font-weight: 650;
}

.fp__entra {
  background: var(--ok-fundo);
  color: var(--ok-tinta);
}

.fp__troco {
  background: var(--superficie-2);
  color: var(--tinta);
}

.fp__formas {
  display: grid !important;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.4rem;
}

.fp__formas :deep(.p-togglebutton) {
  justify-content: flex-start;
  border-radius: 0.75rem !important;
}

.fp__formas :deep(.p-togglebutton-content) {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.fp__aviso {
  display: grid;
  gap: 0.6rem;
  padding: 0.75rem;
  border-radius: 0.85rem;
  background: var(--atencao-fundo);
}

.fp__abrir {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
}

.fp__link {
  color: var(--musgo);
  font-weight: 650;
}
</style>
