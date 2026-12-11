<script setup lang="ts">
/**
 * Pôr alguém na lista de espera (E7-02b, guia e7 32): o animal, o período desejado e, se quiser,
 * os tipos de acomodação que servem. A oferta depois não segura a baia: o primeiro que reservar leva.
 *
 * Teste do Luís, 10/12/2026:
 * - 7.5: os tipos eram um `SelectButton` múltiplo que não parecia escolha. Agora cada tipo é um
 *   botão que liga e desliga: marcado em sálvia cheia com o visto, desmarcado com contorno à vista;
 * - 8.1: um toque só no período já vale (a espera pede ao menos uma noite: a saída fica no dia
 *   seguinte, `periodo-da-reserva.ts`);
 * - o erro de salvar no aviso (toast) do pé da gaveta e um aviso só dentro dela, junto do período.
 */
import AutoComplete from 'primevue/autocomplete'
import Button from 'primevue/button'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import OpcaoDoPaciente from '@/components/cadastro/OpcaoDoPaciente.vue'
import { useListaAoClicar } from '@/components/cadastro/useListaAoClicar'
import { lerErroDoCadastro } from '@/components/cadastro/erros-do-cadastro'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import type { TipoDaCasa } from '@/service/parceiro/hotel-casa-service'
import { criarEspera, type Espera } from '@/service/parceiro/hotel-reservas-service'
import { listarPacientes, type PacienteNaLista } from '@/service/parceiro/pacientes-service'

import PeriodoDaGaveta from './PeriodoDaGaveta.vue'
import { datasDoPeriodo } from './periodo-da-reserva'

const props = defineProps<{ tipos: TipoDaCasa[] }>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{ criada: [espera: Espera] }>()

const { t } = useI18n()
const toast = useToast()
const { parceiroQuery } = useParceiroPortal()

const paciente = ref<PacienteNaLista | string | null>(null)
const sugestoes = ref<PacienteNaLista[]>([])
const periodo = ref<Date[] | null>(null)
const escolhidos = ref<string[]>([])
const observacao = ref('')
const tentou = ref(false)
const salvando = ref(false)
/** A recusa da API: um aviso só, junto do período. */
const erro = ref('')

watch(aberta, (agora) => {
  if (!agora) return
  paciente.value = null
  periodo.value = null
  escolhidos.value = []
  observacao.value = ''
  tentou.value = false
  erro.value = ''
})

/* Mudou o que a API recusou: o aviso sai. */
watch([paciente, periodo], () => {
  erro.value = ''
})

/** Clicar no campo já mostra a lista dos pacientes, sem esperar a digitação. */
const { campo: campoDoPaciente, abrirLista } = useListaAoClicar()

async function buscar(evento: { query: string }) {
  try {
    const pagina = await listarPacientes({ q: evento.query, limit: 20 }, parceiroQuery())
    sugestoes.value = pagina.itens.filter((item) => item.ativo)
  } catch {
    sugestoes.value = []
  }
}

const rotuloDoPaciente = (item: PacienteNaLista) => `${item.nome} · ${item.cliente.nome}`
const hoje = new Date()
hoje.setHours(0, 0, 0, 0)

const opcoesDeTipo = computed(() => props.tipos.map((tp) => ({ valor: tp.id, rotulo: tp.nome })))
const pacienteValido = computed(() => Boolean(paciente.value && typeof paciente.value === 'object'))
/** Um toque só já é período: a noite seguinte (a espera pede ao menos uma noite). */
const datas = computed(() => datasDoPeriodo(periodo.value, 'DIA_SEGUINTE'))

const marcado = (id: string) => escolhidos.value.includes(id)
function alternar(id: string) {
  escolhidos.value = marcado(id)
    ? escolhidos.value.filter((x) => x !== id)
    : [...escolhidos.value, id]
}

async function salvar() {
  tentou.value = true
  erro.value = ''
  if (!pacienteValido.value || !datas.value) return
  const nome = (paciente.value as PacienteNaLista).nome
  salvando.value = true
  try {
    const espera = await criarEspera(
      {
        pacienteId: (paciente.value as PacienteNaLista).id,
        entradaDesejada: datas.value.entrada,
        saidaDesejada: datas.value.saida,
        ...(escolhidos.value.length ? { tiposAceitos: escolhidos.value } : {}),
        ...(observacao.value.trim() ? { observacao: observacao.value.trim() } : {}),
      },
      parceiroQuery(),
    )
    aberta.value = false
    emit('criada', { ...espera, pacienteNome: espera.pacienteNome || nome })
  } catch (err) {
    const lido = lerErroDoCadastro(err, t('cadastro.erros.salvar'))
    toast.add({
      severity: 'error',
      summary: t('reservasDoHotel.espera.erroCriar'),
      detail: lido.mensagem,
      life: 8000,
    })
    erro.value = lido.mensagem
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('reservasDoHotel.espera.nova')"
    icone="ph ph-hourglass"
    largura="34rem"
  >
    <form id="espera-do-hotel" class="eg es" novalidate @submit.prevent="salvar">
      <section class="eg__secao">
        <label class="eg__rotulo" for="es-paciente">{{ t('reservasDoHotel.nova.hospede') }}</label>
        <AutoComplete
          ref="campoDoPaciente"
          v-model="paciente"
          input-id="es-paciente"
          :suggestions="sugestoes"
          :option-label="rotuloDoPaciente"
          :placeholder="t('fila.buscarPaciente')"
          :invalid="tentou && !pacienteValido"
          :disabled="salvando"
          force-selection
          @complete="buscar"
          @click="abrirLista"
          @keydown.down="abrirLista"
        >
          <template #option="{ option }">
            <OpcaoDoPaciente :paciente="option">{{ rotuloDoPaciente(option) }}</OpcaoDoPaciente>
          </template>
        </AutoComplete>
        <small v-if="tentou && !pacienteValido" class="eg__invalido" role="alert">{{
          t('reservasDoHotel.nova.faltaHospede')
        }}</small>
      </section>
      <section class="eg__secao">
        <span id="es-periodo" class="eg__rotulo">{{ t('reservasDoHotel.espera.periodo') }}</span>
        <PeriodoDaGaveta
          v-model="periodo"
          um-toque="DIA_SEGUINTE"
          rotulo-id="es-periodo"
          :minimo="hoje"
          :invalido="tentou && !datas"
          :desabilitado="salvando"
        >
          <template #aviso>
            <p v-if="erro" class="eg__erro" role="alert">
              <i class="ph ph-warning-circle" aria-hidden="true" />
              <span>{{ erro }}</span>
            </p>
          </template>
        </PeriodoDaGaveta>
      </section>
      <section v-if="opcoesDeTipo.length" class="eg__secao">
        <span id="es-tipos" class="eg__rotulo">
          {{ t('reservasDoHotel.espera.tipos') }}
          <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
        </span>
        <div class="es__tipos" role="group" aria-labelledby="es-tipos">
          <Button
            v-for="tp in opcoesDeTipo"
            :key="tp.valor"
            type="button"
            :severity="marcado(tp.valor) ? undefined : 'secondary'"
            :outlined="!marcado(tp.valor)"
            :icon="marcado(tp.valor) ? 'ph ph-check' : 'ph ph-plus'"
            :label="tp.rotulo"
            :aria-pressed="marcado(tp.valor)"
            :disabled="salvando"
            class="es__tipo"
            :class="{ 'es__tipo--marcado': marcado(tp.valor) }"
            @click="alternar(tp.valor)"
          />
        </div>
        <small class="eg__dica" aria-live="polite">{{
          escolhidos.length
            ? t('reservasDoHotel.espera.tiposMarcados', { n: escolhidos.length }, escolhidos.length)
            : t('reservasDoHotel.espera.tiposDica')
        }}</small>
      </section>
      <section class="eg__secao">
        <label class="eg__rotulo" for="es-obs">
          {{ t('reservasDoHotel.nova.observacao') }}
          <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
        </label>
        <Textarea id="es-obs" v-model="observacao" rows="2" auto-resize :disabled="salvando" />
      </section>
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
        form="espera-do-hotel"
        icon="ph ph-check"
        :label="t('reservasDoHotel.espera.criar')"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.es,
.es > * {
  min-width: 0;
}

.es__tipos {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

/* Desmarcado: o contorno do botão secundário, com o + discreto dizendo "toque para pôr". */
.es__tipo.p-button {
  font-weight: 500;
}

.es__tipo.p-button:not(.es__tipo--marcado) :deep(.p-button-icon) {
  color: var(--tinta-3);
}

/* Marcado: a sálvia cheia da escolha (os tokens do segmento escolhido) e o visto. */
.es__tipo--marcado.p-button,
.es__tipo--marcado.p-button:not(:disabled):hover {
  border-color: transparent;
  background: var(--segmento-escolhido-fundo);
  color: var(--segmento-escolhido-tinta);
  font-weight: 600;
}
</style>
