<script setup lang="ts">
/**
 * A triagem de quem está na sala de espera, aberta do Meu dia (PJ-3KJADS, guia `triagem.md`).
 *
 * Em cima, a seção da triagem do horário (a cor, a queixa, o sinal e o "Chamar de novo"). Embaixo,
 * para o profissional (`triagem.classificar` com ficha ativa), a cor: as cinco da escala, com o nome
 * do nível e a meta de espera, a queixa que vale com ela e, quando a prioridade baixa, o motivo. A
 * recepção não vê o formulário da cor. O dono sem ficha vê o recado de cadastrar a ficha (e o 403
 * `TRIAGEM_SO_DO_PROFISSIONAL` leva ao mesmo recado). Por último, para quem lê o prontuário, o
 * histórico das cores com quem deu, o motivo e a queixa da hora.
 *
 * Cada escrita avisa o Meu dia (`mudou`), que relê a fila: a ordem é sempre a do servidor.
 *
 * A emergência avulsa (PJ-0S45CJ) abre aqui logo depois de criada, com o recado de que a equipe foi
 * avisada. O cadastro feito às pressas (`cadastroRapido`) ganha o atalho para completar a ficha e,
 * quando o telefone do responsável novo é o de um cliente da casa (`clienteRepetidoId`), o atalho
 * para mesclar com ele.
 */
import Button from 'primevue/button'
import RadioButton from 'primevue/radiobutton'
import Textarea from 'primevue/textarea'
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import CadastroGaveta from '@/components/cadastro/CadastroGaveta.vue'
import { horaNoFuso } from '@/components/agendamentos/leitura-da-agenda'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import {
  baixaAPrioridade,
  classificacaoDoFormulario,
  classificarTriagem,
  lerErroDaTriagem,
  lerHistorico,
  MOTIVO_MAX,
  MOTIVO_MIN,
  motivoCabe,
  QUEIXA_MAX,
  queixaCabe,
  tamanhoDaQueixa,
  type CorDaTriagem as Cor,
  type Reavaliacao,
  type Triagem,
} from '@/service/parceiro/triagem-service'
import { useParceiroStore } from '@/stores/parceiro'

import CorDaTriagem from './CorDaTriagem.vue'
import TriagemDoHorario from './TriagemDoHorario.vue'
import { useEscalaDaTriagem } from './useEscalaDaTriagem'

const props = defineProps<{
  /** O horário de quem está na sala (`null`: nada aberto). */
  agendamentoId: string | null
  /** O nome do animal, no título. */
  nome: string
  fuso: string
  /** O paciente do horário: o atalho para completar o cadastro rápido. */
  pacienteId?: string | null
  /** Um recado em cima (a emergência que acabou de abrir). */
  recado?: string
}>()

const visible = defineModel<boolean>('visible', { default: false })

const emit = defineEmits<{
  /** A triagem mudou: o Meu dia relê a fila. */
  mudou: []
  /** Terminou de fechar: quem abre outra gaveta em seguida espera por isto. */
  fechou: []
}>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const store = useParceiroStore()
const { escala, cores, metaDe, nomeDaCor } = useEscalaDaTriagem()

const podeEscrever = computed(() => store.temPermissao('agenda.escrever'))
const classifica = computed(() => store.temPermissao('triagem.classificar'))
const leHistorico = computed(() => store.temPermissao('prontuario.ler'))
const gereEquipe = computed(() => store.temPermissao('equipe.gerir'))
const completaCadastro = computed(() => store.temPermissao('paciente.escrever'))
const temFicha = computed(() => Boolean(store.eu?.profissional?.ativo))

/** O 403 da cor nesta gaveta: sem ficha (o recado) ou sem permissão (some o formulário). */
const recusa = ref<'SEM_PROFISSIONAL' | 'SEM_PERMISSAO' | null>(null)

const podeClassificar = computed(() => classifica.value && temFicha.value && !recusa.value)
const pedeFicha = computed(
  () => classifica.value && (!temFicha.value || recusa.value === 'SEM_PROFISSIONAL'),
)

const triagemDoHorario = ref<InstanceType<typeof TriagemDoHorario> | null>(null)
const atual = ref<Triagem | null>(null)

const formulario = reactive({ cor: null as Cor | null, queixa: '', motivo: '' })
/** A pessoa mexeu no formulário: a triagem que chega depois não apaga o que ela escreveu. */
const tocado = ref(false)
const enviando = ref(false)
const erro = ref('')
const erroDoMotivo = ref('')
const feito = ref('')
const chaves = criarChaveadorDeIdempotencia()

const historico = ref<Reavaliacao[]>([])
const erroDoHistorico = ref('')

function zerarFormulario(lida: Triagem | null) {
  formulario.cor = lida?.cor ?? null
  formulario.queixa = lida?.queixa ?? ''
  formulario.motivo = ''
  erroDoMotivo.value = ''
  tocado.value = false
}

function aoLer(lida: Triagem) {
  const mudouACor = lida.cor !== atual.value?.cor || lida.queixa !== atual.value?.queixa
  atual.value = lida
  if (!tocado.value || mudouACor) zerarFormulario(lida)
}

async function carregarHistorico() {
  const id = props.agendamentoId
  if (!id || !leHistorico.value) return
  erroDoHistorico.value = ''
  try {
    const lido = await lerHistorico(id, parceiroQuery())
    if (id === props.agendamentoId) historico.value = lido.reavaliacoes
  } catch (err) {
    erroDoHistorico.value = lerErroDaTriagem(err, t('triagem.gaveta.erros.historico')).mensagem
  }
}

/* Outro paciente: tudo do zero. */
watch(
  () => props.agendamentoId,
  (id) => {
    atual.value = null
    historico.value = []
    recusa.value = null
    erro.value = ''
    feito.value = ''
    zerarFormulario(null)
    chaves.concluir()
    if (id) void carregarHistorico()
  },
  { immediate: true },
)

/* ------------------------------------------------------------------------------ a cor */

const desce = computed(
  () =>
    Boolean(formulario.cor) && baixaAPrioridade(atual.value?.cor, formulario.cor!, escala.value),
)
const queixaLonga = computed(() => !queixaCabe(formulario.queixa))

const rotuloDoBotao = computed(() => {
  if (!atual.value?.cor) return t('triagem.gaveta.darACor')
  return formulario.cor === atual.value.cor
    ? t('triagem.gaveta.manterACor')
    : t('triagem.gaveta.mudarACor')
})

function rotuloDaMeta(cor: Cor) {
  const meta = metaDe(cor)
  if (meta === null) return ''
  const aConfirmar = escala.value?.niveis.find((n) => n.cor === cor)?.metaAConfirmar
  const frase =
    meta === 0 ? t('triagem.gaveta.metaNaHora') : t('triagem.gaveta.metaAte', { n: meta })
  return aConfirmar ? t('triagem.gaveta.metaAConfirmar', { meta: frase }) : frase
}

function escolher(cor: Cor) {
  formulario.cor = cor
  tocado.value = true
  erroDoMotivo.value = ''
}

async function classificar() {
  const id = props.agendamentoId
  if (!id || !formulario.cor || enviando.value) return
  erro.value = ''
  feito.value = ''
  erroDoMotivo.value = ''
  if (queixaLonga.value) {
    erro.value = t('triagem.horario.queixaLonga', { max: QUEIXA_MAX })
    return
  }
  if (desce.value && !motivoCabe(formulario.motivo)) {
    erroDoMotivo.value = t('triagem.gaveta.motivoObrigatorio', { min: MOTIVO_MIN, max: MOTIVO_MAX })
    return
  }
  const corpo = classificacaoDoFormulario(
    { cor: formulario.cor, queixa: formulario.queixa, motivo: formulario.motivo },
    atual.value,
    escala.value,
  )
  enviando.value = true
  try {
    const gravada = await classificarTriagem(id, corpo, chaves.para({ id, corpo }), parceiroQuery())
    chaves.concluir()
    atual.value = gravada
    zerarFormulario(gravada)
    triagemDoHorario.value?.mostrar(gravada)
    feito.value = t('triagem.gaveta.feito', { cor: nomeDaCor(corpo.cor) || corpo.cor })
    emit('mudou')
    void carregarHistorico()
  } catch (err) {
    await falhou(err)
  } finally {
    enviando.value = false
  }
}

async function falhou(err: unknown) {
  const lido = lerErroDaTriagem(err, t('triagem.gaveta.erros.salvar'))
  switch (lido.codigo) {
    case 'TRIAGEM_ALTERADA':
      chaves.concluir()
      tocado.value = false
      await triagemDoHorario.value?.reler()
      erro.value = t('triagem.horario.erros.alterada')
      void carregarHistorico()
      emit('mudou')
      return
    case 'TRIAGEM_SO_DO_PROFISSIONAL':
      chaves.concluir()
      recusa.value = lido.reason === 'SEM_PROFISSIONAL' ? 'SEM_PROFISSIONAL' : 'SEM_PERMISSAO'
      if (recusa.value === 'SEM_PERMISSAO') erro.value = lido.mensagem
      return
    case 'TRIAGEM_MOTIVO_OBRIGATORIO':
      chaves.concluir()
      erroDoMotivo.value = lido.mensagem
      return
    case 'TRIAGEM_FORA_DA_ESPERA':
      chaves.concluir()
      erro.value = lido.mensagem
      emit('mudou')
      return
    default:
      if (lido.status && lido.status < 500) chaves.concluir()
      erro.value = lido.mensagem
  }
}

function aoMudarNaSecao() {
  emit('mudou')
}

function aoAlterar(mensagem: string) {
  erro.value = mensagem
  emit('mudou')
}

function hora(iso: string) {
  return horaNoFuso(iso, props.fuso)
}

const idDaQueixa = computed(() => `triagem-cor-queixa-${props.agendamentoId ?? ''}`)
const idDoMotivo = computed(() => `triagem-cor-motivo-${props.agendamentoId ?? ''}`)
</script>

<template>
  <CadastroGaveta
    v-model:visible="visible"
    :titulo="nome || t('triagem.gaveta.titulo')"
    icone="ph ph-traffic-signal"
    largura="32rem"
    @fechou="emit('fechou')"
  >
    <template v-if="agendamentoId">
      <p v-if="recado" class="trg__feito" role="status" data-recado>
        <i class="ph ph-siren" aria-hidden="true" />
        <span>{{ recado }}</span>
      </p>

      <TriagemDoHorario
        ref="triagemDoHorario"
        :agendamento-id="agendamentoId"
        status="AGUARDANDO"
        :fuso="fuso"
        :pode-escrever="podeEscrever"
        :sem-queixa="podeClassificar"
        @lida="aoLer"
        @mudou="aoMudarNaSecao"
        @alterado="aoAlterar"
      />

      <!-- A cor: só o profissional. As cinco da escala, a queixa que vale com ela e o motivo. -->
      <fieldset v-if="podeClassificar" class="eg__secao trg__cor" data-dar-a-cor>
        <legend class="eg__rotulo">
          {{ atual?.cor ? t('triagem.gaveta.tituloMudar') : t('triagem.gaveta.tituloDar') }}
        </legend>
        <p class="eg__dica">{{ t('triagem.gaveta.dica') }}</p>

        <div class="trg__opcoes" role="radiogroup" :aria-label="t('triagem.gaveta.cores')">
          <label
            v-for="cor in cores"
            :key="cor"
            class="trg__opcao"
            :class="{ 'trg__opcao--escolhida': formulario.cor === cor }"
            :data-cor="cor"
          >
            <RadioButton
              :model-value="formulario.cor"
              :value="cor"
              :input-id="`triagem-cor-${cor}`"
              name="cor-da-triagem"
              :disabled="enviando"
              @update:model-value="escolher(cor)"
            />
            <CorDaTriagem :cor="cor" completo />
            <small class="trg__meta">{{ rotuloDaMeta(cor) }}</small>
            <small v-if="atual?.cor === cor" class="trg__agora">{{
              t('triagem.gaveta.agora')
            }}</small>
          </label>
        </div>

        <div class="trg__campo">
          <label class="trg__rotulo" :for="idDaQueixa">
            {{ t('triagem.horario.queixa') }}
            <span class="eg__opcional">{{ t('cadastro.opcional') }}</span>
          </label>
          <Textarea
            :id="idDaQueixa"
            v-model="formulario.queixa"
            rows="2"
            auto-resize
            :placeholder="t('triagem.horario.queixaPlaceholder')"
            :invalid="queixaLonga"
            :disabled="enviando"
            @input="tocado = true"
          />
          <small class="trg__conta" :class="{ 'trg__conta--longa': queixaLonga }">
            {{
              t('triagem.horario.queixaConta', {
                n: tamanhoDaQueixa(formulario.queixa),
                max: QUEIXA_MAX,
              })
            }}
          </small>
        </div>

        <div v-if="desce" class="trg__campo" data-motivo>
          <label class="trg__rotulo" :for="idDoMotivo">{{ t('triagem.gaveta.motivo') }}</label>
          <small class="eg__dica">{{ t('triagem.gaveta.motivoDica') }}</small>
          <Textarea
            :id="idDoMotivo"
            v-model="formulario.motivo"
            rows="2"
            auto-resize
            :invalid="Boolean(erroDoMotivo)"
            :disabled="enviando"
            :aria-describedby="erroDoMotivo ? `${idDoMotivo}-erro` : undefined"
            @input="tocado = true"
          />
          <small v-if="erroDoMotivo" :id="`${idDoMotivo}-erro`" class="eg__erro" role="alert">
            {{ erroDoMotivo }}
          </small>
        </div>
      </fieldset>

      <!-- O dono (ou quem classifica) sem ficha de profissional: o caminho para dar a cor. -->
      <p v-else-if="pedeFicha" class="trg__ficha" data-pede-ficha>
        <i class="ph ph-identification-card" aria-hidden="true" />
        <span>
          {{ t('triagem.gaveta.semFicha') }}
          <RouterLink v-if="gereEquipe" to="/parceiro/equipe">
            {{ t('triagem.gaveta.abrirEquipe') }}
          </RouterLink>
        </span>
      </p>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
      <p v-else-if="feito" class="trg__feito" role="status">
        <i class="ph ph-check-circle" aria-hidden="true" />
        <span>{{ feito }}</span>
      </p>

      <!-- A emergência cadastrada às pressas: completar a ficha e, com o telefone repetido, mesclar. -->
      <section
        v-if="atual?.cadastroRapido && pacienteId && completaCadastro"
        class="eg__secao trg__rapido"
        data-cadastro-rapido
      >
        <span class="eg__rotulo">{{ t('triagem.gaveta.cadastroRapido') }}</span>
        <p class="trg__texto">{{ t('triagem.gaveta.cadastroRapidoDica') }}</p>
        <p v-if="atual.clienteRepetidoId" class="trg__texto">
          {{ t('triagem.gaveta.clienteRepetido') }}
        </p>
        <span class="trg__atalhos">
          <Button
            :as="RouterLink"
            :to="`/clinica/ficha/${pacienteId}`"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-user-circle-plus"
            :label="t('triagem.gaveta.completarCadastro')"
            data-completar
          />
          <Button
            v-if="atual.clienteRepetidoId"
            :as="RouterLink"
            :to="{
              path: `/clinica/ficha/${pacienteId}`,
              query: { mesclar: atual.clienteRepetidoId },
            }"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-git-merge"
            :label="t('triagem.gaveta.mesclarComCliente')"
            data-mesclar
          />
        </span>
      </section>

      <!-- O histórico das cores: quem deu, quando, o motivo de baixar e a queixa da hora. -->
      <section
        v-if="leHistorico && (historico.length || erroDoHistorico)"
        class="eg__secao"
        data-historico
      >
        <span class="eg__rotulo">{{ t('triagem.gaveta.historico') }}</span>
        <p v-if="erroDoHistorico" class="eg__erro">{{ erroDoHistorico }}</p>
        <ol v-else class="trg__historico">
          <li v-for="item in historico" :key="item.id" class="trg__reavaliacao">
            <span class="trg__de-para">
              <template v-if="item.de">
                <CorDaTriagem :cor="item.de" />
                <i class="ph ph-arrow-right" :aria-label="t('triagem.gaveta.para')" role="img" />
              </template>
              <CorDaTriagem :cor="item.para" />
              <span v-if="item.desceu" class="ui-selo">
                <i class="ph ph-arrow-down" aria-hidden="true" />
                {{ t('triagem.gaveta.baixou') }}
              </span>
            </span>
            <small class="trg__quem">
              {{
                item.porProfissionalNome
                  ? t('triagem.gaveta.porQuem', {
                      nome: item.porProfissionalNome,
                      hora: hora(item.em),
                    })
                  : hora(item.em)
              }}
            </small>
            <p v-if="item.motivo" class="trg__texto">
              <strong>{{ t('triagem.gaveta.motivoDoItem') }}</strong> {{ item.motivo }}
            </p>
            <p v-if="item.queixa" class="trg__texto">
              <strong>{{ t('triagem.gaveta.queixaDoItem') }}</strong> {{ item.queixa }}
            </p>
          </li>
        </ol>
      </section>
    </template>

    <template #pe>
      <Button
        v-if="podeClassificar"
        type="button"
        icon="ph ph-traffic-signal"
        :label="rotuloDoBotao"
        :loading="enviando"
        :disabled="!formulario.cor || enviando"
        data-classificar
        @click="classificar"
      />
    </template>
  </CadastroGaveta>
</template>

<style scoped>
.trg__cor {
  display: grid;
  gap: 12px;
  margin: 0;
  padding: 0;
  border: 0;
}

.trg__cor .eg__dica {
  margin: 0;
}

.trg__opcoes {
  display: grid;
  gap: 2px;
}

.trg__opcao {
  display: flex;
  min-height: 44px;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  padding: 6px 10px;
  border-radius: 12px;
  cursor: pointer;
  transition: background-color 150ms ease-out;
}

.trg__opcao:hover {
  background: var(--superficie-2);
}

.trg__opcao--escolhida {
  background: var(--superficie-3);
}

.trg__meta {
  color: var(--tinta-2);
  font-size: 12.5px;
}

.trg__agora {
  margin-inline-start: auto;
  color: var(--tinta-2);
  font-size: 12px;
  font-weight: 600;
}

.trg__campo {
  display: grid;
  gap: 6px;
}

.trg__rotulo {
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 600;
}

.trg__conta {
  color: var(--tinta-2);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.trg__conta--longa {
  color: var(--risco-tinta);
  font-weight: 600;
}

.trg__ficha {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin: 0;
  color: var(--tinta);
  font-size: 13.5px;
  line-height: 1.5;
}

.trg__ficha i {
  margin-top: 2px;
  color: var(--tinta-2);
  font-size: 18px;
}

.trg__ficha a {
  color: var(--musgo);
  font-weight: 600;
}

.trg__feito {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--ok-tinta);
  font-size: 13.5px;
  font-weight: 600;
}

.trg__rapido .trg__texto {
  color: var(--tinta-2);
}

.trg__atalhos {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.trg__historico {
  display: grid;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.trg__reavaliacao {
  display: grid;
  gap: 4px;
  padding: 10px 0;
}

.trg__reavaliacao + .trg__reavaliacao {
  border-top: 1px solid var(--linha);
}

.trg__de-para {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.trg__de-para > i {
  color: var(--tinta-2);
  font-size: 14px;
}

.trg__quem {
  color: var(--tinta-2);
  font-size: 12.5px;
}

.trg__texto {
  margin: 0;
  color: var(--tinta);
  font-size: 13.5px;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.trg__texto strong {
  color: var(--tinta-2);
  font-weight: 600;
}

@media (prefers-reduced-motion: reduce) {
  .trg__opcao {
    transition: none;
  }
}
</style>
