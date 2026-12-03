<script setup lang="ts">
/**
 * Ajustar o saldo de um banco ou do cofre (PJ-Y3MAIU e PJ-3BCTOP; guia "Caixa e banco",
 * `POST /contas/:id/ajustes`). O mesmo formulário faz as duas coisas:
 *
 * - **Saldo inicial**: o saldo do dia em que a clínica começou a usar o sistema. Vai sem categoria
 *   (a API põe em "Saldo inicial", fora do DRE) e com a descrição fixa; o negativo é a conta que
 *   estava no vermelho.
 * - **Diferença do extrato**: o que o extrato do banco mostra e o sistema não tem (tarifa, juros,
 *   rendimento). Entrou ou saiu, com descrição e categoria opcional: sem categoria fica fora do
 *   resultado; com ela, entra no DRE do mês do dia.
 *
 * A gaveta do caixa (CAIXA) não recebe ajuste: ela mexe pela sangria e pelo suprimento. O ajuste
 * lançado aqui se estorna no extrato, com motivo (`EstornarAjusteGaveta`).
 */
import Button from 'primevue/button'
import DatePicker from 'primevue/datepicker'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { somarDias } from '@/components/financeiro/a-pagar'
import {
  centavosDeReais,
  dataDoDia,
  diaDaApi,
  lerErroDoFinanceiro,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  GRUPOS_DO_DRE,
  listarCategorias,
  type Categoria,
  type ContaFinanceira,
} from '@/service/parceiro/financeiro-service'
import {
  DESCRICAO_DO_AJUSTE_MAX,
  DESCRICAO_DO_AJUSTE_MIN,
  DIAS_DO_EXTRATO_MAX,
  lancarAjuste,
} from '@/service/parceiro/financeiro-tesouraria-service'

export type TipoDeAjuste = 'INICIAL' | 'DIFERENCA'

const props = withDefaults(
  defineProps<{
    conta: ContaFinanceira | null
    hoje: string
    /** Com o que a gaveta abre: o atalho do banco sem lançamento abre no saldo inicial. */
    tipoInicial?: TipoDeAjuste
    /** O saldo de hoje da conta, para mostrar como fica depois do ajuste. */
    saldoDeHoje?: number | null
  }>(),
  { tipoInicial: 'DIFERENCA', saldoDeHoje: null },
)
const emit = defineEmits<{ lancado: [] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()
const { reais, intl } = useDinheiro()

type Campo = 'valor' | 'descricao' | 'categoria' | 'dia' | ''

const tipo = ref<TipoDeAjuste>(props.tipoInicial)
const sentido = ref<'ENTROU' | 'SAIU'>('SAIU')
const valor = ref<number | null>(null)
const descricao = ref('')
const categoria = ref<string | null>(null)
const dia = ref<Date>(dataDoDia(props.hoje))
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const campoComErro = ref<Campo>('')
/** "Saldo de Cofre: R$ 100,00.", quando a saída passa do que o cofre tem. */
const saldoDaConta = ref('')

watch(
  aberta,
  (agora) => {
    if (!agora) return
    tipo.value = props.tipoInicial
    sentido.value = 'SAIU'
    valor.value = null
    descricao.value = ''
    categoria.value = null
    dia.value = dataDoDia(props.hoje)
    tentou.value = false
    erro.value = ''
    campoComErro.value = ''
    saldoDaConta.value = ''
  },
  { immediate: true },
)

/* Trocar o que é limpa o erro da escolha anterior. */
watch(tipo, () => {
  erro.value = ''
  campoComErro.value = ''
  saldoDaConta.value = ''
})

const ehInicial = computed(() => tipo.value === 'INICIAL')

const opcoesDeTipo = computed(() => [
  { valor: 'INICIAL', rotulo: t('financeiro.ajuste.tipos.INICIAL') },
  { valor: 'DIFERENCA', rotulo: t('financeiro.ajuste.tipos.DIFERENCA') },
])
const opcoesDeSentido = computed(() => [
  { valor: 'ENTROU', rotulo: t('financeiro.ajuste.sentidos.ENTROU') },
  { valor: 'SAIU', rotulo: t('financeiro.ajuste.sentidos.SAIU') },
])

/* ------------------------------------------------------------------------- as categorias */

const categorias = ref<Categoria[]>([])
const carregandoCategorias = ref(false)
let categoriasLidas = false

/* As categorias só fazem falta na diferença: lidas uma vez, na primeira vez que ela aparece. */
watch(
  () => aberta.value && !ehInicial.value,
  async (precisa) => {
    if (!precisa || categoriasLidas) return
    categoriasLidas = true
    carregandoCategorias.value = true
    try {
      categorias.value = await listarCategorias(parceiroQuery())
    } catch {
      categoriasLidas = false
    } finally {
      carregandoCategorias.value = false
    }
  },
  { immediate: true },
)

/** As ativas, na ordem do DRE, agrupadas pelo grupo. */
const opcoesDeCategoria = computed(() =>
  GRUPOS_DO_DRE.map((grupo) => ({
    rotulo: t(`financeiro.planoDeContas.grupos.${grupo}.titulo`),
    itens: categorias.value
      .filter((c) => c.grupo === grupo && c.ativa)
      .map((c) => ({ valor: c.id, rotulo: c.nome })),
  })).filter((grupo) => grupo.itens.length),
)

/* ---------------------------------------------------------------------------- o valor */

const centavosDigitados = computed(() => centavosDeReais(valor.value) ?? 0)

/** O que vai para a API: positivo entra, negativo sai. */
const centavos = computed(() => {
  if (ehInicial.value) return centavosDigitados.value
  const absoluto = Math.abs(centavosDigitados.value)
  return sentido.value === 'SAIU' ? -absoluto : absoluto
})

const faltaValor = computed(() => tentou.value && centavos.value === 0)
const descricaoLimpa = computed(() => descricao.value.trim())
const faltaDescricao = computed(
  () => tentou.value && !ehInicial.value && descricaoLimpa.value.length < DESCRICAO_DO_AJUSTE_MIN,
)

/** "Saldo hoje: R$ 1.350,00 → R$ 1.337,50": o ajuste de um dia passado também muda o de hoje. */
const saldoDepois = computed(() =>
  typeof props.saldoDeHoje === 'number' && centavos.value !== 0
    ? props.saldoDeHoje + centavos.value
    : null,
)

/* ------------------------------------------------------------------------------ lançar */

/** O erro vai para perto do campo que o causou; o resto fica no pé do formulário. */
function campoDoErro(codigo: string): Campo {
  if (codigo === 'CONTA_FINANCEIRA_SEM_SALDO') return 'valor'
  if (codigo === 'CATEGORIA_INVALIDA') return 'categoria'
  if (codigo === 'FINANCEIRO_PERIODO_FECHADO' || codigo === 'LANCAMENTO_DATA_INVALIDA') return 'dia'
  return ''
}

async function confirmar() {
  tentou.value = true
  const conta = props.conta
  if (!conta || salvando.value || centavos.value === 0 || faltaDescricao.value) return
  salvando.value = true
  erro.value = ''
  campoComErro.value = ''
  saldoDaConta.value = ''
  try {
    await lancarAjuste(
      conta.id,
      {
        valorCentavos: centavos.value,
        dia: diaDaApi(dia.value),
        descricao: ehInicial.value ? t('financeiro.saldoInicial.descricao') : descricaoLimpa.value,
        ...(!ehInicial.value && categoria.value ? { categoriaId: categoria.value } : {}),
      },
      parceiroQuery(),
    )
    toast.add({
      severity: 'success',
      summary: ehInicial.value
        ? t('financeiro.saldoInicial.lancado')
        : t('financeiro.ajuste.lancado'),
      life: 3000,
    })
    emit('lancado')
    aberta.value = false
  } catch (err) {
    const lido = lerErroDoFinanceiro(
      err,
      ehInicial.value ? t('financeiro.saldoInicial.erro') : t('financeiro.ajuste.erro'),
    )
    erro.value = lido.mensagem
    campoComErro.value = campoDoErro(lido.codigo)
    /* O cofre não fica negativo: a API manda quanto ele tem, a tela diz. */
    const saldo = lido.detalhes.saldoCentavos
    if (lido.codigo === 'CONTA_FINANCEIRA_SEM_SALDO' && typeof saldo === 'number' && conta) {
      saldoDaConta.value = t('financeiro.aPagar.pagar.saldoDaConta', {
        conta: conta.nome,
        valor: reais(saldo),
      })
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
      ehInicial
        ? t('financeiro.saldoInicial.titulo', { conta: conta?.nome ?? '' })
        : t('financeiro.ajuste.titulo', { conta: conta?.nome ?? '' })
    "
    :icone="ehInicial ? 'ph ph-flag' : 'ph ph-scales'"
    largura="30rem"
  >
    <form id="ajuste-de-saldo" class="eg" novalidate @submit.prevent="confirmar">
      <div class="eg__secao">
        <span id="ajs-tipo" class="eg__rotulo">{{ t('financeiro.ajuste.oQueE') }}</span>
        <SelectButton
          v-model="tipo"
          :options="opcoesDeTipo"
          option-label="rotulo"
          option-value="valor"
          :allow-empty="false"
          aria-labelledby="ajs-tipo"
          :disabled="salvando"
          class="ajs__escolha"
          data-tipo-do-ajuste
        />
        <p class="eg__dica" data-dica-do-tipo>
          {{ ehInicial ? t('financeiro.saldoInicial.dica') : t('financeiro.ajuste.dica') }}
        </p>
      </div>

      <div v-if="!ehInicial" class="eg__secao">
        <span id="ajs-sentido" class="eg__rotulo">{{ t('financeiro.ajuste.sentido') }}</span>
        <SelectButton
          v-model="sentido"
          :options="opcoesDeSentido"
          option-label="rotulo"
          option-value="valor"
          :allow-empty="false"
          aria-labelledby="ajs-sentido"
          :disabled="salvando"
          class="ajs__escolha"
          data-sentido
        />
      </div>

      <div class="eg__secao">
        <label class="eg__rotulo" for="ajs-valor">{{
          ehInicial ? t('financeiro.saldoInicial.valor') : t('financeiro.ajuste.valor')
        }}</label>
        <InputNumber
          v-model="valor"
          input-id="ajs-valor"
          mode="currency"
          currency="BRL"
          :locale="intl()"
          :min="ehInicial ? undefined : 0"
          :invalid="faltaValor || campoComErro === 'valor'"
          :disabled="salvando"
          data-campo-valor
        />
        <small v-if="faltaValor" class="eg__invalido">{{
          ehInicial
            ? t('financeiro.saldoInicial.valorObrigatorio')
            : t('financeiro.ajuste.valorObrigatorio')
        }}</small>
        <small v-else-if="campoComErro === 'valor'" class="eg__invalido" role="alert">{{
          erro
        }}</small>
        <p v-if="campoComErro === 'valor' && saldoDaConta" class="eg__dica" data-saldo-da-conta>
          {{ saldoDaConta }}
        </p>
        <p v-else-if="ehInicial" class="eg__dica">{{ t('financeiro.saldoInicial.valorDica') }}</p>
        <p v-if="saldoDepois !== null" class="ajs__saldo ui-num" data-saldo-depois>
          <span>{{ t('financeiro.ajuste.saldoHoje') }}</span>
          <span>{{ reais(saldoDeHoje) }}</span>
          <i class="ph ph-arrow-right" aria-hidden="true" />
          <strong :class="{ 'ajs__saldo--negativo': saldoDepois < 0 }">{{
            reais(saldoDepois)
          }}</strong>
        </p>
      </div>

      <template v-if="!ehInicial">
        <div class="eg__secao">
          <label class="eg__rotulo" for="ajs-descricao">{{
            t('financeiro.ajuste.descricao')
          }}</label>
          <InputText
            id="ajs-descricao"
            v-model="descricao"
            :maxlength="DESCRICAO_DO_AJUSTE_MAX"
            :placeholder="t('financeiro.ajuste.descricaoExemplo')"
            :invalid="faltaDescricao"
            :disabled="salvando"
            data-campo-descricao
          />
          <small v-if="faltaDescricao" class="eg__invalido">{{
            t('financeiro.ajuste.descricaoObrigatoria')
          }}</small>
        </div>

        <div class="eg__secao">
          <label class="eg__rotulo" for="ajs-categoria">{{
            t('financeiro.ajuste.categoria')
          }}</label>
          <Select
            v-model="categoria"
            input-id="ajs-categoria"
            :options="opcoesDeCategoria"
            option-label="rotulo"
            option-value="valor"
            option-group-label="rotulo"
            option-group-children="itens"
            :placeholder="t('financeiro.ajuste.categoriaNenhuma')"
            show-clear
            :loading="carregandoCategorias"
            :invalid="campoComErro === 'categoria'"
            :disabled="salvando"
            data-campo-categoria
          />
          <small v-if="campoComErro === 'categoria'" class="eg__invalido" role="alert">{{
            erro
          }}</small>
          <p v-else class="eg__dica" data-dica-da-categoria>
            {{
              categoria
                ? t('financeiro.ajuste.categoriaComDre')
                : t('financeiro.ajuste.categoriaSemDre')
            }}
          </p>
        </div>
      </template>

      <div class="eg__secao">
        <span id="ajs-dia" class="eg__rotulo">{{ t('financeiro.saldoInicial.dia') }}</span>
        <DatePicker
          v-model="dia"
          inline
          :min-date="dataDoDia(somarDias(hoje, -DIAS_DO_EXTRATO_MAX))"
          :max-date="dataDoDia(hoje)"
          aria-labelledby="ajs-dia"
          :disabled="salvando"
          class="ajs__calendario"
          data-campo-dia
        />
        <small v-if="campoComErro === 'dia'" class="eg__invalido" role="alert" data-erro-dia>{{
          erro
        }}</small>
      </div>

      <p v-if="erro && !campoComErro" class="eg__erro" role="alert" data-erro-ajuste>
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
    </form>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('cadastro.cancelar')"
        :disabled="salvando"
        @click="aberta = false"
      />
      <Button
        type="submit"
        form="ajuste-de-saldo"
        icon="ph ph-check"
        :label="ehInicial ? t('financeiro.saldoInicial.lancar') : t('financeiro.ajuste.lancar')"
        :loading="salvando"
        data-lancar-ajuste
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.ajs__escolha {
  display: flex;
  width: 100%;
}

.ajs__escolha :deep(.p-togglebutton) {
  flex: 1;
}

.ajs__calendario {
  width: 100%;
}

.ajs__saldo {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  margin: 0.35rem 0 0;
  padding: 0.55rem 0.75rem;
  border-radius: 0.75rem;
  background: var(--superficie-2);
  color: var(--tinta-2);
  font-size: 0.875rem;
}

.ajs__saldo strong {
  color: var(--tinta);
}

.ajs__saldo .ajs__saldo--negativo {
  color: var(--risco-tinta);
}
</style>
