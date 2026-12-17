<script setup lang="ts">
/**
 * Agendar o retorno do plano (PJ-JX6DQV, guia `plano-cronico.md`, "Passos"): o tipo (consulta ou
 * retorno), com quem e um dos horários livres a partir da data-alvo. Marca pelo
 * `POST planos/passos/:id/agendar`, que responde como a agenda: o horário nasce com origem retorno e
 * a tela de trás oferece o "Desfazer". Serve à recepção (a lista "a agendar") e ao veterinário (o
 * plano); nada clínico aparece aqui.
 */
import Button from 'primevue/button'
import Select from 'primevue/select'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDaAgenda } from '@/components/agendamentos/useFrasesDaAgenda'
import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import type { TipoDeAtendimento } from '@/service/parceiro/agenda-config-service'
import { obterSugestoes, type Sugestoes } from '@/service/parceiro/agenda-service'
import { agendarPasso } from '@/service/parceiro/planos-service'
import type { Profissional } from '@/service/parceiro/profissionais-service'
import type { MutacaoDaAgendaDto } from '@/service/contrato/openapi'

import { sugerirAPartirDe, tiposDoRetorno, type PassoParaAgendar } from './passo-na-agenda'
import { useRotulosDoPlano } from './useRotulosDoPlano'

const props = defineProps<{
  passo: PassoParaAgendar | null
  /** Hoje na parede da clínica (o `hoje` da lista ou do plano). */
  hoje: string
  tipos: TipoDeAtendimento[]
  profissionais: Profissional[]
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{
  marcado: [mutacao: MutacaoDaAgendaDto, texto: string]
  /** O passo mudou por outro lado (já agendado, plano encerrado): a tela de trás relê. */
  conflito: [mensagem: string]
}>()

const { t } = useI18n()
const rotulos = useRotulosDoPlano()
const { parceiroQuery } = useParceiroPortal()
const chaveador = criarChaveadorDeIdempotencia()

const tipoId = ref<string | null>(null)
const profissionalId = ref<string | null>(null)
const sugestoes = ref<Sugestoes['sugestoes']>([])
const escolhido = ref<string | null>(null)
const buscando = ref(false)
const salvando = ref(false)
const erro = ref('')

const tiposDoPasso = computed(() => tiposDoRetorno(props.tipos))

/** Quem cuida do plano, se ainda está na lista; senão, qualquer um. */
function profissionalDoPlano(passo: PassoParaAgendar) {
  return (
    props.profissionais.find((item) => item.id === passo.profissionalId)?.id ??
    props.profissionais.find(
      (item) => passo.profissionalNome && item.nome === passo.profissionalNome,
    )?.id ??
    null
  )
}

/* Com a gaveta aberta, outro passo da lista troca o conteúdo (não só o abrir). */
watch([aberta, () => props.passo?.passoId] as const, ([agora]) => {
  if (!agora || !props.passo) return
  tipoId.value = tiposDoPasso.value[0]?.id ?? null
  profissionalId.value = profissionalDoPlano(props.passo)
  escolhido.value = null
  erro.value = ''
  void buscar()
})

watch([tipoId, profissionalId], () => {
  if (aberta.value) void buscar()
})

async function buscar() {
  const passo = props.passo
  if (!passo || !tipoId.value) {
    sugestoes.value = []
    return
  }
  buscando.value = true
  erro.value = ''
  escolhido.value = null
  try {
    const lido = await obterSugestoes(
      {
        pacienteId: passo.pacienteId,
        tipoId: tipoId.value,
        profissionalId: profissionalId.value,
        aPartirDe: sugerirAPartirDe(passo, props.hoje),
        quantidade: 8,
      },
      parceiroQuery(),
    )
    sugestoes.value = lido.sugestoes
  } catch (err) {
    sugestoes.value = []
    erro.value = lerErroDaAgenda(err, t('planoCronico.agenda.erroSugestoes')).mensagem
  } finally {
    buscando.value = false
  }
}

const opcoesDeTipo = computed(() =>
  tiposDoPasso.value.map((tipo) => ({ valor: tipo.id, rotulo: tipo.nome })),
)
const opcoesDeProfissional = computed(() =>
  props.profissionais.map((item) => ({ valor: item.id, rotulo: item.nome })),
)

const dica = computed(() => {
  const passo = props.passo
  if (!passo) return ''
  return t('planoCronico.agenda.agendarDica', {
    pet: passo.pacienteNome,
    data: rotulos.dia(passo.dataAlvo, props.hoje),
  })
})

/** O passo mudou por outro lado: a gaveta fecha e a tela de trás relê. */
const CONFLITOS = ['PLANO_PASSO_JA_AGENDADO', 'PLANO_ENCERRADO', 'PLANO_PASSO_JA_CONCLUIDO']

async function marcar() {
  const passo = props.passo
  const horario = sugestoes.value.find((item) => item.inicio === escolhido.value)
  if (!passo || !horario || !tipoId.value) return
  salvando.value = true
  erro.value = ''
  const corpo = {
    tipoId: tipoId.value,
    inicio: horario.inicio,
    profissionalId: horario.profissionalId,
  }
  try {
    const mutacao = await agendarPasso(
      passo.passoId,
      corpo,
      chaveador.para({ id: passo.passoId, ...corpo }),
      parceiroQuery(),
    )
    chaveador.concluir()
    emit(
      'marcado',
      mutacao,
      t('planoCronico.agenda.marcado', {
        pet: passo.pacienteNome,
        quando: rotulos.horario(horario.inicio),
      }),
    )
    aberta.value = false
  } catch (err) {
    const lido = lerErroDaAgenda(err, t('cadastro.erros.salvar'))
    if (CONFLITOS.includes(lido.codigo)) {
      aberta.value = false
      emit('conflito', lido.mensagem)
      return
    }
    erro.value = lido.mensagem
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('planoCronico.agenda.agendar')"
    icone="ph ph-calendar-plus"
    largura="32rem"
  >
    <form v-if="passo" id="agendar-passo-form" class="eg" novalidate @submit.prevent="marcar">
      <p class="eg__dica">{{ dica }}</p>

      <p v-if="!opcoesDeTipo.length" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ t('planoCronico.agenda.semTipo') }}</span>
      </p>

      <div v-else class="eg__linha">
        <section class="eg__secao">
          <label class="eg__rotulo" for="agendar-passo-tipo">{{
            t('planoCronico.agenda.tipo')
          }}</label>
          <Select
            v-model="tipoId"
            input-id="agendar-passo-tipo"
            :options="opcoesDeTipo"
            option-label="rotulo"
            option-value="valor"
            :disabled="salvando"
          />
        </section>
        <section class="eg__secao">
          <label class="eg__rotulo" for="agendar-passo-quem">{{
            t('planoCronico.agenda.comQuem')
          }}</label>
          <Select
            v-model="profissionalId"
            input-id="agendar-passo-quem"
            :options="opcoesDeProfissional"
            option-label="rotulo"
            option-value="valor"
            show-clear
            :placeholder="t('clinico.fila.qualquerProfissional')"
            :disabled="salvando"
          />
        </section>
      </div>

      <section v-if="opcoesDeTipo.length" class="eg__secao" :aria-busy="buscando">
        <span id="agendar-passo-horarios" class="eg__rotulo">{{
          t('planoCronico.agenda.horarios')
        }}</span>
        <div
          v-if="sugestoes.length"
          class="ap__horarios"
          role="radiogroup"
          aria-labelledby="agendar-passo-horarios"
        >
          <Button
            v-for="item in sugestoes"
            :key="`${item.profissionalId}-${item.inicio}`"
            type="button"
            size="small"
            role="radio"
            :aria-checked="escolhido === item.inicio"
            :severity="escolhido === item.inicio ? undefined : 'secondary'"
            :outlined="escolhido !== item.inicio"
            :label="rotulos.horario(item.inicio)"
            :disabled="salvando"
            @click="escolhido = item.inicio"
          />
        </div>
        <small v-else-if="!buscando && tipoId" class="eg__dica">{{
          t('planoCronico.agenda.semSugestao')
        }}</small>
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
        form="agendar-passo-form"
        icon="ph ph-calendar-check"
        :label="t('planoCronico.agenda.marcar')"
        :disabled="!escolhido"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.ap__horarios {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
</style>
