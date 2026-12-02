<script setup lang="ts">
/**
 * Uma taxa da maquininha (PJ-MZFI6G): modalidade (débito, crédito à vista ou parcelado de 2 a 24
 * vezes), bandeira (todas, ou uma exceção que vence a de todas na venda), a taxa em percentual
 * (pontos-base na API: 1,99% = 199) e o prazo D+N da primeira parcela.
 *
 * Modalidade e bandeira não mudam depois de criada (o PATCH muda faixa, taxa e prazo). Faixa que
 * cruza outra da mesma modalidade e bandeira volta `MAQUININHA_TAXA_SOBREPOSTA` com o `taxaId` da
 * que já existe: a gaveta oferece abrir essa.
 */
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoFinanceiro } from '@/components/financeiro/regras-do-financeiro'
import {
  bpDePercentual,
  percentualDeBp,
  useRotulosDoFinanceiro,
} from '@/components/financeiro/useRotulosDoFinanceiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  BANDEIRAS,
  criarTaxa,
  editarTaxa,
  MODALIDADES,
  PARCELAS_MAX,
  PARCELAS_MIN,
  PRAZO_MAX_DIAS,
  TAXA_MAX_BP,
  type Bandeira,
  type EdicaoDaTaxa,
  type Maquininha,
  type ModalidadeDeCartao,
  type TaxaDaMaquininha,
} from '@/service/parceiro/financeiro-service'

const props = withDefaults(
  defineProps<{ maquininha: Maquininha; taxa?: TaxaDaMaquininha | null }>(),
  { taxa: null },
)
const emit = defineEmits<{
  salva: [taxa: TaxaDaMaquininha]
  'abrir-existente': [taxa: TaxaDaMaquininha]
}>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const rotulos = useRotulosDoFinanceiro()

const TODAS = 'TODAS'

/** O prazo que costuma valer para cada modalidade: o débito cai no dia seguinte, o crédito em 30. */
const PRAZO_SUGERIDO: Record<ModalidadeDeCartao, number> = {
  DEBITO: 1,
  CREDITO_A_VISTA: 30,
  CREDITO_PARCELADO: 30,
}

const modalidade = ref<ModalidadeDeCartao>('DEBITO')
const bandeira = ref<Bandeira | typeof TODAS>(TODAS)
const parcelasDe = ref<number | null>(2)
const parcelasAte = ref<number | null>(6)
const percentual = ref<number | null>(null)
const prazo = ref<number | null>(PRAZO_SUGERIDO.DEBITO)
const prazoMexido = ref(false)

const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const existente = ref<TaxaDaMaquininha | null>(null)

/* Abre preenchida com a taxa (ou vazia); "abrir a que já existe" troca a taxa com a gaveta aberta. */
function preencher() {
  const x = props.taxa
  modalidade.value = x?.modalidade ?? 'DEBITO'
  bandeira.value = x?.bandeira ?? TODAS
  parcelasDe.value = x?.modalidade === 'CREDITO_PARCELADO' ? x.parcelasDe : 2
  parcelasAte.value = x?.modalidade === 'CREDITO_PARCELADO' ? x.parcelasAte : 6
  percentual.value = x ? percentualDeBp(x.taxaBp) : null
  prazo.value = x?.prazoDias ?? PRAZO_SUGERIDO.DEBITO
  prazoMexido.value = Boolean(x)
  tentou.value = false
  erro.value = ''
  existente.value = null
}

/*
 * `immediate`: a tela monta esta gaveta já aberta na primeira vez (`v-if` + aberta juntos); sem
 * preencher na montagem, o campo ficava no padrão e o salvar mandava esse valor como mudança.
 */
watch(
  aberta,
  (agora) => {
    if (agora) preencher()
  },
  { immediate: true },
)

watch(
  () => props.taxa,
  () => {
    if (aberta.value) preencher()
  },
)

watch(modalidade, (agora) => {
  if (!prazoMexido.value) prazo.value = PRAZO_SUGERIDO[agora]
})

const parcelado = computed(() => modalidade.value === 'CREDITO_PARCELADO')

const opcoesDeModalidade = computed(() =>
  MODALIDADES.map((valor) => ({ valor, rotulo: t(`financeiro.modalidades.${valor}`) })),
)

const opcoesDeBandeira = computed(() => [
  { valor: TODAS, rotulo: t('financeiro.maquininhas.todasBandeiras') },
  ...BANDEIRAS.map((valor) => ({ valor, rotulo: rotulos.bandeira(valor) })),
])

const faixaInvertida = computed(
  () =>
    parcelado.value &&
    parcelasDe.value !== null &&
    parcelasAte.value !== null &&
    parcelasDe.value > parcelasAte.value,
)
const faixaInvalida = computed(
  () =>
    tentou.value &&
    parcelado.value &&
    (parcelasDe.value === null || parcelasAte.value === null || faixaInvertida.value),
)
const taxaInvalida = computed(() => tentou.value && percentual.value === null)
const prazoInvalido = computed(() => tentou.value && prazo.value === null)

function mudancas(x: TaxaDaMaquininha): EdicaoDaTaxa {
  const corpo: EdicaoDaTaxa = {}
  const bp = bpDePercentual(percentual.value)
  if (bp !== null && bp !== x.taxaBp) corpo.taxaBp = bp
  if (prazo.value !== null && prazo.value !== x.prazoDias) corpo.prazoDias = prazo.value
  if (parcelado.value) {
    if (parcelasDe.value !== null && parcelasDe.value !== x.parcelasDe)
      corpo.parcelasDe = parcelasDe.value
    if (parcelasAte.value !== null && parcelasAte.value !== x.parcelasAte)
      corpo.parcelasAte = parcelasAte.value
  }
  return corpo
}

async function salvar() {
  tentou.value = true
  erro.value = ''
  existente.value = null

  const taxaBp = bpDePercentual(percentual.value)
  if (taxaBp === null || prazo.value === null || faixaInvalida.value) return

  salvando.value = true

  try {
    let salva: TaxaDaMaquininha

    if (props.taxa) {
      const corpo = mudancas(props.taxa)
      if (!Object.keys(corpo).length) {
        aberta.value = false
        return
      }
      salva = await editarTaxa(props.maquininha.id, props.taxa.id, corpo, parceiroQuery())
    } else {
      salva = await criarTaxa(
        props.maquininha.id,
        {
          modalidade: modalidade.value,
          taxaBp,
          prazoDias: prazo.value,
          ...(bandeira.value !== TODAS ? { bandeira: bandeira.value } : {}),
          ...(parcelado.value
            ? { parcelasDe: parcelasDe.value ?? 2, parcelasAte: parcelasAte.value ?? 2 }
            : {}),
        },
        parceiroQuery(),
      )
    }

    toast.add({
      severity: 'success',
      summary: props.taxa
        ? t('financeiro.maquininhas.taxaSalva')
        : t('financeiro.maquininhas.taxaCriada'),
      life: 3000,
    })
    emit('salva', salva)
    aberta.value = false
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.maquininhas.erroAoSalvarTaxa'))
    erro.value = lido.mensagem

    if (lido.codigo === 'MAQUININHA_TAXA_SOBREPOSTA') {
      const id = lido.detalhes.taxaId
      existente.value = (props.maquininha.taxas ?? []).find((x) => x.id === id) ?? null
    }
  } finally {
    salvando.value = false
  }
}

function abrirExistente() {
  if (!existente.value) return
  emit('abrir-existente', existente.value)
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="
      taxa
        ? t('financeiro.maquininhas.taxaGaveta.editarTitulo')
        : t('financeiro.maquininhas.taxaGaveta.novaTitulo')
    "
    icone="ph ph-percent"
  >
    <form id="taxa-da-maquininha" class="eg" novalidate @submit.prevent="salvar">
      <p class="eg__dica">
        {{ t('financeiro.maquininhas.taxaGaveta.daMaquininha', { nome: maquininha.nome }) }}
      </p>

      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.maquininhas.taxaGaveta.quando') }}</h3>

        <div class="eg__secao">
          <span id="tg-modalidade" class="eg__rotulo">
            {{ t('financeiro.maquininhas.taxaGaveta.modalidade') }}
          </span>
          <p v-if="taxa" class="tg__fixo">{{ t(`financeiro.modalidades.${taxa.modalidade}`) }}</p>
          <SelectButton
            v-else
            v-model="modalidade"
            :options="opcoesDeModalidade"
            option-label="rotulo"
            option-value="valor"
            :allow-empty="false"
            aria-labelledby="tg-modalidade"
            :disabled="salvando"
          />
        </div>

        <div v-if="parcelado" class="eg__linha">
          <div class="eg__secao">
            <label class="eg__rotulo" for="tg-de">{{
              t('financeiro.maquininhas.taxaGaveta.de')
            }}</label>
            <InputNumber
              v-model="parcelasDe"
              input-id="tg-de"
              :min="PARCELAS_MIN"
              :max="PARCELAS_MAX"
              :suffix="t('financeiro.maquininhas.taxaGaveta.vezesSufixo')"
              :invalid="faixaInvalida"
              :disabled="salvando"
            />
          </div>
          <div class="eg__secao">
            <label class="eg__rotulo" for="tg-ate">{{
              t('financeiro.maquininhas.taxaGaveta.ate')
            }}</label>
            <InputNumber
              v-model="parcelasAte"
              input-id="tg-ate"
              :min="PARCELAS_MIN"
              :max="PARCELAS_MAX"
              :suffix="t('financeiro.maquininhas.taxaGaveta.vezesSufixo')"
              :invalid="faixaInvalida"
              :disabled="salvando"
            />
          </div>
        </div>
        <small v-if="faixaInvalida" class="eg__invalido">
          {{ t('financeiro.maquininhas.taxaGaveta.faixaInvalida') }}
        </small>

        <div class="eg__secao">
          <label class="eg__rotulo" for="tg-bandeira">
            {{ t('financeiro.maquininhas.taxaGaveta.bandeira') }}
          </label>
          <p v-if="taxa" id="tg-bandeira" class="tg__fixo">{{ rotulos.bandeira(taxa.bandeira) }}</p>
          <Select
            v-else
            v-model="bandeira"
            input-id="tg-bandeira"
            :options="opcoesDeBandeira"
            option-label="rotulo"
            option-value="valor"
            :disabled="salvando"
          />
          <p class="eg__dica">{{ t('financeiro.maquininhas.taxaGaveta.bandeiraDica') }}</p>
        </div>
      </section>

      <section class="eg__grupo">
        <h3 class="eg__grupo-titulo">{{ t('financeiro.maquininhas.taxaGaveta.quanto') }}</h3>

        <div class="eg__linha">
          <div class="eg__secao">
            <label class="eg__rotulo" for="tg-taxa">{{
              t('financeiro.maquininhas.taxaGaveta.taxa')
            }}</label>
            <InputNumber
              v-model="percentual"
              input-id="tg-taxa"
              :min="0"
              :max="TAXA_MAX_BP / 100"
              :min-fraction-digits="2"
              :max-fraction-digits="2"
              :locale="rotulos.intl()"
              suffix=" %"
              :invalid="taxaInvalida"
              :disabled="salvando"
            />
          </div>
          <div class="eg__secao">
            <label class="eg__rotulo" for="tg-prazo">{{
              t('financeiro.maquininhas.taxaGaveta.prazo')
            }}</label>
            <InputNumber
              v-model="prazo"
              input-id="tg-prazo"
              prefix="D+"
              :min="0"
              :max="PRAZO_MAX_DIAS"
              :invalid="prazoInvalido"
              :disabled="salvando"
              @input="prazoMexido = true"
            />
          </div>
        </div>
        <small v-if="taxaInvalida || prazoInvalido" class="eg__invalido">
          {{ t('financeiro.maquininhas.taxaGaveta.taxaEPrazo') }}
        </small>
        <p class="eg__dica">{{ t('financeiro.maquininhas.taxaGaveta.prazoDica') }}</p>
        <p class="eg__dica">{{ t('financeiro.maquininhas.taxaGaveta.vendasNovas') }}</p>
      </section>

      <div v-if="erro" class="tg__erro" role="alert">
        <p class="eg__erro">
          <i class="ph ph-warning-circle" aria-hidden="true" />
          <span>{{ erro }}</span>
        </p>
        <Button
          v-if="existente"
          type="button"
          size="small"
          severity="secondary"
          outlined
          icon="ph ph-arrow-square-out"
          :label="
            t('financeiro.maquininhas.taxaGaveta.abrirExistente', {
              faixa: rotulos.faixa(existente),
            })
          "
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
        form="taxa-da-maquininha"
        icon="ph ph-check"
        :label="
          taxa
            ? t('financeiro.maquininhas.taxaGaveta.salvar')
            : t('financeiro.maquininhas.taxaGaveta.criar')
        "
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.tg__fixo {
  margin: 0;
  padding: 0.55rem 0.75rem;
  border-radius: 0.6rem;
  background: var(--superficie-2);
  color: var(--tinta);
  font-weight: 600;
}

.tg__erro {
  display: grid;
  gap: 0.6rem;
  justify-items: start;
}
</style>
