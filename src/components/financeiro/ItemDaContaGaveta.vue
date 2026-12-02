<script setup lang="ts">
/**
 * Editar um item da conta aberta (PJ-R0S6GP, `PATCH /financeiro/comandas/:id/itens/:itemId`):
 * quantidade, preço unitário, desconto do item e o animal. Manda só o que mudou.
 *
 * O preço segue a tabela: muda na conta quando o item é de preço livre, ou para quem gere preços
 * (senão a API recusa com `PRECO_NAO_EDITAVEL`, e a frase dela aparece aqui).
 */
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import Select from 'primevue/select'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import {
  centavosDeReais,
  detalheDoTeto,
  lerErroDoFinanceiro,
  reaisDeCentavos,
  useDinheiro,
} from '@/components/financeiro/regras-do-financeiro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  editarItemDaConta,
  PRECO_MAX_CENTAVOS,
  type ContaDoCliente,
  type EdicaoDoItemDaConta,
  type ItemDaConta,
  type ResumoDaConta,
} from '@/service/parceiro/financeiro-service'

const props = defineProps<{ conta: ContaDoCliente; item: ItemDaConta }>()
const emit = defineEmits<{ salvo: [resumo: ResumoDaConta]; mudou: [] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const { intl } = useDinheiro()

const quantidade = ref<number | null>(1)
const preco = ref<number | null>(null)
const desconto = ref<number | null>(null)
const pacienteId = ref<string | null>(null)
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const teto = ref('')

function preencher() {
  quantidade.value = props.item.quantidade
  preco.value = reaisDeCentavos(props.item.precoUnitarioCentavos)
  desconto.value = reaisDeCentavos(props.item.descontoCentavos)
  pacienteId.value = props.item.pacienteId
  tentou.value = false
  erro.value = ''
  teto.value = ''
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
  () => props.item,
  () => {
    if (aberta.value) preencher()
  },
)

const animais = computed(
  () => (props.conta.pacientes ?? []) as unknown as { id: string; nome: string }[],
)
const opcoesDeAnimal = computed(() => animais.value.map((a) => ({ valor: a.id, rotulo: a.nome })))

const quantidadeInvalida = computed(
  () => tentou.value && (!quantidade.value || quantidade.value <= 0),
)

function mudancas(): EdicaoDoItemDaConta {
  const corpo: EdicaoDoItemDaConta = {}
  const i = props.item
  if (quantidade.value && quantidade.value !== i.quantidade) corpo.quantidade = quantidade.value
  const novoPreco = centavosDeReais(preco.value)
  if (novoPreco !== null && novoPreco !== i.precoUnitarioCentavos)
    corpo.precoUnitarioCentavos = novoPreco
  const novoDesconto = centavosDeReais(desconto.value) ?? 0
  if (novoDesconto !== i.descontoCentavos) corpo.descontoCentavos = novoDesconto
  if (pacienteId.value !== i.pacienteId) corpo.pacienteId = pacienteId.value
  return corpo
}

async function salvar() {
  tentou.value = true
  erro.value = ''
  if (quantidadeInvalida.value) return

  const corpo = mudancas()
  if (!Object.keys(corpo).length) {
    aberta.value = false
    return
  }

  salvando.value = true
  try {
    const resumo = await editarItemDaConta(props.conta.id, props.item.id, corpo, parceiroQuery())
    emit('salvo', resumo)
    aberta.value = false
  } catch (err) {
    const lido = lerErroDoFinanceiro(err, t('financeiro.contaDoCliente.erroAoMudar'))
    erro.value = lido.mensagem
    teto.value =
      lido.codigo === 'DESCONTO_ACIMA_DO_LIVRE' ? detalheDoTeto(lido.detalhes, t, intl()) : ''
    if (lido.codigo === 'COMANDA_NAO_ABERTA' || lido.codigo === 'FINANCEIRO_ALTERADO') emit('mudou')
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('financeiro.itemDaConta.titulo')"
    icone="ph ph-pencil-simple"
  >
    <form id="item-da-conta" class="eg" novalidate @submit.prevent="salvar">
      <p class="ic__item">{{ item.descricao }}</p>

      <div class="eg__linha">
        <div class="eg__secao">
          <label class="eg__rotulo" for="ic-quantidade">{{
            t('financeiro.lancar.quantidade')
          }}</label>
          <InputNumber
            v-model="quantidade"
            input-id="ic-quantidade"
            :min="0.001"
            :max-fraction-digits="3"
            :locale="intl()"
            :invalid="quantidadeInvalida"
            :disabled="salvando"
          />
        </div>
        <div class="eg__secao">
          <label class="eg__rotulo" for="ic-preco">{{ t('financeiro.itemDaConta.preco') }}</label>
          <InputNumber
            v-model="preco"
            input-id="ic-preco"
            mode="currency"
            currency="BRL"
            :locale="intl()"
            :min="0"
            :max="PRECO_MAX_CENTAVOS / 100"
            :disabled="salvando"
          />
        </div>
      </div>
      <p class="eg__dica">{{ t('financeiro.itemDaConta.precoDica') }}</p>

      <div class="eg__secao">
        <label class="eg__rotulo" for="ic-desconto">
          {{ t('financeiro.itemDaConta.desconto') }}
          <span class="eg__opcional">{{ t('financeiro.opcional') }}</span>
        </label>
        <InputNumber
          v-model="desconto"
          input-id="ic-desconto"
          mode="currency"
          currency="BRL"
          :locale="intl()"
          :min="0"
          :disabled="salvando"
        />
      </div>

      <div v-if="animais.length" class="eg__secao">
        <label class="eg__rotulo" for="ic-animal">{{ t('financeiro.lancar.animal') }}</label>
        <Select
          v-model="pacienteId"
          input-id="ic-animal"
          :options="opcoesDeAnimal"
          option-label="rotulo"
          option-value="valor"
          show-clear
          :placeholder="t('financeiro.itemDaConta.semAnimal')"
          :disabled="salvando"
        />
      </div>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
      <p v-if="teto" class="eg__dica">{{ teto }}</p>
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
        form="item-da-conta"
        icon="ph ph-check"
        :label="t('financeiro.precos.salvar')"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.ic__item {
  margin: 0;
  padding: 0.6rem 0.8rem;
  border-radius: 0.75rem;
  background: var(--superficie-2);
  color: var(--tinta);
  font-weight: 650;
}
</style>
