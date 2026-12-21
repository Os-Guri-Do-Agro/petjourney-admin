<script setup lang="ts">
/**
 * A triagem de um horário da Clínica (guia `triagem.md`, PJ-D9JIC4): a queixa curta e o sinal de
 * atenção, na gaveta do horário.
 *
 * - **Antes da chegada:** o que a recepção escreve aqui vai junto com o "Marcar chegada" (a gaveta
 *   pede por `paraAChegada`). O responsável ligou avisando? "Gravar sem marcar a chegada" grava o
 *   sinal agora, e a equipe é chamada quando o animal chega, mesmo na chegada simples.
 * - **Na sala de espera:** registrar a queixa, chamar um profissional e "Chamar de novo", que fica
 *   desligado até `proximaChamadaEm` (10 minutos por chegada).
 * - **Depois que o atendimento começa**, ou para quem não escreve na agenda, só leitura.
 *
 * O sinal só sobe: não há como desligá-lo. Com cor, a queixa é só leitura para a recepção (o
 * profissional muda junto com a cor nova). Banho e tosa não tem triagem: a seção não aparece.
 *
 * A cor (PJ-3KJADS) aparece no cabeçalho, com quem deu e a meta de espera. Na gaveta da triagem do
 * Meu dia, quem dá a cor escreve a queixa no formulário da cor (`semQueixa`).
 * Toda escrita leva `Idempotency-Key`; o erro decide pelo `codigo`.
 *
 * Enquanto a triagem deste horário, nesta situação, ainda não voltou, o lugar dela é o esqueleto,
 * nunca o campo vazio (pedido do Luís, 20/12/2026: "ao abrir, mesmo que tenha algo, inicialmente
 * parece vazia"). Vale ao abrir e depois da chegada ou do desfazer, quando a situação muda e a
 * triagem é lida de novo: a seção não mostra a de antes com o desenho de agora.
 */
import Button from 'primevue/button'
import Skeleton from 'primevue/skeleton'
import Textarea from 'primevue/textarea'
import ToggleSwitch from 'primevue/toggleswitch'
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { horaNoFuso } from '@/components/agendamentos/leitura-da-agenda'
import CorDaTriagem from '@/components/triagem/CorDaTriagem.vue'
import { useAgora } from '@/composables/useAgora'
import { useParceiroPortal } from '@/composables/useParceiroPortal'
import { criarChaveadorDeIdempotencia } from '@/service/idempotencia'
import {
  lerErroDaTriagem,
  lerTriagem,
  podeChamarDeNovo,
  QUEIXA_MAX,
  queixaCabe,
  registrarTriagem,
  registroDoRascunho,
  tamanhoDaQueixa,
  triagemAberta,
  triagemParaAChegada,
  type RegistroDaTriagem,
  type Triagem,
  type TriagemNaChegada,
} from '@/service/parceiro/triagem-service'

const props = defineProps<{
  agendamentoId: string
  /** A situação do horário (a da agenda): antes da chegada, na sala ou depois. */
  status: string
  fuso: string
  /** `agenda.escrever`: registrar a queixa e o sinal. */
  podeEscrever: boolean
  /** Banho e tosa não tem triagem. */
  banho?: boolean
  /** Sem o campo da queixa: quem dá a cor escreve a queixa junto com ela. */
  semQueixa?: boolean
  /** O título como as outras seções da gaveta do horário: com o ladrilho da triagem. */
  ladrilho?: boolean
}>()

const emit = defineEmits<{
  /** Gravou: quem mostra a fila relê. */
  mudou: [triagem: Triagem]
  /** Toda triagem que chega à seção (lida ou gravada): quem está em volta acompanha a versão. */
  lida: [triagem: Triagem]
  /** A situação do horário mudou no servidor (o atendimento começou): quem mostra relê. */
  alterado: [mensagem: string]
}>()

const { t } = useI18n()
const { parceiroQuery } = useParceiroPortal()
const agora = useAgora(5_000)

const triagem = ref<Triagem | null>(null)
const carregando = ref(false)
const erroDeLeitura = ref('')
const enviando = ref<'gravar' | 'queixa' | 'chamar' | 'chamarDeNovo' | null>(null)
const erro = ref('')
const feito = ref('')
/** 409 `TRIAGEM_FORA_DA_CLINICA`: o horário é do banho, e a triagem some. */
const foraDaClinica = ref(false)
/** 429 `TRIAGEM_CHAMADA_RECENTE`: a hora que o servidor deu, até a triagem relida trazer a dela. */
const proximaDoErro = ref<string | null>(null)

const rascunho = reactive({ queixa: '', sinal: false })
const chaves = criarChaveadorDeIdempotencia()

const antesDaChegada = computed(() => props.status === 'AGENDADO' || props.status === 'CONFIRMADO')
const naSala = computed(() => props.status === 'AGUARDANDO')
const aberta = computed(() => triagemAberta(props.status))
const editavel = computed(() => props.podeEscrever && aberta.value)

/** O horário e a situação que a triagem na tela responde: outra situação pede outra leitura. */
const chaveAgora = computed(() => `${props.agendamentoId}|${props.status}`)
const lidaPara = ref<string | null>(null)
/** Ainda sem a triagem deste horário nesta situação: o esqueleto no lugar do que vier. */
const esperando = computed(() => lidaPara.value !== chaveAgora.value)

/**
 * A seção aparece para quem escreve antes do atendimento, e depois só se houve triagem. Esperando a
 * leitura, só se já se sabe que ela aparece (quem escreve, ou a triagem que já existia): o horário
 * sem triagem não pisca um esqueleto que some.
 */
const visivel = computed(() => {
  if (props.banho || foraDaClinica.value) return false
  if (editavel.value) return true
  return Boolean(triagem.value?.existe)
})

const comCor = computed(() => Boolean(triagem.value?.cor))
const sinalGravado = computed(() => Boolean(triagem.value?.sinalDeAtencao))
/** Com cor, a recepção não troca a queixa (409 `TRIAGEM_QUEIXA_DEPOIS_DA_COR`). */
const queixaEditavel = computed(() => editavel.value && !comCor.value)

const tamanho = computed(() => tamanhoDaQueixa(rascunho.queixa))
const queixaLonga = computed(() => !queixaCabe(rascunho.queixa))

function preencher(lida: Triagem | null) {
  triagem.value = lida
  rascunho.queixa = lida?.queixa ?? ''
  rascunho.sinal = Boolean(lida?.sinalDeAtencao)
  proximaDoErro.value = null
  if (lida) emit('lida', lida)
}

/*
 * Só a leitura mais nova vale: a chegada muda a situação com a leitura da abertura ainda no ar, e a
 * resposta velha, chegando por último, punha a triagem de antes da chegada de volta na tela.
 */
let vez = 0

async function carregar() {
  if (props.banho) return
  const minha = ++vez
  const chave = chaveAgora.value
  carregando.value = true
  erroDeLeitura.value = ''
  try {
    const lida = await lerTriagem(props.agendamentoId, parceiroQuery())
    if (minha !== vez) return
    preencher(lida)
  } catch (err) {
    if (minha !== vez) return
    const lido = lerErroDaTriagem(err, t('triagem.horario.erros.ler'))
    if (lido.codigo === 'TRIAGEM_FORA_DA_CLINICA') foraDaClinica.value = true
    else erroDeLeitura.value = lido.mensagem
  } finally {
    if (minha === vez) {
      carregando.value = false
      lidaPara.value = chave
    }
  }
}

/* Outro horário, ou o mesmo em outra situação (chegou, começou, desfez): relê. */
watch(
  () => [props.agendamentoId, props.status, props.banho] as const,
  ([id], antes) => {
    if (!antes || antes[0] !== id) {
      preencher(null)
      foraDaClinica.value = false
      erro.value = ''
      feito.value = ''
      chaves.concluir()
    } else {
      /* A mesma triagem em outra situação: o "feito" e o erro eram da de antes. */
      erro.value = ''
      feito.value = ''
    }
    void carregar()
  },
  { immediate: true },
)

/* ------------------------------------------------------------------------------ o relógio */

const proximaChamada = computed(
  () => proximaDoErro.value ?? triagem.value?.proximaChamadaEm ?? null,
)

const chamarDeNovoLiberado = computed(() =>
  podeChamarDeNovo(
    triagem.value ? { ...triagem.value, proximaChamadaEm: proximaChamada.value } : null,
    agora.value,
  ),
)

function hora(iso: string | null | undefined) {
  return iso ? horaNoFuso(iso, props.fuso) : ''
}

/* ----------------------------------------------------------------------------- o rascunho */

/** O que a recepção mudou em relação ao que está gravado. */
const mudouAQueixa = computed(() => {
  const escrita = rascunho.queixa.trim()
  return Boolean(escrita) && escrita !== (triagem.value?.queixa ?? '')
})
const ligouOSinal = computed(() => rascunho.sinal && !sinalGravado.value)
const rascunhoMudou = computed(() => mudouAQueixa.value || ligouOSinal.value)

/**
 * O que o "Marcar chegada" leva: `null` quando nada mudou (a chegada vai simples) e `false` quando a
 * queixa passou do tamanho (a gaveta não marca, e a seção mostra o porquê).
 */
function paraAChegada(): TriagemNaChegada | null | false {
  if (!visivel.value || !editavel.value || !antesDaChegada.value || esperando.value) return null
  if (queixaLonga.value) {
    erro.value = t('triagem.horario.queixaLonga', { max: QUEIXA_MAX })
    return false
  }
  return triagemParaAChegada(rascunho, triagem.value)
}

/** A triagem que outra escrita da gaveta devolveu (a cor): mostra sem ler de novo. */
function mostrar(gravada: Triagem) {
  erro.value = ''
  feito.value = ''
  preencher(gravada)
}

defineExpose({ paraAChegada, reler: carregar, mostrar })

/* -------------------------------------------------------------------------------- gravar */

async function gravar(registro: RegistroDaTriagem, acao: NonNullable<typeof enviando.value>) {
  erro.value = ''
  feito.value = ''
  if (queixaLonga.value && registro.queixa) {
    erro.value = t('triagem.horario.queixaLonga', { max: QUEIXA_MAX })
    return
  }
  enviando.value = acao
  try {
    const gravada = await registrarTriagem(
      props.agendamentoId,
      registro,
      chaves.para({ id: props.agendamentoId, registro }),
      parceiroQuery(),
    )
    chaves.concluir()
    preencher(gravada)
    feito.value = t(`triagem.horario.feito.${acao}`)
    emit('mudou', gravada)
  } catch (err) {
    await falhou(err)
  } finally {
    enviando.value = null
  }
}

async function falhou(err: unknown) {
  const lido = lerErroDaTriagem(err, t('triagem.horario.erros.salvar'))
  switch (lido.codigo) {
    case 'TRIAGEM_ALTERADA':
      chaves.concluir()
      await carregar()
      erro.value = t('triagem.horario.erros.alterada')
      return
    case 'TRIAGEM_QUEIXA_DEPOIS_DA_COR':
      chaves.concluir()
      await carregar()
      erro.value = lido.mensagem
      return
    case 'TRIAGEM_CHAMADA_RECENTE':
      chaves.concluir()
      proximaDoErro.value = lido.proximaChamadaEm
      erro.value = lido.proximaChamadaEm
        ? t('triagem.horario.chamadaRecente', { hora: hora(lido.proximaChamadaEm) })
        : lido.mensagem
      return
    case 'TRIAGEM_FORA_DA_ESPERA':
      chaves.concluir()
      emit('alterado', lido.mensagem)
      return
    case 'TRIAGEM_FORA_DA_CLINICA':
      foraDaClinica.value = true
      return
    default:
      erro.value = lido.mensagem
  }
}

/** Antes da chegada: grava o que a recepção mudou (o telefonema), sem marcar a chegada. */
function gravarAntes() {
  const registro = registroDoRascunho(rascunho, triagem.value)
  if (registro) void gravar(registro, 'gravar')
}

/** Na sala: a queixa nova (o sinal fica como está). */
function salvarQueixa() {
  const registro = registroDoRascunho({ queixa: rascunho.queixa, sinal: false }, triagem.value)
  if (registro) void gravar(registro, 'queixa')
}

/** Na sala, sem sinal: chama um profissional agora (com a queixa escrita, se mudou). */
function chamarAgora() {
  const registro = registroDoRascunho(
    { queixa: queixaEditavel.value ? rascunho.queixa : '', sinal: true },
    triagem.value,
  )
  if (registro) void gravar(registro, 'chamar')
}

function chamarDeNovo() {
  if (!triagem.value || !chamarDeNovoLiberado.value) return
  void gravar({ chamarDeNovo: true, versao: triagem.value.versao }, 'chamarDeNovo')
}

const idDaQueixa = computed(() => `triagem-queixa-${props.agendamentoId}`)

/** "Dada por Dra. Helena às 10:42 · meta de espera de 30 min". */
const linhaDaCor = computed(() => {
  const lida = triagem.value
  if (!lida?.cor) return ''
  const partes: string[] = []
  if (lida.classificadaEm) {
    partes.push(
      lida.classificadaPorProfissionalNome
        ? t('triagem.horario.cor.dadaPor', {
            nome: lida.classificadaPorProfissionalNome,
            hora: hora(lida.classificadaEm),
          })
        : t('triagem.horario.cor.dadaAs', { hora: hora(lida.classificadaEm) }),
    )
  }
  if (lida.alvoMinutos !== null && naSala.value) {
    partes.push(
      lida.alvoMinutos === 0
        ? t('triagem.horario.cor.metaNaHora')
        : t('triagem.horario.cor.meta', { n: lida.alvoMinutos }),
    )
  }
  return partes.join(' · ')
})
</script>

<template>
  <section
    v-if="visivel"
    class="tri"
    :class="{ 'tri--secao': ladrilho }"
    :aria-busy="carregando"
    data-triagem-do-horario
  >
    <header class="tri__cabeca">
      <h3 v-if="ladrilho" class="tri__titulo">
        <span class="ui-ladrilho ui-ladrilho--p" aria-hidden="true">
          <i class="ph ph-traffic-signal" />
        </span>
        {{ antesDaChegada ? t('triagem.horario.tituloNaChegada') : t('triagem.horario.titulo') }}
      </h3>
      <span v-else class="eg__rotulo">
        {{ antesDaChegada ? t('triagem.horario.tituloNaChegada') : t('triagem.horario.titulo') }}
      </span>
      <span
        v-if="!esperando && (triagem?.cor || triagem?.faltaClassificar || triagem?.faltaReavaliar)"
        class="tri__selos"
      >
        <CorDaTriagem v-if="triagem?.cor" :cor="triagem.cor" completo />
        <span v-if="triagem?.faltaClassificar" class="ui-selo ui-selo--atencao">
          <i class="ph ph-siren" aria-hidden="true" />
          {{ t('triagem.horario.faltaTriar') }}
        </span>
        <span v-if="triagem?.faltaReavaliar" class="ui-selo ui-selo--atencao">
          <i class="ph ph-arrow-counter-clockwise" aria-hidden="true" />
          {{ t('triagem.horario.faltaReavaliar') }}
        </span>
      </span>
    </header>

    <!-- Esperando a leitura: o desenho da seção em cinza (a dica, a queixa e a chave), nunca vazio. -->
    <div
      v-if="esperando"
      class="tri__esqueleto"
      role="status"
      :aria-label="t('triagem.horario.carregando')"
      data-triagem-carregando
    >
      <Skeleton width="88%" height="0.85rem" />
      <Skeleton width="6rem" height="0.8rem" />
      <Skeleton height="4.25rem" border-radius="10px" />
      <span class="tri__esqueleto-linha">
        <span class="tri__esqueleto-texto">
          <Skeleton width="13rem" height="0.9rem" />
          <Skeleton width="16rem" height="0.75rem" />
        </span>
        <Skeleton width="2.75rem" height="1.5rem" border-radius="999px" />
      </span>
    </div>

    <template v-else>
      <p v-if="linhaDaCor || (naSala && triagem?.acimaDoAlvo)" class="tri__cor">
        <span v-if="linhaDaCor">{{ linhaDaCor }}</span>
        <span v-if="naSala && triagem?.acimaDoAlvo" class="ui-selo ui-selo--atencao">
          <i class="ph ph-hourglass-high" aria-hidden="true" />
          {{ t('triagem.horario.cor.acimaDaMeta') }}
        </span>
      </p>

      <p v-if="erroDeLeitura" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erroDeLeitura }}</span>
      </p>

      <template v-if="editavel">
        <p v-if="antesDaChegada" class="eg__dica">{{ t('triagem.horario.dicaNaChegada') }}</p>

        <!-- A queixa: editável até a cor; com cor, só leitura para a recepção. -->
        <div v-if="!semQueixa" class="eg__secao">
          <label class="tri__rotulo" :for="idDaQueixa">
            {{ t('triagem.horario.queixa') }}
            <span v-if="queixaEditavel" class="eg__opcional">{{ t('cadastro.opcional') }}</span>
          </label>
          <template v-if="queixaEditavel">
            <Textarea
              :id="idDaQueixa"
              v-model="rascunho.queixa"
              rows="2"
              auto-resize
              :placeholder="t('triagem.horario.queixaPlaceholder')"
              :invalid="queixaLonga"
              :disabled="Boolean(enviando)"
              :aria-describedby="`${idDaQueixa}-conta`"
            />
            <div class="tri__linha">
              <small
                :id="`${idDaQueixa}-conta`"
                class="tri__conta"
                :class="{ 'tri__conta--longa': queixaLonga }"
              >
                {{ t('triagem.horario.queixaConta', { n: tamanho, max: QUEIXA_MAX }) }}
              </small>
              <Button
                v-if="naSala && mudouAQueixa"
                type="button"
                size="small"
                severity="secondary"
                outlined
                icon="ph ph-check"
                :label="t('triagem.horario.salvarQueixa')"
                :loading="enviando === 'queixa'"
                :disabled="Boolean(enviando) || queixaLonga"
                @click="salvarQueixa"
              />
            </div>
          </template>
          <template v-else>
            <p :id="idDaQueixa" class="tri__queixa">
              {{ triagem?.queixa || t('triagem.horario.semQueixa') }}
            </p>
            <small class="eg__dica">{{ t('triagem.horario.queixaSoLeitura') }}</small>
          </template>
        </div>

        <!-- O sinal antes da chegada: liga aqui e vai com a chegada (ou grava agora). -->
        <template v-if="antesDaChegada">
          <p v-if="sinalGravado" class="tri__sinal" role="status">
            <i class="ph ph-bell-ringing" aria-hidden="true" />
            <span>
              <strong>{{ t('triagem.horario.sinalGravado') }}</strong>
              <small>{{ t('triagem.horario.sinalSoSobe') }}</small>
            </span>
          </p>
          <label v-else class="tri__chave">
            <span>
              <strong>{{ t('triagem.horario.sinalNaChegada') }}</strong>
              <small>{{ t('triagem.horario.sinalNaChegadaDica') }}</small>
            </span>
            <ToggleSwitch
              v-model="rascunho.sinal"
              :disabled="Boolean(enviando)"
              :aria-label="t('triagem.horario.sinalNaChegada')"
            />
          </label>

          <div v-if="rascunhoMudou" class="tri__antes">
            <small class="eg__dica">{{ t('triagem.horario.gravarAntesDica') }}</small>
            <Button
              type="button"
              size="small"
              severity="secondary"
              outlined
              icon="ph ph-floppy-disk"
              :label="t('triagem.horario.gravarAntes')"
              :loading="enviando === 'gravar'"
              :disabled="Boolean(enviando) || queixaLonga"
              data-gravar-antes
              @click="gravarAntes"
            />
          </div>
        </template>

        <!-- Na sala: chamar agora, ou chamar de novo depois de 10 minutos. -->
        <div v-else-if="naSala" class="tri__chamada">
          <p v-if="sinalGravado" class="tri__sinal">
            <i class="ph ph-bell-ringing" aria-hidden="true" />
            <span>
              <strong>{{ t('triagem.horario.chamada', { hora: hora(triagem?.sinalEm) }) }}</strong>
              <!-- Depois do 429 a frase do erro já diz a hora: a dica não repete. -->
              <small v-if="!chamarDeNovoLiberado && proximaChamada && !proximaDoErro">
                {{ t('triagem.horario.chamarDeNovoAs', { hora: hora(proximaChamada) }) }}
              </small>
            </span>
          </p>
          <p v-else class="tri__sinal tri__sinal--quieto">
            <i class="ph ph-bell" aria-hidden="true" />
            <span>
              <strong>{{ t('triagem.horario.ninguemChamado') }}</strong>
              <small>{{ t('triagem.horario.chamarAgoraDica') }}</small>
            </span>
          </p>
          <Button
            v-if="sinalGravado"
            type="button"
            size="small"
            severity="secondary"
            outlined
            icon="ph ph-bell-ringing"
            :label="t('triagem.horario.chamarDeNovo')"
            :loading="enviando === 'chamarDeNovo'"
            :disabled="Boolean(enviando) || !chamarDeNovoLiberado"
            data-chamar-de-novo
            @click="chamarDeNovo"
          />
          <Button
            v-else
            type="button"
            size="small"
            icon="ph ph-bell-ringing"
            :label="t('triagem.horario.chamarAgora')"
            :loading="enviando === 'chamar'"
            :disabled="Boolean(enviando) || queixaLonga"
            data-chamar-agora
            @click="chamarAgora"
          />
        </div>
      </template>

      <!-- Só leitura: o atendimento começou, ou quem abre não escreve na agenda. -->
      <template v-else-if="triagem?.existe">
        <p class="tri__queixa">{{ triagem.queixa || t('triagem.horario.semQueixa') }}</p>
        <p v-if="triagem.sinalDeAtencao" class="tri__sinal">
          <i class="ph ph-bell-ringing" aria-hidden="true" />
          <span>
            <strong>{{ t('triagem.horario.sinalLigado', { hora: hora(triagem.sinalEm) }) }}</strong>
          </span>
        </p>
      </template>

      <p v-if="erro" class="eg__erro" role="alert">
        <i class="ph ph-warning-circle" aria-hidden="true" />
        <span>{{ erro }}</span>
      </p>
      <p v-else-if="feito" class="tri__feito" role="status">
        <i class="ph ph-check-circle" aria-hidden="true" />
        <span>{{ feito }}</span>
      </p>
    </template>
  </section>
</template>

<style scoped>
.tri {
  display: grid;
  gap: 12px;
}

.tri__cabeca {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
}

/* Na gaveta do horário, a triagem é uma seção como as outras: o título com ladrilho pede respiro. */
.tri--secao {
  gap: 14px;
}

/* O título das seções da gaveta do horário: o ladrilho e o nome, menores que o do cabeçalho. */
.tri__titulo {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 10px;
  margin: 0;
  color: var(--tinta);
  font-size: 15.5px;
  font-weight: 650;
  letter-spacing: -0.01em;
  line-height: 1.3;
}

.tri__esqueleto {
  display: grid;
  gap: 10px;
}

.tri__esqueleto-linha {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 2px;
}

.tri__esqueleto-texto {
  display: grid;
  min-width: 0;
  gap: 6px;
}

.tri__selos {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
}

.tri__cor {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  margin: 0;
  color: var(--tinta-2);
  font-size: 12.5px;
}

.tri__rotulo {
  color: var(--tinta-2);
  font-size: 12.5px;
  font-weight: 600;
}

.tri__linha {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.tri__conta {
  color: var(--tinta-2);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.tri__conta--longa {
  color: var(--risco-tinta);
  font-weight: 600;
}

.tri__queixa {
  margin: 0;
  color: var(--tinta);
  font-size: 14px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.tri__chave {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  cursor: pointer;
}

.tri__chave span,
.tri__sinal span {
  display: grid;
  gap: 2px;
}

.tri__chave strong,
.tri__sinal strong {
  color: var(--tinta);
  font-size: 14px;
  font-weight: 600;
}

.tri__chave small,
.tri__sinal small {
  color: var(--tinta-2);
  font-size: 12.5px;
}

.tri__sinal {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin: 0;
}

.tri__sinal i {
  margin-top: 1px;
  color: var(--atencao-tinta);
  font-size: 18px;
}

.tri__sinal--quieto i {
  color: var(--tinta-2);
}

.tri__antes,
.tri__chamada {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
}

.tri__antes .eg__dica {
  flex: 1 1 14rem;
}

.tri__feito {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--ok-tinta);
  font-size: 13.5px;
  font-weight: 600;
}
</style>
