<script setup lang="ts">
/**
 * Ligar ao retorno do plano um horário que a recepção já marcou (PJ-JX6DQV, guia
 * `plano-cronico.md`, "Passos"): os horários de consulta e de retorno do paciente na agenda, os do
 * período do passo marcados. Liga pelo `POST planos/passos/:id/vincular-agendamento`, que responde
 * só com a agenda (a recepção não lê o plano). Fora do período, o 422 traz a janela, e a tela diz
 * entre que dias escolher.
 */
import Button from 'primevue/button'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { lerErroDaAgenda } from '@/components/agendamentos/useFrasesDaAgenda'
import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { ApiError } from '@/service/api'
import type { AgendamentoDaAgendaDto } from '@/service/contrato/openapi'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import type { TipoDeAtendimento } from '@/service/parceiro/agenda-config-service'
import { obterIntervalo } from '@/service/parceiro/agenda-service'
import {
  janelaDoErro,
  janelaDoPasso,
  vincularAgendamento,
  type PassoNaAgenda,
} from '@/service/parceiro/planos-service'
import type { Profissional } from '@/service/parceiro/profissionais-service'

import {
  horariosDoPaciente,
  intervalosDaBusca,
  noPeriodo,
  type PassoParaAgendar,
} from './passo-na-agenda'
import { useRotulosDoPlano } from './useRotulosDoPlano'

const props = defineProps<{
  passo: PassoParaAgendar | null
  hoje: string
  tipos: TipoDeAtendimento[]
  profissionais: Profissional[]
}>()
const aberta = defineModel<boolean>('visible', { default: false })
const emit = defineEmits<{
  ligado: [passo: PassoNaAgenda, texto: string]
  conflito: [mensagem: string]
}>()

const { t } = useI18n()
const rotulos = useRotulosDoPlano()
const { parceiroQuery } = useParceiroPortal()
const chaveador = criarChaveadorDeIdempotencia()

const horarios = ref<AgendamentoDaAgendaDto[]>([])
const escolhido = ref<string | null>(null)
const lendo = ref(false)
const salvando = ref(false)
const erro = ref('')
let leitura = 0

const janela = computed(() => (props.passo ? janelaDoPasso(props.passo) : null))

const dica = computed(() =>
  props.passo && janela.value
    ? t('planoCronico.agenda.ligarDica', {
        pet: props.passo.pacienteNome,
        de: rotulos.dia(janela.value.de, props.hoje),
        ate: rotulos.dia(janela.value.ate, props.hoje),
      })
    : '',
)

watch([aberta, () => props.passo?.passoId] as const, ([agora]) => {
  if (!agora || !props.passo) return
  escolhido.value = null
  erro.value = ''
  void ler()
})

/** Os horários do paciente nos intervalos da busca, página a página (a agenda dá 200 por vez). */
async function ler() {
  const passo = props.passo
  if (!passo) return
  const minha = ++leitura
  lendo.value = true
  horarios.value = []
  try {
    const todos: AgendamentoDaAgendaDto[] = []
    for (const intervalo of intervalosDaBusca(passo, props.hoje)) {
      let cursor: string | null = null
      do {
        const pagina = await obterIntervalo({ ...intervalo, cursor }, parceiroQuery())
        todos.push(...pagina.agendamentos)
        cursor = pagina.proximoCursor
      } while (cursor && minha === leitura)
    }
    if (minha !== leitura) return
    horarios.value = horariosDoPaciente(todos, passo.pacienteId, props.tipos)
    /* Um só no período: já vem escolhido. */
    const doPeriodo = horarios.value.filter((item) => noPeriodo(item.inicio, passo))
    if (doPeriodo.length === 1) escolhido.value = doPeriodo[0]!.id
  } catch (err) {
    if (minha !== leitura) return
    erro.value = lerErroDaAgenda(err, t('planoCronico.agenda.erroHorarios')).mensagem
  } finally {
    if (minha === leitura) lendo.value = false
  }
}

const nomeDoTipo = computed(() => new Map(props.tipos.map((tipo) => [tipo.id, tipo.nome])))
const nomeDoProfissional = computed(
  () => new Map(props.profissionais.map((item) => [item.id, item.nome])),
)

function meta(item: AgendamentoDaAgendaDto) {
  return [nomeDoTipo.value.get(item.tipoId), nomeDoProfissional.value.get(item.profissionalId)]
    .filter(Boolean)
    .join(' · ')
}

const CONFLITOS = ['PLANO_PASSO_JA_AGENDADO', 'PLANO_ENCERRADO', 'PLANO_PASSO_JA_CONCLUIDO']

async function ligar() {
  const passo = props.passo
  const horario = horarios.value.find((item) => item.id === escolhido.value)
  if (!passo || !horario) return
  salvando.value = true
  erro.value = ''
  try {
    const ligado = await vincularAgendamento(
      passo.passoId,
      horario.id,
      chaveador.para({ id: passo.passoId, agendamentoId: horario.id }),
      parceiroQuery(),
    )
    chaveador.concluir()
    emit(
      'ligado',
      ligado,
      ligado.status === 'CONCLUIDO'
        ? t('planoCronico.agenda.ligadoFeito', { pet: passo.pacienteNome })
        : t('planoCronico.agenda.ligado', {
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
    const fora =
      lido.codigo === 'PLANO_AGENDAMENTO_INVALIDO' && lido.reason === 'FORA_DA_JANELA'
        ? janelaDoErro(err instanceof ApiError ? err.detalhes : undefined)
        : null
    erro.value = fora
      ? t('planoCronico.agenda.foraDaJanela', {
          de: rotulos.dia(fora.de, props.hoje),
          ate: rotulos.dia(fora.ate, props.hoje),
        })
      : lido.mensagem
  } finally {
    salvando.value = false
  }
}
</script>

<template>
  <CadastroGaveta
    v-model:visible="aberta"
    :titulo="t('planoCronico.agenda.ligarTitulo')"
    icone="ph ph-link"
    largura="32rem"
  >
    <form v-if="passo" id="ligar-horario-form" class="eg" novalidate @submit.prevent="ligar">
      <p class="eg__dica">{{ dica }}</p>

      <section class="eg__secao" :aria-busy="lendo">
        <span id="ligar-horario-lista" class="eg__rotulo">{{
          t('planoCronico.agenda.horariosDoPaciente')
        }}</span>
        <div
          v-if="horarios.length"
          class="lh__lista"
          role="radiogroup"
          aria-labelledby="ligar-horario-lista"
        >
          <Button
            v-for="item in horarios"
            :key="item.id"
            type="button"
            role="radio"
            class="lh__opcao"
            :class="{ 'lh__opcao--escolhida': escolhido === item.id }"
            :aria-checked="escolhido === item.id"
            severity="secondary"
            outlined
            :disabled="salvando"
            @click="escolhido = item.id"
          >
            <i
              :class="escolhido === item.id ? 'ph ph-check-circle' : 'ph ph-circle'"
              aria-hidden="true"
            />
            <span class="lh__texto">
              <strong>{{ rotulos.horario(item.inicio) }}</strong>
              <small v-if="meta(item)">{{ meta(item) }}</small>
            </span>
            <span
              class="ui-selo"
              :class="noPeriodo(item.inicio, passo) ? 'ui-selo--ok' : 'ui-selo--contorno'"
            >
              {{
                noPeriodo(item.inicio, passo)
                  ? t('planoCronico.agenda.noPeriodo')
                  : t('planoCronico.agenda.foraDoPeriodo')
              }}
            </span>
          </Button>
        </div>
        <small v-else-if="!lendo && !erro" class="eg__dica">{{
          t('planoCronico.agenda.semHorarios', { pet: passo.pacienteNome })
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
        form="ligar-horario-form"
        icon="ph ph-link"
        :label="t('planoCronico.agenda.ligarConfirmar')"
        :disabled="!escolhido"
        :loading="salvando"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.lh__lista {
  display: grid;
  gap: 8px;
}

.lh__opcao {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  width: 100%;
  text-align: start;
}

.lh__opcao--escolhida {
  border-color: var(--segmento-escolhido-fundo);
  background: var(--p-content-hover-background);
  box-shadow: inset 0 0 0 1px var(--segmento-escolhido-fundo);
}

.lh__texto {
  display: grid;
  flex: 1;
  gap: 2px;
  min-width: 0;
}

.lh__texto small {
  opacity: 0.8;
  font-size: 12.5px;
}
</style>
