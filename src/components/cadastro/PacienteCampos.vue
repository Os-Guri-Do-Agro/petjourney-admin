<script setup lang="ts">
/**
 * Os campos do paciente (E2-01, seção 1.4), os mesmos no cadastro novo e na gaveta de editar.
 *
 * Nome e espécie são obrigatórios; "Outra" pede qual. A data de nascimento pode vir de uma idade
 * dita no balcão ("uns 3 anos"): aí ela é marcada como estimada. O porte é escolhido, não sai do
 * peso. Castrado tem o "não informado", que é diferente de "não".
 *
 * `parte` divide os campos nos passos do cadastro novo: o essencial (nome, espécie, raça, sexo,
 * castrado) e os detalhes, todos opcionais (nascimento, porte, peso, microchip, pelagem). A gaveta
 * de editar mostra tudo.
 *
 * `porteObrigatorio` é o hóspede novo da reserva do hotel (11/12/2026): a acomodação e a diária saem
 * do porte, e a API recusa a reserva sem ele. O porte (com o peso ao lado) entra no essencial, sem o
 * "x" de limpar, e ganha o erro dele.
 */
import Checkbox from 'primevue/checkbox'
import DatePicker from 'primevue/datepicker'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { INTL_LOCALE, type Locale } from '@/i18n/locales'
import CampoDaRaca from '@/components/cadastro/CampoDaRaca.vue'
import type { CamposDoPaciente, ErrosDoPaciente } from '@/components/cadastro/campos'
import { ESPECIES, PORTES } from '@/service/parceiro/pacientes-service'

const campos = defineModel<CamposDoPaciente>({ required: true })

const props = withDefaults(
  defineProps<{
    erros?: ErrosDoPaciente
    desabilitado?: boolean
    /** Prefixo dos ids, para duas instâncias na mesma página não repetirem. */
    id: string
    parte?: 'tudo' | 'essencial' | 'detalhes'
    porteObrigatorio?: boolean
  }>(),
  { erros: undefined, parte: 'tudo', porteObrigatorio: false },
)

const essencial = computed(() => props.parte !== 'detalhes')
const detalhes = computed(() => props.parte !== 'essencial')

const { t, locale } = useI18n()

const opcoesDeEspecie = computed(() =>
  ESPECIES.map((valor) => ({ valor, rotulo: t(`cadastro.especie.${valor}`) })),
)

/*
 * O PrimeVue lê `null` como "nada escolhido": "Não informado" ganha um valor próprio (`NI`) nos
 * botões, e o porte usa o texto de espera com o x para limpar.
 */
const NAO_INFORMADO = 'NI'

/*
 * O peso de referência de cada porte, ao lado do nome (pedido do Luís, 17/11/2026), para quem
 * escolhe ter uma ideia. É a faixa de um cão adulto: só aparece para cachorro, ou enquanto a
 * espécie não foi escolhida; em gato e nos outros, o porte fica só com o nome.
 */
const mostraPeso = computed(() => !campos.value.especie || campos.value.especie === 'CACHORRO')

const opcoesDePorte = computed(() =>
  PORTES.map((valor) => ({
    valor,
    rotulo: t(`cadastro.porte.${valor}`),
    peso: mostraPeso.value ? t(`cadastro.porteReferencia.${valor}`) : '',
  })),
)

const opcoesDeSexo = computed(() => [
  { valor: 'MACHO', rotulo: t('cadastro.sexo.MACHO') },
  { valor: 'FEMEA', rotulo: t('cadastro.sexo.FEMEA') },
  { valor: NAO_INFORMADO, rotulo: t('cadastro.naoInformado') },
])

const opcoesDeCastrado = computed(() => [
  { valor: 'SIM', rotulo: t('cadastro.sim') },
  { valor: 'NAO', rotulo: t('cadastro.nao') },
  { valor: NAO_INFORMADO, rotulo: t('cadastro.naoInformado') },
])

const sexo = computed({
  get: () => campos.value.sexo ?? NAO_INFORMADO,
  set: (valor: string) => {
    campos.value.sexo = valor === 'MACHO' || valor === 'FEMEA' ? valor : null
  },
})

const castrado = computed({
  get: () =>
    campos.value.castrado === null ? NAO_INFORMADO : campos.value.castrado ? 'SIM' : 'NAO',
  set: (valor: string) => {
    campos.value.castrado = valor === 'SIM' ? true : valor === 'NAO' ? false : null
  },
})

/* O DatePicker trabalha com Date; a API, com `AAAA-MM-DD`. A conversão é pelo dia local. */
const nascimentoDate = computed<Date | null>({
  get() {
    const [ano, mes, dia] = campos.value.nascimento.split('-').map(Number)

    return ano && mes && dia ? new Date(ano, mes - 1, dia) : null
  },
  set(data) {
    campos.value.nascimento = data
      ? `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(
          data.getDate(),
        ).padStart(2, '0')}`
      : ''
  },
})

const hoje = new Date()
const intl = computed(() => INTL_LOCALE[locale.value as Locale])
</script>

<template>
  <section v-if="essencial" class="eg__secao">
    <label class="eg__rotulo" :for="`${id}-nome`">{{ t('cadastro.campos.nome') }}</label>
    <InputText
      :id="`${id}-nome`"
      v-model="campos.nome"
      autocomplete="off"
      maxlength="80"
      :invalid="Boolean(erros?.nome)"
      :disabled="desabilitado"
    />
    <small v-if="erros?.nome" class="eg__invalido">{{ erros.nome }}</small>
  </section>

  <div v-if="essencial" class="eg__linha">
    <section class="eg__secao">
      <label class="eg__rotulo" :for="`${id}-especie`">{{ t('cadastro.campos.especie') }}</label>
      <Select
        v-model="campos.especie"
        :input-id="`${id}-especie`"
        :options="opcoesDeEspecie"
        option-label="rotulo"
        option-value="valor"
        :placeholder="t('cadastro.campos.escolha')"
        :invalid="Boolean(erros?.especie)"
        :disabled="desabilitado"
      />
      <small v-if="erros?.especie" class="eg__invalido">{{ erros.especie }}</small>
    </section>

    <section v-if="campos.especie === 'OUTRO'" class="eg__secao">
      <label class="eg__rotulo" :for="`${id}-especie-outra`">
        {{ t('cadastro.campos.especieOutra') }}
      </label>
      <InputText
        :id="`${id}-especie-outra`"
        v-model="campos.especieOutra"
        maxlength="40"
        :placeholder="t('cadastro.campos.especieOutraExemplo')"
        :invalid="Boolean(erros?.especieOutra)"
        :disabled="desabilitado"
      />
      <small v-if="erros?.especieOutra" class="eg__invalido">{{ erros.especieOutra }}</small>
    </section>

    <section class="eg__secao">
      <label class="eg__rotulo" :for="`${id}-raca`">
        {{ t('cadastro.campos.raca') }}
        <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
      </label>
      <CampoDaRaca
        v-model="campos.raca"
        :input-id="`${id}-raca`"
        :especie="campos.especie"
        :disabled="desabilitado"
      />
    </section>
  </div>

  <section v-if="essencial" class="eg__secao">
    <span :id="`${id}-sexo`" class="eg__rotulo">{{ t('cadastro.campos.sexo') }}</span>
    <SelectButton
      v-model="sexo"
      :options="opcoesDeSexo"
      option-label="rotulo"
      option-value="valor"
      :allow-empty="false"
      :aria-labelledby="`${id}-sexo`"
      :disabled="desabilitado"
    />
  </section>

  <section v-if="essencial" class="eg__secao">
    <span :id="`${id}-castrado`" class="eg__rotulo">{{ t('cadastro.campos.castrado') }}</span>
    <SelectButton
      v-model="castrado"
      :options="opcoesDeCastrado"
      option-label="rotulo"
      option-value="valor"
      :allow-empty="false"
      :aria-labelledby="`${id}-castrado`"
      :disabled="desabilitado"
    />
  </section>

  <section v-if="detalhes" class="eg__secao">
    <span :id="`${id}-nascimento`" class="eg__rotulo">
      {{ t('cadastro.campos.nascimento') }}
      <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
    </span>
    <DatePicker
      v-model="nascimentoDate"
      inline
      :max-date="hoje"
      :aria-labelledby="`${id}-nascimento`"
      :disabled="desabilitado"
      class="pc__calendario"
    />
    <label class="pc__estimada">
      <Checkbox
        v-model="campos.nascimentoEstimado"
        binary
        :input-id="`${id}-estimado`"
        :disabled="desabilitado || !campos.nascimento"
      />
      <span>{{ t('cadastro.campos.nascimentoEstimado') }}</span>
    </label>
  </section>

  <div v-if="detalhes || porteObrigatorio" class="eg__linha">
    <section class="eg__secao">
      <label class="eg__rotulo" :for="`${id}-porte`">{{ t('cadastro.campos.porte') }}</label>
      <Select
        v-model="campos.porte"
        :input-id="`${id}-porte`"
        :options="opcoesDePorte"
        option-label="rotulo"
        option-value="valor"
        :placeholder="porteObrigatorio ? t('cadastro.campos.escolha') : t('cadastro.naoInformado')"
        :show-clear="!porteObrigatorio"
        :invalid="Boolean(erros?.porte)"
        :disabled="desabilitado"
      >
        <template #option="{ option }">
          <span class="pc__porte">
            <span>{{ option.rotulo }}</span>
            <span v-if="option.peso" class="pc__peso ui-num">{{ option.peso }}</span>
          </span>
        </template>
      </Select>
      <small v-if="erros?.porte" class="eg__invalido">{{ erros.porte }}</small>
      <small v-else-if="mostraPeso" class="eg__dica">{{
        t('cadastro.porteReferencia.dica')
      }}</small>
    </section>

    <section class="eg__secao">
      <label class="eg__rotulo" :for="`${id}-peso`">
        {{ t('cadastro.campos.peso') }}
        <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
      </label>
      <InputNumber
        v-model="campos.pesoKg"
        :input-id="`${id}-peso`"
        :min="0"
        :max="999"
        :max-fraction-digits="2"
        :locale="intl"
        suffix=" kg"
        :disabled="desabilitado"
      />
    </section>
  </div>

  <div v-if="detalhes" class="eg__linha">
    <section class="eg__secao">
      <label class="eg__rotulo" :for="`${id}-microchip`">
        {{ t('cadastro.campos.microchip') }}
        <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
      </label>
      <InputText
        :id="`${id}-microchip`"
        v-model="campos.microchip"
        maxlength="30"
        spellcheck="false"
        :disabled="desabilitado"
      />
    </section>

    <section class="eg__secao">
      <label class="eg__rotulo" :for="`${id}-pelagem`">
        {{ t('cadastro.campos.pelagem') }}
        <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
      </label>
      <InputText
        :id="`${id}-pelagem`"
        v-model="campos.pelagem"
        maxlength="60"
        :disabled="desabilitado"
      />
    </section>
  </div>
</template>

<style scoped>
/* Lado a lado, cada campo fica do tamanho dele: o erro de um não estica o vizinho. */
.eg__linha > .eg__secao {
  align-content: start;
}

/* O nome do porte à esquerda e o peso de referência à direita, mais apagado. */
.pc__porte {
  display: flex;
  width: 100%;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
}

.pc__peso {
  color: var(--tinta-3);
  font-size: 12.5px;
  white-space: nowrap;
}

.pc__calendario {
  justify-self: start;
}

.pc__estimada {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--tinta-2);
  font-size: 13.5px;
}
</style>
