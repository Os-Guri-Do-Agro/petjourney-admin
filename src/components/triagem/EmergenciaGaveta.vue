<script setup lang="ts">
/**
 * A emergência avulsa em um clique (PJ-0S45CJ, guia `triagem.md`, "Emergência avulsa").
 *
 * O animal chega sem hora marcada e ninguém para para preencher cadastro: basta a espécie (o nome do
 * animal e o responsável podem ficar para depois) ou um paciente da casa. Ao abrir, o servidor cria o
 * cadastro rápido, o agendamento de emergência já na sala de espera e a triagem com o sinal, e avisa a
 * equipe clínica na hora. A recepção completa o cadastro depois (o selo do menu lembra).
 *
 * - O `Idempotency-Key` nasce quando a gaveta abre e se repete em cada reenvio: o clique duplo e a
 *   rede que cai no meio não criam duas emergências. Depois que deu certo, a próxima abertura é outra.
 * - Sem quem atender (nenhum veterinário escolhível agora), o servidor responde 422
 *   `TRIAGEM_SEM_PROFISSIONAL` com os candidatos: a gaveta pergunta quem atende e reenvia.
 * - O animal novo pede `paciente.escrever`; sem ela, só o paciente da casa.
 */
import AutoComplete from 'primevue/autocomplete'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import RadioButton from 'primevue/radiobutton'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import Textarea from 'primevue/textarea'
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import OpcaoDoPaciente from '@/components/cadastro/OpcaoDoPaciente.vue'
import { useListaAoClicar } from '@/components/cadastro/useListaAoClicar'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { novaChaveDeIdempotencia } from '@/service/idempotencia'
import {
  ESPECIES,
  listarPacientes,
  type PacienteNaLista,
} from '@/service/parceiro/pacientes-service'
import {
  abrirEmergencia,
  candidatosDoErro,
  corpoDaEmergencia,
  ESPECIE_OUTRA_MAX,
  faltasDaEmergencia,
  lerErroDaTriagem,
  NOME_DO_ANIMAL_MAX,
  NOME_DO_RESPONSAVEL_MAX,
  NOME_DO_RESPONSAVEL_MIN,
  QUEIXA_MAX,
  tamanhoDaQueixa,
  TELEFONE_MAX,
  type CandidatoDaEmergencia,
  type EmergenciaCriada,
  type FaltaNaEmergencia,
  type FormularioDaEmergencia,
} from '@/service/parceiro/triagem-service'
import { useParceiroStore } from '@/stores/parceiro'

const visible = defineModel<boolean>('visible', { default: false })

const emit = defineEmits<{
  /** A emergência está na sala de espera: quem abriu mostra a triagem dela. */
  criada: [emergencia: EmergenciaCriada]
  /** Terminou de fechar: a gaveta da triagem da emergência abre depois disto. */
  fechou: []
}>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const store = useParceiroStore()

/** O animal novo é cadastro: pede `paciente.escrever` além da agenda. */
const cadastraAnimal = computed(() => store.temPermissao('paciente.escrever'))

type PacienteDaCasa = Pick<PacienteNaLista, 'id' | 'nome' | 'especie' | 'fotoUrl'> & {
  responsavel: string
}

function vazio(): FormularioDaEmergencia {
  return {
    animal: cadastraAnimal.value ? 'NOVO' : 'CADASTRADO',
    pacienteId: null,
    especie: null,
    especieOutra: '',
    nome: '',
    responsavel: '',
    telefone: '',
    queixa: '',
    profissionalId: null,
  }
}

const formulario = reactive<FormularioDaEmergencia>(vazio())
const paciente = ref<PacienteDaCasa | null>(null)
const sugestoes = ref<PacienteDaCasa[]>([])
const candidatos = ref<CandidatoDaEmergencia[]>([])
const tentou = ref(false)
const enviando = ref(false)
const erro = ref('')
/** A chave da emergência desta abertura: a mesma em cada reenvio (e no clique duplo). */
let chave = ''

watch(
  visible,
  (aberta) => {
    if (!aberta) return
    Object.assign(formulario, vazio())
    paciente.value = null
    sugestoes.value = []
    candidatos.value = []
    tentou.value = false
    erro.value = ''
    chave = novaChaveDeIdempotencia()
  },
  { immediate: true },
)

watch(paciente, (escolhido) => {
  formulario.pacienteId = escolhido?.id ?? null
})

const opcoesDoAnimal = computed(() => [
  { valor: 'NOVO', rotulo: t('triagem.emergencia.animalNovo') },
  { valor: 'CADASTRADO', rotulo: t('triagem.emergencia.animalDaCasa') },
])

const opcoesDeEspecie = computed(() =>
  ESPECIES.map((valor) => ({ valor, rotulo: t(`cadastro.especie.${valor}`) })),
)

const faltas = computed(() => faltasDaEmergencia(formulario, candidatos.value.length > 0))

function falta(campo: FaltaNaEmergencia) {
  return tentou.value && faltas.value.includes(campo)
}

const queixaLonga = computed(() => tamanhoDaQueixa(formulario.queixa) > QUEIXA_MAX)

/* ---------------------------------------------------------------------- o paciente da casa */

const { campo: campoDoPaciente, abrirLista } = useListaAoClicar()

async function buscarPaciente(evento: { query: string }) {
  try {
    const pagina = await listarPacientes({ q: evento.query, limit: 20 }, parceiroQuery())
    sugestoes.value = pagina.itens
      .filter((item) => item.ativo)
      .map((item) => ({
        id: item.id,
        nome: item.nome,
        especie: item.especie,
        fotoUrl: item.fotoUrl,
        responsavel: item.cliente.nome,
      }))
  } catch {
    sugestoes.value = []
  }
}

function rotuloDoPaciente(item: PacienteDaCasa) {
  return item.responsavel ? `${item.nome} · ${item.responsavel}` : item.nome
}

/* ------------------------------------------------------------------------------- abrir */

async function abrir() {
  if (enviando.value) return
  tentou.value = true
  erro.value = ''
  if (faltas.value.length) return

  enviando.value = true
  try {
    const criada = await abrirEmergencia(corpoDaEmergencia(formulario), chave, parceiroQuery())
    emit('criada', criada)
    visible.value = false
  } catch (err) {
    falhou(err)
  } finally {
    enviando.value = false
  }
}

function falhou(err: unknown) {
  const lido = lerErroDaTriagem(err, t('triagem.emergencia.erro'))
  if (lido.codigo === 'TRIAGEM_SEM_PROFISSIONAL') {
    candidatos.value = candidatosDoErro(err)
    formulario.profissionalId = null
    tentou.value = false
    erro.value = candidatos.value.length ? '' : lido.mensagem
    return
  }
  erro.value = lido.mensagem
}

const idDaQueixa = 'emergencia-queixa'
</script>

<template>
  <CadastroGaveta
    v-model:visible="visible"
    :titulo="t('triagem.emergencia.titulo')"
    icone="ph ph-siren"
    largura="32rem"
    @fechou="emit('fechou')"
  >
    <form id="emergencia-form" class="eg emg" novalidate @submit.prevent="abrir">
      <p class="eg__dica">{{ t('triagem.emergencia.lede') }}</p>

      <!-- O animal: novo (só a espécie é obrigatória) ou um paciente da casa. -->
      <section class="eg__secao">
        <span id="emergencia-animal" class="eg__rotulo">{{ t('triagem.emergencia.animal') }}</span>
        <SelectButton
          v-if="cadastraAnimal"
          v-model="formulario.animal"
          :options="opcoesDoAnimal"
          option-label="rotulo"
          option-value="valor"
          :allow-empty="false"
          aria-labelledby="emergencia-animal"
          :disabled="enviando"
          data-animal
        />
        <small v-else class="eg__dica">{{ t('triagem.emergencia.soDaCasa') }}</small>
      </section>

      <template v-if="formulario.animal === 'NOVO'">
        <div class="eg__linha">
          <section class="eg__secao">
            <label class="eg__rotulo" for="emergencia-especie">
              {{ t('cadastro.campos.especie') }}
            </label>
            <Select
              v-model="formulario.especie"
              input-id="emergencia-especie"
              :options="opcoesDeEspecie"
              option-label="rotulo"
              option-value="valor"
              :placeholder="t('cadastro.campos.escolha')"
              :invalid="falta('ESPECIE')"
              :disabled="enviando"
              data-especie
            />
            <small v-if="falta('ESPECIE')" class="eg__invalido">
              {{ t('triagem.emergencia.faltaEspecie') }}
            </small>
          </section>

          <section class="eg__secao">
            <label class="eg__rotulo" for="emergencia-nome">
              {{ t('triagem.emergencia.nomeDoAnimal') }}
              <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
            </label>
            <InputText
              id="emergencia-nome"
              v-model="formulario.nome"
              autocomplete="off"
              :maxlength="NOME_DO_ANIMAL_MAX"
              :placeholder="t('triagem.emergencia.semNome')"
              :disabled="enviando"
            />
          </section>
        </div>

        <section v-if="formulario.especie === 'OUTRO'" class="eg__secao">
          <label class="eg__rotulo" for="emergencia-especie-outra">
            {{ t('cadastro.campos.especieOutra') }}
          </label>
          <InputText
            id="emergencia-especie-outra"
            v-model="formulario.especieOutra"
            :maxlength="ESPECIE_OUTRA_MAX"
            :placeholder="t('cadastro.campos.especieOutraExemplo')"
            :invalid="falta('ESPECIE_OUTRA')"
            :disabled="enviando"
          />
          <small v-if="falta('ESPECIE_OUTRA')" class="eg__invalido">
            {{ t('triagem.emergencia.faltaEspecieOutra') }}
          </small>
        </section>

        <!-- O responsável: o que se souber agora. Sem nada, entra como não identificado. -->
        <section class="eg__secao">
          <span class="eg__rotulo">
            {{ t('triagem.emergencia.responsavel') }}
            <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
          </span>
          <div class="eg__linha">
            <span class="emg__campo">
              <label class="emg__rotulo" for="emergencia-responsavel">
                {{ t('cadastro.campos.nomeDoResponsavel') }}
              </label>
              <InputText
                id="emergencia-responsavel"
                v-model="formulario.responsavel"
                autocomplete="off"
                :maxlength="NOME_DO_RESPONSAVEL_MAX"
                :invalid="falta('RESPONSAVEL')"
                :disabled="enviando"
              />
            </span>
            <span class="emg__campo">
              <label class="emg__rotulo" for="emergencia-telefone">
                {{ t('cadastro.campos.telefone') }}
              </label>
              <InputText
                id="emergencia-telefone"
                v-model="formulario.telefone"
                type="tel"
                inputmode="tel"
                autocomplete="off"
                :maxlength="TELEFONE_MAX"
                :disabled="enviando"
              />
            </span>
          </div>
          <small v-if="falta('RESPONSAVEL')" class="eg__invalido">
            {{
              t('triagem.emergencia.faltaResponsavel', {
                min: NOME_DO_RESPONSAVEL_MIN,
                max: NOME_DO_RESPONSAVEL_MAX,
              })
            }}
          </small>
          <small v-else class="eg__dica">{{ t('triagem.emergencia.responsavelDica') }}</small>
        </section>
      </template>

      <section v-else class="eg__secao">
        <label class="eg__rotulo" for="emergencia-paciente">
          {{ t('agendamentos.marcar.paciente') }}
        </label>
        <AutoComplete
          ref="campoDoPaciente"
          v-model="paciente"
          input-id="emergencia-paciente"
          :suggestions="sugestoes"
          :option-label="rotuloDoPaciente"
          :placeholder="t('agendamentos.marcar.buscarPaciente')"
          :invalid="falta('PACIENTE')"
          :disabled="enviando"
          force-selection
          @complete="buscarPaciente"
          @click="abrirLista"
          @keydown.down="abrirLista"
        >
          <template #option="{ option }">
            <OpcaoDoPaciente :paciente="option">{{ rotuloDoPaciente(option) }}</OpcaoDoPaciente>
          </template>
        </AutoComplete>
        <small v-if="falta('PACIENTE')" class="eg__invalido">
          {{ t('triagem.emergencia.faltaPaciente') }}
        </small>
      </section>

      <section class="eg__secao">
        <label class="eg__rotulo" :for="idDaQueixa">
          {{ t('triagem.horario.queixa') }}
          <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
        </label>
        <Textarea
          :id="idDaQueixa"
          v-model="formulario.queixa"
          rows="2"
          auto-resize
          :placeholder="t('triagem.emergencia.queixaExemplo')"
          :invalid="queixaLonga"
          :disabled="enviando"
          data-queixa
        />
        <small class="emg__conta" :class="{ 'emg__conta--longa': queixaLonga }">
          {{
            t('triagem.horario.queixaConta', {
              n: tamanhoDaQueixa(formulario.queixa),
              max: QUEIXA_MAX,
            })
          }}
        </small>
      </section>

      <!-- Quem atende: só quando o servidor não achou um veterinário sozinho (422). -->
      <fieldset v-if="candidatos.length" class="eg__secao emg__quem" data-quem-atende>
        <legend class="eg__rotulo">{{ t('triagem.emergencia.quemAtende') }}</legend>
        <small class="eg__dica">{{ t('triagem.emergencia.quemAtendeDica') }}</small>
        <label
          v-for="candidato in candidatos"
          :key="candidato.id"
          class="emg__opcao"
          :for="`emergencia-prof-${candidato.id}`"
        >
          <RadioButton
            v-model="formulario.profissionalId"
            :value="candidato.id"
            :input-id="`emergencia-prof-${candidato.id}`"
            name="emergencia-profissional"
            :disabled="enviando"
          />
          <span>{{ candidato.nome }}</span>
        </label>
        <small v-if="falta('PROFISSIONAL')" class="eg__invalido">
          {{ t('triagem.emergencia.faltaProfissional') }}
        </small>
      </fieldset>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
    </form>

    <template #pe>
      <Button
        type="submit"
        form="emergencia-form"
        icon="ph ph-siren"
        :label="t('triagem.emergencia.abrir')"
        :loading="enviando"
        :disabled="enviando"
        data-abrir-emergencia
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.emg__campo {
  display: grid;
  min-width: 0;
  gap: 6px;
}

.emg__rotulo {
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 600;
}

.emg__conta {
  color: var(--tinta-2);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.emg__conta--longa {
  color: var(--risco-tinta);
  font-weight: 600;
}

.emg__quem {
  margin: 0;
  padding: 0;
  border: 0;
}

.emg__opcao {
  display: flex;
  min-height: 40px;
  align-items: center;
  gap: 10px;
  cursor: pointer;
}
</style>
