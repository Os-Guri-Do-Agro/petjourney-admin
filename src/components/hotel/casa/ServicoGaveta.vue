<script setup lang="ts">
/**
 * Um serviço da casa (E7-01, guia e7 8): um por tipo (o segundo dá `SERVICO_DUPLICADO`), o preço em
 * reais na tela e centavos no corpo, e se cobra por diária ou uma vez por estadia. O tipo não muda
 * depois de criado.
 *
 * A escolha do tipo mostra todos, cada um com o seu desenho; o que a casa já tem fica na lista,
 * apagado, com "A casa já tem" (antes ele sumia e ninguém sabia por quê). Com a API do nome
 * próprio (B7: a lista de serviços traz a chave `nome`), entra "Outro serviço (com nome)" e o
 * campo "Nome do serviço", de 2 a 60 letras, único na casa sem contar maiúsculas e acentos.
 *
 * Salvo, a gaveta fecha e devolve o serviço que a API respondeu (`salvo`): a lista muda na hora.
 * O erro fica escrito aqui dentro (o aviso do portal taparia o X da gaveta).
 */
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import {
  criarServico,
  criarServicoComNome,
  editarServico,
  editarServicoComNome,
  KINDS_DE_SERVICO,
  PRECO_MAX_CENTAVOS,
  SERVICO_NOME_MAX,
  SERVICO_NOME_MIN,
  type KindDeServico,
  type KindDeServicoComOutro,
  type ServicoComNome,
} from '@/service/parceiro/hotel-casa-service'

import { ICONE_DO_SERVICO, useNomeDoServico, useRotulosDaCasa } from './useRotulosDaCasa'

const props = defineProps<{
  servico: ServicoComNome | null
  /** Os tipos fixos que a casa já tem: ficam na escolha, apagados, com o motivo. */
  existentes: KindDeServico[]
  /** A API já fala do nome próprio (B7): oferece o `OUTRO`. */
  comNome?: boolean
  /** Os nomes dos outros serviços `OUTRO` da casa, para avisar o repetido antes da API. */
  nomesEmUso?: string[]
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ salvo: [servico: ServicoComNome] }>()

const { t } = useI18n()
const rotulos = useRotulosDaCasa()
const nomeDoServico = useNomeDoServico()
const { parceiroQuery } = useParceiroPortal()

const kind = ref<KindDeServicoComOutro | null>(null)
const nome = ref('')
const preco = ref<number | null>(null)
const porDiaria = ref(false)
const tentou = ref(false)
const salvando = ref(false)
const erro = ref('')
const erroNoNome = ref('')
const erroNoTipo = ref('')

watch(aberta, (agora) => {
  if (!agora) return
  kind.value = props.servico?.kind ?? null
  nome.value = props.servico?.nome ?? ''
  preco.value =
    typeof props.servico?.precoCentavos === 'number' ? props.servico.precoCentavos / 100 : null
  porDiaria.value = props.servico?.porDiaria ?? false
  tentou.value = false
  erro.value = ''
  erroNoNome.value = ''
  erroNoTipo.value = ''
})

type OpcaoDeTipo = {
  valor: KindDeServicoComOutro
  rotulo: string
  icone: string
  jaTem: boolean
}

const opcoesDeKind = computed<OpcaoDeTipo[]>(() => [
  ...KINDS_DE_SERVICO.map((valor) => ({
    valor,
    rotulo: rotulos.servico(valor),
    icone: ICONE_DO_SERVICO[valor],
    jaTem: props.existentes.includes(valor),
  })),
  ...(props.comNome
    ? [
        {
          valor: 'OUTRO' as const,
          rotulo: t('casaDoHotel.servicoKind.OUTRO'),
          icone: ICONE_DO_SERVICO.OUTRO,
          jaTem: false,
        },
      ]
    : []),
])
const escolhida = computed(() => opcoesDeKind.value.find((o) => o.valor === kind.value) ?? null)

const opcoesDeCobranca = computed(() => [
  { valor: true, rotulo: t('casaDoHotel.servico.porDiaria') },
  { valor: false, rotulo: t('casaDoHotel.servico.porEstadia') },
])

const comCampoDeNome = computed(() => kind.value === 'OUTRO')

/** Sem maiúsculas, sem acento e sem espaço nas pontas: como a API compara os nomes. */
const normalizar = (texto: string) =>
  texto
    .trim()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase()

const problemaDoNome = computed(() => {
  if (!comCampoDeNome.value) return ''
  const limpo = nome.value.trim()
  if (limpo.length < SERVICO_NOME_MIN || limpo.length > SERVICO_NOME_MAX)
    return t('casaDoHotel.servico.nomeTamanho', { min: SERVICO_NOME_MIN, max: SERVICO_NOME_MAX })
  if ((props.nomesEmUso ?? []).some((n) => normalizar(n) === normalizar(limpo)))
    return t('casaDoHotel.servico.nomeRepetido')
  return ''
})

const mensagemDoNome = computed(
  () => erroNoNome.value || (tentou.value ? problemaDoNome.value : ''),
)
const tipoFaltando = computed(() => tentou.value && !kind.value)
const precoFaltando = computed(() => tentou.value && preco.value === null)

/** Leva o cursor ao primeiro campo que falta (e a gaveta rola até ele). */
async function irAoPrimeiroErro() {
  await nextTick()
  const id = tipoFaltando.value
    ? 'sv-kind'
    : mensagemDoNome.value
      ? 'sv-nome'
      : precoFaltando.value
        ? 'sv-preco'
        : ''
  const campo = id ? document.getElementById(id) : null
  campo?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  campo?.focus()
}

async function salvar() {
  tentou.value = true
  erro.value = ''
  erroNoNome.value = ''
  erroNoTipo.value = ''
  if (!kind.value || preco.value === null || problemaDoNome.value) {
    void irAoPrimeiroErro()
    return
  }
  const precoCentavos = Math.round(preco.value * 100)
  const nomeLimpo = nome.value.trim()
  salvando.value = true
  try {
    let salvo: ServicoComNome
    if (props.servico) {
      salvo =
        props.servico.kind === 'OUTRO'
          ? await editarServicoComNome(
              props.servico.id,
              { precoCentavos, porDiaria: porDiaria.value, nome: nomeLimpo },
              parceiroQuery(),
            )
          : await editarServico(
              props.servico.id,
              { precoCentavos, porDiaria: porDiaria.value },
              parceiroQuery(),
            )
    } else if (kind.value === 'OUTRO') {
      salvo = await criarServicoComNome(
        { kind: 'OUTRO', nome: nomeLimpo, precoCentavos, porDiaria: porDiaria.value },
        parceiroQuery(),
      )
    } else {
      salvo = await criarServico(
        { kind: kind.value, precoCentavos, porDiaria: porDiaria.value },
        parceiroQuery(),
      )
    }
    aberta.value = false
    emit('salvo', salvo)
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cadastro.erros.salvar'))
    if (lido.codigo === 'SERVICO_NOME_REPETIDO' || lido.codigo === 'SERVICO_SEM_NOME') {
      erroNoNome.value = lido.mensagem
      void irAoPrimeiroErro()
    } else if (lido.codigo === 'SERVICO_DUPLICADO') {
      erroNoTipo.value = lido.mensagem
    } else {
      erro.value = lido.mensagem
    }
  } finally {
    salvando.value = false
  }
}

const titulo = computed(() =>
  props.servico ? t('casaDoHotel.servico.editar') : t('casaDoHotel.servico.novo'),
)
</script>

<template>
  <CadastroGaveta v-model:visible="aberta" :titulo="titulo" icone="ph ph-sparkle">
    <form id="servico-da-casa" class="eg" novalidate @submit.prevent="salvar">
      <section class="eg__secao">
        <label class="eg__rotulo" for="sv-kind">{{ t('casaDoHotel.servico.qual') }}</label>
        <p v-if="servico" id="sv-kind" class="sv__fixo">
          <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
            <i :class="ICONE_DO_SERVICO[servico.kind]" />
          </span>
          {{
            servico.kind === 'OUTRO' ? t('casaDoHotel.servicoKind.OUTRO') : nomeDoServico(servico)
          }}
        </p>
        <template v-else>
          <Select
            v-model="kind"
            input-id="sv-kind"
            :options="opcoesDeKind"
            option-label="rotulo"
            option-value="valor"
            option-disabled="jaTem"
            :placeholder="t('casaDoHotel.servico.escolha')"
            :invalid="tipoFaltando || Boolean(erroNoTipo)"
            :disabled="salvando"
            aria-describedby="sv-kind-ajuda"
            class="sv__tipo"
            data-tipo-do-servico
          >
            <template #value="{ placeholder }">
              <span v-if="escolhida" class="sv__opcao">
                <i :class="escolhida.icone" aria-hidden="true" />
                <span>{{ escolhida.rotulo }}</span>
              </span>
              <span v-else>{{ placeholder }}</span>
            </template>
            <template #option="{ option }">
              <span class="sv__opcao" :class="{ 'sv__opcao--tem': option.jaTem }">
                <i :class="option.icone" aria-hidden="true" />
                <span class="sv__opcao-nome">{{ option.rotulo }}</span>
                <span v-if="option.jaTem" class="sv__ja-tem">{{
                  t('casaDoHotel.servico.jaTem')
                }}</span>
              </span>
            </template>
          </Select>
          <small v-if="tipoFaltando" id="sv-kind-ajuda" class="eg__invalido">{{
            t('casaDoHotel.servico.escolhaOTipo')
          }}</small>
          <small v-else-if="erroNoTipo" id="sv-kind-ajuda" class="eg__invalido">{{
            erroNoTipo
          }}</small>
          <small v-else id="sv-kind-ajuda" class="eg__dica">{{
            comNome ? t('casaDoHotel.servico.tipoDicaComNome') : t('casaDoHotel.servico.tipoDica')
          }}</small>
        </template>
      </section>

      <section v-if="comCampoDeNome" class="eg__secao">
        <label class="eg__rotulo" for="sv-nome">{{ t('casaDoHotel.servico.nome') }}</label>
        <InputText
          id="sv-nome"
          v-model="nome"
          :maxlength="SERVICO_NOME_MAX"
          :placeholder="t('casaDoHotel.servico.nomeExemplo')"
          :invalid="Boolean(mensagemDoNome)"
          :disabled="salvando"
          aria-describedby="sv-nome-ajuda"
          data-nome-do-servico
        />
        <small v-if="mensagemDoNome" id="sv-nome-ajuda" class="eg__invalido">{{
          mensagemDoNome
        }}</small>
        <small v-else id="sv-nome-ajuda" class="eg__dica">{{
          t('casaDoHotel.servico.nomeDica')
        }}</small>
      </section>

      <section class="eg__secao">
        <label class="eg__rotulo" for="sv-preco">{{ t('casaDoHotel.servico.preco') }}</label>
        <InputNumber
          v-model="preco"
          input-id="sv-preco"
          mode="currency"
          currency="BRL"
          :locale="rotulos.intl()"
          :min="0"
          :max="PRECO_MAX_CENTAVOS / 100"
          :invalid="precoFaltando"
          :disabled="salvando"
          aria-describedby="sv-preco-ajuda"
        />
        <small v-if="precoFaltando" id="sv-preco-ajuda" class="eg__invalido">{{
          t('casaDoHotel.servico.precoFaltando')
        }}</small>
      </section>
      <section class="eg__secao">
        <span id="sv-cobranca" class="eg__rotulo">{{ t('casaDoHotel.servico.cobranca') }}</span>
        <SelectButton
          v-model="porDiaria"
          :options="opcoesDeCobranca"
          option-label="rotulo"
          option-value="valor"
          :allow-empty="false"
          aria-labelledby="sv-cobranca"
          :disabled="salvando"
        />
      </section>
      <p v-if="erro" class="eg__erro" role="alert">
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
        form="servico-da-casa"
        icon="ph ph-check"
        :label="t('cadastro.salvar')"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.sv__fixo {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  color: var(--tinta);
  font-size: 14.5px;
  font-weight: 600;
}

.sv__tipo {
  width: 100%;
}

.sv__opcao {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.sv__opcao > i {
  color: var(--tinta-2);
  font-size: 1.1rem;
}

.sv__opcao-nome {
  flex: 1 1 auto;
  min-width: 0;
}

/* O tipo que a casa já tem fica na lista, apagado, e diz por quê. */
.sv__ja-tem {
  color: var(--tinta-2);
  font-size: 12.5px;
  white-space: nowrap;
}
</style>
