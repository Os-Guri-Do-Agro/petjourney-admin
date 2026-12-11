<script setup lang="ts">
/**
 * "Ver como o responsável vê" (spec B2): as perguntas ligadas, na ordem, no desenho do passo
 * "Perguntas da casa" do pedir hospedagem (app e link): sim ou não em dois botões, o número com a
 * unidade, o texto livre, a ajuda embaixo e "Opcional" no que pode ficar em branco.
 *
 * É só prévia: dá para marcar e escrever, para sentir a pergunta, e nada sai daqui.
 */
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import SelectButton from 'primevue/selectbutton'
import Textarea from 'primevue/textarea'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import type { PerguntaDaCasa } from '@/service/parceiro/hotel-questionario-service'

import { useRotulosDoQuestionario } from './useRotulosDoQuestionario'

const props = defineProps<{ perguntas: PerguntaDaCasa[] }>()
const aberta = defineModel<boolean>('visible', { default: false })

const { t } = useI18n()
const rotulos = useRotulosDoQuestionario()

const ligadas = computed(() => props.perguntas.filter((p) => p.ativa))
const respostas = ref<Record<string, boolean | number | string | null>>({})

watch(aberta, (agora) => {
  if (agora) respostas.value = {}
})

const opcoesDeSimNao = computed(() => [
  { valor: true, rotulo: t('questionarioDoHotel.sim') },
  { valor: false, rotulo: t('questionarioDoHotel.nao') },
])
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('questionarioDoHotel.previa.titulo')"
    icone="ph ph-eye"
  >
    <p class="eg__aviso">
      <i class="ph ph-info" aria-hidden="true" />
      <span>{{ t('questionarioDoHotel.previa.aviso') }}</span>
    </p>

    <section class="eg__grupo" aria-labelledby="pv-titulo">
      <h3 id="pv-titulo" class="eg__grupo-titulo">{{ t('questionarioDoHotel.previa.passo') }}</h3>
      <p v-if="!ligadas.length" class="eg__dica">{{ t('questionarioDoHotel.previa.nenhuma') }}</p>
      <div v-for="p in ligadas" :key="p.id" class="eg__secao" data-pergunta-na-previa>
        <span :id="`pv-${p.id}`" class="eg__rotulo">
          {{ p.texto }}
          <span v-if="!p.obrigatoria" class="eg__opcional">{{ t('cadastro.opcional') }}</span>
        </span>
        <SelectButton
          v-if="p.tipo === 'SIM_NAO'"
          v-model="respostas[p.id]"
          :options="opcoesDeSimNao"
          option-label="rotulo"
          option-value="valor"
          :aria-labelledby="`pv-${p.id}`"
          class="pv__sim-nao"
        />
        <!-- A unidade ao lado do campo, à vista antes de digitar (como no pedir hospedagem). -->
        <span v-else-if="p.tipo === 'NUMERO'" class="pv__numero">
          <InputNumber
            :model-value="(respostas[p.id] as number | null) ?? null"
            :locale="rotulos.intl()"
            :max-fraction-digits="2"
            :min="p.minimo ?? undefined"
            :max="p.maximo ?? undefined"
            :aria-labelledby="p.unidade ? `pv-${p.id} pv-${p.id}-unidade` : `pv-${p.id}`"
            @update:model-value="(v: number | null) => (respostas[p.id] = v)"
          />
          <span v-if="p.unidade" :id="`pv-${p.id}-unidade`" class="pv__unidade">{{
            p.unidade
          }}</span>
        </span>
        <Textarea
          v-else
          :model-value="(respostas[p.id] as string | null) ?? ''"
          rows="3"
          auto-resize
          :maxlength="500"
          :aria-labelledby="`pv-${p.id}`"
          @update:model-value="(v: string) => (respostas[p.id] = v)"
        />
        <small v-if="p.ajuda" class="eg__dica">{{ p.ajuda }}</small>
        <small
          v-else-if="p.tipo === 'NUMERO' && rotulos.faixa(p.minimo, p.maximo)"
          class="eg__dica"
          >{{ rotulos.faixa(p.minimo, p.maximo) }}</small
        >
      </div>
    </section>

    <template #pe>
      <Button
        type="button"
        severity="secondary"
        outlined
        :label="t('questionarioDoHotel.previa.fechar')"
        @click="aberta = false"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.pv__sim-nao {
  justify-self: start;
}

.pv__numero {
  display: flex;
  align-items: center;
  gap: 10px;
}

.pv__numero :deep(.p-inputnumber) {
  max-width: 10rem;
}

.pv__unidade {
  color: var(--tinta-2);
  font-size: 14px;
}
</style>
